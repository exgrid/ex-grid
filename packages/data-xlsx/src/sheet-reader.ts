// One worksheet's cells read as a stream (ADR-0330 §9), as ExGrid.Data.Xlsx's XlsxSheetReader reads them: `read` reads
// the next batch into `cells`, row by row as the file holds them, and between batches the read reports its progress and
// yields once a slice has spent its budget. The worksheet is never held as a document; only the batch at hand is, and
// the text it was read from.

import { formatCell, maxColumns, maxOutlineLevel, maxRows, parseCell } from './cell-reference';
import { parseDigits } from '../../shared/src/invariant';
import { elementAt, unreachable } from './must';
import {
    elementMaxChildren, elementMaxDepth, elementMaxText,
    type XlsxCell, type XlsxCellType, type XlsxColumn, type XlsxElement, type XlsxFormula, type XlsxFormulaKind, type XlsxRow, type XlsxRowHeightRun,
    type XlsxAutoFilterRead, type XlsxMergedCell, type XlsxOutlineRun, type XlsxRowRun, type XlsxSheetInfo,
} from './model';
import { autoFilterRead } from './auto-filter-read';
import type { XlsxConditionalFormatsRead } from './conditional-format';
import { ConditionalFormatsReading, type DifferentialFormatRead } from './conditional-format-read';
import { DataValidationsReading, type XlsxDataValidationsRead } from './data-validation';
import { mergedCellsRead, type MergedCellsRead } from './merged-cells';
import { strictPrefix } from './names';
import { Package, type PartXml } from './package';
import { readText } from './string-item';
import type { XlsxSharedStrings } from './shared-strings';
import { low, runSteps, type StepEnd } from './steps';
import type { XlsxStyles } from './styles';
import { bool, double, int } from './values';
import { readWhole, type WholeElement } from './whole-element';
import { decodeXString } from './x-string';
import { XlsxError } from './xlsx-error';
import { XmlError } from './xml-reader';

/** The cells a batch holds at most. */
export const batchSize = 4096;

/** What a worksheet's reader asks of the workbook's. */
export interface SheetOwner {
    readonly styles: XlsxStyles;
    readonly differentialFormats: readonly DifferentialFormatRead[];
    sharedStrings(): XlsxSharedStrings;
    isDynamicArray(cellMetadata: number): boolean;
    countCell(sheet: XlsxSheetInfo, row: number, column: number): void;
    cells(): number;
    rewindCells(to: number): void;
    countBytes(bytes: number): void;
    checkpoint(sheet: number): Promise<void>;
    report(sheet: number): void;
    closed(): void;
}

type State = 'start' | 'head' | 'cells' | 'tail' | 'finished';

/**
 * One worksheet's cells read as a stream (ADR-0330 §9): `read` reads the next batch into `cells`, row by row as the file
 * holds them, and between batches the read reports its progress and yields once a slice has spent its budget. Made by
 * `XlsxReader.openSheet`; close it before opening the next.
 */
export interface XlsxSheetReader {
    /** The sheet as the workbook lists it. */
    readonly sheet: XlsxSheetInfo;
    /** The cells of the batch the last `read` read, in the file's order. */
    readonly cells: readonly XlsxCell[];
    /** The rows the last `read` began that record a cell format of their own (`customFormat`), in the file's order. A row
     * comes in the batch that holds its first cell, or in an earlier one. */
    readonly rows: readonly XlsxRow[];
    /** The worksheet's column widths, complete once the first `read` has returned: they come before the cells. */
    readonly columns: readonly XlsxColumn[];
    /**
     * Every element of the worksheet the reader does not read, beside its cells and columns, in the file's order, complete
     * once `read` has returned false: `dimension`, `sheetViews` (of which only `frozenPanes` is read), `sheetFormatPr`,
     * `hyperlinks`, `drawing`, `legacyDrawing` (notes), `tableParts`, `sheetProtection`,
     * `pageMargins`, `pageSetup`, `extLst` (of which only `conditionalFormats` and `dataValidations` are read) and the rest, each as far as
     * `XlsxElement` keeps it. None of it is judged here: whether an element holds anything that matters is for the reader of the file to
     * say.
     */
    readonly otherElements: readonly XlsxElement[];
    /** Whether a row read so far sets a height of its own. */
    readonly customRowHeights: boolean;
    /** Whether a row read so far is hidden. */
    readonly hiddenRows: boolean;
    /** The runs of rows hidden, read so far, in order and none touching the next: the rows marked hidden, and, where the
     * sheet hides its rows by default (`zeroHeight`), every row it does not list. Complete once `read` has returned false. */
    readonly hiddenRowRuns: readonly XlsxRowRun[];
    /** The rows read so far that are in a group (`outlineLevel`) or mark one collapsed (`collapsed`), as runs in order, two
     * that touch differing in one or the other. On which side of a group its summary stands is `sheetPr`'s `outlinePr`,
     * among `otherElements`. */
    readonly rowOutlineRuns: readonly XlsxOutlineRun[];
    /** The runs of rows whose height is set by hand (`customHeight`), read so far, in order, each with its height in points:
     * the rows that set one, and, where the sheet gives every row a height by default (`sheetFormatPr`'s `customHeight`),
     * every row that says none of its own. A height the file only notes, fitted to the row's text by the application that
     * wrote it (`ht` without `customHeight`), is not one. Complete once `read` has returned false. */
    readonly rowHeights: readonly XlsxRowHeightRun[];
    /** Whether the sheet's view freezes panes; known once the first `read` has returned. */
    readonly frozenPanes: boolean;
    /** The worksheet's AutoFilter, read whole, or null where it has none; complete once `read` has returned false. Its
     * `<autoFilter>` is not among `otherElements`. */
    readonly autoFilter: XlsxAutoFilterRead | null;
    /** The worksheet's conditional formats, its own and its extension list's, complete once `read` has returned false. Its
     * `<conditionalFormatting>` elements are not among `otherElements`. */
    readonly conditionalFormats: XlsxConditionalFormatsRead;
    /** The worksheet's data validations, its own and its extension list's, complete once `read` has returned false. Its
     * `<dataValidations>` is not among `otherElements`. */
    readonly dataValidations: XlsxDataValidationsRead;
    /** The worksheet's Merged Cells, every one, in the file's order, each of two cells or more; complete once `read` has
     * returned false. Two may share a cell: that is for the reader of the file to judge. `mergeCells` is not among
     * `otherElements`. */
    readonly mergedCells: readonly XlsxMergedCell[];
    /** The references of `mergeCells` that name no range of the sheet's cells, as the file writes them (`''` for one it
     * leaves out); complete once `read` has returned false. */
    readonly mergedCellsNotRead: readonly string[];
    /** Reads the next batch of cells into `cells`; false when the worksheet has no more. Refuses the file by name
     * (`XlsxError`) on a cell it cannot read, or past the read's cells. */
    read(): Promise<boolean>;
    /** Closes the worksheet's part. */
    close(): Promise<void>;
}

export class SheetReader implements XlsxSheetReader {
    readonly #owner: SheetOwner;
    readonly #index: number;
    readonly #part: string;
    readonly #opened: PartXml;
    readonly #batch: XlsxCell[] = [];
    readonly #columns: XlsxColumn[] = [];
    readonly #rows: XlsxRow[] = [];
    readonly #other: XlsxElement[] = [];
    readonly #hiddenRuns: XlsxRowRun[] = [];
    readonly #outlineRuns: XlsxOutlineRun[] = [];
    readonly #heightRuns: XlsxRowHeightRun[] = [];
    /** The height every row takes that says none of its own; undefined where such a row is fitted to its text. */
    #defaultHeight: number | undefined;
    #zeroHeight = false;
    #state: State = 'start';
    #row = -1;
    #column = -1;
    #reported = 0;
    #customRowHeights = false;
    #hiddenRows = false;
    #frozenPanes = false;
    #autoFilter: XlsxAutoFilterRead | null = null;
    readonly #conditional: ConditionalFormatsReading;
    readonly #validations = new DataValidationsReading();
    #merged: MergedCellsRead | undefined;
    #closed = false;

    /** The sheet as the workbook lists it. */
    readonly sheet: XlsxSheetInfo;

    constructor(owner: SheetOwner, index: number, sheet: XlsxSheetInfo, part: string, opened: PartXml) {
        this.#owner = owner;
        this.#index = index;
        this.sheet = sheet;
        this.#part = part;
        this.#opened = opened;
        this.#conditional = new ConditionalFormatsReading(owner.differentialFormats);
    }

    /** The cells of the batch the last `read` read, in the file's order. */
    get cells(): readonly XlsxCell[] {
        return this.#batch;
    }

    /** The rows the last `read` began that record a cell format of their own (`customFormat`), in the file's order. A row
     * comes in the batch that holds its first cell, or in an earlier one. */
    get rows(): readonly XlsxRow[] {
        return this.#rows;
    }

    /** The worksheet's column widths, complete once the first `read` has returned: they come before the cells. */
    get columns(): readonly XlsxColumn[] {
        return this.#columns;
    }

    /**
     * Every element of the worksheet the reader does not read, beside its cells and columns, in the file's order, complete
     * once `read` has returned false: `dimension`, `sheetViews` (of which only `frozenPanes` is read), `sheetFormatPr`,
     * `hyperlinks`, `drawing`, `legacyDrawing` (notes), `tableParts`, `sheetProtection`,
     * `pageMargins`, `pageSetup`, `extLst` (of which only `conditionalFormats` and `dataValidations` are read) and the rest, each as far as
     * `XlsxElement` keeps it. None of it is judged here: whether an element holds anything that matters is for the reader of the file to
     * say.
     */
    get otherElements(): readonly XlsxElement[] {
        return this.#other;
    }

    /** Whether a row read so far sets a height of its own. */
    get customRowHeights(): boolean {
        return this.#customRowHeights;
    }

    /** Whether a row read so far is hidden. */
    get hiddenRows(): boolean {
        return this.#hiddenRows;
    }

    /** The runs of rows hidden, read so far, in order and none touching the next: the rows marked hidden, and, where the
     * sheet hides its rows by default (`zeroHeight`), every row it does not list. Complete once `read` has returned false. */
    get hiddenRowRuns(): readonly XlsxRowRun[] {
        return this.#hiddenRuns;
    }

    /** The rows read so far that are in a group (`outlineLevel`) or mark one collapsed (`collapsed`), as runs in order, two
     * that touch differing in one or the other. On which side of a group its summary stands is `sheetPr`'s `outlinePr`,
     * among `otherElements`. */
    get rowOutlineRuns(): readonly XlsxOutlineRun[] {
        return this.#outlineRuns;
    }

    /** The runs of rows whose height is set by hand (`customHeight`), read so far, in order, each with its height in points:
     * the rows that set one, and, where the sheet gives every row a height by default (`sheetFormatPr`'s `customHeight`),
     * every row that says none of its own. A height the file only notes, fitted to the row's text by the application that
     * wrote it (`ht` without `customHeight`), is not one. Complete once `read` has returned false. */
    get rowHeights(): readonly XlsxRowHeightRun[] {
        return this.#heightRuns;
    }

    /** The worksheet's AutoFilter, read whole, or null where it has none; complete once `read` has returned false. Its
     * `<autoFilter>` is not among `otherElements`. */
    get autoFilter(): XlsxAutoFilterRead | null {
        return this.#autoFilter;
    }

    /** The worksheet's conditional formats, its own and its extension list's, complete once `read` has returned false. Its
     * `<conditionalFormatting>` elements are not among `otherElements`. */
    get conditionalFormats(): XlsxConditionalFormatsRead {
        return this.#conditional.read;
    }

    /** The worksheet's data validations, its own and its extension list's, complete once `read` has returned false. Its
     * `<dataValidations>` is not among `otherElements`. */
    get dataValidations(): XlsxDataValidationsRead {
        return this.#validations.read;
    }
    /** The worksheet's Merged Cells, every one, in the file's order, each of two cells or more; complete once `read` has
     * returned false. Two may share a cell: that is for the reader of the file to judge. `mergeCells` is not among
     * `otherElements`. */
    get mergedCells(): readonly XlsxMergedCell[] {
        return this.#merged === undefined ? [] : this.#merged.cells;
    }

    /** The references of `mergeCells` that name no range of the sheet's cells, as the file writes them (`''` for one it
     * leaves out); complete once `read` has returned false. */
    get mergedCellsNotRead(): readonly string[] {
        return this.#merged === undefined ? [] : this.#merged.notRead;
    }

    /** Whether the sheet's view freezes panes; known once the first `read` has returned. */
    get frozenPanes(): boolean {
        return this.#frozenPanes;
    }

    /**
     * Reads the next batch of cells into `cells`; false when the worksheet has no more. Refuses the file by name
     * (`XlsxError`) on a cell it cannot read, or past the read's cells.
     */
    async read(): Promise<boolean> {
        if (this.#closed) throw new Error('The worksheet reader is closed.');
        this.#batch.length = 0;
        this.#rows.length = 0;
        if (this.#finished()) return false;
        await this.#owner.checkpoint(this.#index);
        const { xml, bytes } = this.#opened;
        try {
            await runSteps(xml, () => this.#save(), () => this.#step());
        } catch (error) {
            if (error instanceof XmlError) throw Package.refuse(error, this.#opened, this.#part, this.sheet.name);
            throw error;
        } finally {
            this.#owner.countBytes(bytes.bytesRead - this.#reported);
            this.#reported = bytes.bytesRead;
        }
        if (this.#finished()) {
            this.#owner.report(this.#index);
            await bytes.close();
        }
        // A last batch of formatted rows with no cell is still a batch: their formats are read.
        return this.#batch.length > 0 || this.#rows.length > 0 || !this.#finished();
    }

    #finished(): boolean {
        return this.#stateIs('finished');
    }

    /** The state, read where a call before may have changed it. */
    #stateIs(state: State): boolean {
        return this.#state === state;
    }

    /** Closes the worksheet's part. */
    async close(): Promise<void> {
        if (this.#closed) return;
        this.#closed = true;
        this.#owner.closed();
        await this.#opened.bytes.close();
    }

    /** What puts the reader back where a step began, for a step read again with more text. */
    #save(): () => void {
        const state = this.#state;
        const row = this.#row;
        const column = this.#column;
        const batch = this.#batch.length;
        const rows = this.#rows.length;
        const columns = this.#columns.length;
        const other = this.#other.length;
        const hidden = this.#hiddenRuns.length;
        const lastHidden = this.#hiddenRuns.at(-1);
        const outline = this.#outlineRuns.length;
        const lastOutline = this.#outlineRuns.at(-1);
        const heights = this.#heightRuns.length;
        const lastHeight = this.#heightRuns.at(-1);
        const defaultHeight = this.#defaultHeight;
        const flags = [this.#customRowHeights, this.#hiddenRows, this.#frozenPanes, this.#zeroHeight] as const;
        const autoFilter = this.#autoFilter;
        const conditional = this.#conditional.mark;
        const validations = this.#validations.mark;
        const merged = this.#merged;
        const cells = this.#owner.cells();
        return () => {
            this.#state = state;
            this.#row = row;
            this.#column = column;
            this.#batch.length = batch;
            this.#rows.length = rows;
            this.#columns.length = columns;
            this.#other.length = other;
            this.#hiddenRuns.length = hidden;
            if (lastHidden !== undefined) this.#hiddenRuns[hidden - 1] = lastHidden;
            this.#outlineRuns.length = outline;
            if (lastOutline !== undefined) this.#outlineRuns[outline - 1] = lastOutline;
            this.#heightRuns.length = heights;
            if (lastHeight !== undefined) this.#heightRuns[heights - 1] = lastHeight;
            this.#defaultHeight = defaultHeight;
            [this.#customRowHeights, this.#hiddenRows, this.#frozenPanes, this.#zeroHeight] = flags;
            this.#autoFilter = autoFilter;
            this.#conditional.rewind(conditional);
            this.#validations.rewind(validations);
            this.#merged = merged;
            this.#owner.rewindCells(cells);
        };
    }

    #step(): StepEnd {
        if (this.#state === 'start') this.#readRoot();
        if (this.#state === 'head' && this.#readHead() === 'more') return 'more';
        if (this.#state === 'cells') {
            const end = this.#readCells();
            if (end !== 'done' || this.#stateIs('cells')) return end;
        }
        if (this.#state === 'tail' && this.#readTail() === 'more') return 'more';
        return 'done';
    }

    #where(cell?: string): { part: string; sheet: string; cell?: string } {
        return cell === undefined ? { part: this.#part, sheet: this.sheet.name } : { part: this.#part, sheet: this.sheet.name, cell };
    }

    /** Reads the root, and refuses a worksheet that is not one. */
    #readRoot(): void {
        const xml = this.#opened.xml;
        xml.moveToContent();
        if (xml.namespaceUri().startsWith(strictPrefix)) {
            throw new XlsxError('strictOpenXml', 'The worksheet is saved as Strict Open XML, which is not read.', this.#where());
        }
        if (xml.localName() !== 'worksheet') throw new XlsxError('malformed', `The worksheet part's root is <${xml.localName()}>, not <worksheet>.`, this.#where());
        if (xml.isEmptyElement()) {
            this.#state = 'tail';
            return;
        }
        xml.read();
        this.#state = 'head';
    }

    /** Reads the children before `<sheetData>`. */
    #readHead(): 'more' | 'done' {
        const xml = this.#opened.xml;
        while (!xml.eof() && !(xml.nodeType() === 'endElement' && xml.depth() === 0)) {
            if (xml.nodeType() !== 'element') {
                xml.read();
                continue;
            }
            if (low(xml)) return 'more';
            switch (xml.localName()) {
                case 'sheetData':
                    this.#state = xml.isEmptyElement() ? 'tail' : 'cells';
                    if (this.#state === 'tail') this.#endRows();
                    xml.read();
                    return 'done';
                case 'cols':
                    this.#readColumns();
                    break;
                case 'sheetViews': {
                    const views = this.#readElement(0);
                    this.#other.push(views);
                    this.#frozenPanes = views.children.some(view => view.children.some(pane => {
                        const state = pane.attributes.get('state');
                        return pane.name === 'pane' && (state === 'frozen' || state === 'frozenSplit');
                    }));
                    break;
                }
                case 'sheetFormatPr': {
                    const format = this.#readElement(0);
                    this.#other.push(format);
                    // Rows hidden by default: every row the sheet does not list is hidden (ECMA-376 Part 1, §18.3.1.81).
                    this.#zeroHeight = bool(format.attributes.get('zeroHeight'));
                    // A height set on every row of the sheet: a row that says none of its own takes it.
                    if (bool(format.attributes.get('customHeight'))) {
                        const height = format.attributes.get('defaultRowHeight');
                        this.#defaultHeight = height === undefined ? undefined : double(height, this.#part);
                    }
                    break;
                }
                default:
                    this.#other.push(this.#readElement(0));
                    break;
            }
        }
        this.#state = 'tail';
        this.#endRows();
        return 'done';
    }

    /** Hides the rows from `first` to `last`, joining the run before where they touch it. */
    #hide(first: number, last: number): void {
        this.#hiddenRows = true;
        const before = this.#hiddenRuns.at(-1);
        if (before !== undefined && before.last + 1 >= first) this.#hiddenRuns[this.#hiddenRuns.length - 1] = Object.freeze({ first: before.first, last });
        else this.#hiddenRuns.push(Object.freeze({ first, last }));
    }

    /** An outline level as the file writes it, 0 when it writes none: a whole number from 0 to 7 (ECMA-376 Part 1, §18.3.1.73). */
    #levelOf(text: string | undefined, what: string): number {
        if (text === undefined) return 0;
        const level = int(text, this.#where());
        if (level < 0 || level > maxOutlineLevel) {
            throw new XlsxError('malformed', `${what} at the outline level ${String(level)}, and a worksheet has the levels 0 to ${String(maxOutlineLevel)}.`, this.#where());
        }
        return level;
    }

    /** Records how `row` is grouped, joining the run before where the two touch and are grouped alike. */
    #group(row: number, level: number, collapsed: boolean): void {
        if (level === 0 && !collapsed) return;
        const before = this.#outlineRuns.at(-1);
        if (before !== undefined && before.last === row - 1 && before.level === level && before.collapsed === collapsed) {
            this.#outlineRuns[this.#outlineRuns.length - 1] = Object.freeze({ ...before, last: row });
        } else {
            this.#outlineRuns.push(Object.freeze({ first: row, last: row, level, collapsed }));
        }
    }

    /** Gives the rows from `first` to `last` a height set by hand, joining the run before where they touch it at the same height. */
    #heighten(first: number, last: number, height: number): void {
        const before = this.#heightRuns.at(-1);
        if (before !== undefined && before.last + 1 === first && before.height === height) {
            this.#heightRuns[this.#heightRuns.length - 1] = Object.freeze({ first: before.first, last, height });
        } else {
            this.#heightRuns.push(Object.freeze({ first, last, height }));
        }
    }

    /** Takes the rows after the last one listed and before `end`, which the sheet does not list: hidden, and of a height set by
     * hand, where it says so of every row. */
    #skipRows(end: number): void {
        const first = this.#row + 1;
        if (first >= end) return;
        if (this.#zeroHeight) this.#hide(first, end - 1);
        if (this.#defaultHeight !== undefined) this.#heighten(first, end - 1, this.#defaultHeight);
    }

    /** Ends the rows: what the sheet says of every row it says of those after the last it lists. */
    #endRows(): void {
        this.#skipRows(maxRows);
    }

    #readColumns(): void {
        const xml = this.#opened.xml;
        if (xml.isEmptyElement()) {
            xml.read();
            return;
        }
        const depth = xml.depth();
        const sheet = this.sheet.name;
        const part = this.#part;
        xml.read();
        while (!xml.eof() && !(xml.nodeType() === 'endElement' && xml.depth() === depth)) {
            if (xml.nodeType() === 'element' && xml.localName() === 'col') {
                const a = xml.getAttribute('min');
                const b = xml.getAttribute('max');
                const min = a === undefined ? 0 : int(a, { part, sheet });
                const max = b === undefined ? min : int(b, { part, sheet });
                if (min < 1 || max < min || max > maxColumns) {
                    throw new XlsxError('malformed', `A column range ${String(min)} to ${String(max)} lies outside the sheet's columns.`, { part, sheet });
                }
                const w = xml.getAttribute('width');
                const width = w === undefined ? null : double(w, part);
                const hidden = bool(xml.getAttribute('hidden'));
                const outlineLevel = this.#levelOf(xml.getAttribute('outlineLevel'), `The columns ${String(min)} to ${String(max)} are`);
                const s = xml.getAttribute('style');
                const style = s === undefined ? 0 : int(s, { part, sheet });
                if (style < 0 || style >= this.#owner.styles.cellFormats.length) {
                    throw new XlsxError('malformed',
                        `The columns ${String(min)} to ${String(max)} name the cell format ${String(style)}, which the styles do not hold.`, { part, sheet });
                }
                this.#columns.push(Object.freeze({
                    first: min - 1, last: max - 1, width, hidden, styleIndex: style, bestFit: bool(xml.getAttribute('bestFit')),
                    customWidth: width === null || bool(xml.getAttribute('customWidth')),
                    outlineLevel, collapsed: bool(xml.getAttribute('collapsed')),
                }));
            }
            if (xml.nodeType() === 'element') xml.skip();
            else xml.read();
        }
        xml.read();
    }

    /** The element at the reader, kept as `XlsxElement` keeps it, `depth` levels below the worksheet's element; the reader
     * is left past its end. */
    #readElement(depth: number): XlsxElement {
        const xml = this.#opened.xml;
        const name = xml.localName();
        const attributes = new Map<string, string>();
        for (const attribute of xml.attributes()) {
            if (attribute.namespaceUri !== 'http://www.w3.org/2000/xmlns/' && !attributes.has(attribute.localName)) {
                attributes.set(attribute.localName, attribute.value);
            }
        }
        if (xml.isEmptyElement()) {
            xml.read();
            return Object.freeze({ name, attributes, children: Object.freeze([]), text: null, childrenCut: false });
        }
        const children: XlsxElement[] = [];
        let text: string | null = null;
        let cut = false;
        const end = xml.depth();
        xml.read();
        while (!xml.eof() && !(xml.nodeType() === 'endElement' && xml.depth() === end)) {
            const node = xml.nodeType();
            switch (node) {
                case 'element':
                    if (depth < elementMaxDepth && children.length < elementMaxChildren) {
                        children.push(this.#readElement(depth + 1));
                    } else {
                        cut = true;
                        xml.skip();
                    }
                    break;
                case 'text':
                case 'cdata':
                case 'significantWhitespace': {
                    const kept: string = text === null ? '' : text;
                    text = kept + xml.value().slice(0, elementMaxText - kept.length);
                    xml.read();
                    break;
                }
                case 'whitespace':
                case 'endElement':
                case 'none':
                    xml.read();
                    break;
                default:
                    unreachable(node);
            }
        }
        xml.read();
        return Object.freeze({ name, attributes, children: Object.freeze(children), text, childrenCut: cut });
    }

    /** Reads cells until the batch is full, `<sheetData>` ends, or the text ahead runs low. */
    #readCells(): 'more' | 'done' {
        const xml = this.#opened.xml;
        // Formatted rows count toward the batch, so that rows formatted with no cell are not gathered without end.
        while (this.#batch.length + this.#rows.length < batchSize) {
            if (xml.eof()) throw new XlsxError('malformed', 'The worksheet ends inside its cells.', this.#where());
            if (low(xml)) return 'more';
            const node = xml.nodeType();
            switch (node) {
                case 'element':
                    if (xml.localName() === 'row') {
                        this.#startRow();
                        if (xml.isEmptyElement()) xml.skip();
                        else xml.read();
                    } else if (xml.localName() === 'c') {
                        this.#readCell();
                    } else {
                        xml.skip();
                    }
                    break;
                case 'endElement':
                    if (xml.localName() === 'sheetData') {
                        xml.read();
                        this.#state = 'tail';
                        this.#endRows();
                        return 'done';
                    }
                    xml.read();
                    break;
                case 'text':
                case 'cdata':
                case 'whitespace':
                case 'significantWhitespace':
                case 'none':
                    xml.read();
                    break;
                default:
                    unreachable(node);
            }
        }
        return 'done';
    }

    #startRow(): void {
        const xml = this.#opened.xml;
        const where = this.#where();
        let r = this.#row + 1;
        let style: string | undefined;
        let customFormat = false;
        let hidden = false;
        let outlineLevel: string | undefined;
        let collapsed = false;
        let customHeight = false;
        let height: string | undefined;
        for (const attribute of xml.attributes()) {
            switch (attribute.localName) {
                case 'r':
                    r = int(attribute.value, where) - 1;
                    break;
                case 'customHeight':
                    customHeight = bool(attribute.value);
                    break;
                case 'ht':
                    height = attribute.value;
                    break;
                case 'hidden':
                    hidden = bool(attribute.value);
                    break;
                case 'outlineLevel':
                    outlineLevel = attribute.value;
                    break;
                case 'collapsed':
                    collapsed = bool(attribute.value);
                    break;
                case 's':
                    style = attribute.value;
                    break;
                case 'customFormat':
                    customFormat = bool(attribute.value);
                    break;
                default:
                    break;
            }
        }
        if (r < 0 || r >= maxRows) throw new XlsxError('malformed', `Row ${String(r + 1)} lies outside the sheet's rows.`, where);
        if (r <= this.#row) {
            throw new XlsxError('malformed', `Row ${String(r + 1)} comes after row ${String(this.#row + 1)}: a worksheet's rows are in order, each once.`, where);
        }
        // Where rows are hidden by default, those the sheet skips are; a row it lists is hidden where it says so.
        this.#skipRows(r);
        if (hidden) this.#hide(r, r);
        this.#group(r, this.#levelOf(outlineLevel, `Row ${String(r + 1)} is`), collapsed);
        if (customHeight) this.#customRowHeights = true;
        // A height without customHeight is one the application that wrote the file fitted to the row's text, for its own font.
        const set = height === undefined ? this.#defaultHeight : customHeight ? double(height, this.#part) : undefined;
        if (set !== undefined) this.#heighten(r, r, set);
        this.#row = r;
        this.#column = -1;
        if (!customFormat) return;
        // A row's s counts only beside customFormat (ECMA-376 Part 1, §18.3.1.73); without it the row records no format.
        const index = style === undefined ? 0 : int(style, where);
        if (index < 0 || index >= this.#owner.styles.cellFormats.length) {
            throw new XlsxError('malformed', `Row ${String(r + 1)} names the cell format ${String(index)}, which the styles do not hold.`, where);
        }
        this.#rows.push(Object.freeze({ row: r, styleIndex: index }));
    }

    #readCell(): void {
        const xml = this.#opened.xml;
        let reference: string | undefined;
        let type: string | undefined;
        let style: string | undefined;
        let metadata: string | undefined;
        for (const attribute of xml.attributes()) {
            switch (attribute.localName) {
                case 'r': reference = attribute.value; break;
                case 't': type = attribute.value; break;
                case 's': style = attribute.value; break;
                case 'cm': metadata = attribute.value; break;
                default: break;
            }
        }
        let r: number;
        let c: number;
        if (reference === undefined) {
            r = this.#row < 0 ? 0 : this.#row;
            c = this.#column + 1;
            if (c >= maxColumns) throw new XlsxError('malformed', 'A cell lies past the sheet\'s last column.', this.#where());
        } else {
            const place = parseCell(reference);
            if (place === undefined) throw new XlsxError('malformed', `'${reference}' is not a cell of the sheet.`, this.#where());
            r = place.row;
            c = place.column;
            if (this.#row >= 0 && r !== this.#row) {
                throw new XlsxError('malformed', `The cell is written inside row ${String(this.#row + 1)}, not its own.`, this.#where(reference));
            }
            if (c <= this.#column) {
                throw new XlsxError('malformed',
                    `The cell comes after ${formatCell(r, this.#column)}: a row's cells are in order, each once.`, this.#where(reference));
            }
        }
        this.#row = r;
        this.#column = c;
        this.#owner.countCell(this.sheet, r, c);
        const at = (): { part: string; sheet: string; cell?: string } => this.#where(formatCell(r, c));
        const cellType = cellTypeOf(type, at);
        const styleIndex = style === undefined ? 0 : int(style, at());
        if (styleIndex < 0 || styleIndex >= this.#owner.styles.cellFormats.length) {
            throw new XlsxError('malformed', `The cell names the cell format ${String(styleIndex)}, which the styles do not hold.`, at());
        }
        let value: string | null = null;
        let text: string | null = null;
        let formula: XlsxFormula | null = null;
        let rich = false;
        if (xml.isEmptyElement()) {
            xml.read();
        } else {
            const depth = xml.depth();
            xml.read();
            while (!xml.eof() && !(xml.nodeType() === 'endElement' && xml.depth() === depth)) {
                if (xml.nodeType() !== 'element') {
                    xml.read();
                    continue;
                }
                switch (xml.localName()) {
                    case 'v':
                        value = xml.readElementContentAsString();
                        break;
                    case 'f':
                        formula = this.#readFormula(metadata, at);
                        break;
                    case 'is':
                        [text, rich] = readText(xml);
                        xml.read();
                        break;
                    default:
                        xml.skip();
                        break;
                }
            }
            xml.read();
        }
        switch (cellType) {
            case 'sharedString': {
                const strings = this.#owner.sharedStrings();
                const index = value === null ? undefined : parseDigits(value);
                if (index === undefined || index >= strings.count) {
                    throw new XlsxError('malformed', `The cell names the shared string '${value === null ? '' : value}', which the workbook does not hold.`, at());
                }
                text = elementAt(strings.texts, index);
                rich = strings.isRich(index);
                break;
            }
            case 'inlineString':
                if (text === null) text = '';
                break;
            case 'formulaString':
                if (value !== null) value = decodeXString(value);
                break;
            case 'number':
            case 'boolean':
            case 'error':
            case 'date':
                break;
            default:
                unreachableType(cellType);
        }
        this.#batch.push(Object.freeze({ row: r, column: c, type: cellType, value, text, formula, styleIndex, isRichText: rich }));
    }

    #readFormula(metadata: string | undefined, at: () => { part: string; sheet: string; cell?: string }): XlsxFormula {
        const xml = this.#opened.xml;
        let kind: string | undefined;
        let reference: string | undefined;
        let shared: string | undefined;
        for (const attribute of xml.attributes()) {
            switch (attribute.localName) {
                case 't': kind = attribute.value; break;
                case 'ref': reference = attribute.value; break;
                case 'si': shared = attribute.value; break;
                default: break;
            }
        }
        const formulaKind = formulaKindOf(kind, at);
        const sharedIndex = shared === undefined ? null : int(shared, at());
        if (formulaKind === 'shared' && sharedIndex === null) throw new XlsxError('malformed', 'A shared formula names no group (si).', at());
        const cm = metadata === undefined ? undefined : parseDigits(metadata);
        const isDynamicArray = formulaKind === 'array' && cm !== undefined && this.#owner.isDynamicArray(cm);
        const text = decodeXString(xml.readElementContentAsString());
        return Object.freeze({ text, kind: formulaKind, reference: reference === undefined ? null : reference, sharedIndex, isDynamicArray });
    }

    /** Reads what follows the cells, to the part's end. */
    #readTail(): 'more' | 'done' {
        const xml = this.#opened.xml;
        while (!xml.eof()) {
            if (xml.nodeType() === 'element') {
                if (low(xml)) return 'more';
                // The AutoFilter and the Merged Cells are read whole: each may list more than an XlsxElement keeps.
                if (xml.localName() === 'autoFilter' && this.#autoFilter === null) this.#autoFilter = autoFilterRead(readWhole(xml));
                else if (xml.localName() === 'conditionalFormatting') this.#conditional.formatting(readWhole(xml));
                else if (xml.localName() === 'dataValidations') this.#validations.validations(readWhole(xml), false);
                else if (xml.localName() === 'extLst') {
                    const extensions = readWhole(xml);
                    this.#conditional.extensions(extensions);
                    this.#validations.extensions(extensions);
                    this.#other.push(keptOf(extensions, 0));
                } else if (xml.localName() === 'mergeCells' && this.#merged === undefined) this.#merged = mergedCellsRead(readWhole(xml));
                else this.#other.push(this.#readElement(0));
            } else {
                xml.read();
            }
        }
        this.#state = 'finished';
        return 'done';
    }
}

/** An element read whole, kept as `XlsxElement` keeps it, `depth` levels below the worksheet's element. */
function keptOf(element: WholeElement, depth: number): XlsxElement {
    const kept = depth < elementMaxDepth ? element.children.slice(0, elementMaxChildren) : [];
    return Object.freeze({
        name: element.name, attributes: element.attributes, children: Object.freeze(kept.map(held => keptOf(held, depth + 1))),
        text: element.text === '' ? null : element.text.slice(0, elementMaxText), childrenCut: kept.length < element.children.length,
    });
}

function cellTypeOf(type: string | undefined, at: () => { part: string; sheet: string; cell?: string }): XlsxCellType {
    switch (type) {
        case undefined:
        case 'n': return 'number';
        case 's': return 'sharedString';
        case 'inlineStr': return 'inlineString';
        case 'str': return 'formulaString';
        case 'b': return 'boolean';
        case 'e': return 'error';
        case 'd': return 'date';
        default: throw new XlsxError('malformed', `'${type}' is not a cell type.`, at());
    }
}

function formulaKindOf(kind: string | undefined, at: () => { part: string; sheet: string; cell?: string }): XlsxFormulaKind {
    switch (kind) {
        case undefined:
        case 'normal': return 'normal';
        case 'shared': return 'shared';
        case 'array': return 'array';
        case 'dataTable': return 'dataTable';
        default: throw new XlsxError('malformed', `'${kind}' is not a kind of Formula.`, at());
    }
}

function unreachableType(type: never): never {
    throw new Error(`Internal: ${String(type)} is not a cell's type.`);
}
