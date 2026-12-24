// A structured reference read apart and written back (C#'s StructuredReference.cs; ADR-0049, ADR-0833): a table's name, the
// rows it takes (`#All`, `#Headers`, `@` and the rest) and its columns.
import { equalsIgnoreCase } from '../dotnet';

/** The rows a structured reference takes, as its item specifiers say; `undefined` where it has none, which takes the data. */
export type TableRows = 'all' | 'data' | 'headers' | 'totals' | 'headersAndData' | 'dataAndTotals' | 'thisRow';

/** What each `TableRows` but `thisRow` is written as inside the brackets. */
const specifiers: Readonly<Record<Exclude<TableRows, 'thisRow'>, readonly string[]>> = {
    all: ['#All'],
    data: ['#Data'],
    headers: ['#Headers'],
    totals: ['#Totals'],
    headersAndData: ['#Headers', '#Data'],
    dataAndTotals: ['#Data', '#Totals'],
};

/** The characters that put a column's name in brackets of its own after `@`, as Excel lists them. */
const bracketed = /[\s,:.[\]#'"{}$^&*+=\-<>/@()%!|~`;?\\]/u;

/** `Sales[Revenue]`, `Sales[[#Totals],[Revenue]:[Cost]]`, `Sales[@Revenue]`, `Sales[]`: one structured reference. Immutable. */
export class StructuredReference {
    /** The table's name as written; empty for one that names none and reads the table its Formula stands in (`[@Revenue]`). */
    readonly table: string;
    readonly rows: TableRows | undefined;
    /** The first of its columns, its `'` escapes read; `undefined` for every column. */
    readonly column: string | undefined;
    /** The last of a range of columns; `undefined` for one column. */
    readonly lastColumn: string | undefined;

    constructor(table: string, rows: TableRows | undefined, column: string | undefined, lastColumn: string | undefined) {
        this.table = table;
        this.rows = rows;
        this.column = column;
        this.lastColumn = lastColumn;
    }

    /** Its one column, where it is `Table[Column]`, the only form a Linked Table reads (ADR-0049); `undefined` for any other. */
    get columnAlone(): string | undefined {
        return this.table.length > 0 && this.rows === undefined && this.lastColumn === undefined ? this.column : undefined;
    }

    /** The same rows and columns of `table`, the columns spelled as `spell` spells them. */
    of(table: string, spell: (column: string) => string = c => c): StructuredReference {
        return new StructuredReference(table, this.rows, this.column === undefined ? undefined : spell(this.column), this.lastColumn === undefined ? undefined : spell(this.lastColumn));
    }

    /**
     * As a Formula writes it. Excel writes `Positions[[Market Value]]` back as `Positions[Market Value]` and
     * `Positions[[Rate'#]]` as `Positions[Rate'#]` (observed, verification/2026-09-27-windows-excel).
     */
    write(): string {
        return `${this.table}[${this.#inside()}]`;
    }

    /** As `write`, with the row a Formula stands in spelled out as an `.xlsx` file holds it: `Sales[[#This Row],[Revenue]]` for `Sales[@Revenue]`. */
    writeInFull(): string {
        if (this.rows !== 'thisRow') return this.write();
        return this.column === undefined ? `${this.table}[#This Row]` : `${this.table}[[#This Row],${this.#columns(this.column)}]`;
    }

    #columns(column: string): string {
        return this.lastColumn === undefined ? `[${escapeColumn(column)}]` : `[${escapeColumn(column)}]:[${escapeColumn(this.lastColumn)}]`;
    }

    #inside(): string {
        const { rows, column, lastColumn } = this;
        const columns = column === undefined ? '' : this.#columns(column);
        if (rows === 'thisRow') return `@${column !== undefined && lastColumn === undefined && !bracketed.test(column) ? column : columns}`;
        if (rows === undefined) return column !== undefined && lastColumn === undefined ? escapeColumn(column) : columns;
        const items = specifiers[rows];
        if (columns === '' && items.length === 1) return items.join('');
        return [...items.map(item => `[${item}]`), ...(columns === '' ? [] : [columns])].join(',');
    }
}

/** A column's name with `'` before each of `[ ] # ' @`. An `@` is escaped too, as Excel's own form escapes it: unescaped, it begins the row the Formula stands in. */
export function escapeColumn(column: string): string {
    return column.replaceAll(/[[\]#'@]/gu, "'$&");
}

/** A structured reference's brackets read, or where and why they cannot be. */
export type ReadStructured =
    | { readonly reference: StructuredReference; readonly after: number; readonly refusal?: undefined }
    | { readonly reference?: undefined; readonly after?: undefined; readonly refusal: { readonly position: number; readonly reason: string } };

const unclosed = 'the structured reference has no closing bracket.';
const unread = 'this is not a structured reference ExSheet reads.';

/** Thrown and caught inside `readStructured` alone. */
class Refused extends Error {
    readonly position: number;

    constructor(position: number, reason: string) {
        super(reason);
        this.position = position;
    }
}

/** Reads the brackets that open at `open`, after `table` (empty for none), with `'` escaping the next character. */
export function readStructured(formula: string, open: number, table: string): ReadStructured {
    let i = open + 1;
    const at = (): string => {
        if (i >= formula.length) throw new Refused(open, unclosed);
        return formula.charAt(i);
    };
    const skipSpace = (): void => {
        while (at() === ' ' || at() === '\n' || at() === '\r') i++;
    };
    const close = (): void => {
        if (at() !== ']') throw new Refused(i, unread);
        i++;
    };
    /** A column's name up to the `]` that closes it, which is left to read. */
    const name = (): string => {
        let column = '';
        for (;;) {
            const c = at();
            if (c === "'" && i + 1 < formula.length) {
                column += formula.charAt(i + 1);
                i += 2;
                continue;
            }
            if (c === ']') break;
            if (c === '[' || c === '#' || c === '@') throw new Refused(i, unread);
            column += c;
            i++;
        }
        if (column.length === 0) throw new Refused(open, 'the structured reference names no column.');
        return column;
    };
    const specifier = (): string => {
        const start = i;
        while (at() !== ']') i++;
        return formula.slice(start, i).trimEnd();
    };
    /** `[Column]` or `[Column]:[Column]`, at its `[`. */
    const columns = (): { column: string; lastColumn: string | undefined } => {
        i++;
        const column = name();
        close();
        if (at() !== ':') return { column, lastColumn: undefined };
        i++;
        if (at() !== '[') throw new Refused(i, unread);
        i++;
        const lastColumn = name();
        close();
        return { column, lastColumn: equalsIgnoreCase(column, lastColumn) ? undefined : lastColumn };
    };
    const read = (): StructuredReference => {
        const inside = i;
        skipSpace();
        const c = at();
        if (c === ']') {
            if (table.length === 0) throw new Refused(open, 'the structured reference names no column.');
            i++;
            return new StructuredReference(table, undefined, undefined, undefined);
        }
        if (c === '@') {
            i++;
            skipSpace();
            if (at() === ']') {
                i++;
                return new StructuredReference(table, 'thisRow', undefined, undefined);
            }
            const picked = at() === '[' ? columns() : { column: name(), lastColumn: undefined };
            skipSpace();
            close();
            return new StructuredReference(table, 'thisRow', picked.column, picked.lastColumn);
        }
        if (c === '#') {
            const start = i;
            const rows = rowsOf([specifier()]);
            if (rows === undefined) throw new Refused(start, unread);
            i++;
            return new StructuredReference(table, rows, undefined, undefined);
        }
        if (c !== '[') {
            i = inside;
            const column = name();
            i++;
            return new StructuredReference(table, undefined, column, undefined);
        }
        const items: string[] = [];
        for (;;) {
            const start = i;
            if (at() !== '[') {
                // `[[#This Row],Revenue]`: a column without brackets of its own, as files other programs write hold it.
                const column = name();
                close();
                return new StructuredReference(table, rowsOf(items), column, undefined);
            }
            i++;
            if (at() === '#') {
                items.push(specifier());
                i++;
                if (rowsOf(items) === undefined) throw new Refused(start, unread);
                skipSpace();
                if (at() === ',') {
                    i++;
                    skipSpace();
                    continue;
                }
                close();
                return new StructuredReference(table, rowsOf(items), undefined, undefined);
            }
            i = start;
            const picked = columns();
            skipSpace();
            close();
            return new StructuredReference(table, items.length === 0 ? undefined : rowsOf(items), picked.column, picked.lastColumn);
        }
    };
    try {
        return { reference: read(), after: i };
    } catch (e) { // oxlint-disable-line ex-grid/no-catch -- the refusals this function throws are its answer; anything else is rethrown
        if (e instanceof Refused) return { refusal: { position: e.position, reason: e.message } };
        throw e;
    }
}

/** The rows a list of specifiers names together, in either order and case; `undefined` for one Excel does not take. */
function rowsOf(items: readonly string[]): TableRows | undefined {
    if (items.length === 1 && items.every(item => equalsIgnoreCase(item, '#This Row'))) return 'thisRow';
    const names = Object.keys(specifiers) as Exclude<TableRows, 'thisRow'>[]; // oxlint-disable-line typescript/no-unsafe-type-assertion -- the keys of the table above
    return names.find(rows => {
        const wanted = specifiers[rows];
        return wanted.length === items.length && wanted.every(w => items.some(item => equalsIgnoreCase(item, w)));
    });
}
