// A column's pages (github.com/apache/parquet-format, README.md and Compression.md; ADR-1008): each unpacked, held to
// its checksum where it carries one, and read into which of its rows are Blank and the values of the others.

import { crc32 } from '../../../shared/src/crc32';
import { BrokenCompression } from '../compression/broken-compression';
import { unpackGzip } from '../compression/gzip';
import { unpackLz4Raw } from '../compression/lz4';
import { unpackSnappy } from '../compression/snappy';
import { unpackZstd } from '../compression/zstd';
import { byteAt } from '../typed-reads';
import { SnapshotError, grouped } from '../snapshot-error';
import {
    TooLarge, endsEarly, fixedValues, plainFlags, plainTexts, readCodes, readDeltas, readFrontCoded, readLengthsThenTexts, readRuns,
    readRunsWithLength, runFlags, sameWidth, splitBytes, viewOf, type CodedValues, type PlainValues,
} from './encodings';
import { malformed, type ColumnChunk, type ParquetLeaf } from './metadata';
import { BrokenParquet, readThrift, type ThriftStruct } from './thrift';

/** A page's rows. */
export interface ParquetPage {
    readonly rows: number;
    /** 1 for each row that is Blank; `undefined` where none is. */
    readonly blanks: Uint8Array | undefined;
    /** The values of the rows that are not Blank, in order. */
    readonly values: PlainValues | CodedValues;
    /** Where the page ends in the column's bytes. */
    readonly end: number;
}

/** What a page's bytes are packed with, by the numbers the format gives them. */
interface Codec {
    readonly name: string;
    readonly unpack: (packed: Uint8Array, size: number) => Uint8Array | Promise<Uint8Array>;
}

const codecs: ReadonlyMap<number, Codec> = new Map([
    [1, { name: 'SNAPPY', unpack: unpackSnappy }],
    [2, { name: 'GZIP', unpack: unpackGzip }],
    [6, { name: 'ZSTD', unpack: unpackZstd }],
    [7, { name: 'LZ4_RAW', unpack: unpackLz4Raw }],
]);

const uncompressed = 0;

/** The codecs of the format that a read refuses, by name. */
const otherCodecs: ReadonlyMap<number, string> = new Map([[3, 'LZO'], [4, 'BROTLI'], [5, 'LZ4']]);

const encodings: ReadonlyMap<number, string> = new Map([
    [0, 'PLAIN'], [2, 'PLAIN_DICTIONARY'], [3, 'RLE'], [4, 'BIT_PACKED'], [5, 'DELTA_BINARY_PACKED'], [6, 'DELTA_LENGTH_BYTE_ARRAY'],
    [7, 'DELTA_BYTE_ARRAY'], [8, 'RLE_DICTIONARY'], [9, 'BYTE_STREAM_SPLIT'], [10, 'ALP'],
]);

/** The bytes a read may still unpack, over every column's pages together. */
export class UnpackedBudget {
    readonly #most: number;
    #left: number;

    constructor(most: number) {
        this.#most = most;
        this.#left = most;
    }

    get left(): number {
        return this.#left;
    }

    spend(bytes: number): void {
        if (bytes > this.#left) throw this.refusal();
        this.#left -= bytes;
    }

    refusal(): SnapshotError {
        return new SnapshotError(`The Parquet file unpacks to more than the ${grouped(this.#most)} bytes the read allows.`);
    }
}

/** Reads the pages of one column's row group, one after another, until they hold its `rows` rows. */
export class ColumnPages {
    readonly #bytes: Uint8Array;
    readonly #column: ParquetLeaf;
    readonly #name: string;
    readonly #codec: Codec | undefined;
    readonly #budget: UnpackedBudget;
    #left: number;
    #at = 0;

    /** The entries the pages' codes say, once their page has been read. */
    dictionary: PlainValues | undefined;

    constructor(bytes: Uint8Array, column: ParquetLeaf, name: string, chunk: ColumnChunk, rows: number, budget: UnpackedBudget) {
        this.#bytes = bytes;
        this.#column = column;
        this.#name = name;
        this.#codec = codecOf(chunk.codec, name);
        this.#budget = budget;
        this.#left = rows;
    }

    /** The next page that holds rows; `undefined` once every row has been read. */
    async next(): Promise<ParquetPage | undefined> {
        while (this.#left > 0) {
            const { header, body } = this.#page();
            // PageHeader: type (1), DATA_PAGE 0, INDEX_PAGE 1, DICTIONARY_PAGE 2, DATA_PAGE_V2 3; uncompressed_page_size (2).
            const [type, size] = this.#reading(() => [header.count(1), sizeOf(header.count(2))]);
            if (type === 1) continue;
            if (type !== 0 && type !== 2 && type !== 3) throw malformed(`a page of this column is of the kind ${type}, which the format does not have`, this.#name);
            // The levels of a page of the second kind stand before its values, and are not packed.
            const levels = type === 3 ? this.#reading(() => levelsOf(header, body)) : 0;
            if (levels > size) throw this.#broken(endsEarly());
            const packed = type !== 3 || this.#reading(() => header.needed(8).flag(7)) !== false;
            this.#budget.spend(size);
            const values = await this.#unpacked(body.subarray(levels), size - levels, packed);
            if (type === 2) {
                this.#reading(() => { this.#readDictionary(header, values); });
                continue;
            }
            const page = this.#reading(() => (type === 0 ? this.#first(header, values) : this.#second(header, body, values)));
            this.#left -= page.rows;
            return page;
        }
        return undefined;
    }

    /** The next page's header and its bytes as they are in the file, held to its checksum. */
    #page(): { readonly header: ThriftStruct; readonly body: Uint8Array } {
        const { header, body, checksum } = this.#reading(() => {
            const { value, end } = readThrift(this.#bytes, this.#at);
            // PageHeader: compressed_page_size (3), crc (4).
            const length = value.count(3);
            if (length > this.#bytes.length - end) throw endsEarly();
            this.#at = end + length;
            return { header: value, body: this.#bytes.subarray(end, end + length), checksum: value.integer(4) };
        });
        if (checksum !== undefined && crc32(0, body) !== checksum >>> 0) throw malformed('a page of this column does not match its checksum', this.#name);
        return { header, body };
    }

    async #unpacked(body: Uint8Array, size: number, packed: boolean): Promise<Uint8Array> {
        const codec = this.#codec;
        if (codec === undefined || !packed) {
            if (body.length !== size) throw malformed(`a page of this column does not hold the ${grouped(size)} bytes it is said to`, this.#name);
            return body;
        }
        // A page of nothing but Blanks has no values, and some writers write nothing packed for it.
        if (size === 0) return new Uint8Array(0);
        try {
            return await codec.unpack(body, size);
        } catch (error) {
            if (error instanceof BrokenCompression) throw malformed(`a page of this column, compressed with ${codec.name}, cannot be unpacked: ${error.message}`, this.#name);
            throw error;
        }
    }

    #readDictionary(header: ThriftStruct, bytes: Uint8Array): void {
        // DictionaryPageHeader: num_values (1), encoding (2).
        const dictionary = header.needed(7);
        if (this.dictionary !== undefined) throw new BrokenParquet('it is a second dictionary');
        const encoding = dictionary.count(2);
        if (encoding !== 0 && encoding !== 2) throw this.#encoding(encoding);
        // An entry of any type but BOOLEAN takes a byte at least.
        const count = dictionary.count(1);
        if (count > bytes.length * 8) throw endsEarly();
        this.dictionary = this.#plain(bytes, count);
    }

    /** A data page of the first kind: its levels and its values are packed together. */
    #first(header: ThriftStruct, bytes: Uint8Array): ParquetPage {
        // DataPageHeader: num_values (1), encoding (2), definition_level_encoding (3).
        const data = header.needed(5);
        const rows = this.#rowsOf(data.count(1));
        if (!this.#column.optional) return this.#pageOf(rows, undefined, rows, data.count(2), bytes);
        const levels = data.count(3);
        if (levels !== 3) throw this.#encoding(levels);
        const blanks = new Uint8Array(rows);
        const start = rows === 0 ? 0 : readRunsWithLength(bytes, 1, rows, blanks);
        return this.#pageOf(rows, blanks, blanksOf(blanks), data.count(2), bytes.subarray(start));
    }

    /** A data page of the second kind: its levels stand before its values, as they are in the file. */
    #second(header: ThriftStruct, body: Uint8Array, bytes: Uint8Array): ParquetPage {
        // DataPageHeaderV2: num_values (1), encoding (4), definition_levels_byte_length (5), repetition_levels_byte_length (6).
        const data = header.needed(8);
        const rows = this.#rowsOf(data.count(1));
        if (!this.#column.optional) return this.#pageOf(rows, undefined, rows, data.count(4), bytes);
        const blanks = new Uint8Array(rows);
        const start = data.count(6);
        readRuns(body.subarray(0, start + data.count(5)), start, 1, rows, blanks);
        return this.#pageOf(rows, blanks, blanksOf(blanks), data.count(4), bytes);
    }

    #rowsOf(rows: number): number {
        if (rows > this.#left) throw new BrokenParquet('it holds more rows than its row group');
        return rows;
    }

    #pageOf(rows: number, blanks: Uint8Array | undefined, held: number, encoding: number, bytes: Uint8Array): ParquetPage {
        return { rows, blanks: held === rows ? undefined : blanks, values: this.#values(encoding, bytes, held), end: this.#at };
    }

    #values(encoding: number, bytes: Uint8Array, count: number): PlainValues | CodedValues {
        const { physical, length } = this.#column;
        // A page of nothing but Blanks says an encoding and has no values in it.
        if (count === 0) return fixedValues(bytes.subarray(0, 0), 0, false, 0);
        switch (encoding) {
            case 0: return this.#plain(bytes, count);
            case 2:
            case 8:
                if (this.dictionary === undefined) throw new BrokenParquet('it is written by a dictionary that is not there');
                return readCodes(bytes, count);
            case 3:
                if (physical === 'BOOLEAN') return runFlags(bytes, count);
                break;
            case 5:
                if (physical === 'INT32' || physical === 'INT64') return readDeltas(bytes, 0, count, physical === 'INT32' ? 4 : 8).values;
                break;
            case 6:
                if (physical === 'BYTE_ARRAY') return readLengthsThenTexts(bytes, 0, count);
                break;
            case 7: {
                if (physical !== 'BYTE_ARRAY' && physical !== 'FIXED_LEN_BYTE_ARRAY') break;
                const values = readFrontCoded(bytes, count, this.#budget.left);
                this.#budget.spend(values.bytes.length);
                return physical === 'BYTE_ARRAY' ? values : sameWidth(values, length);
            }
            case 9:
                if (physical !== 'BOOLEAN' && physical !== 'BYTE_ARRAY' && physical !== 'INT96') return splitBytes(bytes, this.#width(), this.#integers(), count);
                break;
            default: break;
        }
        throw this.#encoding(encoding);
    }

    #plain(bytes: Uint8Array, count: number): PlainValues {
        const { physical } = this.#column;
        if (physical === 'BOOLEAN') return plainFlags(bytes, count);
        return physical === 'BYTE_ARRAY' ? plainTexts(bytes, count) : fixedValues(bytes, this.#width(), this.#integers(), count);
    }

    /** The bytes a value of the column's type takes. */
    #width(): number {
        const { physical, length } = this.#column;
        if (physical === 'FIXED_LEN_BYTE_ARRAY') return length;
        if (physical === 'INT96') return 12;
        return physical === 'INT64' || physical === 'DOUBLE' ? 8 : 4;
    }

    #integers(): boolean {
        return this.#column.physical === 'INT32' || this.#column.physical === 'INT64';
    }

    #encoding(encoding: number): SnapshotError {
        const name = encodings.get(encoding);
        return new SnapshotError(
            `its values are written as ${name === undefined ? `the encoding ${encoding}` : name}, which this reader does not read for the type ${this.#column.physical}.`,
            { column: this.#name });
    }

    /** What `read` makes of a page, refused by the column where the bytes are not what the format says. */
    #reading<T>(read: () => T): T {
        try {
            return read();
        } catch (error) {
            if (error instanceof BrokenParquet) throw this.#broken(error);
            if (error instanceof TooLarge) throw this.#budget.refusal();
            throw error;
        }
    }

    #broken(error: BrokenParquet): SnapshotError {
        return malformed(`a page of this column cannot be read, because ${error.message}`, this.#name);
    }
}

/** A page's length, which the format holds in 32 bits. */
function sizeOf(size: number): number {
    if (size > 0x7fff_ffff) throw new BrokenParquet('it is said to hold more than a page does');
    return size;
}

/** The bytes the levels of a page of the second kind take, before its values. */
function levelsOf(header: ThriftStruct, body: Uint8Array): number {
    const data = header.needed(8);
    const levels = data.count(5) + data.count(6);
    if (levels > body.length) throw endsEarly();
    return levels;
}

/** Turns levels, 1 for a value and 0 for none, into 1 for each Blank; and counts the values. */
function blanksOf(levels: Uint8Array): number {
    let held = 0;
    for (let row = 0; row < levels.length; row++) {
        const level = byteAt(levels, row);
        held += level;
        levels[row] = 1 - level;
    }
    return held;
}

function codecOf(codec: number, column: string): Codec | undefined {
    if (codec === uncompressed) return undefined;
    const known = codecs.get(codec);
    if (known !== undefined) return known;
    const name = otherCodecs.get(codec);
    throw new SnapshotError(
        `its pages are compressed with ${name === undefined ? `the codec ${codec}` : name}, which this reader does not unpack; write the file with SNAPPY, ZSTD, GZIP or LZ4_RAW, or uncompressed.`,
        { column });
}

/** The length of a file's footer, which stands before the four bytes the file ends with. */
export function footerLength(ending: Uint8Array): number {
    return viewOf(ending).getUint32(ending.length - 8, true);
}
