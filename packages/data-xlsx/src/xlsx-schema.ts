// How a worksheet is read into a Snapshot (ADR-1002), as ExGrid.Data.Xlsx's XlsxSchema declares it: which cells hold the
// records, and each column's header and kind. It is declared, never guessed, as a CSV's Schema is. A Schema that contradicts
// itself is the Consumer's mistake, not the file's, so `schemaPlan` refuses it with a `TypeError` before a byte is read, in
// SchemaPlan's words, which are a CSV's where the two say the same.

import type { SnapshotKind } from '@ex-grid/data';
import { grouped } from '../../shared/src/invariant';
import { maxColumns, maxRows, parseCell } from './cell-reference';

/**
 * One column of an {@link XlsxSchema}: which column of the cells read it is, the Snapshot column it becomes, and the kind every
 * one of its cells holds. An empty cell is a Blank in every kind, and so are an empty text and each declared blank text.
 *
 * Text takes text as written, a boolean as `TRUE` or `FALSE`, and a number only where its number format shows the number itself
 * (`General`, `0`, `@`): one in `000000` shows `004417`, which the number 4417 is not, and is refused. Decimal and Double take
 * numbers, Decimal to Excel's fifteen significant digits; Integer takes numbers with no fraction; none of the three takes a
 * date or a number held as text. Date takes a number a date format shows, to the millisecond, whichever of Excel's two date
 * systems the workbook counts in. Boolean takes booleans.
 */
export interface XlsxSchemaColumn {
    /** The Snapshot column's name, unique within the Schema; the header it matches unless `header` says another. */
    readonly name: string;
    /** The kind every value of the column is read as. */
    readonly kind: SnapshotKind;
    /** The header the column matches, exactly, when there is a header row and the column declares no `position`. A declared
     * column missing from the header fails the read by name; a column of the worksheet the Schema does not declare is skipped. */
    readonly header?: string;
    /** The column's place, counted from zero at the first column read: column A, or where the `range` or the `table` begins.
     * It is how a column is matched where there is no header row, where it defaults to the column's place in the Schema.
     * Where there is one, it is matched instead of the header. */
    readonly position?: number;
    /** The Snapshot column's caption; its name when left out. */
    readonly caption?: string;
    /** The texts that are a Blank in this column besides the empty cell and the empty text: `n/a`, or an Error Value as `#N/A`,
     * matched exactly. The Schema's `blankText` when left out; a declared list, the empty one included, replaces it. */
    readonly blankText?: readonly string[];
}

/**
 * How a worksheet is read into a Snapshot (ADR-1002): declared, never guessed. What it shares with a `CsvSchema` reads alike.
 * A cell says more than a field of a CSV does, and is held to it: a cell of another kind than its column's is refused rather
 * than turned into it, so the text `1,234` is no number and the number 2026 no date. A Formula gives the Value the file saved
 * for it.
 */
export interface XlsxSchema {
    /** The columns to read, in the order the Snapshot holds them. A column of the worksheet none matches is skipped. */
    readonly columns: readonly XlsxSchemaColumn[];
    /** The worksheet to read, by the name its tab shows; when left out, the only one the workbook shows. A workbook that shows
     * several is refused, naming them, because the first is not always the one that is meant. A hidden worksheet is read when
     * it is named. */
    readonly sheet?: string;
    /** The Excel Table to read, by its name, on whichever worksheet it stands. Its columns are matched by the names it gives
     * them, and its totals row is no record. It says which cells are read, so `sheet` and `range` are left out beside it. */
    readonly table?: string;
    /** The cells to read, header row included: `B3:F200`, or `B3` for that cell and everything right of it and below. When
     * left out, everything from column A and the first row that holds a value. */
    readonly range?: string;
    /** Whether the first row read is a header row naming the columns; true when left out. */
    readonly hasHeader?: boolean;
    /** The texts that are a Blank, besides the empty cell and the empty text, in every column that declares none of its own. An
     * Error Value that none of them names is refused. */
    readonly blankText?: readonly string[];
    /** The name of the Text or Integer column whose value tells each record from every other. A Blank key, and a key carried by
     * two records, fail the read. */
    readonly recordKey?: string;
}

/** The cells of a worksheet from one to another, both included, counted from zero. */
export interface CellSpan {
    readonly firstRow: number;
    readonly firstColumn: number;
    readonly lastRow: number;
    readonly lastColumn: number;
}

/** A column checked, with what it reads copied. */
export interface PlannedColumn {
    readonly name: string;
    readonly caption: string;
    readonly kind: SnapshotKind;
    /** The header it matches when it is matched by header. */
    readonly header: string;
    /** Its place, when it is matched by position. */
    readonly position: number | undefined;
    readonly blankText: ReadonlySet<string>;
}

/** A Schema checked before a byte is read. */
export interface SchemaPlan {
    readonly columns: readonly PlannedColumn[];
    readonly sheet: string | undefined;
    readonly table: string | undefined;
    /** The cells declared; `undefined` for all from the first row that holds a value. */
    readonly range: CellSpan | undefined;
    readonly hasHeader: boolean;
    readonly recordKey: string | undefined;
}

const kinds: readonly string[] = ['text', 'decimal', 'double', 'integer', 'date', 'boolean'];

function wrong(message: string): TypeError {
    return new TypeError(message);
}

/** So many columns, as a sentence says them. */
export function columnsText(count: number): string {
    return count === 1 ? '1 column' : `${grouped(count)} columns`;
}

/** A range as `B3:F200`, or, of one cell, everything right of it and below; `undefined` for text that is neither. */
function spanOf(text: string): CellSpan | undefined {
    const colon = text.indexOf(':');
    const first = parseCell(colon === -1 ? text : text.slice(0, colon));
    if (first === undefined) return undefined;
    if (colon === -1) return { firstRow: first.row, firstColumn: first.column, lastRow: maxRows - 1, lastColumn: maxColumns - 1 };
    const last = parseCell(text.slice(colon + 1));
    if (last === undefined || last.row < first.row || last.column < first.column) return undefined;
    return { firstRow: first.row, firstColumn: first.column, lastRow: last.row, lastColumn: last.column };
}

/** Whether a value an untyped caller passed is a list, without narrowing what the types already say it is. */
function isList(value: unknown): boolean {
    return Array.isArray(value);
}

/** Texts the Consumer declared, copied, so that a list changed while the file is read changes nothing. */
function texts(list: readonly string[] | undefined, what: string): ReadonlySet<string> | undefined {
    if (list === undefined) return undefined;
    if (!isList(list)) throw wrong(`${what} are not a list.`);
    const items: readonly unknown[] = list;
    const copy = new Set<string>();
    for (const each of items) {
        if (typeof each !== 'string') throw wrong(`${what} hold something other than text.`);
        copy.add(each);
    }
    return copy;
}

const noTexts: ReadonlySet<string> = new Set();

/** Checks `schema` and copies what it declares; a Schema that contradicts itself is refused with a `TypeError`. */
export function schemaPlan(schema: XlsxSchema): SchemaPlan {
    if (!isList(schema.columns) || schema.columns.length === 0) throw wrong('A Schema declares at least one column.');
    const declaredHeader: unknown = schema.hasHeader;
    if (declaredHeader !== undefined && typeof declaredHeader !== 'boolean') throw wrong(`The Schema's hasHeader is ${JSON.stringify(declaredHeader)}, where it is true or false.`);
    const hasHeader = schema.hasHeader === undefined ? true : schema.hasHeader;
    if (schema.table !== undefined) {
        if (schema.sheet !== undefined || schema.range !== undefined) {
            throw wrong(`The Schema reads the table '${schema.table}', which says which cells it is; leave its ${schema.sheet === undefined ? 'Range' : 'Sheet'} out.`);
        }
        if (!hasHeader) throw wrong(`The Schema reads the table '${schema.table}', which names its columns itself; leave HasHeader out.`);
    }
    const range = schema.range === undefined ? undefined : spanOf(schema.range);
    if (schema.range !== undefined && range === undefined) {
        throw wrong(`The Range '${schema.range}' is not one: write it as B3:F200, or B3 for everything right of that cell and below.`);
    }
    const declaredBlanks = texts(schema.blankText, "The Schema's blank texts");
    const schemaBlanks = declaredBlanks === undefined ? noTexts : declaredBlanks;

    const names = new Set<string>();
    const headers = new Map<string, string>();
    const positions = new Map<number, string>();
    const columns = schema.columns.map((column, i): PlannedColumn => {
        const { name } = column;
        if (typeof name !== 'string' || name === '') throw wrong(`The Schema's column ${i} has no name; every column has one.`);
        if (names.has(name)) throw wrong(`A column named '${name}' is declared twice; a column's name is unique within a Snapshot.`);
        names.add(name);
        if (!kinds.includes(column.kind)) throw wrong(`Column '${name}' is declared with the kind '${column.kind}', which a Snapshot does not hold.`);
        if (column.header === '') throw wrong(`Column '${name}' matches an empty header; declare its Position instead.`);
        if (column.position !== undefined && (!Number.isInteger(column.position) || column.position < 0)) {
            throw wrong(`Column '${name}' is declared at position ${column.position}; a position is counted from zero.`);
        }
        const header = column.header === undefined ? name : column.header;
        const position = column.position === undefined ? (hasHeader ? undefined : i) : column.position;
        if (position === undefined) {
            const other = headers.get(header);
            if (other !== undefined) throw wrong(`Columns '${other}' and '${name}' both match the header '${header}'.`);
            headers.set(header, name);
        } else {
            const other = positions.get(position);
            if (other !== undefined) throw wrong(`Columns '${other}' and '${name}' are both declared at position ${position}.`);
            positions.set(position, name);
            if (range !== undefined && schema.range !== undefined && position > range.lastColumn - range.firstColumn) {
                throw wrong(`Column '${name}' is declared at position ${position}, but the Range '${schema.range}' has ${columnsText(range.lastColumn - range.firstColumn + 1)}.`);
            }
        }
        const own = texts(column.blankText, `Column '${name}''s blank texts`);
        return Object.freeze({
            name,
            caption: column.caption === undefined ? name : column.caption,
            kind: column.kind,
            header,
            position,
            blankText: own === undefined ? schemaBlanks : own,
        });
    });

    if (schema.recordKey !== undefined) {
        const key = columns.find(column => column.name === schema.recordKey);
        if (key === undefined) throw wrong(`The Record Key names '${schema.recordKey}', which is not a declared column.`);
        if (key.kind !== 'text' && key.kind !== 'integer') {
            throw wrong(`Only a Text or an Integer column can be the Record Key; '${key.name}' is ${key.kind.charAt(0).toUpperCase()}${key.kind.slice(1)}.`);
        }
    }
    return Object.freeze({ columns: Object.freeze(columns), sheet: schema.sheet, table: schema.table, range, hasHeader, recordKey: schema.recordKey });
}
