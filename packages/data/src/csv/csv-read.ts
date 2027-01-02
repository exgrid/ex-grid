// A CSV read under a declared Schema into a Snapshot (ADR-0064, the second way in), as ExGrid.Data's CsvLoad
// reads one: the bytes cut into records under RFC 4180, the header matched to the declared columns, and each
// declared field read into its column, in batches of records that check in with the pacer between them. A
// load either yields a Snapshot or is refused whole, naming the record — its row among the data records,
// from one — the column, and the line of the file the record begins on, in ExGrid.Data's words, which the
// shared cases under tests/cases/data hold both languages to.
//
// The bytes are cut without decoding them: the separator, CR, LF and the quote are ASCII, and no byte of a
// multi-byte character is any of them but a pipe, in Shift-JIS, which the tokenizer tells apart. The fields are
// then read column by column (field-readers.ts), from their bytes where those are enough.

import { equalsIgnoreCase } from '../../../shared/src/text-casing';
import { elementAt } from '../must';
import { Pacer, type SnapshotReadOptions } from '../pacer';
import { SnapshotError, grouped } from '../snapshot-error';
import { builderOf, sealSnapshot, type AnyColumnBuilder, type Snapshot } from '../snapshot';
import { CsvBatch, fieldReader, shown, type FieldReader, type Refusal } from './field-readers';
import { csvPlan, type CsvEncoding, type CsvPlan, type CsvSchema, type PlannedColumn } from './schema';
import { textOf } from './text-bytes';
import { Decoding, Tokenizer, doubled, maxRecordBytes, type Cut } from './tokenizer';

/** The records cut, then read, at a time, as ExGrid.Data reads them. */
const batchSize = 1024;

/**
 * Reads a CSV under `schema` into a Snapshot (ADR-0064), in slices sized by time that yield between them and
 * report progress — the data records read, and the bytes read of the file's — as ExGrid.Data's
 * `CsvSchema.ReadAsync` reads one. The file is read whole first: a `Blob` (a `File` from an input) through
 * its `arrayBuffer()`; one packed with gzip is unpacked, to at most `maxUnpackedBytes`.
 *
 * A Schema that contradicts itself is refused with a `TypeError` before a byte is read. The file is refused
 * whole with a {@link SnapshotError} naming the row, the column and the line where the record begins: a value
 * its kind cannot read, a record with more or fewer fields than the header, a quote left open or out of
 * place, text not valid in the encoding, a declared column missing from the header, and a Record Key that is
 * Blank or carried twice; and so is a packed file that is damaged or unpacks to more than the options allow. A cancelled read rejects with the signal's reason.
 */
export async function readCsvSnapshot(schema: CsvSchema, file: Uint8Array | ArrayBuffer | Blob, options: SnapshotReadOptions = {}): Promise<Snapshot> {
    const plan = csvPlan(schema);
    const pacer = new Pacer(options);
    pacer.cancelled();
    const text = await textOf(file, plan.encoding, options.maxUnpackedBytes, pacer);
    pacer.cancelled();
    const read = new CsvRead(plan, text.bytes, text.encoding, text.start);
    const total = text.fileLength;
    // The bytes of the file, which are as far along as the text's when the text is not the file's own bytes.
    const bytesRead = (): number => (text.bytes.length === total ? read.consumed : Math.round(total * (read.consumed / text.bytes.length)));
    for (;;) {
        const done = read.parse();
        await pacer.checkpoint({ rows: read.rows, totalRows: undefined, bytes: bytesRead(), totalBytes: total });
        if (done) break;
    }
    read.finish();
    pacer.report({ rows: read.rows, totalRows: read.rows, bytes: total, totalBytes: total });
    return read.seal();
}

/** The characters .NET's `char.IsWhiteSpace` takes: JavaScript's `\s` but U+FEFF, and U+0085. */
const dotnetSpace = /^[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+|[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+$/g;

/** The text without the white space around it, as .NET's `string.Trim()` sets it aside. */
function dotnetTrim(text: string): string {
    return text.replace(dotnetSpace, '');
}

function fields(count: number): string {
    return count === 1 ? '1 field' : `${grouped(count)} fields`;
}

function times(count: number): string {
    return count === 2 ? 'twice' : `${count} times`;
}

/**
 * One read of a CSV: the header matched to the declared columns, then the records read into them a batch at
 * a time, as ExGrid.Data's CsvRead reads them. A batch's records are cut first, then read column by column,
 * and the refusal thrown is the first a record-by-record read meets: a value of a record before a malformed
 * one, a malformed one before the records after it, and of one record the first declared column's.
 */
class CsvRead {
    readonly #plan: CsvPlan;
    readonly #data: Uint8Array;
    readonly #decoding: Decoding;
    readonly #tokenizer: Tokenizer;
    readonly #builders: readonly AnyColumnBuilder[];
    readonly #readers: readonly FieldReader[];
    readonly #fieldOf: number[];
    readonly #lines: number[] = [];
    readonly #batch: CsvBatch;
    /** A quote as it is read, and as a quoted field writes it: twice. */
    readonly #quote: string;
    readonly #twice: string;
    #columnAt: Map<number, string> | undefined;
    #header: readonly string[] | undefined;
    #expectedFields = -1;
    #headerPending: boolean;
    #linesToSkip: number;
    /** The first empty line after the last record read, where a record has more than one field: refused once a record
     * follows it, and not a record when none does. */
    #emptyLine: number | undefined;
    /** Where the next record begins. */
    #pos: number;

    /** The data records read. */
    rows = 0;
    /** The line of the file the record at hand begins on, from one. */
    line = 1;

    constructor(plan: CsvPlan, data: Uint8Array, encoding: CsvEncoding, start: number) {
        this.#plan = plan;
        this.#data = data;
        this.#decoding = new Decoding(encoding);
        this.#tokenizer = new Tokenizer(data, plan.form, encoding);
        this.#batch = new CsvBatch(data, this.#decoding, plan.form.quote);
        this.#quote = plan.form.quote < 0 ? '' : String.fromCharCode(plan.form.quote);
        this.#twice = this.#quote + this.#quote;
        this.#builders = plan.columns.map(column => builderOf(column.kind, column.name, column.caption));
        this.#readers = plan.columns.map((column, c) => fieldReader(column, elementAt(this.#builders, c), this.#batch, batchSize, c === plan.keyOrdinal));
        this.#fieldOf = plan.columns.map(() => -1);
        this.#headerPending = plan.hasHeader;
        this.#linesToSkip = plan.skipLines;
        this.#pos = start;
    }

    /** The bytes of the file read so far, its byte-order mark among them. */
    get consumed(): number {
        return this.#pos;
    }

    /** Reads a batch of records; true once the file has ended. */
    parse(): boolean {
        const tokenizer = this.#tokenizer;
        for (; this.#linesToSkip > 0 && this.#pos < this.#data.length; this.#linesToSkip--) {
            this.#pos = tokenizer.lineAfter(this.#pos);
            this.line++;
        }
        if (this.#headerPending) {
            this.#skip();
            const cut = tokenizer.cut(this.#pos);
            if (cut === 'end') return true;
            if (cut === 'needMore') throw this.#tooLong();
            if (cut === 'malformed') throw this.#malformed();
            this.#matchHeader();
            this.line += 1 + tokenizer.breaks;
            this.#pos = tokenizer.next;
        }

        // The records first, each beside the line it begins on; a record that ends the batch short — one that
        // breaks RFC 4180, has as many fields as no other, or is too long — is refused once the records before
        // it are read, as it would be read after them.
        tokenizer.clear();
        const batchStart = this.#pos;
        let records = 0;
        let cut: Cut = 'record';
        while (records < batchSize) {
            this.#skip();
            cut = tokenizer.append(this.#pos);
            if (cut !== 'record') break;
            const count = tokenizer.fieldCount;
            if (this.#expectedFields < 0) this.#place(count);
            if (this.#expectedFields !== 1 && tokenizer.isEmptyLine) {
                if (this.#emptyLine === undefined) this.#emptyLine = this.line;
                this.line++;
                this.#pos = tokenizer.next;
                continue;
            }
            if (this.#emptyLine !== undefined || count !== this.#expectedFields) break;
            this.#lines[records++] = this.line;
            this.line += 1 + tokenizer.breaks;
            this.#pos = tokenizer.next;
        }
        if (records > 0) this.#readBatch(batchStart, records);
        if (this.#emptyLine !== undefined && cut !== 'end') throw this.#empty(this.#emptyLine);
        switch (cut) {
            case 'record':
                if (records < batchSize) throw this.#fieldCount(tokenizer.fieldCount);
                return false;
            case 'end': return true;
            case 'needMore': throw this.#tooLong();
            case 'malformed': throw this.#malformed();
            default: return unreachableCut(cut);
        }
    }

    /** Ends the read once the file has. */
    finish(): void {
        if (this.#headerPending) throw new SnapshotError(this.line === 1 ? 'The file is empty.' : 'The file holds no header: every line of it is skipped.');
    }

    /** Passes over the lines before the next record that the Schema skips. */
    #skip(): void {
        this.#pos = this.#tokenizer.skip(this.#pos);
        this.line += this.#tokenizer.skipped;
    }

    seal(): Snapshot {
        return sealSnapshot(this.#builders, this.rows, this.#plan.recordKey, 0n);
    }

    /** Reads the batch's records into the columns, or throws the first refusal a record-by-record read meets. */
    #readBatch(from: number, records: number): void {
        const batch = this.#batch;
        batch.take(this.#tokenizer, from, records, this.#expectedFields);
        // A column read after one that refused a record can only refuse an earlier one: in the same record, the
        // column declared first is refused.
        let rows = records;
        let first: (Refusal & { readonly column: string }) | undefined;
        for (const [c, reader] of this.#readers.entries()) {
            const refusal = reader.read(batch, elementAt(this.#fieldOf, c), rows);
            if (refusal === undefined) continue;
            first = { ...refusal, column: reader.name };
            rows = refusal.record;
        }
        if (first !== undefined) throw this.#refuseField(first);
        this.rows += records;
    }

    /** The refusal of a field of the batch at hand. */
    #refuseField({ record, column, reason }: Refusal & { readonly column: string }): SnapshotError {
        return new SnapshotError(`${reason} (line ${grouped(elementAt(this.#lines, record))}).`, { row: this.rows + record + 1, column });
    }

    /** A refusal of the record at hand — the one after the last read — in `column`, or in none. */
    #refuse(column: string | undefined, reason: string): SnapshotError {
        const text = `${reason} (line ${grouped(this.line)}).`;
        return new SnapshotError(text, column === undefined ? { row: this.rows + 1 } : { row: this.rows + 1, column });
    }

    #tooLong(): SnapshotError {
        const reason = `is longer than ${maxRecordBytes >> 20} MiB, which no spreadsheet writes; a quote may be left open`;
        return this.#headerPending
            ? new SnapshotError(`The header ${reason} (line ${grouped(this.line)}).`)
            : this.#refuse(undefined, `the record ${reason}`);
    }

    /** A header field's content: what lies between its quotes, with a doubled quote made single, or
     * `undefined` when it is not valid in the encoding. */
    #headerField(field: number): string | undefined {
        const tokenizer = this.#tokenizer;
        const start = tokenizer.start(field);
        const text = this.#decoding.strict(this.#data.subarray(start, start + tokenizer.length(field)));
        return text !== undefined && (tokenizer.flags(field) & doubled) !== 0 ? text.replaceAll(this.#twice, this.#quote) : text;
    }

    /** Matches the declared columns to the header row: by position where one is declared, and by the exact
     * header otherwise. */
    #matchHeader(): void {
        const count = this.#tokenizer.fieldCount;
        const header: string[] = [];
        const first = new Map<string, number>();
        const repeats = new Map<string, number>();
        for (let f = 0; f < count; f++) {
            const text = this.#headerField(f);
            if (text === undefined) throw new SnapshotError(`The header is not valid ${this.#decoding.name} (line ${grouped(this.line)}).`);
            header.push(text);
            if (first.has(text)) {
                const before = repeats.get(text);
                repeats.set(text, (before === undefined ? 1 : before) + 1);
            } else {
                first.set(text, f);
            }
        }
        this.#header = header;

        const missing: PlannedColumn[] = [];
        this.#plan.columns.forEach((column, c) => {
            if (column.position !== undefined) {
                if (column.position >= count) {
                    throw new SnapshotError(`it is declared at position ${column.position}, but the header has ${fields(count)}.`, { column: column.name });
                }
                this.#fieldOf[c] = column.position;
                return;
            }
            const field = first.get(column.header);
            if (field === undefined) {
                missing.push(column);
                return;
            }
            const repeated = repeats.get(column.header);
            if (repeated !== undefined) {
                throw new SnapshotError(`the header holds '${column.header}' ${times(repeated)}, so which field it is cannot be told; declare its Position.`, { column: column.name });
            }
            this.#fieldOf[c] = field;
        });
        if (missing.length > 0) throw this.#missing(missing, header);
        this.#expectedFields = count;
        this.#indexed();
        this.#headerPending = false;
    }

    /** Places the declared columns in a file without a header row, by their positions, once its first record
     * says how many fields a record has. */
    #place(count: number): void {
        this.#plan.columns.forEach((column, c) => {
            const at = column.position === undefined ? c : column.position;
            if (at >= count) throw new SnapshotError(`it is declared at position ${at}, but the first record has ${fields(count)}.`, { column: column.name });
            this.#fieldOf[c] = at;
        });
        this.#expectedFields = count;
        this.#indexed();
    }

    #indexed(): void {
        const columnAt = new Map<number, string>();
        this.#plan.columns.forEach((column, c) => {
            const field = elementAt(this.#fieldOf, c);
            if (!columnAt.has(field)) columnAt.set(field, column.name);
        });
        this.#columnAt = columnAt;
    }

    #missing(missing: readonly PlannedColumn[], header: readonly string[]): SnapshotError {
        const column = elementAt(missing, 0);
        const wanted = column.header;
        let reason = wanted === column.name ? 'it is missing from the header' : `its header, '${wanted}', is missing from the header row`;
        const others = missing.slice(1).map(other => `'${other.name}'`);
        if (others.length === 1) reason += `, and so is ${elementAt(others, 0)}`;
        else if (others.length > 1) reason += `, and so are ${others.slice(0, -1).join(', ')} and ${elementAt(others, others.length - 1)}`;
        const near = header.find(each => equalsIgnoreCase(dotnetTrim(each), dotnetTrim(wanted)));
        if (near !== undefined) reason += `; the header has '${near}'`;
        return new SnapshotError(`${reason}.`, { column: column.name });
    }

    #fieldCount(count: number): SnapshotError {
        return this.#refuse(undefined, `the record has ${fields(count)} where ${this.#counted()} has ${grouped(this.#expectedFields)}`);
    }

    /** The refusal of an empty line that a record follows. */
    #empty(line: number): SnapshotError {
        this.line = line;
        return this.#refuse(undefined, `the line is empty, where ${this.#counted()} has ${fields(this.#expectedFields)}`);
    }

    /** What says how many fields a record has. */
    #counted(): string {
        return this.#header === undefined ? 'the first record' : 'the header';
    }

    #malformed(): SnapshotError {
        const tokenizer = this.#tokenizer;
        const field = tokenizer.faultField;
        let reason: string;
        switch (tokenizer.fault) {
            case 'unclosed': reason = 'a quoted field is not closed before the file ends'; break;
            case 'quoteInside': reason = 'a quote stands inside a field that does not begin with one'; break;
            case 'afterQuote': {
                const after = shown(this.#decoding.lenient(this.#data.subarray(tokenizer.faultAt, tokenizer.faultAt + 1)));
                reason = `a quoted field's closing quote is followed by ${after} rather than a separator or a line end`;
                break;
            }
            default: return unreachableFault(tokenizer.fault);
        }
        if (this.#headerPending) return new SnapshotError(`The header's field ${field + 1}: ${reason} (line ${grouped(this.line)}).`);
        let column: string | undefined;
        if (this.#columnAt !== undefined) {
            column = this.#columnAt.get(field);
            if (column === undefined && this.#header !== undefined && field < this.#header.length) column = elementAt(this.#header, field);
        }
        return column === undefined ? this.#refuse(undefined, `in field ${field + 1} of the record, ${reason}`) : this.#refuse(column, reason);
    }
}

function unreachableCut(cut: never): never {
    throw new Error(`Internal: ${String(cut)} is not what a cut comes to.`);
}

function unreachableFault(fault: never): never {
    throw new Error(`Internal: ${String(fault)} is not how a record breaks RFC 4180.`);
}
