// One read of an Arrow IPC stream or file into a Snapshot (ADR-0065), as ExGrid.Data.Arrow's
// ArrowSnapshotReader reads one: the schema declares the columns — every type checked against ADR-0065's
// table before a row is read — and each record batch is appended in chunks, with a checkpoint after each,
// so a browser keeps painting and a cancellation is seen. A read yields a Snapshot or refuses whole.

import { SnapshotError, grouped } from '../snapshot-error';
import { sealSnapshot, type Snapshot, type SnapshotKind } from '../snapshot';
import { BrokenCompression } from '../compression/broken-compression';
import { unpackLz4Frame } from '../compression/lz4';
import { unpackZstd } from '../compression/zstd';
import { FlatTable } from './flat';
import {
    dictionaryBatchMessage, fileFooter, firstMessage, flat, isArrowFile, recordBatchMessage, schemaMessage,
    streamMessages, unreadable,
} from './ipc';
import { readSchema, type ArrowField, type ArrowSchema } from './schema';
import { ColumnReader, chunkRows, type ArrayData, type DictionaryData } from './columns';
import type { ComputedColumn } from '../computed-column';
import type { EnteredColumn } from '../entered-column';
import { elementAt, int64Max } from '../must';
import { Pacer, type SnapshotReadOptions } from '../pacer';


/** The metadata keys under which a Snapshot's own facts travel in an Arrow schema (ADR-0065). Another
 * producer may write them too, and a read honours them whoever wrote them. */
export const snapshotArrowMetadata = Object.freeze({
    /** A field's caption, written only when it is not the column's name. */
    caption: 'exgrid.caption',
    /** The schema's Record Key: the name of the Text or Integer column whose value tells each record apart. */
    recordKey: 'exgrid.recordKey',
    /** The schema's Snapshot version, in decimal digits; a read without it gives version 0. */
    version: 'exgrid.version',
} as const);

/** The media type of an Arrow IPC stream, as IANA registers it: what a server answers a Snapshot with. */
export const arrowStreamMediaType = 'application/vnd.apache.arrow.stream';

/** The shape a schema says: its columns' names and kinds, as a read would make them (ADR-0341). */
export interface DataShape {
    /** The columns, in order. */
    readonly columns: readonly DataShapeColumn[];
}

/** One column of a {@link DataShape}. */
export interface DataShapeColumn {
    /** The column's name. */
    readonly name: string;
    /** The kind a read gives it. */
    readonly kind: SnapshotKind;
    /** What computes it, for a Computed Column of a Board Input's shape (ADR-0802); left out for a column a source
     * holds. */
    readonly computed?: ComputedColumn;
    /** What the user fills in, for an Entered Column of a Board Input's shape (ADR-0806); left out for a column a source holds. */
    readonly entered?: EnteredColumn;
}

/** The bytes of an `ArrayBuffer` or a `Uint8Array`, refused with a `TypeError` otherwise. */
function bytesOf(arrow: Uint8Array | ArrayBuffer): Uint8Array {
    if (arrow instanceof Uint8Array) return arrow;
    if (arrow instanceof ArrayBuffer) return new Uint8Array(arrow);
    throw new TypeError('An Arrow stream is read from a Uint8Array or an ArrayBuffer.');
}

/**
 * Reads a Snapshot from an Arrow IPC stream, or from an Arrow file (`.arrow`, Feather 2), told apart by the
 * file's leading `ARROW1`, held whole in memory — a payload already fetched (ADR-0065). Record batch by
 * record batch, in slices that yield between them and report progress. A read either yields a Snapshot or
 * rejects whole with a {@link SnapshotError}, naming the column, and the row when a value is the problem: a
 * type outside ADR-0065's table, a value a kind cannot hold, a stream cut short, or bytes that are not Arrow
 * at all. It never yields a Snapshot with a row left out. Buffers compressed with LZ4 frame or ZSTD, as pandas
 * and pyarrow write a Feather file, are unpacked (ADR-1000).
 */
export async function readArrowSnapshot(arrow: Uint8Array | ArrayBuffer, options: SnapshotReadOptions = {}): Promise<Snapshot> {
    const pacer = new Pacer(options);
    pacer.cancelled();
    const bytes = bytesOf(arrow);
    if (isArrowFile(bytes)) {
        const footer = fileFooter(bytes);
        const schema = flat(() => readSchema(footer.schema));
        // A block's message says its own kind, which must be the one its footer list says.
        const blocks = [
            ...footer.dictionaries.map(block => ({ ...block, kind: blockKind(block.message, dictionaryBatchMessage) })),
            ...footer.recordBatches.map(block => ({ ...block, kind: blockKind(block.message, recordBatchMessage) })),
        ];
        return readBatches(schema, blocks, pacer, undefined, undefined);
    }
    const messages = streamMessages(bytes);
    const [first, ...rest] = messages;
    if (first === undefined) throw new Error('Internal: a stream walked whole holds no schema.');
    const schema = flat(() => readSchema(schemaOf(first.message)));
    const totalRows = rest.filter(message => message.kind === recordBatchMessage).reduce((sum, message) => sum + Number(message.rows), 0);
    return readBatches(schema, rest, pacer, totalRows, bytes.byteLength);
}

/**
 * Reads the shape an Arrow IPC stream's schema says, before any row (ADR-0341): its columns' names and
 * kinds, as {@link readArrowSnapshot} would make them. Only the stream's first message, its schema, is
 * read. Refused with a {@link SnapshotError} when the bytes are not an Arrow stream's schema, are an Arrow
 * file (whose schema is in its footer), or hold a type outside ADR-0065's table, a column with no name or a
 * name twice.
 */
export function readArrowShape(arrow: Uint8Array | ArrayBuffer): DataShape {
    const bytes = bytesOf(arrow);
    if (isArrowFile(bytes)) {
        throw new SnapshotError('An Arrow file says its schema in its footer, after its rows; a shape is read from an Arrow stream, whose schema comes first.');
    }
    const message = firstMessage(bytes);
    const schema = flat(() => readSchema(schemaOf(message)));
    const declared = declare(schema);
    return Object.freeze({
        columns: Object.freeze(declared.readers.map(reader => Object.freeze({ name: reader.name, kind: reader.builder.kind }))),
    });
}

/** The kind of a file's block, refused when its message says another. */
function blockKind(message: FlatTable, expected: number): number {
    const kind = flat(() => message.uint8(1, 0));
    if (kind !== expected) throw unreadable(`a block of the file's footer points at a message of kind ${kind}, where its list holds kind ${expected}`);
    return kind;
}

/** A Schema message's schema. */
function schemaOf(message: FlatTable): FlatTable {
    return flat(() => {
        const schema = message.table(2);
        if (schema === undefined) throw unreadable('its schema message holds no schema');
        return schema;
    });
}

interface Declared {
    readonly readers: readonly ColumnReader[];
    readonly fields: readonly ArrowField[];
    readonly version: bigint;
    readonly recordKey: string | undefined;
}

const kindNames: Readonly<Record<SnapshotKind, string>> = {
    text: 'Text', decimal: 'Decimal', double: 'Double', integer: 'Integer', date: 'Date', boolean: 'Boolean',
};

/** Declares a column for each field, by ADR-0065's table, with the captions, the version and the Record Key
 * the metadata carries. */
function declare(schema: ArrowSchema): Declared {
    const names = new Set<string>();
    const readers = schema.fields.map((field, i) => {
        if (field.name === '') throw new SnapshotError(`The Arrow stream's column ${i + 1} has no name; every column of a Snapshot is named.`);
        if (names.has(field.name)) {
            throw new SnapshotError('the Arrow stream has two columns of this name, and a column\'s name is unique within a Snapshot.', { column: field.name });
        }
        names.add(field.name);
        const caption = field.metadata.get(snapshotArrowMetadata.caption);
        return ColumnReader.for(field, caption === undefined ? field.name : caption);
    });
    let version = 0n;
    const versionText = schema.metadata.get(snapshotArrowMetadata.version);
    if (versionText !== undefined) {
        if (!/^\d+$/.test(versionText) || BigInt(versionText) > int64Max) {
            throw new SnapshotError(`The Arrow stream's ${snapshotArrowMetadata.version} metadata '${versionText}' is not a version: a version is a whole number, 0 or more.`);
        }
        version = BigInt(versionText);
    }
    const recordKey = schema.metadata.get(snapshotArrowMetadata.recordKey);
    if (recordKey !== undefined) {
        const column = readers.find(reader => reader.name === recordKey);
        if (column === undefined) {
            throw new SnapshotError(`The Arrow stream names '${recordKey}' its Record Key (${snapshotArrowMetadata.recordKey}), and holds no column of that name.`);
        }
        const kind = column.builder.kind;
        if (kind !== 'text' && kind !== 'integer') {
            throw new SnapshotError(`the Arrow stream names it the Record Key, and a Record Key is a Text or an Integer column; this one is ${kindNames[kind]}.`,
                { column: recordKey });
        }
    }
    return { readers, fields: schema.fields, version, recordKey };
}

/** A message after the schema: a dictionary batch or a record batch, and where it ends in the bytes. */
interface BatchMessage {
    readonly kind: number;
    readonly message: FlatTable;
    readonly body: Uint8Array;
    readonly end: number;
}

/** The read itself, whichever way the bytes came. */
async function readBatches(
    schema: ArrowSchema,
    messages: readonly BatchMessage[],
    pacer: Pacer,
    totalRows: number | undefined,
    totalBytes: number | undefined,
): Promise<Snapshot> {
    const declared = declare(schema);
    const { readers, fields } = declared;
    const dictionaries = new Map<bigint, DictionaryData>();
    let generations = 0;
    let rows = 0;
    for (const { kind, message, body, end } of messages) {
        const bytes = totalBytes === undefined ? undefined : end;
        // A column's buffers are unpacked between two checkpoints, as its rows are read.
        const unpacked = async (data: ArrayData, codec: Codec | undefined, column: string): Promise<ArrayData> => {
            if (codec === undefined) return data;
            const buffers: Uint8Array[] = [];
            for (const buffer of data.buffers) {
                buffers.push(unpackBuffer(buffer, codec, column));
                await pacer.checkpoint({ rows, totalRows, bytes, totalBytes });
            }
            return { ...data, buffers };
        };
        if (kind === dictionaryBatchMessage) {
            const { id, data: sent, isDelta, codec, column } = flat(() => dictionaryBatch(message, body, fields));
            const data = await unpacked(sent, codec, column);
            const known = dictionaries.get(id);
            if (isDelta && known === undefined) throw unreadable(`a delta dictionary batch extends the dictionary ${id}, which the stream has not sent`);
            const parts = isDelta && known !== undefined ? [...known.parts, data] : [data];
            dictionaries.set(id, { generation: ++generations, parts, length: parts.reduce((sum, part) => sum + part.length, 0) });
            continue;
        }
        if (kind === schemaMessage) throw unreadable('it holds a second schema');
        if (kind !== recordBatchMessage) throw unreadable(`it holds a message of kind ${kind}, which is neither a dictionary batch nor a record batch`);
        const { length, arrays: sent, codec } = flat(() => recordBatch(message, body, readers));
        const arrays: ArrayData[] = [];
        for (const [c, data] of sent.entries()) arrays.push(await unpacked(data, codec, elementAt(readers, c).name));
        for (let start = 0; start < length; start += chunkRows) {
            const count = Math.min(chunkRows, length - start);
            const rowBase = rows;
            for (let c = 0; c < readers.length; c++) elementAt(readers, c).read(elementAt(arrays, c), start, count, rowBase, dictionaries);
            rows += count;
            await pacer.checkpoint({ rows, totalRows, bytes, totalBytes });
        }
        pacer.cancelled();
    }
    pacer.cancelled();
    const snapshot = sealSnapshot(readers.map(reader => reader.builder), rows, declared.recordKey, declared.version);
    pacer.report({ rows, totalRows: rows, bytes: totalBytes, totalBytes });
    return snapshot;
}

/** How a batch's buffers are compressed: the codec as Arrow's format names it, and what undoes it. */
interface Codec {
    readonly name: string;
    readonly unpack: (packed: Uint8Array, size: number) => Uint8Array;
}

const lz4Frame: Codec = { name: 'LZ4 frame (LZ4_FRAME)', unpack: unpackLz4Frame };
const zstd: Codec = { name: 'ZSTD', unpack: unpackZstd };

/** The codec a batch's buffers are compressed with, or `undefined` when they are not (ADR-1000). */
function codecOf(batch: FlatTable): Codec | undefined {
    // BodyCompression: codec (0), LZ4_FRAME 0, ZSTD 1; method (1), BUFFER 0: each buffer by itself.
    const compression = batch.table(3);
    if (compression === undefined) return undefined;
    const codec = compression.uint8(0, 0);
    if (codec > 1 || compression.uint8(1, 0) !== 0) {
        throw new SnapshotError(`The Arrow stream's buffers are compressed in a way this reader does not know (codec ${codec}); write it with LZ4 frame, with ZSTD or uncompressed.`);
    }
    return codec === 0 ? lz4Frame : zstd;
}

/** One compressed buffer unpacked: the length it unpacks to, an int64, then its bytes; a length of -1 says that they
 * were left as they are, as a writer does with a buffer that would not shrink. */
function unpackBuffer(buffer: Uint8Array, codec: Codec, column: string): Uint8Array {
    if (buffer.byteLength === 0) return buffer;
    const malformed = (what: string): SnapshotError => new SnapshotError(
        `the Arrow stream is malformed: a buffer of this column, compressed with ${codec.name}, cannot be unpacked: ${what}.`, { column });
    if (buffer.byteLength < 8) throw malformed('it ends early');
    const size = new DataView(buffer.buffer, buffer.byteOffset, 8).getBigInt64(0, true);
    const packed = buffer.subarray(8);
    if (size === -1n) return packed;
    if (size < 0n || size > 0x7fffffffn) throw malformed(`it is said to hold ${size} bytes`);
    try {
        return codec.unpack(packed, Number(size));
    } catch (error) {
        if (error instanceof BrokenCompression) throw malformed(error.message);
        throw error;
    }
}

/** A record batch's nodes and buffers, read in the order its fields lay them out. */
class BatchLayout {
    readonly #nodes: DataView;
    readonly #nodeCount: number;
    readonly #buffers: DataView;
    readonly #bufferCount: number;
    readonly #variadic: DataView | undefined;
    readonly #variadicCount: number;
    readonly #body: Uint8Array;
    #node = 0;
    #buffer = 0;
    #variadicAt = 0;

    constructor(batch: FlatTable, body: Uint8Array) {
        // RecordBatch: length (0), nodes (1), buffers (2), compression (3), variadicBufferCounts (4).
        const nodes = batch.structs(1, 16);
        const buffers = batch.structs(2, 16);
        const variadic = batch.structs(4, 8);
        this.#nodes = nodes === undefined ? new DataView(new ArrayBuffer(0)) : nodes.view;
        this.#nodeCount = nodes === undefined ? 0 : nodes.count;
        this.#buffers = buffers === undefined ? new DataView(new ArrayBuffer(0)) : buffers.view;
        this.#bufferCount = buffers === undefined ? 0 : buffers.count;
        this.#variadic = variadic?.view;
        this.#variadicCount = variadic === undefined ? 0 : variadic.count;
        this.#body = body;
    }

    /** The next field's array: its node, its validity bitmap and `buffers` more, and as many data buffers
     * again as the batch says when the field is `variadic`. */
    next(buffers: number, variadic: boolean): ArrayData {
        if (this.#node >= this.#nodeCount) throw unreadable('a record batch holds fewer field nodes than its schema has columns');
        const length = this.#nodes.getBigInt64(16 * this.#node, true);
        const nullCount = this.#nodes.getBigInt64(16 * this.#node + 8, true);
        this.#node++;
        if (length < 0n || length > 0x7fffffffn) throw unreadable(`a column holds ${length} rows`);
        let count = 1 + buffers;
        if (variadic) {
            if (this.#variadic === undefined || this.#variadicAt >= this.#variadicCount) throw unreadable('a view column does not say how many data buffers it has');
            const more = this.#variadic.getBigInt64(8 * this.#variadicAt++, true);
            if (more < 0n || more > BigInt(this.#bufferCount)) throw unreadable(`a view column says it has ${more} data buffers`);
            count += Number(more);
        }
        const arrays: Uint8Array[] = [];
        for (let b = 0; b < count; b++) arrays.push(this.#nextBuffer());
        return { length: Number(length), nullCount, buffers: arrays };
    }

    #nextBuffer(): Uint8Array {
        if (this.#buffer >= this.#bufferCount) throw unreadable('a record batch holds fewer buffers than its columns need');
        const offset = this.#buffers.getBigInt64(16 * this.#buffer, true);
        const length = this.#buffers.getBigInt64(16 * this.#buffer + 8, true);
        this.#buffer++;
        if (offset < 0n || length < 0n || offset + length > BigInt(this.#body.byteLength)) throw unreadable('a buffer of a record batch lies outside its body');
        return this.#body.subarray(Number(offset), Number(offset + length));
    }
}

/** A record batch's rows and each column's array, checked to hold the batch's rows. */
function recordBatch(
    message: FlatTable, body: Uint8Array, readers: readonly ColumnReader[],
): { length: number; arrays: ArrayData[]; codec: Codec | undefined } {
    const batch = message.table(2);
    if (batch === undefined) throw unreadable('a record batch message holds no record batch');
    const codec = codecOf(batch);
    const rows = batch.int64(0, 0n);
    if (rows < 0n || rows > 0x7fffffffn) throw unreadable(`a record batch holds ${rows} rows`);
    const length = Number(rows);
    // A Snapshot's rows are its columns' values: rows with no column would be read as none.
    if (readers.length === 0 && length > 0) {
        throw new SnapshotError(`The Arrow stream holds ${grouped(length)} rows and no column, and a Snapshot holds rows only in its columns.`);
    }
    const layout = new BatchLayout(batch, body);
    const arrays = readers.map(reader => layout.next(reader.buffers, reader.variadic));
    arrays.forEach((array, c) => {
        if (array.length !== length) {
            throw new SnapshotError(`the Arrow stream is malformed: a record batch of ${length} rows holds ${array.length} of this column.`,
                { column: elementAt(readers, c).name });
        }
    });
    return { length, arrays, codec };
}

/** A dictionary batch's id, its entries, and whether they extend the dictionary sent before. */
function dictionaryBatch(
    message: FlatTable, body: Uint8Array, fields: readonly ArrowField[],
): { id: bigint; data: ArrayData; isDelta: boolean; codec: Codec | undefined; column: string } {
    // DictionaryBatch: id (0), data (1), isDelta (2).
    const batch = message.table(2);
    if (batch === undefined) throw unreadable('a dictionary batch message holds no dictionary batch');
    const id = batch.int64(0, 0n);
    const field = fields.find(each => each.dictionary?.id === id);
    if (field === undefined) throw unreadable(`a dictionary batch has the id ${id}, which no column of its schema names`);
    const data = batch.table(1);
    if (data === undefined) throw unreadable('a dictionary batch holds no entries');
    const codec = codecOf(data);
    const layout = new BatchLayout(data, body);
    const entries = field.type.id === 'utf8_view' ? layout.next(1, true) : layout.next(2, false);
    return { id, data: entries, isDelta: batch.bool(2, false), codec, column: field.name };
}
