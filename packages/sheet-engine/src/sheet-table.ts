// The Workbook's Sheet Tables (C#'s SheetTable.cs; CONTEXT.md, ADR-0833): what one holds, how it follows its Sheet, and the
// cells a structured reference reads of it.
import { CellAddress } from './cell-address';
import { CellRange } from './cell-range';
import { equalsIgnoreCase, ignoreCaseKey } from './dotnet';
import { whyNotADefinedName } from './formulas/defined-name';
import { ErrorNode, ReferenceNode, type Node } from './formulas/nodes';
import { Reference } from './formulas/reference';
import type { StructuralEdit } from './formulas/structural-edit';
import type { StructuredReference } from './formulas/structured-reference';
import type { Sheet } from './sheet';

/** The look an `.xlsx` file gives a table, which ExSheet keeps and does not draw (ADR-0833). */
export interface SheetTableStyle {
    /** The style's name, such as `TableStyleMedium2`; `undefined` for None. */
    readonly name: string | undefined;
    /** Whether the first column is set apart. */
    readonly firstColumn: boolean;
    /** Whether the last column is set apart. */
    readonly lastColumn: boolean;
    /** Whether the rows are banded. */
    readonly rowStripes: boolean;
    /** Whether the columns are banded. */
    readonly columnStripes: boolean;
}

/** A Sheet Table, on the Sheet that holds it (CONTEXT.md, ADR-0833). */
export interface SheetTable {
    /** The name Formulas read it by, in the case it is defined in. */
    readonly name: string;
    /** Every cell of it, its header row and its totals row included. */
    readonly range: CellRange;
    /** Its columns' names, in order: with a header row, the text of its cells. */
    readonly columns: readonly string[];
    /** Whether its first row is its header. */
    readonly hasHeaders: boolean;
    /** Whether its last row is its totals row. */
    readonly hasTotals: boolean;
    /** The look a file gives it; `undefined` where none is recorded. */
    readonly style?: SheetTableStyle | undefined;
}

/** A Sheet Table as the Workbook holds it. Never changed in place. @internal */
export interface HeldTable extends SheetTable {
    /** What tells it from another whatever it is named, through every change of it. */
    readonly id: symbol;
    readonly sheet: Sheet;
}

/** Why `name` is not a name a Sheet Table can have, or `undefined` when it is one: what a Defined Name can be, but `?`. */
export function whyNotASheetTableName(name: string): string | undefined {
    if (name.includes('?')) return `'${name}' cannot be a table's name: it holds a ?.`;
    return whyNotADefinedName(name)?.replaceAll('Defined Name', 'table\'s name').replace(/^A table's name/u, 'A table\'s name');
}

/**
 * Why a table cannot be `range` with those rows and columns, or `undefined` when it can: whole rows or columns, no row of
 * data, or a column that is unnamed, or named as another without regard to case.
 */
export function whyNotATable(range: CellRange, columns: readonly string[], hasHeaders: boolean, hasTotals: boolean): string | undefined {
    if (range.isWholeColumns || range.isWholeRows) return `A table is a rectangle of cells, and ${range.toString()} is whole rows or columns.`;
    if (range.rowCount < 1 + Number(hasHeaders) + Number(hasTotals)) return `A table has a row of data beside its header and its totals, and ${range.toString()} has none.`;
    if (columns.length !== range.columnCount) return `A table over ${range.toString()} has ${String(range.columnCount)} columns, not ${String(columns.length)}.`;
    const seen = new Set<string>();
    for (const column of columns) {
        if (column.length === 0) return 'A table\'s column has a name.';
        if (seen.has(ignoreCaseKey(column))) return `A table cannot have two columns named '${column}'.`;
        seen.add(ignoreCaseKey(column));
    }
    return undefined;
}

/** The first and the last row of the table's data. @internal */
export function dataRows(table: Pick<SheetTable, 'range' | 'hasHeaders' | 'hasTotals'>): readonly [number, number] {
    return [table.range.first.row + Number(table.hasHeaders), table.range.last.row - Number(table.hasTotals)];
}

/** Whether two ranges share a cell. @internal */
export function overlaps(a: CellRange, b: CellRange): boolean {
    return a.first.row <= b.last.row && b.first.row <= a.last.row && a.first.column <= b.last.column && b.first.column <= a.last.column;
}

/**
 * The columns' names as the header's texts leave them, as Excel names them: a text kept, one another column has without
 * regard to case with the first number from 2 that tells it apart, and a blank `Column` with the first number free. A
 * column whose text is the one it has keeps it before any that changes. @internal
 */
export function namedByHeader(texts: readonly (string | undefined)[], held: readonly string[]): string[] {
    const taken = new Set<string>();
    const kept = texts.map((text, i) => {
        const keeps = text !== undefined && text !== '' && text === held[i] && !taken.has(ignoreCaseKey(text));
        if (keeps) taken.add(ignoreCaseKey(text));
        return keeps;
    });
    const free = (stem: string, from: number): string => {
        for (let n = from; ; n++) {
            const name = `${stem}${String(n)}`;
            if (!taken.has(ignoreCaseKey(name))) return name;
        }
    };
    return texts.map((text, i) => {
        if (text !== undefined && kept[i] === true) return text;
        const name = text === undefined || text === '' ? free('Column', 1) : taken.has(ignoreCaseKey(text)) ? free(text, 2) : text;
        taken.add(ignoreCaseKey(name));
        return name;
    });
}

/** Why `edit` cannot be done to the table's Sheet: it would leave the table without its header or a row of data. @internal */
export function whyNotRestructured(table: HeldTable, edit: StructuralEdit): string | undefined {
    if (edit.isInsert || edit.axis !== 'rows') return undefined;
    const end = edit.start + edit.count - 1;
    const { first, last } = table.range;
    if (edit.start <= first.row && end >= last.row) return undefined;
    if (table.hasHeaders && edit.start <= first.row && end >= first.row) return `The table '${table.name}' keeps its header row: delete the whole table, or make it a range first.`;
    const [from, to] = dataRows(table);
    return edit.start <= from && end >= to ? `The table '${table.name}' keeps a row of data: delete the whole table, or make it a range first.` : undefined;
}

/** The table as rows or columns inserted or deleted on its Sheet leave it, an inserted column unnamed; `undefined` where it is deleted whole. @internal */
export function restructured(table: HeldTable, edit: StructuralEdit): HeldTable | undefined {
    const { first, last } = table.range;
    const moved = edit.map(absoluteReference(table.range, undefined), { isLocal: () => true });
    if (moved === undefined) return undefined;
    const range = new CellRange(new CellAddress(moved.row1, moved.column1), new CellAddress(moved.row2, moved.column2));
    if (edit.axis === 'rows') {
        const totalsGone = !edit.isInsert && table.hasTotals && edit.move(last) === undefined;
        return range.equals(table.range) && !totalsGone ? table : { ...table, range, hasTotals: table.hasTotals && !totalsGone };
    }
    let columns: readonly string[] = table.columns;
    if (edit.isInsert) {
        if (edit.start > first.column && edit.start <= last.column) {
            const at = edit.start - first.column;
            columns = [...columns.slice(0, at), ...Array.from({ length: edit.count }, () => ''), ...columns.slice(at)];
        }
    } else {
        columns = columns.filter((_, i) => edit.move(new CellAddress(first.row, first.column + i)) !== undefined);
    }
    return range.equals(table.range) && columns.length === table.columns.length ? table : { ...table, range, columns: columns.slice(0, range.columnCount) };
}

/** Where a table's column named `name` stands among its columns, without regard to case; -1 for none. @internal */
export function columnIndexOf(table: Pick<SheetTable, 'columns'>, name: string): number {
    return table.columns.findIndex(c => equalsIgnoreCase(c, name));
}

/**
 * The cells `reference` reads of `table` for a Formula on `sheet` in `row` (0-based): an absolute range, or the Error Value
 * it reads, as an Excel Table answers it. `refused` where Excel's answer is not known: the row of a Formula on another Sheet.
 * @internal
 */
export function cellsOf(table: HeldTable, reference: StructuredReference, sheet: Sheet | undefined, row: number | undefined): CellRange | '#REF!' | '#VALUE!' | 'refused' {
    const { range } = table;
    let left = range.first.column;
    let right = range.last.column;
    if (reference.column !== undefined) {
        const a = columnIndexOf(table, reference.column);
        const b = reference.lastColumn === undefined ? a : columnIndexOf(table, reference.lastColumn);
        if (a < 0 || b < 0) return '#REF!';
        left = range.first.column + Math.min(a, b);
        right = range.first.column + Math.max(a, b);
    }
    const [from, to] = dataRows(table);
    const rows = (top: number, bottom: number): CellRange => new CellRange(new CellAddress(top, left), new CellAddress(bottom, right));
    switch (reference.rows) {
        case undefined:
        case 'data': return rows(from, to);
        case 'all': return rows(range.first.row, range.last.row);
        case 'headers': return table.hasHeaders ? rows(range.first.row, range.first.row) : '#REF!';
        case 'totals': return table.hasTotals ? rows(range.last.row, range.last.row) : '#REF!';
        case 'headersAndData': return table.hasHeaders ? rows(range.first.row, to) : '#REF!';
        case 'dataAndTotals': return table.hasTotals ? rows(from, range.last.row) : '#REF!';
        case 'thisRow':
            if (sheet !== table.sheet || row === undefined) return 'refused';
            return row < from || row > to ? '#VALUE!' : rows(row, row);
        default: throw new Error(`Internal: ${String(reference.rows)} is no kind of rows.`);
    }
}

/** What the engine computes in the place of `reference`: the cells it reads, as a Reference that names its Sheet. @internal */
export function nodeOf(table: HeldTable, reference: StructuredReference, sheet: Sheet | undefined, row: number | undefined): Node {
    const cells = cellsOf(table, reference, sheet, row);
    if (cells === 'refused') return ErrorNode.refusal;
    if (!(cells instanceof CellRange)) return new ErrorNode(cells);
    return new ReferenceNode(absoluteReference(cells, table.sheet.name));
}

/** A range as an absolute Reference on the Sheet named `sheetName`. @internal */
export function absoluteReference({ first, last }: CellRange, sheetName: string | undefined): Reference {
    return first.equals(last)
        ? Reference.cell(sheetName, first.row, first.column, true, true)
        : Reference.rectangle(sheetName, first.row, first.column, last.row, last.column, true, true, true, true);
}

/** The table with its rows below it that `rows` counts, or the columns to its right that `named` names, taken into it. @internal */
export function grown(table: HeldTable, rows: number, named: readonly string[]): HeldTable {
    const { first, last } = table.range;
    return { ...table, range: new CellRange(first, new CellAddress(last.row + rows, last.column + named.length)), columns: [...table.columns, ...named] };
}

/** What a table is to whoever reads it from its Sheet. @internal */
export function withoutHolder({ name, range, columns, hasHeaders, hasTotals, style }: HeldTable): SheetTable {
    return { name, range, columns, hasHeaders, hasTotals, ...(style === undefined ? {} : { style }) };
}
