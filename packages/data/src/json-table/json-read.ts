// A JSON file of rows read under a declared Schema into a Snapshot (ADR-1007), as ExGrid.Data's JsonLoad reads one:
// a list of objects, an object on each line, or a list for each column, its bytes read a value at a time straight into
// the declared columns, in batches of rows that check in with the pacer between them. A load either yields a Snapshot
// or is refused whole, naming the row and the column in ExGrid.Data's words, which the shared cases of
// tests/cases/data hold both languages to.

import { textOf } from '../csv/text-bytes';
import { maxRecordBytes } from '../csv/tokenizer';
import { elementAt } from '../must';
import { Pacer, type SnapshotReadOptions } from '../pacer';
import { SnapshotError, grouped } from '../snapshot-error';
import { builderOf, sealSnapshot, type AnyColumnBuilder, type Snapshot } from '../snapshot';
import { byteAt } from '../typed-reads';
import { jsonColumnReader, type JsonColumnReader } from './column-readers';
import {
    JsonScanner, MalformedJson, closeBrace, closeBracket, colon, comma, lineOf, openBrace, openBracket, quote,
} from './scanner';
import { jsonPlan, type JsonPlan, type JsonTableSchema } from './schema';

/** The rows read at a time. */
const batchSize = 1024;

const lf = 0x0a;

/**
 * Reads a JSON file of rows under `schema` into a Snapshot (ADR-1007), in slices sized by time that yield between them
 * and report progress, as ExGrid.Data's `JsonTableSchema.ReadAsync` reads one. The file is read whole first: a `Blob`
 * (a `File` from an input) through its `arrayBuffer()`; one packed with gzip is unpacked, to at most
 * `maxUnpackedBytes`. It is in UTF-8, as JSON is, or in UTF-16 where its byte-order mark says so.
 *
 * A Schema that contradicts itself is refused with a `TypeError` before a byte is read. The file is refused whole with
 * a {@link SnapshotError}, naming the row and the column: a value its kind does not read, a row that is not an object,
 * a member written twice in a row, a declared member no row has, columns of different lengths, and a Record Key that
 * is Blank or carried twice; and so is a file that is not JSON, naming the line, or is packed and damaged. A cancelled
 * read rejects with the signal's reason.
 */
export async function readJsonSnapshot(schema: JsonTableSchema, file: Uint8Array | ArrayBuffer | Blob, options: SnapshotReadOptions = {}): Promise<Snapshot> {
    const plan = jsonPlan(schema);
    const pacer = new Pacer(options);
    pacer.cancelled();
    const { bytes, start, fileLength: total } = await textOf(file, 'utf-8', options.maxUnpackedBytes, pacer);
    pacer.cancelled();
    const read = new JsonRead(plan, bytes, start);
    for (let done = false; !done;) {
        done = read.parse();
        const at = bytes.length === total ? read.consumed : Math.round(total * (read.consumed / bytes.length));
        await pacer.checkpoint({ rows: read.complete, totalRows: undefined, bytes: at, totalBytes: total });
    }
    const snapshot = read.seal();
    pacer.report({ rows: snapshot.rowCount, totalRows: snapshot.rowCount, bytes: total, totalBytes: total });
    return snapshot;
}

/** One read of a JSON file: its layout walked, and each declared member's value read into its column. */
class JsonRead {
    readonly #plan: JsonPlan;
    readonly #data: Uint8Array;
    readonly #scanner: JsonScanner;
    readonly #builders: readonly AnyColumnBuilder[];
    readonly #readers: readonly JsonColumnReader[];
    /** The column each member is read into, by its name. */
    readonly #columnOf: ReadonlyMap<string, number>;
    /** The row each column was last given a value in, and whether it has been given any. */
    readonly #lastRow: number[];
    /** The names an object's members had where they stand, by their place in it, and the column each is: most rows
     * write their members in one order, and a name is then told by its bytes. */
    readonly #nameStart: number[] = [];
    readonly #nameLength: number[] = [];
    readonly #nameColumn: number[] = [];
    #begun = false;
    /** The line of the row at hand, from one, where rows are lines. */
    #line = 1;
    /** Under `columns`, the column at hand, or -1; the rows read of it; and how many each column holds. */
    #column = -1;
    #columnRows = 0;
    #counted: { readonly name: string; readonly rows: number } | undefined;

    /** The rows read; under `columns`, those of the longest column so far. */
    rows = 0;

    constructor(plan: JsonPlan, data: Uint8Array, start: number) {
        this.#plan = plan;
        this.#data = data;
        this.#scanner = new JsonScanner(data, start, data.length);
        this.#builders = plan.columns.map(column => builderOf(column.kind, column.name, column.caption));
        this.#readers = plan.columns.map((column, c) => jsonColumnReader(column, elementAt(this.#builders, c), data, batchSize));
        this.#columnOf = new Map(plan.columns.map((column, c) => [column.member, c]));
        this.#lastRow = plan.columns.map(() => -1);
    }

    /** The rows every column has. */
    get complete(): number {
        return Math.min(...this.#builders.map(builder => builder.rowCount));
    }

    /** The bytes read so far. */
    get consumed(): number {
        return this.#scanner.at;
    }

    /** Reads a batch of rows; true once the file has ended. */
    parse(): boolean {
        try {
            switch (this.#plan.layout) {
                case 'rows': return this.#list();
                case 'lines': return this.#lines();
                case 'columns': return this.#columns();
                default: throw new Error(`Internal: ${String(this.#plan.layout satisfies never)} is not a layout.`);
            }
        } catch (error) {
            if (!(error instanceof MalformedJson)) throw error;
            throw new SnapshotError(`The file is not JSON that can be read (line ${grouped(lineOf(this.#data, error.at))}): it is cut short or malformed, or nests more than 64 deep.`);
        }
    }

    /** The Snapshot, once the file has ended. */
    seal(): Snapshot {
        const { columns, layout, recordKey } = this.#plan;
        columns.forEach((column, c) => {
            if (elementAt(this.#lastRow, c) >= 0 || column.optional) return;
            if (layout === 'columns') throw new SnapshotError(`the file has no member '${column.member}'.`, { column: column.name });
            if (this.rows > 0) throw new SnapshotError(`no row has a member '${column.member}'.`, { column: column.name });
        });
        for (const builder of this.#builders) {
            while (builder.rowCount < this.rows) builder.appendBlank();
        }
        return sealSnapshot(this.#builders, this.rows, recordKey, 0n);
    }

    /** Takes the byte the document begins with, saying what the file is where it is another layout's. */
    #begin(wanted: number): void {
        const first = this.#scanner.next();
        if (first === -1) throw new SnapshotError('The file is empty.');
        if (first !== wanted) {
            if (!beginsAValue(first)) this.#scanner.malformed();
            throw new SnapshotError(wanted === openBracket
                ? "The file is not a list of rows, which is the layout the Schema declares; declare 'lines' for an object on each line, or 'columns' for a list for each column."
                : "The file is not an object that holds a list for each column, which is the layout the Schema declares; declare 'rows' for a list of rows.");
        }
        this.#scanner.at++;
        this.#begun = true;
    }

    /** Ends the document: nothing follows it. */
    #ended(): true {
        this.#scanner.at++;
        if (this.#scanner.next() !== -1) this.#scanner.malformed();
        return true;
    }

    #list(): boolean {
        const scanner = this.#scanner;
        if (!this.#begun) {
            this.#begin(openBracket);
            if (scanner.next() === closeBracket) return this.#ended();
        }
        for (let r = 0; r < batchSize; r++) {
            const from = scanner.next() === -1 ? scanner.malformed() : scanner.at;
            this.#row(r, 1);
            if (scanner.at - from > maxRecordBytes) throw this.#tooLong(r);
            const after = scanner.next();
            if (after === closeBracket) {
                this.#append(r + 1);
                return this.#ended();
            }
            scanner.take(comma);
        }
        this.#append(batchSize);
        return false;
    }

    #lines(): boolean {
        const scanner = this.#scanner;
        const data = this.#data;
        let r = 0;
        while (r < batchSize && scanner.at < data.length) {
            const ends = data.indexOf(lf, scanner.at);
            scanner.end = ends < 0 ? data.length : ends;
            if (scanner.end - scanner.at > maxRecordBytes) throw this.#tooLong(r);
            if (scanner.next() !== -1) {
                this.#row(r, 0);
                if (scanner.next() !== -1) scanner.malformed();
                r++;
            }
            scanner.at = ends < 0 ? data.length : ends + 1;
            this.#line++;
        }
        this.#append(r);
        return scanner.at >= data.length;
    }

    /** Reads the row the scanner stands at as the batch's row `r`, inside `depth` arrays. */
    #row(r: number, depth: number): void {
        const scanner = this.#scanner;
        if (scanner.next() !== openBrace) {
            scanner.value(depth);
            throw this.#refusal(r, undefined, 'the row is not an object');
        }
        scanner.at++;
        const row = this.rows + r;
        let next = scanner.next();
        for (let place = 0; next !== closeBrace; place++) {
            if (next !== quote) scanner.malformed();
            scanner.string();
            const c = this.#named(place);
            scanner.take(colon);
            scanner.value(depth + 1);
            if (c >= 0) {
                const reader = elementAt(this.#readers, c);
                if (this.#lastRow[c] === row) throw this.#refusal(r, reader.column.name, `the member '${reader.column.member}' is written twice`);
                this.#lastRow[c] = row;
                const refused = reader.read(scanner, r);
                if (refused !== undefined) throw this.#refusal(r, reader.column.name, refused);
            }
            next = scanner.next();
            if (next === closeBrace) break;
            if (next !== comma) scanner.malformed();
            scanner.at++;
            next = scanner.next();
            // A comma is followed by a member, never by the end.
            if (next !== quote) scanner.malformed();
        }
        scanner.at++;
    }

    /** The column the member the scanner has read the name of is read into, or -1; the member is the object's `place`th. */
    #named(place: number): number {
        const { data, contentStart: start, contentEnd: end } = this.#scanner;
        const known = this.#nameStart[place];
        if (known !== undefined && this.#nameLength[place] === end - start && same(data, known, start, end - start)) return elementAt(this.#nameColumn, place);
        const name = this.#scanner.text();
        const column = name === undefined ? undefined : this.#columnOf.get(name);
        const c = column === undefined ? -1 : column;
        // Past the members a table has, a name is looked up each time.
        if (place < 4096) {
            this.#nameStart[place] = start;
            this.#nameLength[place] = end - start;
            this.#nameColumn[place] = c;
        }
        return c;
    }

    #append(rows: number): void {
        for (const reader of this.#readers) reader.append(rows);
        this.rows += rows;
    }

    #columns(): boolean {
        const scanner = this.#scanner;
        if (!this.#begun) {
            this.#begin(openBrace);
            if (scanner.next() === closeBrace) return this.#ended();
        } else if (this.#column >= 0) {
            if (!this.#values(this.#column)) return false;
            if (scanner.next() === closeBrace) return this.#ended();
            scanner.take(comma);
        }
        for (;;) {
            if (scanner.next() !== quote) scanner.malformed();
            scanner.string();
            const name = scanner.text();
            const column = name === undefined ? undefined : this.#columnOf.get(name);
            scanner.take(colon);
            if (column === undefined) {
                scanner.value(1);
            } else {
                this.#open(column);
                if (!this.#values(column)) return false;
            }
            if (scanner.next() === closeBrace) return this.#ended();
            scanner.take(comma);
        }
    }

    /** Begins the list of `column`'s values. */
    #open(c: number): void {
        const scanner = this.#scanner;
        const { column } = elementAt(this.#readers, c);
        if (elementAt(this.#lastRow, c) >= 0) throw new SnapshotError(`the member '${column.member}' is written twice.`, { column: column.name });
        if (scanner.next() !== openBracket) {
            scanner.value(1);
            throw new SnapshotError(`the member '${column.member}' is not a list of values.`, { column: column.name });
        }
        scanner.at++;
        this.#lastRow[c] = 0;
        this.#column = c;
        this.#columnRows = 0;
    }

    /** Reads a batch of `c`'s values; true once its list has ended. */
    #values(c: number): boolean {
        const scanner = this.#scanner;
        const reader = elementAt(this.#readers, c);
        let r = 0;
        if (this.#columnRows > 0 || scanner.next() !== closeBracket) {
            for (;;) {
                scanner.value(2);
                if (scanner.contentEnd - scanner.contentStart > maxRecordBytes) {
                    throw new SnapshotError(`the value is longer than ${maxRecordBytes >> 20} MiB.`, { row: this.#columnRows + r + 1, column: reader.column.name });
                }
                const refused = reader.read(scanner, r);
                if (refused !== undefined) throw new SnapshotError(`${refused}.`, { row: this.#columnRows + r + 1, column: reader.column.name });
                r++;
                if (scanner.next() === closeBracket) break;
                scanner.take(comma);
                if (r === batchSize) {
                    this.#appendTo(reader, r);
                    return false;
                }
            }
        }
        scanner.at++;
        this.#appendTo(reader, r);
        const counted = this.#counted;
        if (counted === undefined) {
            this.#counted = { name: reader.column.name, rows: this.#columnRows };
        } else if (counted.rows !== this.#columnRows) {
            throw new SnapshotError(`it holds ${values(this.#columnRows)} where column '${counted.name}' holds ${grouped(counted.rows)}.`, { column: reader.column.name });
        }
        this.#column = -1;
        return true;
    }

    #appendTo(reader: JsonColumnReader, rows: number): void {
        reader.append(rows);
        this.#columnRows += rows;
        this.rows = Math.max(this.rows, this.#columnRows);
    }

    #tooLong(r: number): SnapshotError {
        return this.#refusal(r, undefined, `the row is longer than ${maxRecordBytes >> 20} MiB`);
    }

    #refusal(r: number, column: string | undefined, reason: string): SnapshotError {
        const said = this.#plan.layout === 'lines' ? `${reason} (line ${grouped(this.#line)}).` : `${reason}.`;
        return new SnapshotError(said, column === undefined ? { row: this.rows + r + 1 } : { row: this.rows + r + 1, column });
    }
}

/** Whether a JSON value may begin with `byte`. */
function beginsAValue(byte: number): boolean {
    return byte === openBrace || byte === openBracket || byte === quote || byte === 0x2d || (byte >= 0x30 && byte <= 0x39)
        || byte === 0x6e || byte === 0x74 || byte === 0x66;
}

function values(count: number): string {
    return count === 1 ? '1 value' : `${grouped(count)} values`;
}

function same(data: Uint8Array, a: number, b: number, length: number): boolean {
    for (let i = 0; i < length; i++) {
        if (byteAt(data, a + i) !== byteAt(data, b + i)) return false;
    }
    return true;
}
