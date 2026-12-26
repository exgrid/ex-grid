import {
    CellAddress, CellBorders, CellFill, CellFont, CellRange, Culture, Entry, FormulaSyntaxError, HiddenPositions, maxRowHeight, NumberFormat, Sheet,
    SheetDocument, SheetDocumentAxisFormat, SheetDocumentCell, SheetDocumentColumnWidth, SheetRowHeights, SheetSize, TextPlacement, UnreadFormula, Value, WorkbookDocument, maxIndent, type UnreadReason,
} from '@ex-grid/sheet-engine';
import {
    openXlsx, parseCell, formatCell, XlsxError,
    type XlsxCell, type XlsxColumn, type XlsxDefinedName, type XlsxFormula, type XlsxReader, type XlsxReadOptions, type XlsxRow, type XlsxSheetInfo,
    type XlsxElement, type XlsxRowHeightRun, type XlsxRowRun, type XlsxSheetReader,
} from '@ex-grid/data-xlsx';
import { FileNames, isFilterDatabase } from './defined-names';
import { autoFilterFromFile, splitHidden, type FileAutoFilter } from './auto-filter-file';
import { conditionalFormatsFromFile, type FileConditionalFormats } from './conditional-format-file';
import { annotationsFromFile, type AnnotationNotCarried } from './annotation-file';
import { dataValidationsFromFile, type DataValidationNotCarried } from './data-validation-file';
import { chosenFilter, FileTables, type FileTable, type FormulaPlace, type TableLeftOut } from './excel-tables';
import { readWidth } from './column-width-unit';
import { days1904, showsDate } from '../../shared/src/date-formats';
import { defaultFormat, FormatParts } from './format-parts';
import { parseDouble } from '../../shared/src/invariant';
import { isoDateSerial } from './iso-date';
import { mergedCellsFromFile } from './merged-cells-file';
import { defined, elementAt, unreachable } from './must';
import { XlsxOpenError, type XlsxOpenRefusal } from './open-error';
import { OpenReport, type NotCarried, type NotCarriedKind, type UnreadCellRead, type UnsupportedFunctionCell, type XlsxOpenResult } from './open-report';
import { partsOf } from './sheet-format-plan';
import { outlineOfColumns, outlineOfRows } from './outline-file';
import { elementNotCarried, frozenPanesOf, protectsSheet, summariesOf, tabColourOf } from './sheet-elements';
import { readStoredFormula, stripPrefixes } from './stored-formula';
import { StyleReading, type ReadFormat } from './style-reading';
import { equalsIgnoreCase, foldCase, startsWithIgnoreCase } from '../../shared/src/text-casing';

// Reads an .xlsx workbook into a Workbook Document and its Open Report (ADR-0330 §3, §4, §5, §7), as ExSheet.Xlsx's
// XlsxWorkbookReader reads it. Every worksheet becomes a Sheet, in the file's order, and the worksheet shown is the Sheet
// shown. Constants — numbers, text, booleans, Error Values — and Formulas are carried, never a Value the file stored: opening
// the document computes every Value again. A cell whose Formula or Number Format ExSheet does not read opens marked, an Unread
// Cell showing the Value the file saved (ADR-0835), or, where the application asks, refuses the file by name, naming the
// Sheet, the cell and what it held. What changes only how a Sheet looks, or what else the file held, is listed in the
// Open Report. Cell Formats cross at the levels the file records them — cell, row and column — with the column widths, in
// Excel's own unit (ADR-0071); a colour that names the theme is the RGB the file's theme gives it (ADR-0330 §8).

/** What a read of an `.xlsx` workbook may be told: the file layer's limits, progress, pacing and cancellation, the
 * application's own functions, and what becomes of a cell ExSheet does not read. */
export interface XlsxOpenOptions extends XlsxReadOptions {
    /** The names of the Custom Functions the application declares to the Sheet it opens the document in (ADR-0843), without
     * regard to case: a Formula that calls one is not listed in the Open Report as calling a function ExSheet does not
     * support. The document records no function, so opening it elsewhere still needs them declared there. */
    readonly customFunctions?: readonly string[];
    /**
     * What becomes of a cell whose Formula ExSheet does not compute, or whose Number Format it does not read (ADR-0835): `mark`,
     * which it is when left out, opens the workbook with that cell marked, showing the Value the file saved, or its Value in
     * General; `refuse` refuses the whole file by name (`XlsxOpenError`), and nothing opens.
     */
    readonly unreadCells?: 'mark' | 'refuse';
}

/** The refusals of a Formula that an Unread Cell takes the place of, each with the reason the cell keeps. */
const unreadReasonOf: Partial<Record<XlsxOpenRefusal, UnreadReason>> = {
    unreadableFormula: 'formula', definedName: 'definedName', otherWorkbook: 'otherWorkbook', excelTable: 'excelTable', legacyArrayFormula: 'arrayFormula',
};

/** The most cells of an array formula whose saved Values are kept: as many as one column of a worksheet. */
const mostSavedValues = 1_048_576;

/**
 * Reads the workbook in `file` into a Workbook Document under `culture`, with its Open Report, or refuses it by name
 * (`XlsxOpenError`). The read goes a batch of cells at a time, reporting progress and yielding between slices as `options`
 * says, so a browser keeps painting while a large file is read.
 *
 * @param file - The file's bytes.
 * @param culture - The Workbook's culture, declared by the application as a CSV's encoding is (ADR-0330 §7): how typing is
 *   read and Values are shown from here on. No Value read from the file depends on it, and nothing in the file is taken for
 *   it. A locale the engine holds no data for throws a `RangeError` before the file is read.
 * @param options - The file layer's limits, progress, pacing and cancellation (ADR-0330 §9); its defaults when left out. An
 *   aborted `signal` is looked at between slices, and a cancelled read opens nothing. With them, the names of the
 *   application's own functions (ADR-0843), and what becomes of a cell ExSheet does not read (ADR-0835).
 * @returns The Workbook Document and its Open Report.
 * @throws XlsxOpenError - The workbook is refused, and nothing opens.
 */
export async function openXlsxWorkbook(file: Uint8Array | ArrayBuffer | Blob, culture: Culture | string, options?: XlsxOpenOptions): Promise<XlsxOpenResult> {
    // Refused before the file is read: a document under a culture the engine cannot name could not be opened.
    const workbookCulture = typeof culture === 'string' ? Culture.of(culture) : culture;
    let reader: XlsxReader;
    try {
        reader = await openXlsx(file, options);
    } catch (e) {
        if (e instanceof XlsxError) throw XlsxOpenError.fromFile(e);
        throw e;
    }
    try {
        return await new Mapping(reader, await FileTables.of(reader, reader.sheets.flatMap((s, i) => (isWorksheet(s) ? [i] : []))), workbookCulture, options?.unreadCells === 'refuse', options?.signal, options?.customFunctions).read();
    } catch (e) {
        if (e instanceof XlsxError) throw XlsxOpenError.fromFile(e);
        throw e;
    }
}

const printArea = '_xlnm.Print_Area';
const printTitles = '_xlnm.Print_Titles';

/** A format not carried, by kind, with the first place it was met. */
interface FormatNotCarried {
    readonly kind: NotCarriedKind;
    readonly detail: string;
}

/**
 * The formats the columns record, by column, with the parts any of them records: a formatted row records those parts even
 * at their defaults, because in the file a row's format stands in place of its columns', where in a Sheet each part of a
 * row's level that records nothing takes the column's.
 */
interface ColumnLevels {
    readonly byColumn: ReadonlyMap<number, FormatParts>;
    readonly runs: readonly SheetDocumentAxisFormat[];
    readonly recorded: FormatParts;
}

/** A shared formula's master: its Entry where it stands, and what it names. */
interface SharedMaster {
    readonly entry: Entry;
    readonly row: number;
    readonly column: number;
    readonly unsupported: readonly string[];
    /** For an Unread Cell's, why it is not computed, as a sentence. */
    readonly why: string;
}

/** The cells an array formula fills, and for an Unread Cell's the Values the file saved in them, as the cells are read. */
interface Spill {
    readonly range: CellRange;
    readonly saved: (Value | undefined)[][] | undefined;
}

/** One workbook's mapping, Sheet by Sheet. */
class Mapping {
    readonly #reader: XlsxReader;
    readonly #culture: Culture;
    readonly #refusesUnread: boolean;
    readonly #signal: AbortSignal | undefined;
    readonly #unread: UnreadCellRead[] = [];
    readonly #notCarried: NotCarried[] = [];
    readonly #unsupported: UnsupportedFunctionCell[] = [];
    readonly #tables: FileTables;
    readonly #names: FileNames;
    readonly #customFunctions: ReadonlySet<string>;
    readonly #dateStyles = new Map<number, boolean>();
    readonly #styles: StyleReading;
    #namesTheme = false;
    /** The index of the sheet being read. */
    #sheet = -1;

    constructor(reader: XlsxReader, tables: FileTables, culture: Culture, refusesUnread: boolean, signal: AbortSignal | undefined, customFunctions: readonly string[] | undefined) {
        this.#customFunctions = new Set(customFunctions?.map(foldCase));
        this.#reader = reader;
        this.#culture = culture;
        this.#refusesUnread = refusesUnread;
        this.#signal = signal;
        this.#tables = tables;
        this.#names = new FileNames(reader.definedNames, reader.sheets, i => isWorksheet(reader.sheets[i]), tables);
        this.#styles = new StyleReading(reader.styles, reader.theme);
    }

    async read(): Promise<XlsxOpenResult> {
        const reader = this.#reader;
        const worksheets: number[] = [];
        const names = new Map<string, string>();
        for (let i = 0; i < reader.sheets.length; i++) {
            const info = elementAt(reader.sheets, i);
            if (!isWorksheet(info)) {
                this.#notCarried.push({
                    kind: 'chartSheet', sheet: info.name, detail: null,
                    description: `The sheet '${info.name}' is not a worksheet (a chart sheet, or another that holds no cells), and is not opened.`,
                });
                continue;
            }
            const why = Sheet.whyNotAName(info.name);
            if (why !== undefined) throw new XlsxOpenError('sheets', `The worksheet's name is not one a Sheet can have: ${why}`, { sheet: info.name });
            const same = names.get(foldCase(info.name));
            if (same !== undefined) {
                throw new XlsxOpenError('sheets',
                    `The worksheets '${same}' and '${info.name}' have names that differ only in case, which two Sheets of one Workbook cannot have.`, { sheet: info.name });
            }
            names.set(foldCase(info.name), info.name);
            worksheets.push(i);
        }
        if (worksheets.length === 0) throw new XlsxOpenError('sheets', 'The workbook holds no worksheet, so it holds no cells to open.');

        this.#workbookParts();
        for (const [i, name] of reader.definedNames.entries()) {
            const whyNot = this.#names.whyNotCarried(i);
            if (whyNot === undefined) continue;
            // A name local to a worksheet is said with that Sheet's entries; one of the workbook's, or of a chart sheet, here.
            const local = name.localSheet;
            if (local !== null && worksheets.includes(local)) continue;
            const shown = builtInName(name);
            if (shown === undefined) continue;
            const sheet = local !== null && local >= 0 && local < reader.sheets.length ? elementAt(reader.sheets, local).name : null;
            this.#notCarried.push({ kind: 'definedName', sheet, detail: shown, description: describeName(name, shown, sheet, whyNot) });
        }
        const workbookEntries = this.#notCarried.length;
        // The Sheet shown is the file's active one where it is a worksheet not hidden, else the first such; a Workbook shows
        // one, so where every worksheet is hidden, the active one, or the first, opens shown (ADR-0735 §1).
        const shownSheets = worksheets.filter(i => elementAt(reader.sheets, i).visibility === 'visible');
        const allHidden = shownSheets.length === 0;
        const shownIndex = allHidden
            ? (worksheets.includes(reader.activeSheet) ? reader.activeSheet : elementAt(worksheets, 0))
            : (shownSheets.includes(reader.activeSheet) ? reader.activeSheet : elementAt(shownSheets, 0));
        const sheets: SheetDocument[] = [];
        for (const index of worksheets) {
            const info = elementAt(reader.sheets, index);
            const hidden = info.visibility !== 'visible' && index !== shownIndex;
            if (info.visibility !== 'visible' && !hidden) {
                this.#notCarried.push({ kind: 'hiddenSheet', sheet: info.name, detail: 'allHidden',
                    description: `Every worksheet of the file is hidden; a Workbook shows one, so '${info.name}' opens shown.` });
            } else if (info.visibility === 'veryHidden') {
                this.#notCarried.push({ kind: 'hiddenSheet', sheet: info.name, detail: 'veryHidden',
                    description: `The Sheet '${info.name}' is very hidden in the file, which Excel's Unhide does not offer; it opens hidden, and Unhide offers it.` });
            }
            let printNames = false;
            for (const [i, name] of reader.definedNames.entries()) {
                const whyNot = this.#names.whyNotCarried(i);
                if (name.localSheet !== index || whyNot === undefined) continue;
                if (equalsIgnoreCase(name.name, printArea) || equalsIgnoreCase(name.name, printTitles)) {
                    printNames = true;
                } else {
                    const shown = builtInName(name);
                    if (shown !== undefined) {
                        this.#notCarried.push({ kind: 'definedName', sheet: info.name, detail: shown, description: describeName(name, shown, info.name, whyNot) });
                    }
                }
            }
            sheets.push(await this.#readSheet(index, printNames, hidden));
        }
        // A table a Formula read before its header was, and that its header then left out.
        const gone = this.#tables.readAndLeftOut;
        if (gone !== undefined) throw tableRefused(gone, gone.place);
        if (this.#namesTheme) {
            // Said of the whole workbook, with what else it holds, before each Sheet's entries.
            this.#notCarried.splice(workbookEntries, 0, {
                kind: 'themeColours', sheet: null, detail: null,
                description: 'Colours of the workbook name its theme: each is carried as the RGB value the file\'s theme gives it, and the link to the theme is not, so another theme will not recolour them.',
            });
        }
        const document = WorkbookDocument.of(this.#culture, elementAt(reader.sheets, shownIndex).name, sheets, this.#names.carried, this.#styles.normalFont);
        return { document, report: new OpenReport(this.#notCarried, this.#unsupported, this.#unread) };
    }

    /** What the workbook as a whole holds, beside its sheets, as its parts say. */
    #workbookParts(): void {
        const parts = this.#reader.parts;
        const has = (folder: string): boolean => parts.some(p => startsWithIgnoreCase(p, 0, folder));
        const add = (kind: NotCarriedKind, description: string): void => {
            this.#notCarried.push({ kind, sheet: null, detail: null, description });
        };
        if (this.#reader.hasMacros) add('macros', 'The workbook holds macros (VBA). They are not carried: none runs here, and saving writes none.');
        if (has('xl/pivotTables/')) add('pivotTables', 'The workbook holds PivotTables: the cells they show are carried as constants, the PivotTables are not.');
        if (has('xl/externalLinks/')) add('externalLinks', 'The workbook holds links to other workbooks, which are not carried.');
        if (has('xl/connections.xml') || has('xl/queryTables/')) {
            add('dataConnections', 'The workbook holds connections to outside data, which are not carried; the cells they filled are carried as constants.');
        }
        if (has('xl/slicers/') || has('xl/slicerCaches/') || has('xl/timelines/') || has('xl/timelineCaches/')) {
            add('slicers', 'The workbook holds slicers or timelines, which are not carried.');
        }
    }

    async #readSheet(index: number, printNames: boolean, hidden: boolean): Promise<SheetDocument> {
        this.#sheet = index;
        const sheet = await this.#reader.openSheet(index);
        try {
            const name = sheet.sheet.name;
            const cells: SheetDocumentCell[] = [];
            const shared = new Map<number, SharedMaster>();
            // The ranges not yet behind the reader, pruned as each row begins: their cells hold the Values Excel stored, not constants.
            let spills: Spill[] = [];
            const unread: { readonly at: number; readonly entry: () => Entry }[] = [];
            let spillRow = -1;
            let richCells = 0;
            let firstRich: string | undefined;
            const formats: FormatNotCarried[] = [];
            let columns: ColumnLevels | undefined;
            const rowRuns: SheetDocumentAxisFormat[] = [];
            const rowLevels = new Map<number, FormatParts>();
            let lastRow: { readonly row: number; readonly level: FormatParts } | undefined;
            while (await sheet.read()) {
                this.#signal?.throwIfAborted();
                // The columns come before the cells, complete once the first batch is read.
                columns ??= this.#readColumns(name, sheet.columns, formats);
                // A row is begun in the batch of its first cell or an earlier one; only the last row begun can hold cells of a later batch.
                rowLevels.clear();
                if (lastRow !== undefined) rowLevels.set(lastRow.row, lastRow.level);
                for (const row of sheet.rows) {
                    const level = this.#readRow(name, row, columns, formats);
                    rowLevels.set(row.row, level);
                    lastRow = { row: row.row, level };
                    addRun(rowRuns, row.row, level);
                }
                for (const cell of sheet.cells) {
                    const at = formatCell(cell.row, cell.column);
                    if (cell.isRichText) {
                        richCells++;
                        firstRich ??= at;
                    }
                    if (cell.row !== spillRow) {
                        // Cells come row by row: a Spill Range whose last row lies above this one is behind the reader for good.
                        spillRow = cell.row;
                        if (spills.length > 0) spills = spills.filter(s => s.range.last.row >= spillRow);
                    }
                    const address = new CellAddress(cell.row, cell.column);
                    const inside = cell.formula === null ? spills.find(s => s.range.contains(address)) : undefined;
                    if (inside?.saved !== undefined) {
                        const { first } = inside.range;
                        elementAt(inside.saved, cell.row - first.row)[cell.column - first.column] = this.#savedValue(name, cell, at);
                    }
                    const read = cell.formula === null ? undefined : this.#formulaEntry(name, cell, at, cell.formula, shared, spills);
                    // An Unread Cell over several cells is made once those cells are read; until then its own Value stands for it.
                    if (read?.unread !== undefined) unread.push({ at: cells.length, entry: read.unread });
                    const entry = cell.formula === null ? (inside === undefined ? this.#constant(name, cell, at) : undefined) : read?.entry;
                    const rowLevel = rowLevels.get(cell.row);
                    const own = this.#readCell(name, cell, at, columns, rowLevel === undefined ? FormatParts.empty : rowLevel, formats);
                    if (entry !== undefined || !own.isEmpty) {
                        cells.push(new SheetDocumentCell(address, entry, own.numberFormat, own.alignment, own.font, own.fill, own.borders, own.locked, own.placement));
                    }
                }
            }
            for (const { at, entry } of unread) {
                const c = elementAt(cells, at);
                cells[at] = new SheetDocumentCell(c.address, entry(), c.numberFormat, c.alignment, c.font, c.fill, c.borders, c.locked, c.placement);
            }
            columns ??= this.#readColumns(name, sheet.columns, formats);
            const heights = heightsOf(sheet.rowHeights);
            const hiddenLines = hiddenOf([...sheet.hiddenRowRuns, ...heights.none], sheet.columns);
            this.#tables.judgeHeaders(index, cells);
            const tables = this.#tables.on(index);
            const carried = tables.filter(t => t.whyNot === undefined);
            const chosen = chosenFilter(sheet.autoFilter, carried);
            const autoFilter = autoFilterFromFile(chosen.filter, this.#culture);
            const conditional = conditionalFormatsFromFile(sheet.conditionalFormats, color => this.#styles.rgb(color), entry => this.#reads(entry, name));
            this.#namesTheme ||= conditional.namesTheme;
            const validations = dataValidationsFromFile(sheet.dataValidations, this.#reader.date1904, entry => this.#reads(entry, name));
            const { annotations, notCarried: comments } = annotationsFromFile(await this.#reader.readComments(index));
            const merged = mergedCellsFromFile(sheet.mergedCells, sheet.mergedCellsNotRead, cells, annotations, carried.map(t => t.table.range));
            this.#sheetElements(name, sheet, hiddenLines, heights, autoFilter, conditional, validations.notCarried, comments, merged.notCarried, richCells, firstRich, printNames, formats);
            this.#tablesNotCarried(name, tables, chosen.others);
            const frozen = frozenPanesOf(sheet.otherElements);
            const rows = splitHidden(hiddenLines.rows, autoFilter.filter);
            const tab = this.#tabColour(name, sheet.otherElements);
            const summaries = summariesOf(sheet.otherElements);
            return SheetDocument.of(this.#culture, name, cells, {
                columns: columns.runs, rows: rowRuns, columnWidths: widths(sheet.columns), isProtected: protectsSheet(sheet.otherElements),
                frozenRows: frozen.rows, frozenColumns: frozen.columns, hiddenRows: rows.hidden, hiddenColumns: hiddenLines.columns,
                rowOutline: outlineOfRows(sheet.rowOutlineRuns, summaries.above), columnOutline: outlineOfColumns(sheet.columns, summaries.left),
                autoFilter: autoFilter.filter, filteredRows: rows.filtered, tabColour: tab, isHidden: hidden, tables: carried.map(t => t.table),
                conditionalFormats: conditional.formats, dataValidations: validations.validations, annotations,
                rowHeights: heights.set, mergedCells: merged.merged,
            });
        } finally {
            await sheet.close();
        }
    }

    /** What of a worksheet's Excel Tables is not carried (ADR-0833): a table, an AutoFilter beside the one a Sheet has, and their look. */
    #tablesNotCarried(sheet: string, tables: readonly FileTable[], unfiltered: readonly FileTable[]): void {
        const add = (kind: NotCarriedKind, detail: string | null, description: string): void => {
            this.#notCarried.push({ kind, sheet, detail, description });
        };
        for (const { table, whyNot } of tables) {
            if (whyNot !== undefined) add('excelTable', table.name, `'${sheet}' has an Excel Table, '${table.name}', that is not carried: ${whyNot}. Its cells are carried.`);
        }
        for (const { table } of unfiltered) {
            add('autoFilter', table.name, `The Excel Table '${table.name}' of '${sheet}' has an AutoFilter of its own, and a Sheet has one; it is not carried, and the rows it hides open hidden.`);
        }
        if (tables.some(t => t.whyNot === undefined && t.table.style?.name !== undefined)) {
            add('tableStyles', null, `The Excel Tables of '${sheet}' have a style (header colours, banded rows), which is kept and not drawn.`);
        }
    }

    /** The colour of the Sheet's tab (ADR-0735 §1), or `undefined` for none; one the file names but ExSheet cannot show is said. */
    #tabColour(sheet: string, elements: readonly XlsxElement[]): string | undefined {
        const color = tabColourOf(elements);
        if (color === undefined) return undefined;
        const read = this.#styles.tabColour(color);
        if (read === undefined) {
            this.#notCarried.push({ kind: 'sheetProperties', sheet, detail: null, description: `The tab colour of '${sheet}' names no colour the file holds; it opens with none.` });
            return undefined;
        }
        this.#namesTheme ||= read.namesTheme;
        return read.colour;
    }

    /** The cell format at `style`; a Number Format the engine does not read is kept unread and said, or refuses the file (ADR-0835). */
    #format(sheet: string, style: number, place: string, formats: FormatNotCarried[]): ReadFormat {
        const format = this.#styles.at(style);
        if (format.refusal !== undefined && format.held !== undefined) {
            const { refusal, held: code } = format;
            if (this.#refusesUnread) throw new XlsxOpenError('numberFormat', refusal, { sheet, cell: place, held: code });
            if (!formats.some(f => f.kind === 'numberFormat' && f.detail === code)) formats.push({ kind: 'numberFormat', detail: code });
        }
        this.#namesTheme ||= format.namesTheme;
        for (const kind of format.notCarried) {
            if (!formats.some(f => f.kind === kind)) formats.push({ kind, detail: place });
        }
        return format;
    }

    #readColumns(sheet: string, columns: readonly XlsxColumn[], formats: FormatNotCarried[]): ColumnLevels {
        const byColumn = new Map<number, FormatParts>();
        const runs: SheetDocumentAxisFormat[] = [];
        for (const range of byFirst(columns)) {
            if (range.styleIndex === 0) continue;
            const place = `${CellAddress.columnName(range.first)}:${CellAddress.columnName(range.last)}`;
            const level = FormatParts.differing(this.#format(sheet, range.styleIndex, place, formats).format, defaultFormat);
            if (level.isEmpty) continue;
            for (let c = range.first; c <= range.last; c++) byColumn.set(c, level);
            const last = runs.at(-1);
            if (last !== undefined && last.last === range.first - 1 && partsOf(last).equals(level)) {
                runs[runs.length - 1] = axisFormat(last.first, range.last, level);
            } else {
                runs.push(axisFormat(range.first, range.last, level));
            }
        }
        const recorded = new FormatParts(
            runs.some(r => r.numberFormat !== undefined) ? NumberFormat.general : undefined,
            runs.some(r => r.alignment !== undefined) ? 'general' : undefined,
            runs.some(r => r.font !== undefined) ? CellFont.default : undefined,
            runs.some(r => r.fill !== undefined) ? CellFill.none : undefined,
            runs.some(r => r.borders !== undefined) ? CellBorders.none : undefined,
            runs.some(r => r.locked !== undefined) ? true : undefined,
            runs.some(r => r.placement !== undefined) ? TextPlacement.default : undefined);
        return { byColumn, runs, recorded };
    }

    /**
     * A formatted row's level: each part that differs from the default, and each part a column records, so that the row
     * stands in place of its columns as in the file.
     */
    #readRow(sheet: string, row: XlsxRow, columns: ColumnLevels, formats: FormatNotCarried[]): FormatParts {
        const number = String(row.row + 1);
        const format = this.#format(sheet, row.styleIndex, `${number}:${number}`, formats).format;
        const differing = FormatParts.differing(format, defaultFormat);
        const recorded = columns.recorded;
        return new FormatParts(
            differing.numberFormat ?? (recorded.numberFormat === undefined ? undefined : format.numberFormat),
            differing.alignment ?? (recorded.alignment === undefined ? undefined : format.alignment),
            differing.font ?? (recorded.font === undefined ? undefined : format.font),
            differing.fill ?? (recorded.fill === undefined ? undefined : format.fill),
            differing.borders ?? (recorded.borders === undefined ? undefined : format.borders),
            differing.locked ?? (recorded.locked === undefined ? undefined : format.locked),
            differing.placement ?? (recorded.placement === undefined ? undefined : format.placement));
    }

    /** A cell's own level: the parts of its format that differ from what its row and column give it. In the file a cell's format stands alone. */
    #readCell(sheet: string, cell: XlsxCell, at: string, columns: ColumnLevels, row: FormatParts, formats: FormatNotCarried[]): FormatParts {
        const format = this.#format(sheet, cell.styleIndex, at, formats).format;
        const level = columns.byColumn.get(cell.column);
        const column = level === undefined ? FormatParts.empty : level;
        return FormatParts.differing(format, row.over(column.over(defaultFormat)));
    }

    /**
     * A Formula's Entry, or where ExSheet does not compute it an Unread Cell's (ADR-0835): `unread` makes that one once the cells
     * an array formula fills are read, and `entry` holds its place meanwhile.
     */
    #formulaEntry(sheet: string, cell: XlsxCell, at: string, formula: XlsxFormula, shared: Map<number, SharedMaster>,
        spills: Spill[]): { readonly entry: Entry; readonly unread?: () => Entry } {
        const master = formula.kind === 'shared' && formula.text.length === 0 && formula.sharedIndex !== null ? shared.get(formula.sharedIndex) : undefined;
        if (master?.entry.unread !== undefined && master.entry.formula !== undefined) {
            // The master's text is moved as Excel moves a shared Formula; what the file saved here is this cell's own.
            const moved = master.entry.movedBy(cell.row - master.row, cell.column - master.column);
            return { entry: this.#unreadEntry(sheet, at, String(moved.formula), master.entry.unread.reason, master.why, [[this.#savedValue(sheet, cell, at)]], 'cell') };
        }
        try {
            return { entry: this.#computedEntry(sheet, cell, at, formula, shared, spills) };
        } catch (e) { // oxlint-disable-line ex-grid/no-catch -- what the engine cannot read of one cell marks that cell, unless the application asked for the refusal (ADR-0835); anything else is rethrown
            const reason = e instanceof XlsxOpenError ? unreadReasonOf[e.reason] : undefined;
            if (reason === undefined || this.#refusesUnread || !(e instanceof XlsxOpenError)) throw e;
            const why = e.why;
            const isTable = formula.kind === 'dataTable';
            const text = isTable ? '=TABLE()' : `=${formula.text}`;
            const own = this.#savedValue(sheet, cell, at);
            const range = (formula.kind === 'array' || isTable) && formula.reference !== null ? rangeOf(formula.reference) : undefined;
            const isArray = range !== undefined && range.first.row === cell.row && range.first.column === cell.column;
            if (!isArray) {
                const entry = this.#unreadEntry(sheet, at, text, reason, why, [[own]], 'cell');
                if (formula.kind === 'shared' && formula.sharedIndex !== null) shared.set(formula.sharedIndex, { entry, row: cell.row, column: cell.column, unsupported: [], why });
                return { entry };
            }
            if (range.rowCount * range.columnCount > mostSavedValues) throw e;
            const saved = Array.from({ length: range.rowCount }, () => Array.from<Value | undefined>({ length: range.columnCount }));
            elementAt(saved, 0)[0] = own;
            spills.push({ range, saved });
            const as = isTable ? 'dataTable' : reason;
            const entered = formula.isDynamicArray ? 'dynamicArray' : 'array';
            return {
                entry: this.#unreadEntry(sheet, at, text, as, why, [[own]], entered),
                unread: () => Entry.fromUnread(text, new UnreadFormula(as, saved, entered)),
            };
        }
    }

    /** An Unread Cell's Entry, said in the Open Report. */
    #unreadEntry(sheet: string, cell: string, formula: string, reason: UnreadReason, why: string, values: readonly (readonly (Value | undefined)[])[], entered: 'cell' | 'array' | 'dynamicArray'): Entry {
        this.#unread.push({ sheet, cell, reason, formula, description: `${cell} of '${sheet}' shows the Value the file saved, and does not follow a change. ${why}` });
        return Entry.fromUnread(formula, new UnreadFormula(reason, values, entered));
    }

    /** The Value the file saved in a cell whose Formula is not computed; `undefined` where it saved none, or one no cell of ExSheet holds. */
    #savedValue(sheet: string, cell: XlsxCell, at: string): Value | undefined {
        try {
            return this.#constant(sheet, cell, at)?.constant;
        } catch (e) { // oxlint-disable-line ex-grid/no-catch -- a Value no cell holds is none ExSheet can show: the cell is refused, and marked (ADR-0835); anything else is rethrown
            if (e instanceof XlsxOpenError) return undefined;
            throw e;
        }
    }

    #computedEntry(sheet: string, cell: XlsxCell, at: string, formula: XlsxFormula, shared: Map<number, SharedMaster>, spills: Spill[]): Entry {
        switch (formula.kind) {
            case 'dataTable':
                throw new XlsxOpenError('unreadableFormula', 'The cell is part of a What-If data table, which the engine does not compute.',
                    { sheet, cell: at, held: held(formula.text) });
            case 'array':
                break;
            case 'shared':
                if (formula.text.length === 0) {
                    const master = formula.sharedIndex === null ? undefined : shared.get(formula.sharedIndex);
                    if (master === undefined) {
                        const index = formula.sharedIndex === null ? '' : String(formula.sharedIndex);
                        throw new XlsxOpenError('unreadableFormula', `The cell takes the shared formula ${index}, whose first cell does not come before it.`, { sheet, cell: at });
                    }
                    const moved = master.entry.movedBy(cell.row - master.row, cell.column - master.column);
                    this.#report(sheet, at, master.unsupported);
                    return moved;
                }
                break;
            case 'normal':
                break;
        }
        const { entry: read, unsupported } = this.#readFormula(sheet, at, formula.text, cell);
        const entry = this.#answering(sheet, at, read, formula);
        this.#report(sheet, at, unsupported);
        if (formula.kind === 'shared' && formula.sharedIndex !== null) {
            shared.set(formula.sharedIndex, { entry, row: cell.row, column: cell.column, unsupported, why: '' });
        }
        if (formula.kind === 'array' && formula.reference !== null) {
            const spill = rangeOf(formula.reference);
            if (spill !== undefined) spills.push({ range: spill, saved: undefined });
        }
        return entry;
    }

    /** The Entry that answers in ExSheet, where every Formula spills, what the file's answers in Excel (ADR-0834). */
    #answering(sheet: string, at: string, entry: Entry, formula: XlsxFormula): Entry {
        if (formula.isDynamicArray) return entry;
        const nameOf = (name: string, sheetName: string | undefined): Entry | undefined => this.#names.standsFor(name, sheetName, sheet);
        if (formula.kind !== 'array') return entry.withImplicitIntersection(nameOf);
        const over = formula.reference === null ? undefined : rangeOf(formula.reference);
        const spilling = over === undefined ? undefined : entry.asEnteredOver(over.rowCount, over.columnCount, nameOf);
        if (spilling === undefined) {
            throw new XlsxOpenError('legacyArrayFormula',
                'The cell holds an array formula (entered with Ctrl+Shift+Enter) whose text does not show that it fills just its cells, and ExSheet would spill it over others.',
                { sheet, cell: at, held: `{${held(formula.text)}}` });
        }
        return spilling;
    }

    /** Reads a Formula's stored text into its Entry, refusing what would read wrongly, with the functions it names that ExSheet does not support. */
    #readFormula(sheet: string, at: string, stored: string, cell: XlsxCell): { readonly entry: Entry; readonly unsupported: readonly string[] } {
        const { read: text, problem } = readStoredFormula(stored);
        const where = { sheet, cell: at, held: text };
        switch (problem) {
            case 'otherWorkbook':
                throw new XlsxOpenError('otherWorkbook', 'The Formula reads another workbook, which ExSheet cannot reach.', where);
            case 'spillRange':
                throw new XlsxOpenError('unreadableFormula', 'The Formula reads a Spill Range in a form the engine does not read.', where);
            case 'none':
                break;
        }
        let entry: Entry;
        try {
            entry = defined(Entry.parse(text, Culture.invariant), 'the Entry of a Formula');
        } catch (e) {
            if (e instanceof FormulaSyntaxError) throw new XlsxOpenError('unreadableFormula', `The engine cannot read the Formula: ${e.message}`, where, { cause: e });
            throw e;
        }
        // One that names no table reads the table its cell stands in, which the Workbook Document names (ADR-0833).
        const own = this.#tables.find('', { sheet: this.#sheet, row: cell.row, column: cell.column });
        if (own === undefined && entry.tableReferences.some(r => r.table === '')) {
            throw new XlsxOpenError('unreadableFormula', 'The Formula reads the Excel Table its cell stands in, and it stands in none.', where);
        }
        entry = entry.withTable(own?.table.name);
        const table = this.#tables.refusedIn(entry, where);
        if (table !== undefined) throw tableRefused(table, where);
        const names = this.#names.readBy(entry, sheet);
        if (names.refused !== undefined) {
            throw new XlsxOpenError('definedName', `The Formula reads the defined name '${names.refused.file.name}', which is not carried: ${String(names.refused.whyNot)}.`, where);
        }
        return { entry, unsupported: names.functions };
    }

    /** Whether a Formula of a Conditional Format or a Data Validation of `sheet` names nothing ExSheet does not have: no defined name left out (ADR-0832), no table, which a rule reads only through a defined name (ADR-0833), no function that neither it nor the application declares (ADR-0843). */
    #reads(entry: Entry, sheet: string): boolean {
        const names = this.#names.readBy(entry, sheet);
        return names.refused === undefined && entry.tableReferences.length === 0 && entry.unboundNames.every(name => this.#names.defines(name))
            && names.functions.every(name => this.#customFunctions.has(foldCase(name)));
    }

    #report(sheet: string, cell: string, named: readonly string[]): void {
        const functions = named.filter(name => !this.#customFunctions.has(foldCase(name)));
        if (functions.length > 0) this.#unsupported.push({ sheet, cell, functions });
    }

    /** A constant's Entry, or `undefined` for a cell that holds none (a cell with a style only). */
    #constant(sheet: string, cell: XlsxCell, at: string): Entry | undefined {
        const value = cell.value;
        switch (cell.type) {
            case 'sharedString':
            case 'inlineString':
                // A string cell with no text is the empty text, as the file layer and ExSheet.Xlsx read it.
                return Entry.fromValue(Value.fromText(cell.text === null ? '' : cell.text));
            case 'formulaString':
                return value === null ? undefined : Entry.fromValue(Value.fromText(value));
            case 'number': {
                if (value === null) return undefined;
                let number = parseDouble(value);
                if (number === undefined || !Number.isFinite(number)) {
                    throw new XlsxOpenError('unreadableConstant', 'The cell\'s number cannot be read.', { sheet, cell: at, held: value });
                }
                if (this.#reader.date1904 && this.#showsDate(cell.styleIndex)) number += days1904;
                return Entry.fromValue(Value.fromNumber(number));
            }
            case 'boolean':
                switch (value) {
                    case '1':
                    case 'true':
                        return Entry.fromValue(Value.fromBoolean(true));
                    case '0':
                    case 'false':
                        return Entry.fromValue(Value.fromBoolean(false));
                    case null:
                        return undefined;
                    default:
                        throw new XlsxOpenError('unreadableConstant', 'The cell\'s boolean cannot be read.', { sheet, cell: at, held: value });
                }
            case 'error': {
                if (value === null) return undefined;
                const error = Entry.fromErrorText(value);
                if (error !== undefined) return error;
                throw new XlsxOpenError('unreadableConstant', 'The cell holds an Error Value a cell of ExSheet cannot hold.', { sheet, cell: at, held: value });
            }
            case 'date': {
                if (value === null) return undefined;
                const serial = isoDateSerial(value);
                if (serial === undefined) {
                    throw new XlsxOpenError('unreadableConstant',
                        'The cell\'s date is not an ISO 8601 date or time, or lies outside the dates a serial counts.', { sheet, cell: at, held: value });
                }
                return Entry.fromValue(Value.fromNumber(serial));
            }
            default:
                return unreachable(cell.type);
        }
    }

    /** Whether the cell format at `style` shows a date (its serial moves from 1904's to 1900's). */
    #showsDate(style: number): boolean {
        const known = this.#dateStyles.get(style);
        if (known !== undefined) return known;
        const styles = this.#reader.styles;
        const id = elementAt(styles.cellFormats, style).numberFormatId;
        const shows = showsDate(id, styles.numberFormats.get(id));
        this.#dateStyles.set(style, shows);
        return shows;
    }

    /** What else a worksheet held, as the file layer reports it, said once per Sheet and kind. */
    #sheetElements(sheet: string, read: XlsxSheetReader, hidden: FileHidden, heights: FileRowHeights, autoFilter: FileAutoFilter, conditional: FileConditionalFormats, validations: readonly DataValidationNotCarried[], comments: readonly AnnotationNotCarried[], mergesNotCarried: readonly string[], richCells: number, firstRich: string | undefined, printNames: boolean, formats: readonly FormatNotCarried[]): void {
        const kinds: { readonly kind: NotCarriedKind; readonly detail: string | undefined }[] = [];
        const add = (kind: NotCarriedKind, detail?: string): void => {
            if (!kinds.some(k => k.kind === kind && k.detail === detail)) kinds.push({ kind, detail });
        };
        // Row heights are carried (ADR-0873 §6); one no row of Excel's can have is not as it was.
        if (heights.outside !== undefined) add('rowHeights', heights.outside);
        // Hidden rows and columns are carried (ADR-0731 §1); a file that hides every one of them opens with them shown.
        if (hidden.everyRow) add('hiddenRows');
        if (hidden.everyColumn) add('hiddenColumns');
        // Frozen panes are carried (ADR-0730 §5); a split that is not frozen, or frozen panes scrolled from the top, is not as it was.
        const panes = frozenPanesOf(read.otherElements).notCarried;
        if (panes !== undefined) add('frozenPanes', panes);
        for (const element of read.otherElements) {
            for (const { kind, detail } of elementNotCarried(element)) add(kind, detail);
        }
        // The AutoFilter is carried (ADR-0733 §1); what is said is what of it is not.
        for (const { kind, detail } of autoFilter.notCarried) add(kind, detail);
        for (const detail of conditional.notCarried) add('conditionalFormatting', detail);
        for (const detail of validations) add('dataValidation', detail);
        for (const detail of comments) add('notesAndComments', detail);
        // Merged Cells are carried (ADR-0877 section 7); what is said is why one was not.
        for (const detail of mergesNotCarried) add('mergedCells', detail);
        if (printNames) add('printSettings');
        if (richCells > 0) add('richText', firstRich);
        for (const { kind, detail } of formats) add(kind, detail);
        for (const { kind, detail } of kinds) {
            this.#notCarried.push({ kind, sheet, detail: detail === undefined ? null : detail, description: describe(kind, sheet, detail, richCells) });
        }
    }
}

/** The refusal of a Formula that reads an Excel Table left out. */
function tableRefused({ name, whyNot }: TableLeftOut, where: FormulaPlace): XlsxOpenError {
    return new XlsxOpenError('excelTable', `The Formula reads the Excel Table '${name}', which is not carried: ${whyNot}.`, where);
}

/**
 * The name a defined name is listed under, or `undefined` when it is not listed: `_xlnm._FilterDatabase` is the range an
 * AutoFilter keeps, which the AutoFilter's own entry says. A print area or titles is a print setting of its Sheet's.
 */
function builtInName(name: XlsxDefinedName): string | undefined {
    return isFilterDatabase(name) ? undefined : name.name;
}

/** Whether a sheet of the file is a worksheet, whose cells are opened. */
function isWorksheet(info: XlsxSheetInfo | undefined): boolean {
    return info !== undefined && info.kind === 'worksheet' && info.part !== null;
}

function describeName(name: XlsxDefinedName, shown: string, sheet: string | null, whyNot: string): string {
    return sheet === null
        ? `The defined name '${shown}' (${name.text}) is not carried: ${whyNot}. No Formula carried reads it.`
        : `The defined name '${shown}' of the sheet '${sheet}' (${name.text}) is not carried: ${whyNot}. No Formula carried reads it.`;
}

/** The column ranges in the order of their first column, as LINQ's stable `OrderBy` gives them. */
function byFirst(columns: readonly XlsxColumn[]): XlsxColumn[] {
    return columns.toSorted((a, b) => a.first - b.first);
}

function axisFormat(first: number, last: number, level: FormatParts): SheetDocumentAxisFormat {
    return new SheetDocumentAxisFormat(first, last, level.numberFormat, level.alignment, level.font, level.fill, level.borders, level.locked, level.placement);
}

/** Adds a formatted row to the runs, joining the run before it when it is the next row, formatted alike. */
function addRun(runs: SheetDocumentAxisFormat[], row: number, level: FormatParts): void {
    if (level.isEmpty) return;
    const last = runs.at(-1);
    if (last !== undefined && last.last === row - 1 && partsOf(last).equals(level)) {
        runs[runs.length - 1] = axisFormat(last.first, row, level);
    } else {
        runs.push(axisFormat(row, row, level));
    }
}

/** The heights set by hand on a worksheet's rows (ADR-0873 §6), as a Sheet Document takes them. */
interface FileRowHeights {
    /** The heights carried. */
    readonly set: SheetRowHeights;
    /** The rows given no height, which Excel hides. */
    readonly none: readonly XlsxRowRun[];
    /** The first row given a height no row can have, as `5:5`, or `undefined` for none. */
    readonly outside: string | undefined;
}

/**
 * The heights set by hand as the file layer reads them. A row of no height is a hidden one, as a column of no width is
 * (ADR-0731 §1). One taller than a row can be is given the most, and one that is no height at all leaves its row to its text.
 */
function heightsOf(runs: readonly XlsxRowHeightRun[]): FileRowHeights {
    const outside = runs.find(run => !(run.height >= 0 && run.height <= maxRowHeight));
    return {
        set: SheetRowHeights.of(runs.filter(run => run.height > 0).map(run => ({ ...run, height: Math.min(run.height, maxRowHeight) }))),
        none: runs.filter(run => run.height === 0),
        outside: outside === undefined ? undefined : `${String(outside.first + 1)}:${String(outside.first + 1)}`,
    };
}

/** The rows and columns a worksheet hides, as a Sheet Document takes them, and whether it hid every one of either. */
interface FileHidden {
    readonly rows: HiddenPositions;
    readonly columns: HiddenPositions;
    readonly everyRow: boolean;
    readonly everyColumn: boolean;
}

/**
 * The rows and columns a worksheet hides (ADR-0731 §1): the rows the file layer reads as hidden, and the columns marked
 * hidden or given no width, as Excel hides a column either way. A Sheet shows at least one row and one column, so a file
 * that hides every one of either opens with them shown, and the Open Report says so.
 */
function hiddenOf(rowRuns: readonly XlsxRowRun[], columns: readonly XlsxColumn[]): FileHidden {
    const rows = HiddenPositions.of(rowRuns);
    const hiddenColumns = HiddenPositions.of(columns.filter(c => c.hidden || (c.width !== null && c.width <= 0)).map(c => ({ first: c.first, last: c.last })));
    const everyRow = rows.hasAll(0, SheetSize.excel.rows - 1);
    const everyColumn = hiddenColumns.hasAll(0, SheetSize.excel.columns - 1);
    return {
        rows: everyRow ? HiddenPositions.none : rows,
        columns: everyColumn ? HiddenPositions.none : hiddenColumns,
        everyRow,
        everyColumn,
    };
}

/** The columns' widths in the engine's unit, a run wherever adjacent columns share one; a width fitted to an entry (`bestFit`) is one an entry widened. */
function widths(columns: readonly XlsxColumn[]): SheetDocumentColumnWidth[] {
    const runs: SheetDocumentColumnWidth[] = [];
    for (const range of byFirst(columns)) {
        if (range.width === null) continue;
        const characters = readWidth(range.width);
        if (characters === undefined) continue;
        const kind = range.bestFit ? 'widenedByEntry' : 'setByUser';
        const last = runs.at(-1);
        if (last !== undefined && last.last === range.first - 1 && last.width === characters && last.kind === kind) {
            runs[runs.length - 1] = new SheetDocumentColumnWidth(last.first, range.last, characters, kind);
        } else {
            runs.push(new SheetDocumentColumnWidth(range.first, range.last, characters, kind));
        }
    }
    return runs;
}

function held(stored: string): string {
    return `=${stripPrefixes(stored)}`;
}

/** A range written `A1:B3` or `A1`, or `undefined` when it is not one. */
function rangeOf(text: string): CellRange | undefined {
    const colon = text.indexOf(':');
    const first = parseCell(colon < 0 ? text : text.slice(0, colon));
    const last = parseCell(colon < 0 ? text : text.slice(colon + 1));
    if (first === undefined || last === undefined) return undefined;
    return new CellRange(new CellAddress(first.row, first.column), new CellAddress(last.row, last.column));
}

/** What of a worksheet's conditional formatting is not carried (ADR-0770 section 6); its other rules are. */
function describeConditional(sheet: string, detail: string | undefined): string {
    switch (detail) {
        case 'dataBar': return `'${sheet}' has data bars ExSheet has no place for, which are not carried.`;
        case 'iconSet': return `'${sheet}' has icon sets ExSheet has no place for, which are not carried.`;
        case 'stdDev': return `Conditional formatting of '${sheet}' marks cells by standard deviations from the average, which is not carried.`;
        case 'formula': return `Conditional formatting of '${sheet}' judges by a Formula ExSheet does not read, or that names what it does not have, which is not carried.`;
        case 'look': return `Conditional formatting of '${sheet}' shows a part of its format ExSheet has no place for (a pattern or gradient fill, a diagonal border, a double underline, an automatic colour or the like); its rules are carried without it.`;
        case 'rule': return `'${sheet}' has conditional formatting of a kind ExSheet has no place for, which is not carried.`;
        case undefined:
        default: throw new Error('Internal: what of the conditional formatting is not carried is always named.');
    }
}

/** What of a worksheet's data validation is not carried (ADR-0773 section 8); its other rules are. */
function describeValidation(sheet: string, detail: string | undefined): string {
    switch (detail) {
        case 'formula': return `Data validation of '${sheet}' judges by a Formula ExSheet does not read, or that names what it does not have, which is not carried.`;
        case 'rule': return `'${sheet}' has data validation of a kind ExSheet has no place for, which is not carried.`;
        case 'message': return `Data validation of '${sheet}' has a message longer than Excel allows, which is not carried; its rules are carried without it.`;
        case 'imeMode': return `Data validation of '${sheet}' turns an input method on or off for its cells, which is not carried; its rules are carried without it.`;
        case undefined:
        default: throw new Error('Internal: what of the data validation is not carried is always named.');
    }
}

/** What of a worksheet's notes and comments is not carried (ADR-0776 section 6); the others are. */
function describeAnnotations(sheet: string, detail: string | undefined): string {
    switch (detail) {
        case 'look': return `Notes of '${sheet}' have text with a look of its own (a colour, bold, a slant or the like), which is not carried; they open as plain text.`;
        case 'shown': return `Notes of '${sheet}' are kept open over it in the file, which is not carried; each opens shown when its cell is rested on.`;
        case 'mention': return `Comments of '${sheet}' name people by an @; the names stay in the text, and who they were is not carried.`;
        case 'author': return `Comments of '${sheet}' are by people the file does not name; they open as written by "Author".`;
        case 'unread': return `'${sheet}' has notes or comments that could not be read (on no cell, a second on one cell, a reply to nothing, with no date, longer than a cell's text may be, or in a part of the file that is damaged), which are not carried.`;
        case undefined:
        default: throw new Error('Internal: what of the notes and comments is not carried is always named.');
    }
}

/** What an AutoFilter's criterion that is not carried filters by, as the Open Report names it (ADR-0733 §1). */
function criterionName(detail: string | undefined): string {
    switch (detail) {
        case 'top10': return 'Top 10';
        case 'colorFilter': return 'colour';
        case 'dynamicFilter': return 'a dynamic criterion (dates relative to today, or above or below average)';
        case 'iconFilter': return 'icon';
        case 'dateGroupItem': return 'dates listed by year, month or day';
        case 'filterColumn': return 'a column outside its range, or named twice';
        case undefined: throw new Error('Internal: a criterion that is not carried is always named.');
        default: return 'conditions of a kind ExSheet does not have';
    }
}

function describe(kind: NotCarriedKind, sheet: string, detail: string | undefined, richCells: number): string {
    const at = detail === undefined ? '' : detail;
    switch (kind) {
        case 'rowHeights':
            // Row heights are carried (ADR-0873 §6); what is said is those that cannot be.
            return `Rows of '${sheet}', the first ${at}, have a height no row can have (more than 0 and at most ${String(maxRowHeight)} points); they open as tall as a row can be, or fitted to their text.`;
        // Hidden rows and columns are carried (ADR-0731 §1); what is said is that every one was hidden.
        case 'hiddenRows': return `Every row of '${sheet}' is hidden in the file; a Sheet shows at least one, so its rows open shown.`;
        case 'hiddenColumns': return `Every column of '${sheet}' is hidden in the file; a Sheet shows at least one, so its columns open shown.`;
        case 'frozenPanes':
            // Frozen panes are carried (ADR-0730 §5); what is said is how they were not.
            if (detail === 'split') return `'${sheet}' has its window split into panes, which are not carried; it opens unsplit.`;
            return `The frozen panes of '${sheet}' begin below its first row or right of its first column; the rows and columns before them open frozen too.`;
        case 'mergedCells':
            // Merged Cells are carried (ADR-0877 section 7); these are the ones that are not.
            if (detail === 'shared') return `'${sheet}' has merged cells that share a cell, which Excel repairs a file for; it opens with none of its cells merged.`;
            if (detail === 'unread') return `'${sheet}' names merged cells by a reference that is no range of its cells; they open unmerged.`;
            return `Merged cells of '${sheet}', the first ${at}, hold values or notes under the one shown, which a formula would count and no reader see, or lie over a table; they open unmerged, each in its own cell.`;
        case 'conditionalFormatting': return describeConditional(sheet, detail);
        case 'dataValidation': return describeValidation(sheet, detail);
        case 'notesAndComments': return describeAnnotations(sheet, detail);
        case 'hyperlinks': return `'${sheet}' has hyperlinks; their cells' text is carried, the links are not.`;
        case 'picturesAndCharts': return `'${sheet}' has pictures, charts, shapes or controls, which are not carried.`;
        case 'protection':
            // The protection itself is carried; these are the parts of it ExSheet's has no place for (ADR-0650).
            if (detail === 'password') return `'${sheet}' is protected with a password in the file; it opens protected, and the password is not carried.`;
            if (detail === 'allowances') {
                return `The protection of '${sheet}' allows or refuses other things than Excel's defaults (formatting, inserting, sorting, selecting and the like); it opens protected as ExSheet protects a Sheet, and those settings are not carried.`;
            }
            return `'${sheet}' has ranges users may edit while it is protected, which are not carried.`;
        case 'hiddenFormulas': return `Cells of '${sheet}', the first at ${at}, hide their Formulas while the Sheet is protected, which is not carried; they open showing them.`;
        case 'printSettings':
            return `'${sheet}' has print settings beyond Excel's defaults (margins, a header or footer, page breaks, a print area, a scale or the like), which are not carried.`;
        case 'view':
            return `'${sheet}' has view settings (hidden gridlines, headings, zeros or outline symbols, Formulas shown, right to left, a zoom or a page layout), which are not carried.`;
        case 'autoFilter':
            // The AutoFilter is carried (ADR-0733 §1); what is said is what of it, or of a sort, is not.
            if (detail === 'sortState') return `'${sheet}' keeps the state of a sort, which is not carried; its rows open in the order the file holds them.`;
            if (detail === 'hiddenButton') return `The AutoFilter of '${sheet}' hides the button of some of its columns, which is not carried; each of its columns shows one.`;
            if (detail === 'range') return `'${sheet}' has an AutoFilter over no rows below its header, which is not carried; the rows the file hides open hidden.`;
            if (detail === undefined) throw new Error('Internal: what of an AutoFilter is not carried is always named.');
            return `The AutoFilter of '${sheet}' holds ${detail} ExSheet has no place for, which is not carried.`;
        case 'autoFilterCriterion':
            return `A column of the AutoFilter of '${sheet}' filters by ${criterionName(detail)}, which is not carried; the column opens with no criterion.`;
        case 'slicers': return `'${sheet}' has slicers or timelines, which are not carried.`;
        case 'richText':
            return `${String(richCells)} cell(s) of '${sheet}', the first ${at}, hold rich text: the text is carried, the runs' own formatting is not.`;
        case 'defaultColumnWidth':
            return `'${sheet}' has a default column width of its own, which is not carried; its columns without a width of their own open at the default width.`;
        case 'fontNamesAndSizes':
            return `Cells of '${sheet}', the first at ${at}, name a typeface or a size a Font cannot have: a size outside 1 to 409 points opens at the nearest of the two, and a name that is blank or longer than 31 characters in the Workbook's Normal Font.`;
        case 'verticalAlignment':
            return `Cells of '${sheet}', the first at ${at}, are justified or distributed over their row's height, which is not carried; they open wrapped, at the bottom.`;
        case 'textLayout':
            return `Cells of '${sheet}', the first at ${at}, rotate or shrink their text, or indent it by more than ${String(maxIndent)} steps, which is not carried.`;
        case 'horizontalAlignment':
            return `Cells of '${sheet}', the first at ${at}, are aligned to fill, justify or distribute, which is not carried; they open aligned as General, wrapped where they were justified or distributed.`;
        case 'underline': return `Cells of '${sheet}', the first at ${at}, are underlined twice or for accounting; they open with a single underline.`;
        case 'patternFills':
            return `Cells of '${sheet}', the first at ${at}, have a pattern or gradient fill, or a solid fill of no colour, which is not carried; they open with no Fill.`;
        case 'diagonalBorders': return `Cells of '${sheet}', the first at ${at}, have diagonal borders, which are not carried; their four sides are.`;
        case 'numberFormat': return `'${sheet}' has cells in the Number Format '${at}', which ExSheet does not read; they open in General, marked.`;
        // Said of the workbook, never of a Sheet's elements; an element the file layer names is said by its name.
        case 'chartSheet':
        case 'dataConnections':
        case 'definedName':
        case 'externalLinks':
        case 'macros':
        case 'hiddenSheet':
        case 'sheetProperties':
        case 'other':
        case 'pivotTables':
        case 'themeColours':
        case 'excelTable':
        case 'tableStyles':
        default:
            return `'${sheet}' holds <${at}>, which is not carried.`;
    }
}
