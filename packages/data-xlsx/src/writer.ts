// An .xlsx workbook written as a stream (ADR-0330 §1), as ExGrid.Data.Xlsx's XlsxWriter writes it, part for part and
// character for character: each worksheet's cells go into the package as they are written, row by row, and the parts
// that need every sheet — the shared strings, the styles, the workbook part, the relationships and the content types —
// at `complete`. Each part is deflated as it is written, so the package waits in memory compressed.

import { columnName, formatCell, maxColumns, maxOutlineLevel, maxRows } from './cell-reference';
import { standsInExtension, type XlsxConditionalFormat, type XlsxDifferentialFormat } from './conditional-format';
import { checkedConditionalFormat, writeConditionalFormats, writeDifferentialFormat, writeExtensionConditionalFormats, type PlacedConditionalFormat } from './conditional-format-write';
import type { XlsxCommentThread, XlsxNote } from './comments';
import {
    checkedNote, checkedThread, CommentIds, hasThreads, placeOfComment, shapeBlocks, writeCommentsDrawing, writeCommentsPart, writeThreadedComments,
    type PlacedComment, type SheetComments,
} from './comments-write';
import { checkedDataValidation, writeDataValidations, writeExtensionDataValidations, type XlsxDataValidation } from './data-validation';
import { equalsIgnoreCase, grouped, roundTrip } from './invariant';
import {
    autoFilterReference, isValidTableName, mergedCellReference, tableLastDataRow, tableLastRow, tableReference,
    type XlsxAutoFilter, type XlsxCellInput, type XlsxColumnInput, type XlsxFormulaInput, type XlsxFrozenPanes, type XlsxMergedCell, type XlsxOutline, type XlsxOutlineRun, type XlsxPivotTable, type XlsxRow, type XlsxRowHeightRun, type XlsxRowRun, type XlsxSheetVisibility, type XlsxTable, type XlsxTableStyle,
} from './model';
import {
    commentsContent, commentsType, contentTypesNamespace, dynamicArrayExtension, mainNamespace, officeDocumentType, packageRelationshipsNamespace,
    personContent, personType, pivotCacheContent, pivotCacheType, pivotTableContent, pivotTableType, relationshipsContent, relationshipsNamespace, sharedStringsContent, sharedStringsType, sheetMetadataContent,
    sheetMetadataType, stylesContent, stylesType, tableContent, tableType, threadedCommentsContent, threadedCommentType, vmlDrawingContent,
    vmlDrawingType, workbookContent, worksheetContent, worksheetType,
} from './names';
import { checkMergedCells, writeMergedCells } from './merged-cells';
import { defaultMaxUncompressedBytes } from './pacer';
import { defaultStyles, firstCustomNumberFormat, type XlsxColor, type XlsxStyles } from './styles';
import { writeText } from './string-item';
import { writeColor, writeStyles } from './styles-writer';
import { carries, encodeXString } from './x-string';
import { XlsxError } from './xlsx-error';
import { XmlTextWriter } from './xml-writer';
import { ZipWriter, type ZipEntryWriter } from './zip-write';
import { foldCase } from './text-casing';
import { elementAt } from './must';

/** A defined name to write. */
export interface XlsxDefinedNameInput {
    /** The name, as `Rate`, or a built-in one such as `_xlnm.Print_Area`. */
    readonly name: string;
    /** What it refers to, as a Formula's text. */
    readonly text: string;
    /** The index of the sheet it is local to; none, for a name of the whole workbook, when left out. */
    readonly localSheet?: number | null;
    /** Whether it is hidden; false when left out. */
    readonly hidden?: boolean;
}

/** What a written workbook says of itself, beside its sheets. A key left out takes the default its comment names. */
export interface XlsxWriteOptions {
    /** The styles the cells' style indexes point into; `defaultStyles` when left out. */
    readonly styles?: XlsxStyles;
    /** The index of the sheet the workbook shows when it opens; 0 when left out. */
    readonly activeSheet?: number;
    /** Whether the workbook counts dates from 1904; the serials written are the caller's. False when left out. */
    readonly date1904?: boolean;
    /** Whether the workbook asks to be calculated in full when Excel opens it (`fullCalcOnLoad`): every Formula is written
     * with its Value, and Excel computes them again (ADR-0330 §6). False when left out. */
    readonly fullCalculationOnLoad?: boolean;
    /** The defined names the workbook part writes; none when left out. */
    readonly definedNames?: readonly XlsxDefinedNameInput[];
    /**
     * The uncompressed bytes the package's parts may hold together, 1 to 1 GiB; 1 GiB, the most a file is read with by
     * default, when left out, so that what is written opens again. A write that would go past it is refused by name
     * (`XlsxError`, `tooLarge`), naming the part, and the sheet, it met; the workbook is then abandoned.
     */
    readonly maxUncompressedBytes?: number;
}

/** The text a part's writer gathers before it is counted and deflated. */
const pieceLength = 64 * 1024;

/** The cells `writeAll` writes between two flushes. */
const writeBatch = 4096;

const encoder = new TextEncoder();

/** The defined name Excel gives an AutoFilter's range, local to its sheet and hidden. */
const filterDatabase = '_xlnm._FilterDatabase';

/** A cell's place with both parts made absolute, as `$A$1`. */
function absolute(row: number, column: number): string {
    return `$${columnName(column)}$${String(row + 1)}`;
}

/** Whether `text` holds a character below U+0020. */
function hasControl(text: string): boolean {
    for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) < 0x20) return true;
    return false;
}

/** What a sheet's writer asks of the workbook's. */
interface WorkbookSide {
    readonly styles: XlsxStyles;
    share(text: string): number;
    dynamicArray(): void;
    addTable(sheet: number, table: XlsxTable): string;
    /** Keeps the ids of a thread's comments, or refuses one that another comment of the workbook has, keeping none. */
    takeCommentIds(ids: readonly string[], at: string): void;
    /** Records what a sheet says about its cells, once it ends: the id of the relationship its `legacyDrawing` names. */
    addComments(comments: SheetComments): string;
    addPivotTable(sheet: number, table: XlsxPivotTable): void;
    /** Records the AutoFilter of the sheet `sheet`, whose `_xlnm._FilterDatabase` the workbook part names. */
    addAutoFilter(sheet: number, filter: XlsxAutoFilter): void;
    /** The index `format` has among the styles' differential formats, added where it is new. */
    differential(format: XlsxDifferentialFormat): number;
    /** The id a differential format's Number Format is written under: the styles' own, or one after theirs. */
    readonly numberFormatId: (code: string) => number;
    /** Counts and deflates a piece of a part's text, or refuses it past the limit. */
    put(entry: ZipEntryWriter, text: string, part: string, sheet: string | undefined): void;
    checkUsable(): void;
}

/**
 * Writes an `.xlsx` workbook as a stream (ADR-0330 §1): each worksheet's cells go into the package as they are written,
 * and the parts that need every sheet at `complete`. Made by `createXlsxWriter`.
 */
export interface XlsxWriter {
    /**
     * Begins the next worksheet, after the ones before it, ending the one being written. Its cells are then written in the
     * order of the sheet: row by row, left to right.
     * @param name - The sheet's name: 1 to 31 characters, none of `[ ] : * ? / \` and no control character or half of a
     * surrogate pair, not beginning or ending with `'`, and no other sheet's in any case.
     * @param columns - The column widths: ranges that do not overlap, each naming a cell format the styles hold.
     * @param visibility - Whether the sheet is shown; `visible` when left out.
     * @param frozen - The rows and columns the sheet's view freezes; none when left out.
     * @param hiddenRows - The rows the sheet hides, as runs in order that do not overlap; none when left out. A hidden row
     * is written whether or not it holds a cell; where more rows are hidden than shown, the sheet hides its rows by default
     * (`zeroHeight`) and lists those shown instead, as Excel writes a sheet whose unused rows are hidden.
     * @param tabColor - The colour of the sheet's tab (`<sheetPr><tabColor>`); none when left out.
     * @param outline - The groups of the sheet's rows, and on which side of a group its summary stands; none when left out. A
     * grouped row is written whether or not it holds a cell.
     * @param rowHeights - The rows whose height is set by hand, as runs in order that do not overlap, each with its height
     * in points, more than 0 and at most 409.5; none when left out. Each is written whether or not it holds a cell; where
     * they are more than the rest, the height most of them have is written as every row's (`sheetFormatPr`'s
     * `customHeight`), as Excel writes a sheet whose rows are all given one, and a row given none is listed at 15 points
     * without `customHeight`, one Excel fits to its text again.
     */
    addSheet(name: string, columns?: readonly XlsxColumnInput[], visibility?: XlsxSheetVisibility, frozen?: XlsxFrozenPanes,
        hiddenRows?: readonly XlsxRowRun[], tabColor?: XlsxColor, outline?: XlsxOutline, rowHeights?: readonly XlsxRowHeightRun[]): XlsxSheetWriter;
    /** Ends the last worksheet, writes the parts that need every sheet, and returns the package. The workbook needs a sheet,
     * and the options' active sheet must name one of them. */
    complete(): Promise<Blob>;
    /** Abandons a workbook not completed, writing nothing more. */
    abandon(): Promise<void>;
}

/**
 * One worksheet being written (`XlsxWriter.addSheet`): its cells, row by row and left to right. A cell out of that order,
 * or one written twice, is refused.
 */
export interface XlsxSheetWriter {
    /** The sheet's name. */
    readonly name: string;
    /**
     * Protects the sheet, at any time before it ends: it is written with a `sheetProtection` element whose `sheet`,
     * `objects` and `scenarios` are 1, as Excel writes a sheet protected with its defaults and no password. A cell is then
     * locked unless its cell format's protection says otherwise.
     */
    protect(): void;
    /**
     * Adds an Excel Table over cells of this sheet (`tableParts`, and a table part of its own), before the first cell of its
     * header's row is written. Each cell of its header must then be written, as text equal to its column's name (a shared
     * or inline string, no Formula), or the cell, or the sheet's end, is refused; its rows of data hold whatever is written
     * there. A table whose name is another table's or a defined name's in the workbook, in any case, or that overlaps
     * another table of the sheet, is refused.
     */
    addTable(table: XlsxTable): void;
    /**
     * Adds a PivotTable to this sheet, at any time before it ends: its definition's part, its cache's, and what names them
     * in the sheet and the workbook. The cells under it are written as any others: a reader that does not compute it shows
     * them. A part whose text is not one element of the kind it is given as is refused.
     */
    addPivotTable(table: XlsxPivotTable): void;
    /**
     * Gives the sheet its AutoFilter, at any time before it ends (ECMA-376 Part 1, §18.3.1.2): an `autoFilter` element
     * after the cells, and the hidden `_xlnm._FilterDatabase` Excel names its range by. The rows it filters out are the
     * caller's to write hidden (`addSheet`'s `hiddenRows`), as Excel writes them. A second AutoFilter, a range outside the
     * sheet or of one row, a column outside it or filtered twice, a value list or condition the file cannot carry, or an
     * AutoFilter over an Excel Table of the sheet (which has its own) is refused.
     */
    autoFilter(filter: XlsxAutoFilter): void;
    /**
     * Adds a conditional format to the sheet, at any time before it ends (ECMA-376 Part 1, §18.3.1.18): the rules are
     * written after the cells in the order they are added, each judged by its own `priority`, and one that is an
     * extension (`isExtension`, as a rule whose Formula reads another sheet is) into the worksheet's extension list. What
     * a rule paints with is written among the styles' differential formats. Ranges outside the sheet, a rule without what
     * its type needs, or text the file cannot carry is refused.
     */
    addConditionalFormat(format: XlsxConditionalFormat): void;
    /**
     * Adds a data validation to the sheet, at any time before it ends (ECMA-376 Part 1, §18.3.1.32): they are written after the
     * cells in the order they are added, and one that is an extension (`isExtension`, as one whose Formula reads another
     * sheet is) into the worksheet's extension list. Excel gives a cell at most one, which is the caller's to keep. Ranges
     * outside the sheet, operands its type and operator do not take, or text the file cannot carry is refused.
     */
    addDataValidation(validation: XlsxDataValidation): void;
    /**
     * Adds a Note to a cell, at any time before the sheet ends (ECMA-376 Part 1, §18.7.3): a comment in the sheet's comments
     * part, and in its drawing a box beside the cell, as high as the text needs, hidden unless `isOpen`. Where the text begins
     * with the author's name and a colon on a line of their own, that line is in bold, as Excel begins one. A cell has one Note or
     * one thread; a second, a cell outside the sheet, or text the file cannot carry is refused.
     */
    addNote(note: XlsxNote): void;
    /**
     * Adds a thread of comments to a cell, at any time before the sheet ends ([MS-XLSX] 2.6.204): in a part of its own, its
     * authors in the workbook's list of persons, and in the comments part what Excel leaves there for versions that know no
     * threads. A comment with no `id` is given one made from its place. A thread with no comment, a comment with no author or no
     * moment, an id that is no GUID in braces or is another comment's in the workbook, or what `addNote` refuses is refused.
     */
    addCommentThread(thread: XlsxCommentThread): void;
    /**
     * Gives the sheet its Merged Cells, all of them, at any time before it ends (ECMA-376 Part 1, §18.3.1.55): a `mergeCells`
     * element after the cells. What the cells beneath one hold is written as any cell's, and Excel hides it. A second list, a
     * Merged Cell of one cell or outside the sheet, two that share a cell, or one over an Excel Table of the sheet is refused:
     * Excel repairs such a file by dropping them.
     */
    mergeCells(cells: readonly XlsxMergedCell[]): void;
    /** Begins `row` with the cell format of its own that its empty cells take (`customFormat`), after every row written
     * before it; the row's cells, if any, are then written as any others. A row written before, or one that already holds
     * a cell, is refused. */
    writeRow(row: XlsxRow): void;
    /** Writes `cell`, after every cell written before it in the sheet's order. A shared string is written from its `text`
     * into the workbook's shared strings, whatever its `value` says. */
    write(cell: XlsxCellInput): void;
    /** Writes every cell of `cells` in turn, flushing between batches. */
    writeAll(cells: Iterable<XlsxCellInput>): Promise<void>;
    /** Awaits the deflating of what is written so far, so that memory holds it compressed: call it between batches of a
     * large sheet. */
    flush(): Promise<void>;
}

class WorkbookWriter implements XlsxWriter {
    readonly #zip = new ZipWriter();
    readonly #styles: XlsxStyles;
    readonly #activeSheet: number;
    readonly #date1904: boolean;
    readonly #fullCalculation: boolean;
    readonly #definedNames: readonly XlsxDefinedNameInput[];
    readonly #max: number;
    readonly #sheets: { readonly name: string; readonly visibility: XlsxSheetVisibility }[] = [];
    readonly #sharedIndex = new Map<string, number>();
    readonly #shared: string[] = [];
    readonly #tables: { readonly sheet: number; readonly table: XlsxTable }[] = [];
    readonly #comments: SheetComments[] = [];
    readonly #commentIds = new Set<string>();
    readonly #pivots: { readonly sheet: number; readonly table: XlsxPivotTable }[] = [];
    readonly #autoFilters = new Map<number, XlsxAutoFilter>();
    readonly #differential: XlsxDifferentialFormat[] = [];
    readonly #differentialAt = new Map<string, number>();
    readonly #numberFormatIds = new Map<string, number>();
    readonly #closing: Promise<void>[] = [];
    readonly #side: WorkbookSide;
    #current: SheetWriter | undefined;
    #completed = false;
    #refused = false;
    #sharedReferences = 0;
    #uncompressed = 0;
    #dynamic = false;

    constructor(options: XlsxWriteOptions = {}) {
        this.#styles = options.styles === undefined ? defaultStyles : options.styles;
        this.#activeSheet = options.activeSheet === undefined ? 0 : whole(options.activeSheet, 'The active sheet');
        this.#date1904 = options.date1904 === true;
        this.#fullCalculation = options.fullCalculationOnLoad === true;
        this.#definedNames = options.definedNames === undefined ? [] : [...options.definedNames];
        this.#max = options.maxUncompressedBytes === undefined ? defaultMaxUncompressedBytes : options.maxUncompressedBytes;
        if (!Number.isInteger(this.#max) || this.#max < 1 || this.#max > defaultMaxUncompressedBytes) {
            throw new RangeError(`MaxUncompressedBytes is 1 to ${grouped(defaultMaxUncompressedBytes)}.`);
        }
        validateStyles(this.#styles);
        validateNames(this.#definedNames);
        let nextNumberFormat = firstCustomNumberFormat;
        for (const [id, code] of this.#styles.numberFormats) {
            nextNumberFormat = Math.max(nextNumberFormat, id + 1);
            // Of two ids the styles give one code, the lower: the C# writer's.
            const held = this.#numberFormatIds.get(code);
            this.#numberFormatIds.set(code, held === undefined ? id : Math.min(held, id));
        }
        this.#side = {
            styles: this.#styles,
            share: text => {
                this.#sharedReferences++;
                let at = this.#sharedIndex.get(text);
                if (at === undefined) {
                    at = this.#shared.length;
                    this.#shared.push(text);
                    this.#sharedIndex.set(text, at);
                }
                return at;
            },
            dynamicArray: () => {
                this.#dynamic = true;
            },
            addTable: (sheet, table) => this.#addTable(sheet, table),
            takeCommentIds: (ids, at) => {
                const twice = ids.find((id, i) => this.#commentIds.has(foldCase(id)) || ids.findIndex(other => foldCase(other) === foldCase(id)) < i);
                if (twice !== undefined) throw new TypeError(`A comment on ${at} has the id ${twice}, which another comment of the workbook has.`);
                for (const id of ids) this.#commentIds.add(foldCase(id));
            },
            addComments: comments => {
                this.#comments.push(comments);
                return `rId${String(this.#tables.filter(t => t.sheet === comments.sheet).length + 1)}`;
            },
            addPivotTable: (sheet, table) => {
                checkPivotPart(table.definition, 'pivotTableDefinition');
                checkPivotPart(table.cache, 'pivotCacheDefinition');
                this.#pivots.push({ sheet, table });
            },
            addAutoFilter: (sheet, filter) => {
                if (this.#definedNames.some(n => equalsIgnoreCase(n.name, filterDatabase) && n.localSheet === sheet)) {
                    throw new TypeError(`The sheet ${String(sheet)} is given its own ${filterDatabase}; the writer names the range of its AutoFilter itself.`);
                }
                this.#autoFilters.set(sheet, filter);
            },
            differential: format => {
                // Two formats written as the same text are one.
                const w = new XmlTextWriter();
                writeDifferentialFormat(w, 'dxf', format, code => this.#side.numberFormatId(code));
                const text = w.take();
                let at = this.#differentialAt.get(text);
                if (at === undefined) {
                    at = this.#differential.length;
                    this.#differential.push(format);
                    this.#differentialAt.set(text, at);
                }
                return at;
            },
            numberFormatId: code => {
                let id = this.#numberFormatIds.get(code);
                if (id === undefined) {
                    id = nextNumberFormat++;
                    this.#numberFormatIds.set(code, id);
                }
                return id;
            },
            put: (entry, text, part, sheet) => this.#put(entry, text, part, sheet),
            checkUsable: () => {
                if (this.#refused) throw new Error('The workbook was refused as too large and is abandoned: nothing more is written to it.');
            },
        };
    }

    /**
     * Begins the next worksheet, after the ones before it, ending the one being written. Its cells are then written in the
     * order of the sheet: row by row, left to right.
     * @param name - The sheet's name: 1 to 31 characters, none of `[ ] : * ? / \` and no control character or half of a
     * surrogate pair, not beginning or ending with `'`, and no other sheet's in any case.
     * @param columns - The column widths: ranges that do not overlap, each naming a cell format the styles hold.
     * @param visibility - Whether the sheet is shown; `visible` when left out.
     * @param frozen - The rows and columns the sheet's view freezes; none when left out.
     * @param hiddenRows - The rows the sheet hides, as runs in order that do not overlap; none when left out. A hidden row
     * is written whether or not it holds a cell; where more rows are hidden than shown, the sheet hides its rows by default
     * (`zeroHeight`) and lists those shown instead, as Excel writes a sheet whose unused rows are hidden.
     * @param tabColor - The colour of the sheet's tab (`<sheetPr><tabColor>`); none when left out.
     * @param outline - The groups of the sheet's rows, and on which side of a group its summary stands; none when left out. A
     * grouped row is written whether or not it holds a cell.
     * @param rowHeights - The rows whose height is set by hand, as runs in order that do not overlap, each with its height
     * in points, more than 0 and at most 409.5; none when left out. Each is written whether or not it holds a cell; where
     * they are more than the rest, the height most of them have is written as every row's (`sheetFormatPr`'s
     * `customHeight`), as Excel writes a sheet whose rows are all given one, and a row given none is listed at 15 points
     * without `customHeight`, one Excel fits to its text again.
     */
    addSheet(name: string, columns: readonly XlsxColumnInput[] = [], visibility: XlsxSheetVisibility = 'visible', frozen?: XlsxFrozenPanes,
        hiddenRows: readonly XlsxRowRun[] = [], tabColor?: XlsxColor, outline?: XlsxOutline,
        rowHeights: readonly XlsxRowHeightRun[] = []): XlsxSheetWriter {
        this.#checkOpen();
        this.#checkName(name);
        if (frozen !== undefined) {
            if (!Number.isInteger(frozen.rows) || !Number.isInteger(frozen.columns) || frozen.rows < 0 || frozen.columns < 0
                || frozen.rows >= maxRows || frozen.columns >= maxColumns) {
                throw new TypeError(`The frozen panes, ${String(frozen.rows)} rows and ${String(frozen.columns)} columns, lie outside the sheet.`);
            }
            if (frozen.rows === 0 && frozen.columns === 0) throw new TypeError('Frozen panes freeze at least one row or one column.');
        }
        checkRuns(hiddenRows, 'hidden rows');
        checkRuns(rowHeights, 'rows given a height');
        for (const run of rowHeights) {
            if (!(run.height > 0 && run.height <= maxRowHeight)) {
                throw new TypeError(`The rows ${String(run.first)} to ${String(run.last)} are given the height ${String(run.height)}; a row's is more than 0 and at most ${String(maxRowHeight)} points.`);
            }
        }
        // A copy, so that a list the caller changes afterwards cannot change what is written.
        const rowOutline = outline?.rows === undefined ? [] : outline.rows.map(run => Object.freeze({ ...run }));
        let outlineLast = -1;
        for (const run of rowOutline) {
            const range = `${String(run.first)} to ${String(run.last)}`;
            if (!Number.isInteger(run.first) || !Number.isInteger(run.last) || run.first < 0 || run.last < run.first || run.last >= maxRows) {
                throw new TypeError(`The grouped rows ${range} lie outside the sheet's rows.`);
            }
            if (run.first <= outlineLast) throw new TypeError(`The grouped rows ${range} come before or overlap others, which end at ${String(outlineLast)}.`);
            checkLevel(run.level, `The grouped rows ${range} are`);
            outlineLast = run.last;
        }
        const sorted = columns.toSorted((a, b) => a.first - b.first);
        let last = -1;
        for (const c of sorted) {
            const style = c.styleIndex === undefined ? 0 : c.styleIndex;
            const range = `${String(c.first)} to ${String(c.last)}`;
            if (!Number.isInteger(c.first) || !Number.isInteger(c.last) || c.first < 0 || c.last < c.first || c.last >= maxColumns) {
                throw new TypeError(`The column range ${range} lies outside the sheet's columns.`);
            }
            if (c.first <= last) throw new TypeError(`The column range ${range} overlaps another, which ends at ${String(last)}.`);
            if (!Number.isInteger(style) || style < 0 || style >= this.#styles.cellFormats.length) {
                throw new TypeError(`The column range ${range} names the cell format ${String(style)}, which the styles do not hold.`);
            }
            if (c.outlineLevel !== undefined) checkLevel(c.outlineLevel, `The column range ${range} is`);
            last = c.last;
        }
        this.#endCurrent();
        const index = this.#sheets.length;
        this.#sheets.push({ name, visibility });
        const part = `xl/worksheets/sheet${String(index + 1)}.xml`;
        this.#current = new SheetWriter(this.#side, index, name, part, this.#zip.entry(part), sorted, index === this.#activeSheet, frozen,
            Object.freeze([...hiddenRows]), Object.freeze([...rowHeights]), tabColor, { rows: rowOutline, summaryAbove: outline?.summaryAbove === true, summaryLeft: outline?.summaryLeft === true }, closing => this.#closing.push(closing));
        return this.#current;
    }

    /**
     * Ends the last worksheet, writes the parts that need every sheet, and returns the package. The workbook needs a sheet,
     * and the options' active sheet must name one of them.
     */
    async complete(): Promise<Blob> {
        this.#checkOpen();
        if (this.#sheets.length === 0) throw new Error('A workbook holds at least one sheet; add one before completing it.');
        if (this.#activeSheet < 0 || this.#activeSheet >= this.#sheets.length) {
            throw new Error(`The active sheet ${String(this.#activeSheet)} is not one of the workbook's ${String(this.#sheets.length)} sheets.`);
        }
        // Completed from here, whatever happens: nothing more is written.
        this.#completed = true;
        this.#endCurrent();
        this.#current = undefined;
        const dynamic = this.#dynamic;
        if (this.#shared.length > 0) this.#part('xl/sharedStrings.xml', w => this.#writeSharedStrings(w));
        this.#part('xl/styles.xml', w => writeStyles(w, this.#styles, this.#differential, this.#side.numberFormatId));
        if (dynamic) this.#part('xl/metadata.xml', writeMetadata);
        this.#tables.forEach(({ table }, i) => {
            const id = i + 1;
            this.#part(`xl/tables/table${String(id)}.xml`, w => writeTable(w, table, id));
        });
        this.#pivots.forEach(({ table }, i) => {
            const id = String(i + 1);
            this.#part(`xl/pivotCache/pivotCacheDefinition${id}.xml`, w => w.raw(table.cache));
            this.#part(`xl/pivotTables/pivotTable${id}.xml`, w => w.raw(table.definition));
            this.#part(`xl/pivotTables/_rels/pivotTable${id}.xml.rels`, w => writeRelationships(w, [[pivotCacheType, `../pivotCache/pivotCacheDefinition${id}.xml`]]));
        });
        this.#writeComments();
        for (const sheet of new Set([...this.#tables, ...this.#comments, ...this.#pivots].map(t => t.sheet))) {
            this.#part(`xl/worksheets/_rels/sheet${String(sheet + 1)}.xml.rels`, w => this.#writeSheetRelationships(w, sheet));
        }
        this.#part('xl/workbook.xml', w => this.#writeWorkbook(w));
        this.#part('xl/_rels/workbook.xml.rels', w => this.#writeWorkbookRelationships(w, dynamic));
        this.#part('_rels/.rels', writeRootRelationships);
        this.#part('[Content_Types].xml', w => this.#writeContentTypes(w, dynamic));
        await Promise.all(this.#closing);
        return this.#zip.finish();
    }

    /** Abandons a workbook not completed, writing nothing more. */
    async abandon(): Promise<void> {
        this.#completed = true;
        this.#current?.abandon();
        this.#current = undefined;
        // What was being deflated is let finish; it is dropped with the writer.
        await Promise.allSettled(this.#closing);
    }

    #checkOpen(): void {
        this.#side.checkUsable();
        if (this.#completed) throw new Error('The workbook is completed or abandoned: nothing more is written to it.');
    }

    #endCurrent(): void {
        this.#current?.end();
    }

    #put(entry: ZipEntryWriter, text: string, part: string, sheet: string | undefined): void {
        this.#side.checkUsable();
        const bytes = encoder.encode(text);
        this.#uncompressed += bytes.length;
        if (this.#uncompressed > this.#max) {
            this.#refused = true;
            throw new XlsxError('tooLarge',
                `The workbook would hold more than the ${grouped(this.#max)} uncompressed bytes a file is written with (XlsxWriteOptions.MaxUncompressedBytes).`,
                { part, sheet });
        }
        entry.write(bytes);
    }

    /** The parts of the sheets' Notes and threads, numbered in the order of the sheets that have any. */
    #writeComments(): void {
        if (this.#comments.length === 0) return;
        const ids = new CommentIds(this.#comments);
        let block = 1;
        let threads = 0;
        this.#comments.forEach((comments, i) => {
            const at = String(i + 1);
            const first = block;
            block += shapeBlocks(comments.placed.length);
            this.#part(`xl/comments${at}.xml`, w => writeCommentsPart(w, comments, ids));
            // The drawing is the one part Excel writes with no declaration, as it is no part of the format's own.
            this.#part(`xl/drawings/vmlDrawing${at}.vml`, w => writeCommentsDrawing(w, comments, ids, first), false);
            if (hasThreads(comments)) this.#part(`xl/threadedComments/threadedComment${String(++threads)}.xml`, w => writeThreadedComments(w, comments, ids));
        });
        if (threads > 0) this.#part('xl/persons/person.xml', w => ids.writePersons(w));
    }

    #part(name: string, write: (w: XmlTextWriter) => void, declared = true): void {
        const entry = this.#zip.entry(name);
        const w = new XmlTextWriter();
        if (declared) w.startDocument();
        write(w);
        this.#put(entry, w.take(), name, undefined);
        this.#closing.push(entry.close());
    }

    /** Records a table on the sheet `sheet`, checked against every other table and defined name of the workbook: the id of
     * the relationship the sheet's `tablePart` names. */
    #addTable(sheet: number, table: XlsxTable): string {
        checkTable(table);
        if (this.#tables.some(t => equalsIgnoreCase(t.table.name, table.name)) || this.#definedNames.some(n => equalsIgnoreCase(n.name, table.name))) {
            throw new TypeError(`The workbook already has a table or a defined name named '${table.name}', in some case.`);
        }
        const own = this.#tables.filter(t => t.sheet === sheet).map(t => t.table);
        const other = own.find(t => overlaps(t, table));
        if (other !== undefined) {
            throw new TypeError(`The table '${table.name}' (${tableReference(table)}) overlaps the table '${other.name}' (${tableReference(other)}).`);
        }
        this.#tables.push({ sheet, table });
        return `rId${String(own.length + 1)}`;
    }

    #checkName(name: string): void {
        if (typeof name !== 'string') throw new TypeError("A sheet's name is text.");
        if (name.length === 0 || name.length > 31) throw new TypeError(`A sheet's name is 1 to 31 characters; '${name}' is ${String(name.length)}.`);
        if (!carries(name, false) || hasControl(name)) {
            throw new TypeError("A sheet's name holds no control character and no half of a surrogate pair, which XML cannot carry.");
        }
        if (/[[\]:*?/\\]/.test(name)) throw new TypeError(`A sheet's name holds none of [ ] : * ? / \\; '${name}' does.`);
        if (name.startsWith("'") || name.endsWith("'")) throw new TypeError(`A sheet's name does not begin or end with an apostrophe; '${name}' does.`);
        if (this.#sheets.some(s => equalsIgnoreCase(s.name, name))) throw new TypeError(`The workbook already has a sheet named '${name}', in some case.`);
    }

    #writeSharedStrings(w: XmlTextWriter): void {
        w.start('sst', mainNamespace);
        w.attribute('count', String(this.#sharedReferences));
        w.attribute('uniqueCount', String(this.#shared.length));
        for (const text of this.#shared) {
            w.start('si');
            writeText(w, text);
            w.end();
        }
        w.end();
    }

    #writeSheetRelationships(w: XmlTextWriter, sheet: number): void {
        // The tables come first: a sheet's tablePart names its own by the id it was given.
        const targets: (readonly [string, string])[] = [];
        this.#tables.forEach((t, i) => {
            if (t.sheet === sheet) targets.push([tableType, `../tables/table${String(i + 1)}.xml`]);
        });
        // The drawing first of the comments' parts: the sheet names it by the id after its tables'.
        const at = this.#comments.findIndex(comments => comments.sheet === sheet);
        if (at >= 0) {
            targets.push([vmlDrawingType, `../drawings/vmlDrawing${String(at + 1)}.vml`], [commentsType, `../comments${String(at + 1)}.xml`]);
            const threads = this.#comments.slice(0, at + 1).filter(hasThreads).length;
            if (hasThreads(elementAt(this.#comments, at))) targets.push([threadedCommentType, `../threadedComments/threadedComment${String(threads)}.xml`]);
        }
        this.#pivots.forEach((p, i) => {
            if (p.sheet === sheet) targets.push([pivotTableType, `../pivotTables/pivotTable${String(i + 1)}.xml`]);
        });
        writeRelationships(w, targets);
    }

    #writeWorkbook(w: XmlTextWriter): void {
        w.start('workbook', mainNamespace);
        w.attribute('xmlns:r', relationshipsNamespace);
        if (this.#date1904) {
            w.start('workbookPr');
            w.attribute('date1904', '1');
            w.end();
        }
        w.start('bookViews');
        w.start('workbookView');
        if (this.#activeSheet !== 0) w.attribute('activeTab', String(this.#activeSheet));
        w.end();
        w.end();
        w.start('sheets');
        this.#sheets.forEach((s, i) => {
            w.start('sheet');
            w.attribute('name', s.name);
            w.attribute('sheetId', String(i + 1));
            if (s.visibility !== 'visible') w.attribute('state', s.visibility);
            w.attribute('r:id', `rId${String(i + 1)}`);
            w.end();
        });
        w.end();
        // An AutoFilter's range is named as Excel names it: a hidden _xlnm._FilterDatabase local to its sheet.
        const filterNames: XlsxDefinedNameInput[] = [...this.#autoFilters].map(([sheet, filter]) => ({
            name: filterDatabase, localSheet: sheet, hidden: true,
            text: `'${elementAt(this.#sheets, sheet).name.replaceAll("'", "''")}'!${absolute(filter.headerRow, filter.firstColumn)}:${absolute(filter.lastRow, filter.lastColumn)}`,
        }));
        const names = [...this.#definedNames, ...filterNames];
        if (names.length > 0) {
            w.start('definedNames');
            for (const n of names) {
                w.start('definedName');
                w.attribute('name', n.name);
                if (n.localSheet !== undefined && n.localSheet !== null) w.attribute('localSheetId', String(n.localSheet));
                if (n.hidden === true) w.attribute('hidden', '1');
                w.text(encodeXString(n.text));
                w.end();
            }
            w.end();
        }
        w.start('calcPr');
        w.attribute('calcId', '191029');
        if (this.#fullCalculation) w.attribute('fullCalcOnLoad', '1');
        w.end();
        if (this.#pivots.length > 0) {
            // The caches' relationships follow every other the workbook part has.
            const first = this.#sheets.length + 2 + (this.#shared.length > 0 ? 1 : 0) + (this.#dynamic ? 1 : 0);
            w.start('pivotCaches');
            this.#pivots.forEach((_, i) => {
                w.start('pivotCache');
                w.attribute('cacheId', String(i + 1));
                w.attribute('r:id', `rId${String(first + i)}`);
                w.end();
            });
            w.end();
        }
        w.end();
    }

    #writeWorkbookRelationships(w: XmlTextWriter, dynamic: boolean): void {
        const targets: (readonly [string, string])[] = this.#sheets.map((_, i) => [worksheetType, `worksheets/sheet${String(i + 1)}.xml`]);
        targets.push([stylesType, 'styles.xml']);
        if (this.#shared.length > 0) targets.push([sharedStringsType, 'sharedStrings.xml']);
        if (dynamic) targets.push([sheetMetadataType, 'metadata.xml']);
        if (this.#comments.some(hasThreads)) targets.push([personType, 'persons/person.xml']);
        this.#pivots.forEach((_, i) => targets.push([pivotCacheType, `pivotCache/pivotCacheDefinition${String(i + 1)}.xml`]));
        writeRelationships(w, targets);
    }

    #writeContentTypes(w: XmlTextWriter, dynamic: boolean): void {
        w.start('Types', contentTypesNamespace);
        const entry = (element: string, key: string, value: string, type: string): void => {
            w.start(element);
            w.attribute(key, value);
            w.attribute('ContentType', type);
            w.end();
        };
        entry('Default', 'Extension', 'rels', relationshipsContent);
        entry('Default', 'Extension', 'xml', 'application/xml');
        if (this.#comments.length > 0) entry('Default', 'Extension', 'vml', vmlDrawingContent);
        entry('Override', 'PartName', '/xl/workbook.xml', workbookContent);
        this.#sheets.forEach((_, i) => entry('Override', 'PartName', `/xl/worksheets/sheet${String(i + 1)}.xml`, worksheetContent));
        entry('Override', 'PartName', '/xl/styles.xml', stylesContent);
        if (this.#shared.length > 0) entry('Override', 'PartName', '/xl/sharedStrings.xml', sharedStringsContent);
        if (dynamic) entry('Override', 'PartName', '/xl/metadata.xml', sheetMetadataContent);
        this.#tables.forEach((_, i) => entry('Override', 'PartName', `/xl/tables/table${String(i + 1)}.xml`, tableContent));
        this.#comments.forEach((_, i) => entry('Override', 'PartName', `/xl/comments${String(i + 1)}.xml`, commentsContent));
        const threads = this.#comments.filter(hasThreads);
        threads.forEach((_, i) => entry('Override', 'PartName', `/xl/threadedComments/threadedComment${String(i + 1)}.xml`, threadedCommentsContent));
        if (threads.length > 0) entry('Override', 'PartName', '/xl/persons/person.xml', personContent);
        this.#pivots.forEach((_, i) => {
            entry('Override', 'PartName', `/xl/pivotCache/pivotCacheDefinition${String(i + 1)}.xml`, pivotCacheContent);
            entry('Override', 'PartName', `/xl/pivotTables/pivotTable${String(i + 1)}.xml`, pivotTableContent);
        });
        w.end();
    }
}

/** A writer of an `.xlsx` workbook (`XlsxWriter`).
 * @param options - What the workbook says of itself; the defaults when left out. */
export function createXlsxWriter(options?: XlsxWriteOptions): XlsxWriter {
    return new WorkbookWriter(options);
}

function overlaps(a: XlsxTable, b: XlsxTable): boolean {
    return a.headerRow <= tableLastRow(b) && b.headerRow <= tableLastRow(a)
        && a.firstColumn < b.firstColumn + b.columns.length && b.firstColumn < a.firstColumn + a.columns.length;
}

// A part's relationships, in order: `rId1` the first.
function writeRelationships(w: XmlTextWriter, targets: readonly (readonly [type: string, target: string])[]): void {
    w.start('Relationships', packageRelationshipsNamespace);
    targets.forEach(([type, target], i) => {
        w.start('Relationship');
        w.attribute('Id', `rId${String(i + 1)}`);
        w.attribute('Type', type);
        w.attribute('Target', target);
        w.end();
    });
    w.end();
}

function writeRootRelationships(w: XmlTextWriter): void {
    writeRelationships(w, [[officeDocumentType, 'xl/workbook.xml']]);
}

// The caller makes the text; this refuses one that is plainly another element's, or that XML cannot carry.
function checkPivotPart(text: string, element: string): void {
    if (typeof text !== 'string' || !text.startsWith(`<${element} `) || !text.endsWith(`</${element}>`)) {
        throw new TypeError(`A PivotTable's part is one ${element} element.`);
    }
    if (!carries(text, false)) throw new TypeError(`The PivotTable's ${element} holds a character XML cannot carry.`);
}

function writeMetadata(w: XmlTextWriter): void {
    const xda = 'http://schemas.microsoft.com/office/spreadsheetml/2017/dynamicarray';
    w.start('metadata', mainNamespace);
    w.attribute('xmlns:xda', xda);
    w.start('metadataTypes');
    w.attribute('count', '1');
    w.start('metadataType');
    for (const [name, value] of [
        ['name', 'XLDAPR'], ['minSupportedVersion', '120000'], ['copy', '1'], ['pasteAll', '1'], ['pasteValues', '1'],
        ['merge', '1'], ['splitFirst', '1'], ['rowColShift', '1'], ['clearFormats', '1'], ['clearComments', '1'],
        ['assign', '1'], ['coerce', '1'], ['cellMeta', '1'],
    ] as const) {
        w.attribute(name, value);
    }
    w.end();
    w.end();
    w.start('futureMetadata');
    w.attribute('name', 'XLDAPR');
    w.attribute('count', '1');
    w.start('bk');
    w.start('extLst');
    w.start('ext');
    w.attribute('uri', dynamicArrayExtension);
    w.start('xda:dynamicArrayProperties');
    w.attribute('fDynamic', '1');
    w.attribute('fCollapsed', '0');
    w.end();
    w.end();
    w.end();
    w.end();
    w.end();
    w.start('cellMetadata');
    w.attribute('count', '1');
    w.start('bk');
    w.start('rc');
    w.attribute('t', '1');
    w.attribute('v', '0');
    w.end();
    w.end();
    w.end();
    w.end();
}

/** A table part (CT_Table): its range, an AutoFilter over it, its columns and Excel's default style. */
function writeTable(w: XmlTextWriter, table: XlsxTable, id: number): void {
    const reference = tableReference(table);
    w.start('table', mainNamespace);
    w.attribute('id', String(id));
    w.attribute('name', table.name);
    w.attribute('displayName', table.name);
    w.attribute('ref', reference);
    if (table.hasHeaders === false) w.attribute('headerRowCount', '0');
    if (table.totals === undefined) w.attribute('totalsRowShown', '0');
    else w.attribute('totalsRowCount', '1');
    if (table.autoFilter !== false && table.hasHeaders !== false) writeAutoFilter(w, filterOf(table));
    w.start('tableColumns');
    w.attribute('count', String(table.columns.length));
    table.columns.forEach((column, i) => {
        w.start('tableColumn');
        w.attribute('id', String(i + 1));
        w.attribute('name', encodeXString(column));
        const total = table.totals?.[i];
        if (total?.kind === 'label') w.attribute('totalsRowLabel', encodeXString(total.text));
        else if (total !== undefined && total !== null) w.attribute('totalsRowFunction', total.kind === 'function' ? total.function : 'custom');
        const calculated = table.calculated?.[i];
        if (calculated !== undefined && calculated !== null) {
            w.start('calculatedColumnFormula');
            if (calculated.isArray) w.attribute('array', '1');
            w.text(encodeXString(calculated.text));
            w.end();
        }
        if (total?.kind === 'formula') w.element('totalsRowFormula', encodeXString(total.text));
        w.end();
    });
    w.end();
    const style = table.style === undefined ? defaultTableStyle : table.style;
    if (style !== null) {
        w.start('tableStyleInfo');
        if (style.name !== null) w.attribute('name', style.name);
        w.attribute('showFirstColumn', style.firstColumn ? '1' : '0');
        w.attribute('showLastColumn', style.lastColumn ? '1' : '0');
        w.attribute('showRowStripes', style.rowStripes ? '1' : '0');
        w.attribute('showColumnStripes', style.columnStripes ? '1' : '0');
        w.end();
    }
    w.end();
}

const defaultTableStyle: XlsxTableStyle = { name: 'TableStyleMedium2', firstColumn: false, lastColumn: false, rowStripes: true, columnStripes: false };

/** The table's own AutoFilter: its header and its rows of data, never its totals row. */
function filterOf(table: XlsxTable): XlsxAutoFilter {
    return {
        headerRow: table.headerRow, firstColumn: table.firstColumn, lastRow: tableLastDataRow(table), lastColumn: table.firstColumn + table.columns.length - 1,
        columns: table.filterColumns === undefined ? [] : table.filterColumns,
    };
}

/** An AutoFilter as Excel writes one: its range, then each filtered column, a value list or a Custom AutoFilter. */
function writeAutoFilter(xml: XmlTextWriter, filter: XlsxAutoFilter): void {
    xml.start('autoFilter');
    xml.attribute('ref', autoFilterReference(filter));
    for (const column of filter.columns) {
        xml.start('filterColumn');
        xml.attribute('colId', String(column.column));
        if (column.kind === 'values') {
            xml.start('filters');
            if (column.blanks) xml.attribute('blank', '1');
            for (const value of column.values) {
                xml.start('filter');
                xml.attribute('val', encodeXString(value));
                xml.end();
            }
            xml.end();
        } else {
            xml.start('customFilters');
            if (column.and) xml.attribute('and', '1');
            for (const condition of column.conditions) {
                xml.start('customFilter');
                // Equal is the operator a file names by naming none, as Excel writes it.
                if (condition.operator !== 'equal') xml.attribute('operator', condition.operator);
                xml.attribute('val', encodeXString(condition.value));
                xml.end();
            }
            xml.end();
        }
        xml.end();
    }
    xml.end();
}

/** The operators a Custom AutoFilter compares by. */
const filterOperators: readonly string[] = ['equal', 'notEqual', 'greaterThan', 'greaterThanOrEqual', 'lessThan', 'lessThanOrEqual'];

/** An AutoFilter's own shape: a range of a header and a row below it inside the sheet, and its columns' filters inside it. */
function checkAutoFilter(filter: XlsxAutoFilter): void {
    for (const at of [filter.headerRow, filter.firstColumn, filter.lastRow, filter.lastColumn]) whole(at, 'A corner of the AutoFilter');
    if (filter.headerRow < 0 || filter.firstColumn < 0 || filter.lastRow >= maxRows || filter.lastColumn >= maxColumns
        || filter.lastRow <= filter.headerRow || filter.lastColumn < filter.firstColumn) {
        throw new TypeError(`The AutoFilter's range, rows ${String(filter.headerRow)} to ${String(filter.lastRow)} and columns ${String(filter.firstColumn)} to ${String(filter.lastColumn)}, is not a header row and the rows below it inside the sheet.`);
    }
    const seen = new Set<number>();
    for (const column of filter.columns) {
        whole(column.column, 'A filtered column');
        if (column.column < 0 || column.column > filter.lastColumn - filter.firstColumn) {
            throw new TypeError(`The AutoFilter over ${autoFilterReference(filter)} has no column ${String(column.column)}.`);
        }
        if (seen.has(column.column)) throw new TypeError(`The AutoFilter over ${autoFilterReference(filter)} filters its column ${String(column.column)} twice.`);
        seen.add(column.column);
        switch (column.kind) {
            case 'values':
                if (column.values.some(v => typeof v !== 'string' || !carries(v, true))) {
                    throw new TypeError("An AutoFilter's value holds a character XML cannot carry: half of a surrogate pair.");
                }
                break;
            case 'custom':
                if (column.conditions.length < 1 || column.conditions.length > 2) throw new TypeError('A Custom AutoFilter holds one condition or two.');
                if (column.conditions.some(c => !filterOperators.includes(c.operator) || typeof c.value !== 'string' || !carries(c.value, true))) {
                    throw new TypeError("A Custom AutoFilter's condition names no operator a file knows, or holds a character XML cannot carry.");
                }
                break;
            default:
                throw new TypeError(`'${String((column as { kind: unknown }).kind)}' is no kind of AutoFilter column.`);
        }
    }
}

/** A table's own shape: its name as Excel names a Table, its columns, and its range within a sheet. */
function checkTable(table: XlsxTable): void {
    if (!isValidTableName(table.name)) {
        throw new TypeError(
            `'${table.name}' is not a name a table can have: a letter, _ or \\, then letters, digits, _ and ., at most 255 characters, and not a cell's address.`);
    }
    const name = table.name;
    if (table.columns.length === 0) throw new TypeError(`The table '${name}' has at least one column.`);
    const seen = new Set<string>();
    for (const column of table.columns) {
        if (typeof column !== 'string' || column === '') throw new TypeError(`A column of the table '${name}' has no name.`);
        if (!carries(column, true)) throw new TypeError(`A column's name in the table '${name}' holds half of a surrogate pair, which XML cannot carry.`);
        const folded = foldCase(column);
        if (seen.has(folded)) throw new TypeError(`The table '${name}' names the column '${column}' twice, in some case.`);
        seen.add(folded);
    }
    if (!Number.isInteger(table.dataRows) || table.dataRows < 1) {
        throw new TypeError(`The table '${name}' has at least one row of data; Excel holds a table of none as one empty row.`);
    }
    if (!Number.isInteger(table.headerRow) || !Number.isInteger(table.firstColumn) || table.headerRow < 0 || table.firstColumn < 0
        || tableLastRow(table) >= maxRows || table.firstColumn + table.columns.length > maxColumns) {
        throw new TypeError(`The table '${name}' lies outside the sheet.`);
    }
    for (const list of [table.totals, table.calculated]) {
        if (list !== undefined && list.length !== table.columns.length) throw new TypeError(`The table '${name}' says what its totals row, or its columns, are calculated by once for each column.`);
    }
    const texts = [...(table.totals === undefined ? [] : table.totals).map(t => t === null || t.kind === 'function' ? undefined : t.text), ...(table.calculated === undefined ? [] : table.calculated).map(c => c?.text)];
    if (!texts.every(text => text === undefined || carries(text, true)) || (table.style?.name !== undefined && table.style.name !== null && !carries(table.style.name, false))) {
        throw new TypeError(`The table '${name}' holds text XML cannot carry.`);
    }
    if (table.filterColumns !== undefined && table.filterColumns.length > 0) {
        if (table.hasHeaders === false || table.autoFilter === false) throw new TypeError(`The table '${name}' filters a column and has no AutoFilter: it has no header row, or shows no buttons.`);
        checkAutoFilter(filterOf(table));
    }
}

/** `value`, which a whole number's place in the file needs; a fraction is refused, where .NET's `int` cannot hold one. */
function whole(value: number, what: string): number {
    if (!Number.isInteger(value)) throw new TypeError(`${what} is a whole number, not ${String(value)}.`);
    return value;
}

function validateStyles(styles: XlsxStyles): void {
    if (styles.fonts.length === 0 || styles.fills.length < 2 || styles.borders.length === 0 || styles.cellFormats.length === 0) {
        throw new TypeError('A styles part has at least one font, two fills (none and gray125, which Excel reserves), one border and one cell format.');
    }
    styles.cellFormats.forEach((f, i) => {
        for (const id of [f.numberFormatId, f.fontId, f.fillId, f.borderId]) whole(id, `An index of the cell format ${String(i)}`);
        if (f.alignment !== null) {
            whole(f.alignment.indent, `The indent of the cell format ${String(i)}`);
            whole(f.alignment.textRotation, `The text rotation of the cell format ${String(i)}`);
        }
        if (f.fontId < 0 || f.fontId >= styles.fonts.length || f.fillId < 0 || f.fillId >= styles.fills.length
            || f.borderId < 0 || f.borderId >= styles.borders.length || f.numberFormatId < 0
            || (f.numberFormatId >= firstCustomNumberFormat && !styles.numberFormats.has(f.numberFormatId))) {
            throw new TypeError(`The cell format ${String(i)} names a font, fill, border or Number Format the styles do not hold.`);
        }
    });
    // What the styles part writes as text is checked here, so that completing the workbook cannot fail on it.
    if ([...styles.numberFormats.values()].some(code => typeof code !== 'string' || !carries(code, true))
        || styles.fonts.some(f => f.name !== null && !carries(f.name, false))
        || styles.fills.some(f => f.pattern !== null && !carries(f.pattern, false))) {
        throw new TypeError("A Number Format, a font's name or a fill's pattern holds text XML cannot carry: a control character, or half of a surrogate pair.");
    }
}

function validateNames(names: readonly XlsxDefinedNameInput[]): void {
    for (const n of names) {
        if (typeof n.name !== 'string' || n.name === '' || typeof n.text !== 'string') throw new TypeError('A defined name has a name and a text.');
        if (n.localSheet !== undefined && n.localSheet !== null) whole(n.localSheet, `The defined name '${n.name}''s sheet`);
        if (!carries(n.name, false) || hasControl(n.name) || !carries(n.text, true)) {
            throw new TypeError(`The defined name '${n.name}' holds a control character or half of a surrogate pair, which XML cannot carry.`);
        }
    }
}

/** The outline level a column range is written at. */
function levelOf(column: XlsxColumnInput): number {
    return column.outlineLevel === undefined ? 0 : column.outlineLevel;
}

function checkLevel(level: number, what: string): void {
    if (!Number.isInteger(level) || level < 0 || level > maxOutlineLevel) {
        throw new TypeError(`${what} at the outline level ${String(level)}; a sheet has the levels 0 to ${String(maxOutlineLevel)}.`);
    }
}

/** The most points a row's height takes, as Excel's. */
const maxRowHeight = 409.5;

/** The height written of a row fitted to its text, which the application that opens the file fits again: Calibri 11's line. */
const fittedHeight = '15';

/** Refuses runs of rows that lie outside the sheet, or out of order. */
function checkRuns(runs: readonly XlsxRowRun[], what: string): void {
    let last = -1;
    for (const run of runs) {
        if (!Number.isInteger(run.first) || !Number.isInteger(run.last) || run.first < 0 || run.last < run.first || run.last >= maxRows) {
            throw new TypeError(`The ${what} ${String(run.first)} to ${String(run.last)} lie outside the sheet's rows.`);
        }
        if (run.first <= last) {
            throw new TypeError(`The ${what} ${String(run.first)} to ${String(run.last)} come before or overlap others, which end at ${String(last)}.`);
        }
        last = run.last;
    }
}

function rowsIn(runs: readonly XlsxRowRun[]): number {
    return runs.reduce((sum, run) => sum + run.last - run.first + 1, 0);
}

/** The height the most rows have; the first met of several alike. */
function commonest(runs: readonly XlsxRowHeightRun[]): number | undefined {
    const rows = new Map<number, number>();
    for (const run of runs) {
        const met = rows.get(run.height);
        rows.set(run.height, (met === undefined ? 0 : met) + run.last - run.first + 1);
    }
    let most: readonly [number, number] | undefined;
    for (const entry of rows) if (most === undefined || entry[1] > most[1]) most = entry;
    return most?.[0];
}

class SheetWriter implements XlsxSheetWriter {
    readonly #owner: WorkbookSide;
    readonly #index: number;
    readonly #part: string;
    readonly #entry: ZipEntryWriter;
    readonly #xml = new XmlTextWriter();
    readonly #closed: (closing: Promise<void>) => void;
    readonly #tables: { readonly table: XlsxTable; readonly id: string; written: number }[] = [];
    #protected = false;
    #autoFilter: XlsxAutoFilter | undefined;
    readonly #conditional: PlacedConditionalFormat[] = [];
    readonly #validations: XlsxDataValidation[] = [];
    readonly #columns: readonly XlsxColumnInput[];
    readonly #comments: PlacedComment[] = [];
    readonly #commented = new Set<string>();
    #merged: readonly XlsxMergedCell[] | undefined;
    #rowOpen = false;
    #ended = false;
    #row = -1;
    #column = -1;
    /** The rows hidden, as runs in order; where more are hidden than shown, the sheet hides rows by default and lists the rest. */
    readonly #hidden: readonly XlsxRowRun[];
    readonly #zeroHeight: boolean;
    /** The rows whose height is set by hand, as runs in order. */
    readonly #heights: readonly XlsxRowHeightRun[];
    /** The height written as every row's, where more rows are given one than not; undefined for none. */
    readonly #defaultHeight: number | undefined;
    /** The first run of each that does not end before the row being begun: rows are begun in order, so they only move on. */
    #runAt = 0;
    #heightAt = 0;
    /** The rows grouped, or that mark a group collapsed, as runs in order. */
    readonly #outline: readonly XlsxOutlineRun[];
    /** The first of them that does not end before the row being begun. */
    #outlineAt = 0;

    /** The sheet's name. */
    readonly name: string;

    constructor(owner: WorkbookSide, index: number, name: string, part: string, entry: ZipEntryWriter, columns: readonly XlsxColumnInput[],
        active: boolean, frozen: XlsxFrozenPanes | undefined, hidden: readonly XlsxRowRun[], heights: readonly XlsxRowHeightRun[], tabColor: XlsxColor | undefined,
        outline: Required<XlsxOutline>, closed: (closing: Promise<void>) => void) {
        this.#owner = owner;
        this.#columns = columns;
        this.#hidden = hidden;
        this.#outline = outline.rows;
        const hiddenCount = rowsIn(hidden);
        this.#zeroHeight = hiddenCount > maxRows - hiddenCount;
        this.#heights = heights;
        const heightCount = rowsIn(heights);
        this.#defaultHeight = heightCount > maxRows - heightCount ? commonest(heights) : undefined;
        this.#index = index;
        this.name = name;
        this.#part = part;
        this.#entry = entry;
        this.#closed = closed;
        const xml = this.#xml;
        xml.startDocument();
        xml.start('worksheet', mainNamespace);
        xml.attribute('xmlns:r', relationshipsNamespace);
        if (tabColor !== undefined || outline.summaryAbove || outline.summaryLeft) {
            // The sheet's properties come first of its elements (ECMA-376 Part 1, §18.3.1.82).
            xml.start('sheetPr');
            if (tabColor !== undefined) writeColor(xml, 'tabColor', tabColor);
            if (outline.summaryAbove || outline.summaryLeft) {
                xml.start('outlinePr');
                if (outline.summaryAbove) xml.attribute('summaryBelow', '0');
                if (outline.summaryLeft) xml.attribute('summaryRight', '0');
                xml.end();
            }
            xml.end();
        }
        xml.start('sheetViews');
        xml.start('sheetView');
        if (active) xml.attribute('tabSelected', '1');
        xml.attribute('workbookViewId', '0');
        if (frozen !== undefined) {
            // The pane as Excel writes a frozen one: the split in rows and columns, the first cell that scrolls, and the
            // pane that holds it, which is the one selected.
            const pane = frozen.rows > 0 ? (frozen.columns > 0 ? 'bottomRight' : 'bottomLeft') : 'topRight';
            xml.start('pane');
            if (frozen.columns > 0) xml.attribute('xSplit', String(frozen.columns));
            if (frozen.rows > 0) xml.attribute('ySplit', String(frozen.rows));
            xml.attribute('topLeftCell', formatCell(frozen.rows, frozen.columns));
            xml.attribute('activePane', pane);
            xml.attribute('state', 'frozen');
            xml.end();
            xml.start('selection');
            xml.attribute('pane', pane);
            xml.end();
        }
        xml.end();
        xml.end();
        xml.start('sheetFormatPr');
        xml.attribute('defaultRowHeight', this.#defaultHeight === undefined ? fittedHeight : roundTrip(this.#defaultHeight));
        if (this.#defaultHeight !== undefined) xml.attribute('customHeight', '1');
        if (this.#zeroHeight) xml.attribute('zeroHeight', '1');
        // The deepest levels, which size the margins Excel draws the outline in.
        const deepestRow = outline.rows.reduce((most, run) => Math.max(most, run.level), 0);
        const deepestColumn = columns.reduce((most, c) => Math.max(most, levelOf(c)), 0);
        if (deepestRow > 0) xml.attribute('outlineLevelRow', String(deepestRow));
        if (deepestColumn > 0) xml.attribute('outlineLevelCol', String(deepestColumn));
        xml.end();
        if (columns.length > 0) {
            xml.start('cols');
            for (const c of columns) {
                xml.start('col');
                xml.attribute('min', String(c.first + 1));
                xml.attribute('max', String(c.last + 1));
                if (c.width !== undefined && c.width !== null) {
                    xml.attribute('width', roundTrip(c.width));
                    if (c.customWidth !== false) xml.attribute('customWidth', '1');
                    if (c.bestFit === true) xml.attribute('bestFit', '1');
                }
                if (c.styleIndex !== undefined && c.styleIndex !== 0) xml.attribute('style', String(c.styleIndex));
                if (c.hidden === true) xml.attribute('hidden', '1');
                if (levelOf(c) > 0) xml.attribute('outlineLevel', String(levelOf(c)));
                if (c.collapsed === true) xml.attribute('collapsed', '1');
                xml.end();
            }
            xml.end();
        }
        xml.start('sheetData');
    }

    /** Protects the sheet, at any time before it ends, as Excel writes one protected with its defaults and no password. */
    protect(): void {
        this.#checkOpen();
        this.#protected = true;
    }

    autoFilter(filter: XlsxAutoFilter): void {
        this.#checkOpen();
        if (this.#autoFilter !== undefined) throw new Error(`The sheet '${this.name}' already has an AutoFilter; a sheet has one.`);
        // A copy, so that a list the caller changes afterwards cannot change what is written.
        const copy: XlsxAutoFilter = Object.freeze({
            ...filter,
            columns: Object.freeze(filter.columns.map(c => Object.freeze(c.kind === 'values'
                ? { ...c, values: Object.freeze([...c.values]) }
                : { ...c, conditions: Object.freeze(c.conditions.map(f => Object.freeze({ ...f }))) }))),
        });
        checkAutoFilter(copy);
        this.#owner.addAutoFilter(this.#index, copy);
        this.#autoFilter = copy;
    }

    /**
     * Adds a conditional format to the sheet, at any time before it ends (ECMA-376 Part 1, §18.3.1.18): the rules are
     * written after the cells in the order they are added, each judged by its own `priority`, and one that is an
     * extension (`isExtension`, as a rule whose Formula reads another sheet is) into the worksheet's extension list. What
     * a rule paints with is written among the styles' differential formats. Ranges outside the sheet, a rule without what
     * its type needs, or text the file cannot carry is refused.
     */
    addConditionalFormat(format: XlsxConditionalFormat): void {
        this.#checkOpen();
        const copy = checkedConditionalFormat(format, this.name);
        // An extension's rule holds its differential format itself.
        const differential = copy.format === undefined || copy.isExtension === true ? null : this.#owner.differential(copy.format);
        this.#conditional.push({ format: copy, differential });
    }

    /**
     * Adds a data validation to the sheet, at any time before it ends (ECMA-376 Part 1, §18.3.1.32): they are written after the
     * cells in the order they are added, and one that is an extension (`isExtension`, as one whose Formula reads another
     * sheet is) into the worksheet's extension list. Excel gives a cell at most one, which is the caller's to keep. Ranges
     * outside the sheet, operands its type and operator do not take, or text the file cannot carry is refused.
     */
    addDataValidation(validation: XlsxDataValidation): void {
        this.#checkOpen();
        this.#validations.push(checkedDataValidation(validation, this.name));
    }

    /** Adds a Note to a cell, at any time before the sheet ends (ECMA-376 Part 1, §18.7.3). */
    addNote(note: XlsxNote): void {
        this.#checkOpen();
        this.#place({ note: checkedNote(note, this.name) }, []);
    }

    /** Adds a thread of comments to a cell, at any time before the sheet ends ([MS-XLSX] 2.6.204). */
    addCommentThread(thread: XlsxCommentThread): void {
        this.#checkOpen();
        const copy = checkedThread(thread, this.name);
        this.#place({ thread: copy }, copy.comments.flatMap(({ id }) => (id === undefined ? [] : [id])));
    }

    /** Puts a Note or a thread on its cell, which has one at most, and keeps the ids it was given. */
    #place(placed: PlacedComment, ids: readonly string[]): void {
        const { row, column } = placeOfComment(placed);
        const at = formatCell(row, column);
        if (this.#commented.has(at)) throw new TypeError(`The cell ${at} of the sheet '${this.name}' already has a Note or a thread; a cell has one.`);
        this.#owner.takeCommentIds(ids, `${at} of the sheet '${this.name}'`);
        this.#commented.add(at);
        this.#comments.push(placed);
    }
    mergeCells(cells: readonly XlsxMergedCell[]): void {
        this.#checkOpen();
        if (this.#merged !== undefined) throw new Error(`The sheet '${this.name}' already has its Merged Cells; they are given at once.`);
        const copy = Object.freeze(cells.map(cell => Object.freeze({ ...cell })));
        checkMergedCells(copy);
        this.#merged = copy;
    }

    #checkOpen(): void {
        this.#owner.checkUsable();
        if (this.#ended) throw new Error(`The sheet '${this.name}' is ended: another sheet was begun, or the workbook completed.`);
    }

    /**
     * Adds an Excel Table over cells of this sheet (`tableParts`, and a table part of its own), before the first cell of its
     * header's row is written. Each cell of its header must then be written, as text equal to its column's name (a shared
     * or inline string, no Formula), or the cell, or the sheet's end, is refused; its rows of data hold whatever is written
     * there. A table whose name is another table's or a defined name's in the workbook, in any case, or that overlaps
     * another table of the sheet, is refused.
     */
    addTable(table: XlsxTable): void {
        this.#checkOpen();
        // A copy, so that a list the caller changes afterwards cannot make the table part's names differ from the header written.
        const copy: XlsxTable = Object.freeze({
            ...table, columns: Object.freeze([...table.columns]),
            ...(table.totals === undefined ? {} : { totals: Object.freeze([...table.totals]) }),
            ...(table.calculated === undefined ? {} : { calculated: Object.freeze([...table.calculated]) }),
            ...(table.filterColumns === undefined ? {} : { filterColumns: Object.freeze([...table.filterColumns]) }),
        });
        if (copy.headerRow <= this.#row) {
            throw new TypeError(`The table '${copy.name}' is added after row ${String(this.#row + 1)} was begun: a table is added before its header's row.`);
        }
        const id = this.#owner.addTable(this.#index, copy);
        this.#tables.push({ table: copy, id, written: 0 });
    }

    /** Adds a PivotTable to this sheet, at any time before it ends. */
    addPivotTable(table: XlsxPivotTable): void {
        this.#checkOpen();
        this.#owner.addPivotTable(this.#index, table);
    }

    /**
     * Begins `row` with the cell format of its own that its empty cells take (`customFormat`), after every row written
     * before it; the row's cells, if any, are then written as any others. A row written before, or one that already holds
     * a cell, is refused.
     */
    writeRow(row: XlsxRow): void {
        this.#checkOpen();
        if (!Number.isInteger(row.row) || row.row < 0 || row.row >= maxRows) throw new TypeError(`The row ${String(row.row)} lies outside the sheet.`);
        if (row.row <= this.#row) {
            throw new TypeError(`The row ${String(row.row + 1)} is begun after row ${String(this.#row + 1)}: a sheet's rows are written in order, each once.`);
        }
        if (!Number.isInteger(row.styleIndex) || row.styleIndex < 0 || row.styleIndex >= this.#owner.styles.cellFormats.length) {
            throw new TypeError(`The row ${String(row.row + 1)} names the cell format ${String(row.styleIndex)}, which the styles do not hold.`);
        }
        const xml = this.#xml;
        this.#fillTo(row.row);
        xml.start('row');
        xml.attribute('r', String(row.row + 1));
        xml.attribute('s', String(row.styleIndex));
        xml.attribute('customFormat', '1');
        this.#rowState(row.row);
        this.#rowOpen = true;
        this.#row = row.row;
        this.#column = -1;
        this.#spill();
    }

    /**
     * Writes `cell`, after every cell written before it in the sheet's order. A shared string is written from its `text`
     * into the workbook's shared strings, whatever its `value` says.
     */
    write(cell: XlsxCellInput): void {
        this.#checkOpen();
        if (!Number.isInteger(cell.row) || !Number.isInteger(cell.column) || cell.row < 0 || cell.row >= maxRows || cell.column < 0 || cell.column >= maxColumns) {
            throw new TypeError(`The cell at row ${String(cell.row)}, column ${String(cell.column)} lies outside the sheet.`);
        }
        const reference = formatCell(cell.row, cell.column);
        const type = typeAttribute(cell);
        if (cell.row < this.#row || (cell.row === this.#row && cell.column <= this.#column)) {
            const after = this.#column < 0 ? `row ${String(this.#row + 1)}` : formatCell(this.#row, this.#column);
            throw new TypeError(`The cell ${reference} is written after ${after}: a sheet's cells are written row by row, left to right, each once.`);
        }
        const styleIndex = cell.styleIndex === undefined ? 0 : cell.styleIndex;
        if (!Number.isInteger(styleIndex) || styleIndex < 0 || styleIndex >= this.#owner.styles.cellFormats.length) {
            throw new TypeError(`The cell ${reference} names the cell format ${String(styleIndex)}, which the styles do not hold.`);
        }
        const value = cell.value === undefined ? null : cell.value;
        const text = cell.text === undefined ? null : cell.text;
        const formula = cell.formula === undefined ? null : cell.formula;
        // Every argument is checked before anything is written, so that a refused cell leaves the sheet as it was.
        const kind = formula === null || formula.kind === undefined ? 'normal' : formula.kind;
        const sharedIndex = formula === null || formula.sharedIndex === undefined ? null : formula.sharedIndex;
        if (kind === 'shared' && sharedIndex === null) throw new TypeError(`The cell ${reference}'s shared formula names no group.`);
        if (sharedIndex !== null) whole(sharedIndex, `The cell ${reference}'s shared formula group`);
        if (formula !== null && (typeof formula.text !== 'string' || !carries(formula.text, true)
            || (formula.reference !== undefined && formula.reference !== null && !carries(formula.reference, false)))) {
            throw new TypeError(`The cell ${reference}'s Formula holds text XML cannot carry.`);
        }
        const carried = cell.type === 'sharedString' || cell.type === 'inlineString' ? text === null || carries(text, true)
            : cell.type === 'formulaString' ? value === null || carries(value, true)
                : value === null || carries(value, false);
        if (!carried) throw new TypeError(`The cell ${reference} holds text XML cannot carry: a control character, or half of a surrogate pair.`);
        const header = this.#headerOf(cell, reference, text, formula);
        const xml = this.#xml;
        if (cell.row !== this.#row) {
            this.#fillTo(cell.row);
            xml.start('row');
            xml.attribute('r', String(cell.row + 1));
            this.#rowState(cell.row);
            this.#rowOpen = true;
            this.#row = cell.row;
        }
        this.#column = cell.column;
        if (header !== undefined) header.written++;
        xml.start('c');
        xml.attribute('r', reference);
        if (styleIndex !== 0) xml.attribute('s', String(styleIndex));
        if (type !== undefined) xml.attribute('t', type);
        if (formula !== null && formula.isDynamicArray === true) {
            xml.attribute('cm', '1');
            this.#owner.dynamicArray();
        }
        if (formula !== null) this.#writeFormula(formula, kind, sharedIndex, reference);
        switch (cell.type) {
            case 'sharedString':
                xml.element('v', String(this.#owner.share(text === null ? '' : text)));
                break;
            case 'inlineString':
                xml.start('is');
                writeText(xml, text === null ? '' : text);
                xml.end();
                break;
            case 'formulaString':
                if (value !== null) xml.element('v', encodeXString(value));
                break;
            case 'number':
            case 'boolean':
            case 'error':
            case 'date':
                if (value !== null) xml.element('v', value);
                break;
            default:
                throw new TypeError(`'${String(cell.type)}' is not a cell's type.`);
        }
        xml.end();
        this.#spill();
    }

    #writeFormula(formula: XlsxFormulaInput, kind: string, sharedIndex: number | null, reference: string): void {
        const xml = this.#xml;
        xml.start('f');
        if (kind !== 'normal') xml.attribute('t', kind);
        if (formula.reference !== undefined && formula.reference !== null) xml.attribute('ref', formula.reference);
        else if (kind === 'array') xml.attribute('ref', reference);
        if (sharedIndex !== null) xml.attribute('si', String(sharedIndex));
        if (formula.text.length > 0) xml.text(encodeXString(formula.text));
        xml.end();
    }

    /** Writes every cell of `cells` in turn, flushing between batches. */
    async writeAll(cells: Iterable<XlsxCellInput>): Promise<void> {
        let n = 0;
        for (const cell of cells) {
            this.write(cell);
            if (++n % writeBatch === 0) await this.flush();
        }
    }

    /** Awaits the deflating of what is written so far, so that memory holds it compressed: call it between batches of a
     * large sheet. */
    async flush(): Promise<void> {
        if (!this.#ended) this.#spill(true);
        await this.#entry.flush();
    }

    /** The count of header cells written of the table whose header holds `cell`, or undefined when none does; a header's
     * cell that does not hold its column's name as text is refused. */
    #headerOf(cell: XlsxCellInput, reference: string, text: string | null, formula: XlsxFormulaInput | null): { written: number } | undefined {
        for (const t of this.#tables) {
            const { table } = t;
            if (table.hasHeaders === false || cell.row !== table.headerRow || cell.column < table.firstColumn || cell.column >= table.firstColumn + table.columns.length) continue;
            const name = elementAt(table.columns, cell.column - table.firstColumn);
            if ((cell.type !== 'sharedString' && cell.type !== 'inlineString') || formula !== null || text !== name) {
                throw new TypeError(
                    `The cell ${reference} is in the header of the table '${table.name}', and holds its column's name, '${name}', as text, with no Formula.`);
            }
            return t;
        }
        return undefined;
    }

    /** The first hidden run that does not end before `row`, which is not before any row asked of it before. */
    #runFrom(row: number): XlsxRowRun | undefined {
        while (this.#runAt < this.#hidden.length && elementAt(this.#hidden, this.#runAt).last < row) this.#runAt++;
        return this.#hidden.at(this.#runAt);
    }

    /** The first grouped run that does not end before `row`, as `#runFrom` finds a hidden one. */
    #outlineFrom(row: number): XlsxOutlineRun | undefined {
        while (this.#outlineAt < this.#outline.length && elementAt(this.#outline, this.#outlineAt).last < row) this.#outlineAt++;
        return this.#outline.at(this.#outlineAt);
    }

    /** The first run of rows of a height set by hand that does not end before `row`, which is not before any row asked of it before. */
    #heightFrom(row: number): XlsxRowHeightRun | undefined {
        while (this.#heightAt < this.#heights.length && elementAt(this.#heights, this.#heightAt).last < row) this.#heightAt++;
        return this.#heights.at(this.#heightAt);
    }

    /**
     * Writes on the row element open what of `row` is the sheet's and no cell's: whether it is hidden, its height, one set by
     * hand or, where the sheet gives every row one, that this row's is fitted, and how it is grouped.
     */
    #rowState(row: number): void {
        const xml = this.#xml;
        const hidden = this.#runFrom(row);
        if (hidden !== undefined && hidden.first <= row) xml.attribute('hidden', '1');
        const given = this.#heightFrom(row);
        if (given !== undefined && given.first <= row) {
            xml.attribute('ht', roundTrip(given.height));
            xml.attribute('customHeight', '1');
        } else if (this.#defaultHeight !== undefined) {
            xml.attribute('ht', fittedHeight);
        }
        const outline = this.#outlineFrom(row);
        if (outline === undefined || outline.first > row) return;
        if (outline.level > 0) xml.attribute('outlineLevel', String(outline.level));
        if (outline.collapsed) xml.attribute('collapsed', '1');
    }

    /**
     * Ends the row open, and writes the rows after the last one begun and before `end` that hold no cell but must be
     * listed, each being other than what the sheet says of every row: the hidden ones, or, where the sheet hides rows by
     * default, the shown ones; those of a height set by hand, or, where the sheet gives every row one, those of another or
     * of none; and those grouped.
     */
    #fillTo(end: number): void {
        const xml = this.#xml;
        if (this.#rowOpen) xml.end();
        this.#rowOpen = false;
        let row = this.#row + 1;
        while (row < end) {
            // The rows from here to where a run begins or ends are all listed, or none of them is.
            const hidden = this.#runFrom(row);
            const heightRun = this.#heightFrom(row);
            const outline = this.#outlineFrom(row);
            const inHidden = hidden !== undefined && hidden.first <= row;
            const height = heightRun !== undefined && heightRun.first <= row ? heightRun.height : undefined;
            const inGrouped = outline !== undefined && outline.first <= row;
            const until = Math.min(end, hidden === undefined ? maxRows : inHidden ? hidden.last + 1 : hidden.first,
                heightRun === undefined ? maxRows : height === undefined ? heightRun.first : heightRun.last + 1,
                outline === undefined ? maxRows : inGrouped ? outline.last + 1 : outline.first);
            if (inHidden !== this.#zeroHeight || height !== this.#defaultHeight || inGrouped) for (; row < until; row++) this.#listRow(row);
            row = until;
        }
    }

    /** Writes `row` with no cell, for what is the sheet's of it. */
    #listRow(row: number): void {
        const xml = this.#xml;
        xml.start('row');
        xml.attribute('r', String(row + 1));
        this.#rowState(row);
        xml.end();
        this.#spill();
    }

    /** Hands the text gathered to the package once it is long enough, or whatever there is when `all`. */
    #spill(all = false): void {
        if (this.#xml.length === 0 || (!all && this.#xml.length < pieceLength)) return;
        this.#owner.put(this.#entry, this.#xml.take(), this.#part, this.name);
    }

    /** Ends the sheet. */
    end(): void {
        if (this.#ended) return;
        // A table whose header was not written whole would be repaired by Excel: the sheet is not ended, and the caller
        // abandons the workbook.
        for (const { table, written } of this.#tables) {
            if (table.hasHeaders !== false && written !== table.columns.length) {
                throw new Error(`The sheet '${this.name}' ends with ${String(written)} of the ${String(table.columns.length)} cells of the header of the table '${table.name}' written; each holds its column's name.`);
            }
        }
        const filter = this.#autoFilter;
        const covered = filter === undefined ? undefined : this.#tables.find(({ table }) => filter.headerRow <= tableLastRow(table)
            && table.headerRow <= filter.lastRow && filter.firstColumn < table.firstColumn + table.columns.length && table.firstColumn <= filter.lastColumn);
        if (filter !== undefined && covered !== undefined) {
            throw new Error(`The AutoFilter of the sheet '${this.name}' (${autoFilterReference(filter)}) covers the table '${covered.table.name}' (${tableReference(covered.table)}), which has its own.`);
        }
        const merged = this.#merged === undefined ? [] : this.#merged;
        for (const { table } of this.#tables) {
            const over = merged.find(cell => cell.firstRow <= table.headerRow + table.dataRows && table.headerRow <= cell.lastRow
                && cell.firstColumn < table.firstColumn + table.columns.length && table.firstColumn <= cell.lastColumn);
            if (over !== undefined) {
                throw new Error(`The Merged Cell ${mergedCellReference(over)} of the sheet '${this.name}' covers cells of the table '${table.name}' (${tableReference(table)}), which holds none.`);
            }
        }
        this.#ended = true;
        const xml = this.#xml;
        this.#fillTo(maxRows);
        xml.end();
        if (this.#protected) {
            // After the cells and before everything else that follows them (CT_Worksheet's sequence), with Excel's defaults.
            xml.start('sheetProtection');
            xml.attribute('sheet', '1');
            xml.attribute('objects', '1');
            xml.attribute('scenarios', '1');
            xml.end();
        }
        if (filter !== undefined) writeAutoFilter(xml, filter);
        writeConditionalFormats(xml, this.#index, this.#conditional);
        writeDataValidations(xml, this.#validations);
        if (this.#comments.length > 0) {
            xml.start('legacyDrawing');
            xml.attribute('r:id', this.#owner.addComments({ sheet: this.#index, placed: this.#comments, columns: this.#columns, hiddenRows: this.#hidden }));
            xml.end();
        }
        if (merged.length > 0) writeMergedCells(xml, merged);
        if (this.#tables.length > 0) {
            xml.start('tableParts');
            xml.attribute('count', String(this.#tables.length));
            for (const { id } of this.#tables) {
                xml.start('tablePart');
                xml.attribute('r:id', id);
                xml.end();
            }
            xml.end();
        }
        if (hasExtensions(this.#conditional, this.#validations)) {
            xml.start('extLst');
            writeExtensionConditionalFormats(xml, this.#index, this.#conditional, this.#owner.numberFormatId);
            writeExtensionDataValidations(xml, this.#validations);
            xml.end();
        }
        xml.end();
        this.#owner.put(this.#entry, xml.take(), this.#part, this.name);
        this.#closed(this.#entry.close());
    }

    /** Abandons the sheet. */
    abandon(): void {
        if (this.#ended) return;
        this.#ended = true;
        this.#closed(this.#entry.close());
    }
}

/** Whether anything of the sheet's stands in its extension list, which is left out where nothing does. */
function hasExtensions(conditional: readonly PlacedConditionalFormat[], validations: readonly XlsxDataValidation[]): boolean {
    return conditional.some(({ format }) => standsInExtension(format) || format.dataBar !== undefined) || validations.some(({ isExtension }) => isExtension === true);
}

function typeAttribute(cell: XlsxCellInput): string | undefined {
    switch (cell.type) {
        case 'sharedString': return 's';
        case 'inlineString': return 'inlineStr';
        case 'formulaString': return 'str';
        case 'boolean': return 'b';
        case 'error': return 'e';
        case 'date': return 'd';
        case 'number': return undefined;
        default: throw new TypeError(`'${String(cell.type)}' is not a cell's type.`);
    }
}
