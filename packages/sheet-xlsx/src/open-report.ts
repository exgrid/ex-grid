import type { UnreadReason, WorkbookDocument } from '@ex-grid/sheet-engine';

// What reading an .xlsx returns beside the Workbook Document (CONTEXT.md, ADR-0330 §5), as ExSheet.Xlsx's OpenReport says
// it: what the file held that ExSheet did not carry, and the cells whose Formulas name a function ExSheet does not support,
// each with its Sheet and place. The package shows nothing; the application decides how to tell the user.

/** What kind of thing an `OpenReport` says was not carried (ADR-0330 §4). */
export type NotCarriedKind =
    /** A worksheet hidden in a way ExSheet's is not; hidden worksheets themselves are carried (ADR-0735). `detail` says
     * which: `veryHidden` (hidden so that Excel's Unhide does not offer it: it opens hidden, and Unhide offers it) or
     * `allHidden` (every worksheet hidden: a Workbook shows one, so the active one, or the first, opens shown). */
    | 'hiddenSheet'
    /** A sheet that is not a worksheet — a chart sheet, a dialog or macro sheet — which holds no cells. */
    | 'chartSheet'
    /** A defined name that is not carried (ADR-0832); `detail` is its name, and `sheet` the sheet it is local to, or `null`
     * for a name of the whole workbook. */
    | 'definedName'
    /** A row's height outside what Excel gives one, more than 0 and at most 409.5 points: the row opens as tall as a row can be,
     * or fitted to its text. Row heights themselves are carried (ADR-0873). `detail` is the first of them, as `5:5`. */
    | 'rowHeights'
    /** Every row hidden: a Sheet shows at least one, so they open shown. Hidden rows themselves are carried (ADR-0731). */
    | 'hiddenRows'
    /** Every column hidden: a Sheet shows at least one, so they open shown. Hidden columns themselves are carried (ADR-0731). */
    | 'hiddenColumns'
    /** Panes not carried as they were: split and not frozen (`split`), or frozen from below row 1 or right of column A
     * (`scrolled`). Frozen panes themselves are carried (ADR-0730). */
    | 'frozenPanes'
    /** Merged cells ExSheet does not open merged; the rest are carried (ADR-0877). `detail` says why: the range of the first that holds
     * values under the one shown, as `A2:A4` (each opens in its own cell), `shared` (two share a cell: none opens merged) or
     * `unread` (one is named by no range of the Sheet's cells). */
    | 'mergedCells'
    /** What of the Sheet's conditional formatting is not carried; its rules themselves are (ADR-0770). `detail` says which:
     * `dataBar`, `iconSet`, `stdDev` (a rule about standard deviations from the average), `formula` (a rule whose Formula
     * ExSheet cannot read, or that names what it does not have), `rule` (any other rule it has no place for), or `look` (a
     * part of a rule's look, as a pattern fill: the rule is carried without it). */
    | 'conditionalFormatting'
    /** What of the Sheet's data validation is not carried; its rules themselves are (ADR-0773). `detail` says which: `formula` (a rule
     * whose Formula ExSheet cannot read, or that names what it does not have), `rule` (any other rule it has no place for),
     * `message` (a title or a text longer than Excel allows: the rule is carried without it), or `imeMode` (the input method
     * a rule turns on or off, which no browser lets a page set: the rule is carried without it). */
    | 'dataValidation'
    /** What of the Sheet's Notes and Comments is not carried; they themselves are (ADR-0776). `detail` says which: `look` (a Note's
     * text with a colour, a slant or the like, which opens plain), `shown` (a Note kept open over the Sheet, which opens shown
     * when rested on), `mention` (whom an `@` names; the name stays in the text), `author` (a Comment whose writer the file
     * does not name, who opens as "Author"), or `unread` (one that could not be read, which is left out). */
    | 'notesAndComments'
    /** Hyperlinks: the cells' text is carried. */
    | 'hyperlinks'
    /** Pictures, charts, shapes and controls drawn over the Sheet. */
    | 'picturesAndCharts'
    /** What of the Sheet's protection ExSheet's has no place for (ADR-0650); the protection itself and Locked are carried.
     * `detail` says which: `password`, `allowances` (settings other than Excel's defaults) or `ranges` (ranges users may edit). */
    | 'protection'
    /** Print settings beyond Excel's defaults: margins, a page set-up of its own, headers and footers with text, page breaks,
     * printed gridlines or headings, a fit to pages, a print area or print titles. */
    | 'printSettings'
    /** What of an AutoFilter, or of a sort, is not carried; the AutoFilter itself is (ADR-0733). `detail` says which:
     * `sortState` (the state of a sort), `hiddenButton` (a column's button hidden), `range` (an AutoFilter over no rows
     * below its header, which opens as none), or the name of another element it holds. */
    | 'autoFilter'
    /** A criterion of an AutoFilter's column that ExSheet has no place for: the column opens with no criterion (ADR-0733).
     * `detail` names it as the file does: `top10`, `colorFilter`, `dynamicFilter`, `iconFilter`, `dateGroupItem` (dates
     * listed by year, month or day), `customFilters` (conditions of another kind) or `filterColumn` (a column outside the
     * range, or named twice). */
    | 'autoFilterCriterion'
    /** An Excel Table left out, with why: its cells are carried. `detail` names it (ADR-0833). */
    | 'excelTable'
    /** A tab colour that names no colour the file holds (`auto`, or a theme slot or palette index it does not have): the tab
     * opens with none. A tab colour itself is carried (ADR-0735). */
    | 'sheetProperties'
    /** Rich-text runs inside cells: the text is carried, the runs' own formatting is not. */
    | 'richText'
    /** A PivotTable: the cells it shows are carried as constants, the PivotTable is not. */
    | 'pivotTables'
    /** Links to other workbooks; a Formula that reads one is an Unread Cell (ADR-0835). */
    | 'externalLinks'
    /** Connections to outside data, and the queries that read through them. */
    | 'dataConnections'
    /** Slicers and timelines. */
    | 'slicers'
    /** View settings that change how the Sheet looks: hidden gridlines, headings, zeros or outline symbols, Formulas shown, right to left, a
     * zoom, a page layout. */
    | 'view'
    /** Anything else a worksheet holds; `detail` names its element, as `customSheetViews`. */
    | 'other'
    /** Colours that name the workbook's theme: each is carried as the RGB value the file's theme gives it, and the link to the
     * theme is not, so another theme does not recolour them (ADR-0330 §8). Said once, of the whole workbook. */
    | 'themeColours'
    /** A size outside 1 to 409 points, which opens at the nearest of the two, or a typeface's name that is blank or longer than 31
     * characters, which opens in the Workbook's Normal Font. Typefaces and sizes themselves are carried (ADR-0875). */
    | 'fontNamesAndSizes'
    /** Text justified or distributed over its row's height: the cells open wrapped, at the bottom. Top, centre and bottom are
     * carried (ADR-0873). */
    | 'verticalAlignment'
    /** Rotated or shrunk text, or an indent past the most Excel gives. Wrapping and indents are carried (ADR-0873). */
    | 'textLayout'
    /** A horizontal alignment a Sheet does not have — fill, justify, distributed: the cells open
     * aligned as General. */
    | 'horizontalAlignment'
    /** A double or accounting underline: the cells open with a single underline. */
    | 'underline'
    /** A pattern or gradient fill, or a solid one of no colour: the cells open with no Fill. */
    | 'patternFills'
    /** Diagonal borders: the cells keep their four sides. */
    | 'diagonalBorders'
    /** A default column width of the Sheet's own: its columns without a width of their own open at the default width. */
    | 'defaultColumnWidth'
    /** Formulas hidden while the Sheet is protected: the cells open showing them (ADR-0650). */
    | 'hiddenFormulas'
    /** The look of a Sheet's Excel Tables (header colours, banded rows): the Tables open as Sheet Tables, drawn as their cells are
     * formatted (ADR-0833). */
    | 'tableStyles'
    /** A Number Format the engine does not read: its cells open in General, marked, and saving writes the format back (ADR-0835).
     * `detail` is its code as the file spells it, or `Number Format N`, naming the id of a built-in whose code the file does not
     * spell out. */
    | 'numberFormat'
    /** The workbook's macros (ADR-1005): the file opens without them, and saving writes none. The buttons that ran them are
     * `picturesAndCharts`, and a Formula that calls a function written in VBA is among `OpenReport.unsupportedFunctions`. */
    | 'macros';

/** One thing the file held that was not carried (ADR-0330 §4). */
export interface NotCarried {
    /** What it is. */
    readonly kind: NotCarriedKind;
    /** The Sheet it was on, or `null` for what the workbook as a whole held. */
    readonly sheet: string | null;
    /** What names it more closely, where something does: a defined name, the first cell of rich text or of a format not
     * carried (a cell as `B7`, columns as `B:C`, rows as `5:5`, merged cells as `A2:A4`), an element's name, which part of a protection; otherwise `null`. */
    readonly detail: string | null;
    /** One sentence an application can show as it stands. */
    readonly description: string;
}

/** A cell whose Formula names a function ExSheet does not support (ADR-0330 §4, §5): the Formula is carried, and shows
 * `#NAME?`. */
export interface UnsupportedFunctionCell {
    /** The Sheet's name. */
    readonly sheet: string;
    /** The cell, as `B7`. */
    readonly cell: string;
    /** The functions it names that are not supported, in the Formula's order. */
    readonly functions: readonly string[];
}

/** An Unread Cell (ADR-0835): a cell whose Formula ExSheet does not compute, which opens marked, showing the Value the file saved. */
export interface UnreadCellRead {
    /** The Sheet's name. */
    readonly sheet: string;
    /** The cell, as `B7`: the first of those an array formula or a What-If data table fills. */
    readonly cell: string;
    /** Why ExSheet does not compute it. */
    readonly reason: UnreadReason;
    /** The Formula as the file spells it, with its `=`. */
    readonly formula: string;
    /** One sentence an application can show as it stands. */
    readonly description: string;
}

/** What reading an .xlsx returns beside the Workbook Document (ADR-0330 §5). */
export class OpenReport {
    /**
     * What the file held that changes how a Sheet looks, or what else the file held, and that ExSheet did not carry
     * (ADR-0330 §4's "Not carried"), in the workbook's order: what the workbook holds first, then each Sheet's in turn. Saving
     * the Workbook again will not keep any of it.
     */
    readonly notCarried: readonly NotCarried[];

    /**
     * The cells whose Formula names a function outside ExSheet's declared set (`DeclaredFunction`), in Sheet order and then
     * row by row: each is carried, and shows `#NAME?` (ADR-0047, ADR-0330 §4).
     */
    readonly unsupportedFunctions: readonly UnsupportedFunctionCell[];

    /** The Unread Cells, in Sheet order and then row by row (ADR-0835). */
    readonly unreadCells: readonly UnreadCellRead[];

    /** @internal */
    constructor(notCarried: readonly NotCarried[], unsupportedFunctions: readonly UnsupportedFunctionCell[], unreadCells: readonly UnreadCellRead[]) {
        this.notCarried = Object.freeze(notCarried.map(n => Object.freeze({ ...n })));
        this.unsupportedFunctions = Object.freeze(unsupportedFunctions.map(u => Object.freeze({ ...u, functions: Object.freeze([...u.functions]) })));
        this.unreadCells = Object.freeze(unreadCells.map(u => Object.freeze({ ...u })));
        Object.freeze(this);
    }

    /** Whether the file was carried whole: nothing left behind, every function it names supported, and no cell unread. */
    get isEmpty(): boolean {
        return this.notCarried.length === 0 && this.unsupportedFunctions.length === 0 && this.unreadCells.length === 0;
    }
}

/** A Workbook Document read from an .xlsx, and its Open Report (ADR-0330 §5). */
export interface XlsxOpenResult {
    /** The Workbook Document: every worksheet a Sheet, in the file's order, the one shown shown. */
    readonly document: WorkbookDocument;
    /** What was not carried, and the cells naming functions ExSheet does not support. */
    readonly report: OpenReport;
}
