// The Grid Source a Sheet is to ExGrid (ADR-0046, ADR-0350 section 16): 1,048,576 rows, or the Sheet Size's (ADR-0460), that are places, of which
// it holds a Window of row instances around what the grid shows. It neither sorts nor filters: a Sheet's rows are
// places, and its columns are not queryable. Its Row Sequence Version moves only when another Sheet is shown,
// since that is the only time a position comes to mean another row (ADR-0011).

import {
    GridSummaryCells, RowHeights, type BeyondRow, type DistinctValues, type GridFilter, type GridFindAllPage, type GridFindAllRequest, type GridFindRequest, type GridFindResult, type GridRowFit, type GridSource, type GridSourceState,
    type GridSummaryRequest, type GridSummaryResult, type QueryColumn, type RowRange, type SortSpec,
} from '@ex-grid/core';
import { Sheet, type SheetChange } from '@ex-grid/sheet-engine';
import { sheetFindAll, sheetFindStep } from './sheet-find';
import type { SheetFonts } from './sheet-fonts';
import { pastWhatScrolls, SheetHeights } from './sheet-heights';
import { SheetPlaces } from './sheet-places';
import { SheetRow } from './sheet-row';
import { sheetSummaryDeclined, walkSheetSummary } from './sheet-summary';
import type { SheetWords } from './sheet-words';

/** A Grid Source over the Sheet shown. */
export class SheetSource implements GridSource<SheetRow> {
    /** True: every Window is of rows made for it, one `SheetRow` for each place, so none stands twice and the grid need
     * not walk it (ADR-0141). */
    readonly vouchesDistinctRows = true;
    readonly #listeners = new Set<() => void>();
    #sheet: Sheet;
    // Where the Sheet's rows and columns stand in the grid: those it does not hide (ADR-0731 section 3).
    #places: SheetPlaces;
    #version = 0;
    // The Sheet shown under the version before, which a grid that has not yet taken the newer rows still paints.
    #before: { readonly version: number; readonly sheet: Sheet; readonly places: SheetPlaces } | undefined;
    #state: GridSourceState<SheetRow>;
    // How many leading rows the grid holds as Pinned Rows: the Sheet's Frozen Panes, or the Consumer's (ADR-0730 §3).
    #leading = 0;
    // The places of the Sheet the Pinned Rows handed last are of: renewed whenever another Sheet is shown or rows are
    // hidden or shown, since a position then names another row.
    #pinnedOf: SheetPlaces | undefined;
    // Whether a Conditional Format of the Sheet shown sets a Number Format, as the rows handed last were read: a row a
    // change does not name may then show another text (ADR-0770).
    #rulesWriteTexts: boolean;
    // How tall the rows stand (ADR-0873): what the grid fits a row's text by, and the heights worked out by it.
    #fit: GridRowFit<SheetRow> | undefined;
    readonly #heights = new SheetHeights();
    // The heights of the rows the grid shows, by its rows, as last worked out.
    #rowHeights = RowHeights.none;

    // The Sheet's words as they stand, which say why a Selection Summary is declined over a refused cell.
    readonly #words: () => SheetWords;
    // One step's answer over the Sheet the step was asked of: the Sheet's own walk unless one is given, as a Sheet
    // searching Within the Workbook gives (ADR-0332 §5).
    readonly #step: (sheet: Sheet, request: GridFindRequest, places: SheetPlaces) => Promise<GridFindResult>;

    // What a Font is painted as, which says how tall a row it asks for (ADR-0875).
    readonly #fonts: () => SheetFonts;

    constructor(sheet: Sheet, words: () => SheetWords, fonts: () => SheetFonts,
        step: (sheet: Sheet, request: GridFindRequest, places: SheetPlaces) => Promise<GridFindResult> =
        (over, request, places) => Promise.resolve(sheetFindStep(over, request, places))) {
        this.#sheet = sheet;
        this.#places = SheetPlaces.of(sheet);
        this.#words = words;
        this.#fonts = fonts;
        this.#step = step;
        this.#rulesWriteTexts = rulesWriteTexts(sheet);
        this.#readHeights();
        this.#state = this.#stateOf([], 0, 0);
    }

    /** The Sheet the rows are of. */
    get sheet(): Sheet { return this.#sheet; }

    /** Where the Sheet's rows and columns stand in the grid as the rows handed last show them (ADR-0731 section 3). */
    get places(): SheetPlaces { return this.#places; }

    subscribe(listener: () => void): () => void {
        this.#listeners.add(listener);
        return () => { this.#listeners.delete(listener); };
    }

    snapshot(): GridSourceState<SheetRow> {
        return this.#state;
    }

    /** The grid's Pinned Rows (ADR-0600 section 6): the leading rows are handed beside the Window wherever it stands,
     * made as any row is; a Sheet keeps nothing last, so a trailing count is refused. */
    setPinnedRows(leading: number, trailing: number): void {
        if (!Number.isSafeInteger(leading) || leading < 0) throw new RangeError(`A count of Pinned Rows is a whole number of at least 0, not ${String(leading)} (ADR-0600).`);
        if (trailing !== 0) throw new RangeError("A Sheet's rows are places, and none is held at the bottom: its Frozen Panes lead (ADR-0730).");
        if (leading === this.#leading) return;
        this.#leading = leading;
        const { window, windowStart, rowSequenceVersion } = this.#state;
        this.#state = this.#stateOf(window, windowStart, rowSequenceVersion);
        // Heard after the grid's pass that told the counts, never inside it.
        void Promise.resolve().then(() => { this.#publish(); });
    }

    /** What the grid fits a row's text by (ADR-0872, ADR-0873, ADR-0875): every row that holds a wrapped text or a font of its own is counted again, now
     * that a column's width, the font or the Sheet's formatting may have moved. */
    setRowFit(fit: GridRowFit<SheetRow> | undefined): void {
        if (fit === this.#fit) return;
        this.#fit = fit;
        this.#heights.fitAll(this.#sheet, fit, this.#fonts());
        if (!this.#readHeights()) return;
        const { window, windowStart } = this.#state;
        this.#state = this.#stateOf(window, windowStart, this.#version);
        this.#publish();
    }

    setColumns(_columns: readonly QueryColumn<SheetRow>[]): void {
        // The columns name no Sort and no Filter here; their widths and declarations are the grid's.
    }

    setSorts(sorts: readonly SortSpec[]): void {
        if (sorts.length > 0) throw new Error("A Sheet's rows are places, and are not sorted (ADR-0046).");
    }

    setFilter(filter: GridFilter | undefined): void {
        if (filter !== undefined) throw new Error("A Sheet's rows are places, and are not filtered (ADR-0046).");
    }

    needRange(range: RowRange): Promise<void> {
        const { window, windowStart } = this.#state;
        if (range.start >= windowStart && range.start + range.count <= windowStart + window.length) return Promise.resolve();
        // A screen above and below what the grid shows, so a short scroll is answered from the rows in hand.
        const start = Math.max(0, range.start - range.count);
        const end = Math.min(this.#rowCount, range.start + 2 * range.count);
        const rows = Array.from({ length: Math.max(0, end - start) }, (_, i) => this.#rowAt(start + i));
        this.#state = this.#stateOf(rows, start, this.#version);
        // Heard after the grid's paint that asked, never inside it.
        return Promise.resolve().then(() => { this.#publish(); });
    }

    rows(range: RowRange, signal: AbortSignal): Promise<readonly SheetRow[]> {
        signal.throwIfAborted();
        const end = Math.min(this.#rowCount, range.start + range.count);
        return Promise.resolve(Array.from({ length: Math.max(0, end - range.start) }, (_, i) => this.#rowAt(range.start + i)));
    }

    // The row at `index`: the Window's instance where the Window holds it, so a row read twice is one instance
    // (ADR-0003), else a new one of the Sheet row the grid shows there.
    #rowAt(index: number): SheetRow {
        const { window, windowStart } = this.#state;
        const at = index - windowStart;
        const kept = at >= 0 && at < window.length ? window[at] : undefined;
        return kept ?? new SheetRow(this.#sheet, this.#places.sheetRow(index));
    }

    /** One Find step over the Sheet its Row Sequence Version names (ADR-0055): the one shown, or the one before it,
     * which a grid that has not yet taken the newer rows still paints, and whose answer it discards by the version
     * once it has. A step asked under an older version is given up, never answered "not found" about cells nobody
     * searched. */
    find(request: GridFindRequest, signal: AbortSignal): Promise<GridFindResult> {
        signal.throwIfAborted();
        const named = this.#named(request.rowSequenceVersion);
        if (named === undefined) return Promise.reject(new DOMException('The step was asked of a Sheet shown before the last one.', 'AbortError'));
        return this.#step(named.sheet, request, named.places);
    }

    /** A page of a Find All over the Sheet its Row Sequence Version names (ADR-0470 §7), as a step is answered: the
     * one shown, or the one before it. Asked under an older version, the list named rows of a Sheet no longer shown:
     * given up, never answered about cells nobody searched. Within the Workbook, the Sheet lists the matches itself. */
    findAll(request: GridFindAllRequest, signal: AbortSignal): Promise<GridFindAllPage> {
        signal.throwIfAborted();
        const named = this.#named(request.rowSequenceVersion);
        if (named === undefined) return Promise.reject(new DOMException('The Find All was asked of a Sheet shown before the last one.', 'AbortError'));
        return Promise.resolve(sheetFindAll(named.sheet, request, request.rowSequenceVersion, named.places));
    }

    /** A Selection Summary over the Sheet its Row Sequence Version names (ADR-0130), as C#'s `SheetSummary` answers
     * one: the Values of the selected cells in Excel's doubles, the figures that read numbers written in the Focus
     * cell's Number Format, or the summary declined over the first refused cell. Asked under an older version, the
     * selection named rows of a Sheet no longer shown: given up, never answered about cells nobody read. */
    summarize(request: GridSummaryRequest, signal: AbortSignal): Promise<GridSummaryResult> {
        signal.throwIfAborted();
        const named = this.#named(request.rowSequenceVersion);
        if (named === undefined) return Promise.reject(new DOMException('The summary was asked of a Sheet shown before the last one.', 'AbortError'));
        const { sheet } = named;
        const cells = new GridSummaryCells();
        const read = walkSheetSummary(sheet, request, cells, named.places);
        if (read.kind === 'refused') return Promise.resolve(sheetSummaryDeclined(read, this.#words()));
        // Average, Min, Max and Sum are shown in the Focus cell's Number Format, as Excel's status bar shows them in
        // the active cell's; the counts are whole numbers (read in the Windows run of 2026-10-11).
        const { focus } = read;
        return Promise.resolve(cells.answer(request.figures, focus === undefined ? undefined : figure => sheet.formatAs(focus, figure)));
    }

    // The Sheet a Row Sequence Version names, with its places then: the one shown, or the one before it.
    #named(version: number): { readonly sheet: Sheet; readonly places: SheetPlaces } | undefined {
        if (version === this.#version) return { sheet: this.#sheet, places: this.#places };
        return version === this.#before?.version ? this.#before : undefined;
    }

    distinctValues(_column: string, _signal: AbortSignal): Promise<DistinctValues> {
        return Promise.reject(new Error("A Sheet's columns are not queryable, so they offer no values to filter by (ADR-0046)."));
    }

    /** Shows another Sheet, or the same Sheet read whole, or the same Sheet with other rows hidden or shown (ADR-0731):
     * every position names a row of it now, so the Row Sequence Version moves (ADR-0011). */
    show(sheet: Sheet): void {
        this.#before = { version: this.#version, sheet: this.#sheet, places: this.#places };
        this.#sheet = sheet;
        this.#places = SheetPlaces.of(sheet);
        this.#rulesWriteTexts = rulesWriteTexts(sheet);
        this.#version++;
        this.#heights.fitAll(sheet, this.#fit, this.#fonts());
        this.#readHeights();
        const { window, windowStart } = this.#state;
        // A Sheet Size made smaller, or rows hidden, leave no row past the last in the Window (ADR-0460, ADR-0731).
        const rows = window.slice(0, Math.max(0, this.#rowCount - windowStart)).map((_, i) => new SheetRow(sheet, this.#places.sheetRow(windowStart + i)));
        this.#state = this.#stateOf(rows, windowStart, this.#version);
        this.#publish();
    }

    /** Takes what the Sheet shown changed: a new instance for every row the changes name, the same instance for
     * every other row, so only the changed rows are painted again (ADR-0003, SH-4). Answers whether any row in
     * the Window was renewed, or stands at another height: the rows named are fitted to their text again (ADR-0873). A
     * change that reaches rows it does not name comes with a new `cellAppearance`, for which the grid hands a new fit. */
    changed(changes: readonly SheetChange[]): boolean {
        const { window, windowStart } = this.#state;
        const fitted = this.#heights.fitRows(this.#sheet, this.#fit, this.#fonts(), new Set(changes.flatMap(change => change.rows)));
        const moved = (fitted || changes.some(change => change.resizesRows)) && this.#readHeights();
        let rows: SheetRow[] | undefined;
        let pinned = false;
        for (const change of changes) {
            for (const sheetRow of change.rows) {
                // A hidden row is in no row the grid shows.
                const row = this.#places.gridRow(sheetRow);
                if (row === undefined) continue;
                if (row < this.#leading) pinned = true;
                const at = row - windowStart;
                if (at < 0 || at >= window.length) continue;
                rows ??= [...window];
                rows[at] = new SheetRow(this.#sheet, sheetRow);
            }
        }
        // Rows no change names whose texts a Conditional Format's Number Format has moved, or a Data Bar or an Icon Set hidden
        // (ADR-0770 section 3, ADR-0772 section 4).
        const written = this.#rulesWriteTexts;
        this.#rulesWriteTexts = rulesWriteTexts(this.#sheet);
        if ((written || this.#rulesWriteTexts) && changes.some(change => change.reformatsUnnamedRows)) {
            window.forEach((row, at) => {
                if (!row.showsAnotherText) return;
                rows ??= [...window];
                rows[at] = new SheetRow(this.#sheet, row.index);
            });
            if (this.#state.pinned?.some(({ row }) => row.showsAnotherText) === true) pinned = true;
        }
        if (rows === undefined && !pinned && !moved) return false;
        // A Pinned Row the Window does not hold is made again with the state, so the one a change names is read anew.
        this.#state = this.#stateOf(rows ?? window, windowStart, this.#version, pinned);
        this.#publish();
        return true;
    }

    /** Renews every row in the Window, so each is read again: a change the engine names no row of, such as a Linked
     * Table gone back to waiting on another Sheet's account (ADR-0049). */
    renewWindow(): void {
        const { window, windowStart } = this.#state;
        if (window.length === 0) return;
        this.#state = this.#stateOf(window.map((_, i) => new SheetRow(this.#sheet, this.#places.sheetRow(windowStart + i))), windowStart, this.#version, true);
        this.#publish();
    }

    /** Whether the rows the grid shows would be more than it can scroll with `rows` of them `heightPx` tall (ADR-0870). */
    pastWhatScrollsWith(rows: readonly RowRange[], heightPx: number): boolean {
        const fit = this.#fit;
        return fit !== undefined && pastWhatScrolls(this.#rowHeights, rows, heightPx, this.#rowCount, fit.terms.rowHeightPx);
    }

    #publish(): void {
        // A listener may stop hearing as it hears.
        for (const listener of Array.from(this.#listeners)) listener();
    }

    // The rows the grid shows: Excel's, or the Workbook's size (ADR-0460), less those the Sheet hides (ADR-0731).
    get #rowCount(): number {
        return this.#places.rowCount;
    }

    // The heights as the Sheet and the fit now say them; whether any moved.
    #readHeights(): boolean {
        const before = this.#rowHeights;
        this.#rowHeights = this.#heights.shownIn(this.#sheet, this.#places, before);
        return this.#rowHeights !== before;
    }

    // The state over `window`. The Pinned Rows the Window does not hold are handed beside it, each the one handed before
    // where it is still of the Sheet shown, unless `renewPinned`.
    #stateOf(window: readonly SheetRow[], windowStart: number, version: number, renewPinned = false): GridSourceState<SheetRow> {
        const before = this.#state as GridSourceState<SheetRow> | undefined;
        const keep = !renewPinned && this.#pinnedOf === this.#places && before?.pinned !== undefined;
        const kept = new Map(keep ? before.pinned.map(p => [p.position, p.row] as const) : []);
        this.#pinnedOf = this.#places;
        const pinned: BeyondRow<SheetRow>[] = [];
        for (let position = 0; position < Math.min(this.#leading, this.#rowCount); position++) {
            const at = position - windowStart;
            if (at >= 0 && at < window.length) continue;
            pinned.push(Object.freeze({ position, row: kept.get(position) ?? new SheetRow(this.#sheet, this.#places.sheetRow(position)) }));
        }
        const rowHeights = this.#rowHeights;
        return Object.freeze({
            ...(pinned.length === 0 ? {} : { pinned: Object.freeze(pinned) }),
            ...(rowHeights === RowHeights.none ? {} : { rowHeights }),
            window: Object.freeze(window),
            windowStart,
            totalCount: this.#rowCount,
            loading: false,
            rowSequenceVersion: version,
            sorts: Object.freeze([]),
            filter: undefined,
        });
    }
}

/** Whether a Conditional Format of the Sheet sets the Number Format a cell's text is written under (ADR-0770), or hides a number behind its bar or its icon (ADR-0772). */
function rulesWriteTexts(sheet: Sheet): boolean {
    return sheet.conditionalFormats.some(({ condition, look }) => look.numberFormat !== undefined
        || (condition.kind === 'dataBar' && !condition.bar.showsValue) || (condition.kind === 'iconSet' && !condition.icons.showsValue));
}
