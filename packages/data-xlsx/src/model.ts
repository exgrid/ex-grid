// The model of a workbook as its file writes it (ADR-0330 §9), as ExGrid.Data.Xlsx's records hold it: a number is
// its text, a Formula its stored text, a style its index. Nothing is interpreted.

import { formatCell, parseCell } from './cell-reference';
import { equalsIgnoreCase } from '../../shared/src/text-casing';

/** What a cell's value is, as its `t` attribute writes it (ECMA-376 `ST_CellType`). */
export type XlsxCellType =
    /** A number (`t="n"`, or no `t`): the value is its decimal text, invariant. A cell with no value is a number with none. */
    | 'number'
    /** Text held in the shared strings (`t="s"`): the value is its index, and the cell's `text` the text. */
    | 'sharedString'
    /** Text written in the cell itself (`t="inlineStr"`): the cell's `text` is the text. */
    | 'inlineString'
    /** A Formula's text result (`t="str"`): the value is the text. */
    | 'formulaString'
    /** A boolean (`t="b"`): the value is `0` or `1`. */
    | 'boolean'
    /** An Error Value (`t="e"`): the value is its text, as `#DIV/0!`. */
    | 'error'
    /** A date in ISO 8601 (`t="d"`), which Excel itself never writes. */
    | 'date';

/** How a Formula is written (ECMA-376 `ST_CellFormulaType`). */
export type XlsxFormulaKind =
    /** A Formula of the cell's own. */
    | 'normal'
    /** A shared formula: the master carries the text, the range it covers and its index; every other cell of the group
     * carries only the index, and its Formula is the master's moved to it. */
    | 'shared'
    /** An array formula over its range: a dynamic array that spills when it says so, and a legacy multi-cell array formula
     * otherwise. */
    | 'array'
    /** A What-If data table. */
    | 'dataTable';

/** A cell's Formula as the file writes it: its text, without the leading `=`, and how it is shared. */
export interface XlsxFormula {
    /** The Formula's text as stored, Excel's `_xlfn.` and `_xlws.` prefixes included; empty for a cell that takes a shared
     * formula from its master. */
    readonly text: string;
    /** How it is written. */
    readonly kind: XlsxFormulaKind;
    /** The range a shared formula's master or an array formula covers, as `A1:A10`; otherwise null. */
    readonly reference: string | null;
    /** A shared formula's group (`si`); otherwise null. */
    readonly sharedIndex: number | null;
    /** Whether an array formula is a dynamic array that spills (Excel 365), as the workbook's cell metadata marks one. */
    readonly isDynamicArray: boolean;
}

/** A Formula to write: its text, and how it is shared where it is not a cell's own. */
export interface XlsxFormulaInput {
    /** The Formula's text, without the leading `=`, Excel's prefixes included; empty for a cell that takes a shared formula. */
    readonly text: string;
    /** How it is written; `normal` when left out. */
    readonly kind?: XlsxFormulaKind;
    /** The range a shared formula's master or an array formula covers; an array formula left without one covers its cell. */
    readonly reference?: string | null;
    /** A shared formula's group. */
    readonly sharedIndex?: number | null;
    /** Whether an array formula is a dynamic array that spills. */
    readonly isDynamicArray?: boolean;
}

/**
 * One cell as a worksheet writes it (ADR-0330 §9): its place, its type, its value as written, its Formula and its
 * style. Nothing is interpreted: a number is its text, a Formula its stored text, a style its index into the styles'
 * cell formats.
 */
export interface XlsxCell {
    /** The cell's row, from zero (row 1 is 0). */
    readonly row: number;
    /** The cell's column, from zero (column A is 0). */
    readonly column: number;
    /** What the value is. */
    readonly type: XlsxCellType;
    /** The value as written (`<v>`), or null for a cell with none: a cell that carries only a style, or an inline string. */
    readonly value: string | null;
    /** The text of a shared or inline string; otherwise null. */
    readonly text: string | null;
    /** The Formula, or null. */
    readonly formula: XlsxFormula | null;
    /** The index into the styles' cell formats (`s`); 0 when the cell names none. */
    readonly styleIndex: number;
    /** Whether the text came in runs of their own formatting, which are not carried; the text is. */
    readonly isRichText: boolean;
}

/** A cell to write. A shared string is written from its `text`, whatever its `value` says. */
export interface XlsxCellInput {
    /** The cell's row, from zero. */
    readonly row: number;
    /** The cell's column, from zero. */
    readonly column: number;
    /** What the value is. */
    readonly type: XlsxCellType;
    /** The value as written; none when left out. */
    readonly value?: string | null;
    /** The text of a shared or inline string. */
    readonly text?: string | null;
    /** The Formula. */
    readonly formula?: XlsxFormulaInput | null;
    /** The index into the styles' cell formats; 0 when left out. */
    readonly styleIndex?: number;
}

/** The cell's place as `B7`. */
export function referenceOf(cell: { readonly row: number; readonly column: number }): string {
    return formatCell(cell.row, cell.column);
}

/** A column range's width, as `<col>` writes it. */
export interface XlsxColumn {
    /** The first column of the range, from zero. */
    readonly first: number;
    /** The last column of the range, from zero. */
    readonly last: number;
    /** The width in Excel's own unit (characters of the default font's widest digit, with padding), or null when the range
     * sets none. */
    readonly width: number | null;
    /** Whether the columns are hidden. */
    readonly hidden: boolean;
    /** The style the columns' empty cells take, or 0. */
    readonly styleIndex: number;
    /** Whether the width is marked as fitted to what the columns hold (`bestFit`): where a typed entry widened the column,
     * or where it was fitted on purpose; the file does not say which. */
    readonly bestFit: boolean;
    /** Whether the width is one set for the columns (`customWidth`), rather than the default width written only so that a
     * range that records a style has a width. */
    readonly customWidth: boolean;
    /** How many of the sheet's groups hold the columns (`outlineLevel`), 0 to 7. */
    readonly outlineLevel: number;
    /** Whether the group beside the columns is collapsed (`collapsed`): the mark is on the column that summarises the group. */
    readonly collapsed: boolean;
}

/** A column range to write; a key left out is the record's default. */
export interface XlsxColumnInput {
    /** The first column of the range, from zero. */
    readonly first: number;
    /** The last column of the range, from zero. */
    readonly last: number;
    /** The width in Excel's own unit; none when left out. */
    readonly width?: number | null;
    /** Whether the columns are hidden; false when left out. */
    readonly hidden?: boolean;
    /** The style the columns' empty cells take; 0 when left out. */
    readonly styleIndex?: number;
    /** Whether the width is marked as fitted; false when left out. */
    readonly bestFit?: boolean;
    /** Whether the width is one set for the columns; true when left out. */
    readonly customWidth?: boolean;
    /** How many of the sheet's groups hold the columns, 0 to 7; 0 when left out. */
    readonly outlineLevel?: number;
    /** Whether the group beside the columns is collapsed; false when left out. */
    readonly collapsed?: boolean;
}

/** A row that records a cell format of its own (`<row s="…" customFormat="1">`): the format its cells take where the row
 * holds no cell, in place of their columns'. */
export interface XlsxRow {
    /** The row, from zero (row 1 is 0). */
    readonly row: number;
    /** The index into the styles' cell formats its empty cells take; 0 is the default format, which still stands in place
     * of the columns'. */
    readonly styleIndex: number;
}

/** Whether a sheet is shown. */
export type XlsxSheetVisibility =
    /** Shown. */
    | 'visible'
    /** Hidden, and listed in Excel's Unhide. */
    | 'hidden'
    /** Hidden, and not listed in Excel's Unhide. */
    | 'veryHidden';

/**
 * The rows and columns a sheet's view freezes (`<pane state="frozen">`): the first `rows` rows stay at the top and the
 * first `columns` columns at the left while the rest scrolls. One of them is at least 1.
 */
export interface XlsxFrozenPanes {
    /** The rows frozen at the top, from the first: 0 for none. */
    readonly rows: number;
    /** The columns frozen at the left, from the first: 0 for none. */
    readonly columns: number;
}

/** A run of rows grouped alike (`<row outlineLevel="…" collapsed="…">`), from `first` to `last`, both from zero and both inside it. */
export interface XlsxOutlineRun {
    /** The run's first row, from zero (row 1 is 0). */
    readonly first: number;
    /** The run's last row, from zero. */
    readonly last: number;
    /** How many of the sheet's groups hold the rows, 0 to 7; 0 for rows in no group that mark one collapsed. */
    readonly level: number;
    /** Whether the group beside the rows is collapsed: the mark is on the row that summarises the group. */
    readonly collapsed: boolean;
}

/** The outline of a sheet to write: the groups of its rows, and on which side of a group its summary stands. The groups of
 * its columns are its column ranges' (`XlsxColumnInput.outlineLevel`). */
export interface XlsxOutline {
    /** The rows grouped, or that mark a group collapsed, as runs in order that do not overlap; none when left out. */
    readonly rows?: readonly XlsxOutlineRun[];
    /** Whether the row that summarises a group stands above it (`summaryBelow="0"`); below it, as Excel's default, when left out. */
    readonly summaryAbove?: boolean;
    /** Whether the column that summarises a group stands left of it (`summaryRight="0"`); right of it when left out. */
    readonly summaryLeft?: boolean;
}

/** A run of rows, from `first` to `last`, both from zero and both inside it: the rows a sheet hides. */
export interface XlsxRowRun {
    /** The run's first row, from zero (row 1 is 0). */
    readonly first: number;
    /** The run's last row, from zero, not before `first`. */
    readonly last: number;
}

/** A run of rows of one height set by hand, in points, from `first` to `last`, both from zero and both inside it. */
export interface XlsxRowHeightRun extends XlsxRowRun {
    /** The height, in points (`ht`, beside `customHeight`). */
    readonly height: number;
}

/** A Custom AutoFilter's comparison (ECMA-376 Part 1, §18.18.31, ST_FilterOperator); `equal` when the file names none. */
export type XlsxFilterOperator = 'equal' | 'notEqual' | 'greaterThan' | 'greaterThanOrEqual' | 'lessThan' | 'lessThanOrEqual';

/** One condition of a Custom AutoFilter (CT_CustomFilter): what it compares by, and the value, `*` and `?` its wildcards. */
export interface XlsxCustomFilter {
    /** The comparison. */
    readonly operator: XlsxFilterOperator;
    /** The value compared with, as the file holds it: a number in the file's invariant form, or text. */
    readonly value: string;
}

/**
 * The filter on one column of an AutoFilter (CT_FilterColumn): the values a row's cell may show (`<filters>`), or one or two
 * conditions (`<customFilters>`). `column` counts from the AutoFilter's first column, 0 for it (`colId`).
 */
export type XlsxFilterColumn =
    | {
        readonly kind: 'values';
        readonly column: number;
        /** The texts a kept row's cell shows, as Excel lists them. */
        readonly values: readonly string[];
        /** Whether a row whose cell is blank is kept. */
        readonly blanks: boolean;
    }
    | {
        readonly kind: 'custom';
        readonly column: number;
        /** One condition or two. */
        readonly conditions: readonly XlsxCustomFilter[];
        /** Whether a kept row meets both conditions, where it otherwise meets either. */
        readonly and: boolean;
    };

/**
 * A worksheet's AutoFilter (ECMA-376 Part 1, §18.3.1.2), as a sheet writer's `autoFilter` writes it: a range whose first row
 * is its header, and the filters on its columns, each at most once.
 */
export interface XlsxAutoFilter {
    /** The header's row, from zero. */
    readonly headerRow: number;
    /** The first column, from zero. */
    readonly firstColumn: number;
    /** The last row, from zero, below the header's. */
    readonly lastRow: number;
    /** The last column, from zero, not before the first. */
    readonly lastColumn: number;
    /** The filters, by column; none where the AutoFilter only shows its buttons. */
    readonly columns: readonly XlsxFilterColumn[];
}

/**
 * A worksheet's AutoFilter as read (`XlsxSheetReader.autoFilter`): its range as the file writes it, the AutoFilter where
 * that range is a header row and a row below it, and the names of what else the file holds, which the model has no place
 * for, each once in the file's order: a filter by `top10`, `colorFilter`, `dynamicFilter` or `iconFilter`; `dateGroupItem`
 * (dates listed by year, month or day); `customFilters` of an operator the file layer does not know, or of more than two
 * conditions; `hiddenButton` (a column whose button is hidden); `filterColumn` (a column outside the range, or named
 * twice); `sortState`, and any other element. A column filtered by one of those holds no filter in `filter`.
 */
export interface XlsxAutoFilterRead {
    /** The `ref` the file writes; null where it writes none. */
    readonly reference: string | null;
    /** The AutoFilter, or null where `reference` is not a header row and a row below it. */
    readonly filter: XlsxAutoFilter | null;
    /** What the file holds that `filter` does not, by element name. */
    readonly notRead: readonly string[];
}

/** The cells an AutoFilter covers, its header's included, as `A1:C7`. */
export function autoFilterReference(filter: XlsxAutoFilter): string {
    return `${formatCell(filter.headerRow, filter.firstColumn)}:${formatCell(filter.lastRow, filter.lastColumn)}`;
}

/**
 * A Merged Cell of a worksheet (ECMA-376 Part 1, §18.3.1.54, CT_MergeCell): the range shown as one cell, its corners from
 * zero and all inside it. The cell at its first row and column is the one Excel shows; what the others hold is hidden.
 */
export interface XlsxMergedCell {
    /** The first row, from zero. */
    readonly firstRow: number;
    /** The first column, from zero. */
    readonly firstColumn: number;
    /** The last row, from zero, not before the first. */
    readonly lastRow: number;
    /** The last column, from zero, not before the first. */
    readonly lastColumn: number;
}

/** The cells a Merged Cell covers, its first included, as `A1:C1`. */
export function mergedCellReference(cell: XlsxMergedCell): string {
    return `${formatCell(cell.firstRow, cell.firstColumn)}:${formatCell(cell.lastRow, cell.lastColumn)}`;
}

/** What kind of sheet a workbook lists. */
export type XlsxSheetKind =
    /** A worksheet of cells. */
    | 'worksheet'
    /** A chart sheet, or any other sheet that holds no cells. */
    | 'other';

/** A worksheet as the workbook part lists it. */
export interface XlsxSheetInfo {
    /** Its name, as its tab shows it. */
    readonly name: string;
    /** Its `sheetId`. */
    readonly sheetId: number;
    /** Whether it is shown. */
    readonly visibility: XlsxSheetVisibility;
    /** The package part that holds it, as `xl/worksheets/sheet1.xml`, or null for a sheet that is not a worksheet. */
    readonly part: string | null;
    /** What kind of sheet it is. */
    readonly kind: XlsxSheetKind;
}

/** A defined name, as the workbook part writes it. */
export interface XlsxDefinedName {
    /** The name, as `Rate`, or a built-in one such as `_xlnm.Print_Area`. */
    readonly name: string;
    /** What it refers to, as a Formula's text. */
    readonly text: string;
    /** The index of the sheet it is local to, or null for a name of the whole workbook. */
    readonly localSheet: number | null;
    /** Whether it is hidden. */
    readonly hidden: boolean;
}

/**
 * A PivotTable of a worksheet (ECMA-376 Part 1, §18.10), as a sheet writer's `addPivotTable` writes it: the two parts it is
 * made of, each the text of its root element, which the caller makes. The file layer gives them their parts, their
 * relationships and their place in the workbook; it does not read what they say (ADR-0889).
 */
export interface XlsxPivotTable {
    /** The table's definition: a `pivotTableDefinition` element, whose `cacheId` is the workbook's count of PivotTables with
     * this one, 1 for the first. */
    readonly definition: string;
    /** The definition of its cache: a `pivotCacheDefinition` element, with no records part (`saveData` 0). */
    readonly cache: string;
}

/**
 * An Excel Table on a worksheet (ECMA-376 Part 1, §18.5), as a sheet writer's `addTable` writes it: a header row holding
 * each column's name, its rows of data below, an AutoFilter over them and Excel's default table style.
 */
export interface XlsxTable {
    /** The name a Formula reads it by (`Positions[PV]`), as Excel names a Table (`isValidTableName`), and no other table's or
     * defined name's in the workbook, in any case. */
    readonly name: string;
    /** The header's row, from zero. */
    readonly headerRow: number;
    /** The first column, from zero. */
    readonly firstColumn: number;
    /** The columns' names, in order: at least one, none empty, no two the same in any case. */
    readonly columns: readonly string[];
    /** The rows of data below the header: at least one, as Excel holds a table of none as one empty row. */
    readonly dataRows: number;
    /** Whether the header's cells carry an AutoFilter's buttons, as a table Excel makes does; true when left out. A table
     * with no header row has none. */
    readonly autoFilter?: boolean;
    /** Whether the table has a header row; true when left out. Without one, `headerRow` is its first row of data. */
    readonly hasHeaders?: boolean;
    /** The totals row below its rows of data: what each column's cell there holds, null for none. No totals row when left out. */
    readonly totals?: readonly (XlsxTableTotal | null)[];
    /** The Formula each column is calculated by, which Excel gives a row added to the table; null, or left out, for none. */
    readonly calculated?: readonly (XlsxTableFormula | null)[];
    /** The filters on its columns, by column from the table's first; none when left out. */
    readonly filterColumns?: readonly XlsxFilterColumn[];
    /** Its style; Excel's default (`TableStyleMedium2`, its rows banded) when left out, and none when null. */
    readonly style?: XlsxTableStyle | null;
}

/** What a cell of a table's totals row holds, as the table says it beside the cell: a text, one of the functions Excel lists
 * for a column, or any other Formula. */
export type XlsxTableTotal =
    | { readonly kind: 'label'; readonly text: string }
    | { readonly kind: 'function'; readonly function: XlsxTotalFunction }
    | { readonly kind: 'formula'; readonly text: string };

/** A function Excel lists for a table's totals row, each a `SUBTOTAL` over the column's data. */
export type XlsxTotalFunction = 'sum' | 'min' | 'max' | 'average' | 'count' | 'countNums' | 'stdDev' | 'var';

/** The Formula of a table's calculated column, as the file stores it. */
export interface XlsxTableFormula {
    /** Its stored text, without its `=`. */
    readonly text: string;
    /** Whether it is computed as an array formula. */
    readonly isArray: boolean;
}

/** The look a table names (ECMA-376 Part 1, §18.5.1.5). */
export interface XlsxTableStyle {
    /** The style's name, such as `TableStyleMedium2`; null for None. */
    readonly name: string | null;
    /** Whether the first column is set apart. */
    readonly firstColumn: boolean;
    /** Whether the last column is set apart. */
    readonly lastColumn: boolean;
    /** Whether the rows are banded. */
    readonly rowStripes: boolean;
    /** Whether the columns are banded. */
    readonly columnStripes: boolean;
}

/** An Excel Table as read (`XlsxReader.readTables`): its place, its columns and its look, as its part writes them. */
export interface XlsxTableRead {
    /** The name Formulas read it by (`displayName`). */
    readonly name: string;
    /** Its first row, from zero: the header's where it has one. */
    readonly firstRow: number;
    /** Its first column, from zero. */
    readonly firstColumn: number;
    /** Its last row, from zero: the totals row where it has one. */
    readonly lastRow: number;
    /** Its last column, from zero. */
    readonly lastColumn: number;
    /** Its columns' names, in order. */
    readonly columns: readonly string[];
    /** Whether it has a header row. */
    readonly hasHeaders: boolean;
    /** Whether it has a totals row. */
    readonly hasTotals: boolean;
    /** Its look, or null where its part names none. */
    readonly style: XlsxTableStyle | null;
    /** Its AutoFilter, or null where it has none. */
    readonly autoFilter: XlsxAutoFilterRead | null;
}

/**
 * Whether `name` is a name Excel gives a Table: a letter, `_` or `\`, then letters, digits, `_` and `.`; at most 255
 * characters; not a cell's address (`A1`, `A01`), not an R1C1 one, `R` or `C`, and not `TRUE` or `FALSE`. Whether another
 * table or a defined name has it is the workbook's to say.
 */
export function isValidTableName(name: string): boolean {
    // .NET's \p{L} reads UTF-16 units, and no half of a surrogate pair is a letter.
    return name.length > 0 && name.length <= 255 && !/[\uD800-\uDFFF]/.test(name) && /^[\p{L}_\\][\p{L}\p{Nd}_.]*$/u.test(name)
        && parseCell(name) === undefined && !/^[Rr][0-9]*[Cc][0-9]*$|^[RrCc]$/.test(name)
        && !equalsIgnoreCase(name, 'TRUE') && !equalsIgnoreCase(name, 'FALSE');
}

/** The cells the table covers, its header's and its totals row's included, as `A1:C4`. */
export function tableReference(table: XlsxTable): string {
    return `${formatCell(table.headerRow, table.firstColumn)}:${formatCell(tableLastRow(table), table.firstColumn + table.columns.length - 1)}`;
}

/** The table's last row, its totals row's where it has one. @internal */
export function tableLastRow(table: XlsxTable): number {
    return tableLastDataRow(table) + (table.totals === undefined ? 0 : 1);
}

/** The table's last row of data. @internal */
export function tableLastDataRow(table: XlsxTable): number {
    return table.headerRow + table.dataRows - (table.hasHeaders === false ? 1 : 0);
}

/**
 * An element of a worksheet that the reader does not read, kept as far as a reader of the file needs to judge what it
 * holds: its name, its attributes, its text, and its children to `elementMaxDepth` levels, the first `elementMaxChildren`
 * of each. It is never the whole element, and is not written back.
 */
export interface XlsxElement {
    /** The element's local name, as `pageMargins`; an extension's without its prefix, as `conditionalFormattings`. */
    readonly name: string;
    /** Its attributes by local name (`r:id` is `id`), namespace declarations left out, in the file's order. */
    readonly attributes: ReadonlyMap<string, string>;
    /** Its child elements, the first `elementMaxChildren`, to `elementMaxDepth` levels below the worksheet's element. */
    readonly children: readonly XlsxElement[];
    /** Its own text, its first `elementMaxText` characters; null when it holds none. */
    readonly text: string | null;
    /** Whether it held children that `children` leaves out, past the limits. */
    readonly childrenCut: boolean;
}

/** The levels of children an `XlsxElement` keeps below a worksheet's element. */
export const elementMaxDepth = 3;

/** The children an `XlsxElement` keeps of each element, in the file's order. */
export const elementMaxChildren = 16;

/** The characters of an element's own text that an `XlsxElement` keeps. */
export const elementMaxText = 1024;
