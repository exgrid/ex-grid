// A Parquet file read into a Snapshot (ADR-1008), as ExGrid.Data's SnapshotParquet reads one: the footer first, which
// says the columns and where each one's pages lie, and then the pages of the columns asked for and of no other, a row
// group at a time. A read yields a Snapshot or refuses whole, naming the row and the column in the words the shared
// cases of tests/cases/data hold both languages to.

import { isList } from '../csv/schema';
import { maxUnpackedOf } from '../gzip';
import { elementAt } from '../must';
import { Pacer, type SnapshotReadOptions } from '../pacer';
import { sealSnapshot, type Snapshot, type SnapshotKind } from '../snapshot';
import { SnapshotError, grouped } from '../snapshot-error';
import { byteAt } from '../typed-reads';
import { ParquetColumnReader, sliceRows } from './columns';
import { malformed, readFooter, typeNameOf, type ParquetField, type ParquetFooter, type ParquetLeaf } from './metadata';
import { ColumnPages, UnpackedBudget, footerLength, type ParquetPage } from './pages';

/** How a Parquet file is read (ADR-1008): which of its columns, and how the read paces itself. */
export interface ParquetReadOptions extends SnapshotReadOptions {
    /** The columns to read, by name, in the order the Snapshot holds them; every column of the file, in its order, when
     * left out. Only their pages are read, so a few columns of a wide file cost what they hold. */
    readonly columns?: readonly string[];
    /** The Text or Integer column whose value tells each record apart; none when left out. */
    readonly recordKey?: string;
}

/** The most rows a Snapshot holds. */
const maxRows = 0x7fff_ffff;

/** What a file begins and ends with, and what one whose footer is encrypted does. */
const magic = 'PAR1';
const encryptedMagic = 'PARE';

const kindNames: Readonly<Record<SnapshotKind, string>> = {
    text: 'Text', decimal: 'Decimal', double: 'Double', integer: 'Integer', date: 'Date', boolean: 'Boolean',
};

/**
 * Reads a Parquet file into a Snapshot (ADR-1008), in slices sized by time that yield between them and report progress,
 * as ExGrid.Data's `SnapshotParquet.ReadAsync` reads one. The file says its own types, so nothing is declared: a text is
 * a Text, a `DECIMAL` a Decimal, exactly, a whole number an Integer, a date, a time and a timestamp a Date, a `FLOAT` or
 * a `DOUBLE` a Double, and a `BOOLEAN` a Boolean. Of a `Blob` (a `File` from an input) only the footer and the pages of
 * the columns read are taken into memory.
 *
 * Options that contradict themselves are refused with a `TypeError` before a byte is read. The file is refused whole
 * with a {@link SnapshotError}, naming the row and the column where a value is the problem: a column of a type a
 * Snapshot does not hold, such as a list, a value its kind cannot hold, a codec or an encoding this reader does not
 * know, a Record Key that is Blank or carried twice, a file that would take more than `maxUnpackedBytes`, and bytes
 * that are cut short, damaged, encrypted or not Parquet. A cancelled read rejects with the signal's reason.
 */
export async function readParquetSnapshot(file: Uint8Array | ArrayBuffer | Blob, options: ParquetReadOptions = {}): Promise<Snapshot> {
    const { columns: wanted, recordKey } = checkedOptions(options);
    const most = maxUnpackedOf(options.maxUnpackedBytes);
    const source = sourceOf(file);
    const pacer = new Pacer(options);
    pacer.cancelled();
    const footer = await footerOf(source);
    pacer.cancelled();
    const columns = chosen(footer, wanted, recordKey);
    const { rows } = footer;
    if (rows > maxRows) throw new SnapshotError(`The Parquet file holds ${grouped(rows)} rows, more than the ${grouped(maxRows)} a Snapshot holds.`);
    if (columns.length === 0 && rows > 0) {
        throw new SnapshotError(`The Parquet file holds ${grouped(rows)} rows and no column, and a Snapshot holds rows only in its columns.`);
    }
    // A run of one value takes a few bytes however many rows it is, so what the rows will take is asked first.
    if (rows * columns.length * 8 > most) {
        throw new SnapshotError(`The Parquet file holds ${grouped(rows)} rows in the ${columns.length} columns read, which take more than the ${grouped(most)} bytes the read allows.`);
    }
    const budget = new UnpackedBudget(most);
    const totalBytes = footer.groups.reduce((sum, group) => sum + columns.reduce((of, { leaf }) => of + elementAt(group.chunks, leaf.ordinal).length, 0), 0);
    let bytes = 0;
    let cells = 0;
    let groupStart = 0;
    const progress = (): { rows: number; totalRows: number; bytes: number; totalBytes: number } =>
        ({ rows: Math.floor(cells / columns.length), totalRows: rows, bytes, totalBytes });
    for (const group of footer.groups) {
        for (const { name, leaf, reader } of columns) {
            const chunk = elementAt(group.chunks, leaf.ordinal);
            if (chunk.encrypted) throw new SnapshotError('the Parquet file holds this column encrypted, and an encrypted column is not read.', { column: name });
            if (chunk.start + chunk.length > source.length) throw malformed('the pages of this column lie outside the file', name);
            const pages = new ColumnPages(await source.read(chunk.start, chunk.length), leaf, name, chunk, group.rows, budget);
            reader.adopt(undefined);
            let row = groupStart;
            const before = bytes;
            for (let page = await pages.next(); page !== undefined; page = await pages.next()) {
                if (page.values.kind === 'codes') reader.adopt(pages.dictionary);
                bytes = before + page.end;
                for (const read of slicesOf(page)) {
                    const refused = reader.take(page.values, read.value, read.held);
                    if (refused !== undefined) throw new SnapshotError(refused.reason, { row: row + rowOf(read.blanks, refused.at) + 1, column: name });
                    reader.append(read.rows, read.blanks, read.held);
                    row += read.rows;
                    cells += read.rows;
                    await pacer.checkpoint(progress());
                }
            }
            bytes = before + chunk.length;
        }
        groupStart += group.rows;
    }
    pacer.cancelled();
    const snapshot = sealSnapshot(columns.map(({ reader }) => reader.builder), rows, recordKey, 0n);
    pacer.report({ rows, totalRows: rows, bytes: totalBytes, totalBytes });
    return snapshot;
}

/** A run of a page's rows. */
interface PageSlice {
    readonly rows: number;
    readonly blanks: Uint8Array | undefined;
    /** Where among the page's values the run's begin, and how many there are. */
    readonly value: number;
    readonly held: number;
}

function* slicesOf(page: ParquetPage): Generator<PageSlice, void, undefined> {
    let value = 0;
    for (let start = 0; start < page.rows; start += sliceRows) {
        const rows = Math.min(sliceRows, page.rows - start);
        const blanks = page.blanks?.subarray(start, start + rows);
        let held = rows;
        if (blanks !== undefined) for (let i = 0; i < rows; i++) held -= byteAt(blanks, i);
        yield { rows, blanks: held === rows ? undefined : blanks, value, held };
        value += held;
    }
}

/** The row that has the value `at` of a run whose Blanks are `blanks`. */
function rowOf(blanks: Uint8Array | undefined, at: number): number {
    if (blanks === undefined) return at;
    let row = 0;
    for (let left = at; ; row++) {
        if (blanks[row] === 1) continue;
        if (left-- === 0) return row;
    }
}

function checkedOptions(options: ParquetReadOptions): { readonly columns: readonly string[] | undefined; readonly recordKey: string | undefined } {
    const { columns, recordKey } = options;
    if (recordKey !== undefined && typeof recordKey !== 'string') throw new TypeError('The Record Key is the name of a column.');
    if (columns === undefined) return { columns, recordKey };
    if (!isList(columns) || columns.some(name => typeof name !== 'string')) throw new TypeError('The columns to read are a list of their names.');
    if (columns.length === 0) throw new TypeError('The columns to read name no column; leave them out to read every one.');
    const twice = columns.find((name, i) => columns.indexOf(name) !== i);
    if (twice !== undefined) throw new TypeError(`The columns to read name '${twice}' twice.`);
    if (recordKey !== undefined && !columns.includes(recordKey)) throw new TypeError(`The Record Key '${recordKey}' is not one of the columns to read.`);
    return { columns: [...columns], recordKey };
}

// ---- The file and its footer ---------------------------------------------------------------------

/** A file read a part at a time. */
interface Source {
    readonly length: number;
    read(start: number, length: number): Uint8Array | Promise<Uint8Array>;
}

function sourceOf(file: Uint8Array | ArrayBuffer | Blob): Source {
    if (file instanceof Blob) {
        return { length: file.size, read: async (start, length) => new Uint8Array(await file.slice(start, start + length).arrayBuffer()) };
    }
    const bytes = file instanceof ArrayBuffer ? new Uint8Array(file) : file;
    if (!(bytes instanceof Uint8Array)) throw new TypeError('A Parquet file is read from a Uint8Array, an ArrayBuffer or a Blob.');
    return { length: bytes.length, read: (start, length) => bytes.subarray(start, start + length) };
}

/** The bytes read from the end at first, which hold most files' footers whole. */
const endingRead = 1 << 16;

async function footerOf(source: Source): Promise<ParquetFooter> {
    const beginning = textOf(await source.read(0, Math.min(4, source.length)));
    if (beginning === encryptedMagic) throw new SnapshotError('The Parquet file is encrypted, and an encrypted file is not read.');
    if (beginning !== magic) throw new SnapshotError('The bytes are not a Parquet file: they do not begin with PAR1.');
    const length = Math.min(endingRead, source.length);
    const ending = await source.read(source.length - length, length);
    if (source.length < 12 || textOf(ending.subarray(-4)) !== magic) throw new SnapshotError('The Parquet file is cut short: it does not end with PAR1.');
    const size = footerLength(ending);
    if (size > source.length - 12) throw malformed('its footer is longer than the file');
    const start = source.length - 8 - size;
    return readFooter(size + 8 <= length ? ending.subarray(length - 8 - size, length - 8) : await source.read(start, size));
}

function textOf(bytes: Uint8Array): string {
    return String.fromCharCode(...bytes);
}

interface ChosenColumn {
    readonly name: string;
    readonly leaf: ParquetLeaf;
    readonly reader: ParquetColumnReader;
}

/** The most columns a refusal lists. */
const listed = 20;

/** The columns to read, each with what reads it. */
function chosen({ fields }: ParquetFooter, wanted: readonly string[] | undefined, recordKey: string | undefined): readonly ChosenColumn[] {
    const missing = (name: string): SnapshotError => {
        const names = fields.slice(0, listed).map(field => `'${field.name}'`).join(', ');
        const more = fields.length > listed ? ` and ${grouped(fields.length - listed)} more` : '';
        return new SnapshotError(`The Parquet file has no column '${name}'; ${fields.length === 0 ? 'it has none' : `it has ${names}${more}`}.`);
    };
    const byName = new Map<string, ParquetField>();
    const twice = new Set<string>();
    for (const field of fields) {
        if (byName.has(field.name)) twice.add(field.name);
        byName.set(field.name, field);
    }
    const picked = wanted === undefined ? fields : wanted.map(name => {
        const field = byName.get(name);
        if (field === undefined) throw missing(name);
        return field;
    });
    const columns = picked.map((field, i): ChosenColumn => {
        const { name, column } = field;
        if (name === '') throw new SnapshotError(`The Parquet file's column ${i + 1} has no name; every column of a Snapshot is named.`);
        if (twice.has(name)) throw new SnapshotError('the Parquet file has two columns of this name, and a column\'s name is unique within a Snapshot.', { column: name });
        const reader = typeof column === 'string' ? undefined : ParquetColumnReader.for(name, column);
        if (reader === undefined || typeof column === 'string') {
            throw new SnapshotError(`the Parquet type ${typeNameOf(column)} is not one a Snapshot reads; name the columns to read to leave it out.`, { column: name });
        }
        return { name, leaf: column, reader };
    });
    if (recordKey === undefined) return columns;
    const key = columns.find(({ name }) => name === recordKey);
    if (key === undefined) throw missing(recordKey);
    const { kind } = key.reader.builder;
    if (kind !== 'text' && kind !== 'integer') {
        throw new SnapshotError(`a Record Key is a Text or an Integer column; this one is ${kindNames[kind]}.`, { column: recordKey });
    }
    return columns;
}
