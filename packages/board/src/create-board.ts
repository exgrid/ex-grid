// A Board drawn into an element (ADR-0340, ADR-0370 section 3): the C# ExBoard component's markup, made of the family's
// own mounts, ExGrid's createGrid, ExPivot's createPivot and ExChart's createChart, laid out as the Board's rows.
// Nothing of a Board that does not bind is drawn: a part drawn beside a refusal would look like the whole.

import {
    ChartSync, createChart, createSurface, type ChartChrome, type ChartHandle, type ChartOptions, type SelectedPoint, type Sketch, type SurfaceHandle, type SurfaceOptions, type SurfaceSlice, type SurfaceView,
} from '@ex-grid/chart';
import { createGrid, EditorCompletion, type CellAppearance, type GridChrome, type GridColumn, type GridHandle, type GridOptions, type PasteRefusalReason, type SelectionRange, type TemporalLike } from '@ex-grid/core';
import { BoardRefusedError, type Snapshot } from '@ex-grid/data';
import { followPivotChart, type PivotChart, type PivotChartFollowing } from '@ex-grid/pivot-chart';
import { LocalPivotReportSource } from '@ex-grid/pivot-engine';
import { createPivot, type PivotChrome, type PivotHandle, type PivotSelectionChangedEvent, type PivotViewOptions } from '@ex-grid/pivot';
import { createSheet, type SheetChrome, type SheetHandle, type SheetOptions } from '@ex-grid/sheet';
import type { WorkbookDocument } from '@ex-grid/sheet-engine';
import type { BoardDiff } from './board-diff';
import type { BoardOutput } from './board-output';
import type { BoardSource } from './board-source';
import { boardGap, shareOf } from './board-sight';
import { declaredInput, type BoardCell, type BoardGridView, type BoardReading, type BoardRow } from './board-spec';
import { bindBoard, bindBoardThrough, type BoundBoard, type BoundChartView, type BoundFigureView, type BoundGridView, type BoundPivotChartView, type BoundPivotView } from './bound-board';
import type { BoundSheetView } from './bound-sheet';
import { askColumn, type BoardAi } from './board-ask';
import type { BoardEntry } from './entered-input';
import { SheetReview } from './sheet-review';
import { sameWorkbook } from './sheet-workbook';
import { emsOf, type FigureTrendPoint } from './figure';
import { figureName, keptText } from './figure-spec';
import { highlightAppearance } from './grid-highlight';
import { trendSparklines } from './grid-trend';
import { defined, elementAt, messageOf, unreachable } from './must';
import { shapedRowKind, type ShapedRow } from './shaped-grid';
import { count, grouped } from './words';

/** The height a view's title takes, in CSS pixels, written on the title itself so the view under it is drawn at
 * exactly what is left. */
export const boardTitleHeight = 28;

/** What a Board is drawn from: the options of {@link createBoard}. */
export interface BoardOptions {
    /** The Board, as {@link readBoard} reads it. A new one binds again. */
    readonly board: BoardReading;
    /** The Snapshot each input held in memory is bound to, by the input's name. A new record binds again; the same one
     * is not read twice. */
    readonly data: Readonly<Record<string, Snapshot>>;
    /**
     * The source each input held where the data lives is bound to, by the input's name (ADR-0343): asked its shape
     * before anything is drawn, while the Board says so, and then asked for each view's rows, points and the values
     * under a pivot's cells, handed the narrowing the Board's links put on it ({@link bindBoardThrough}). An input
     * named here and in `data` is refused. A new record binds again.
     */
    readonly sources?: Readonly<Record<string, BoardSource>> | undefined;
    /** The Board's width in CSS pixels, from which a chart's width is its share of its row (a chart is drawn at a
     * width it is told); grids and pivots stretch to their share. 1200 unless given. */
    readonly width?: number;
    /** The locale a view's text is written in: a BCP 47 tag, or `invariant`, which it is unless given (ADR-0370
     * section 10). */
    readonly locale?: string;
    /** Whether a chart's saved CSV puts a single quote before a field a spreadsheet would read as a formula, as
     * ExChart's `sanitizeFormulas` does: off unless set, so the file carries the data as it is (ADR-0591). */
    readonly sanitizeFormulas?: boolean;
    /** The Temporal namespace a date typed into a grid's filter is made with (ADR-0350 section 16): the browser's own,
     * or the polyfill the page loads. A grid showing a date column is refused without it, naming the column. */
    readonly temporal?: TemporalLike;
    /** Hears an output the user confirmed (ADR-0340, Q6), and only then: a selection on the way raises nothing. */
    readonly onOutput?: (output: BoardOutput) => void;
    /**
     * What the user changed last time, laid over the Board as it binds (ADR-0340, Q7), as {@link BoardDiff.read}
     * reads it back. What no longer fits the Board is dropped and said above its views, and the rest applies; the
     * Diff that did is then raised through `onDiff`, so a host keeping each one raised keeps no part that will not
     * apply. A new one binds the Board again, unless it is the one already shown, as when the host hands back each
     * Diff raised. A Board bound again for new data keeps what the user has changed since.
     */
    readonly diff?: BoardDiff | undefined;
    /** Raised when the user changes a view — a sort, a filter, a column's width, order, pinning or hiding, a pivot's
     * layout, a chart's series, range or axis, a sheet's cells, what they fill in of a grid's rows — with the whole Board Diff. The Board is never rewritten; the host
     * keeps this ({@link BoardDiff.toJson}) and hands it back as `diff` next time. */
    readonly onDiff?: (diff: BoardDiff) => void;
    /**
     * Whether the user goes through what an AI changed of a sheet (ADR-0890): off unless set. A Board drawn after another that had
     * the sheet marks each cell it changes, and under the sheet a strip walks them, and keeps each or puts it back. A cell put back is the
     * user's word against the Board's, in the Diff as any the user typed. What was not gone through stands as the Board wrote it.
     */
    readonly reviewChanges?: boolean;
    /**
     * The host's own AI, which answers the Board's AI Columns row by row (ADR-0893). Under a grid that shows one stands how many rows
     * have no answer, and a button that has them answered; nothing is asked before it is pressed, unless `upTo` says so. Without it the
     * grid says that nobody answers the column. A new one is asked from the next press on.
     */
    readonly ai?: BoardAi | undefined;
    /** The Chrome each kind of view is drawn with (ADR-0390): a Wrapper's, or the Consumer's own; the built-in
     * markup where a kind has none. A new one dresses the views again, and the same one costs nothing. */
    readonly chrome?: BoardChrome | undefined;
}

/**
 * The Chrome a Board hands its views, by kind, as the Razor ExBoard takes its `Chrome`, `PivotChrome` and
 * `ChartChrome`. ExBoard has no Wrapper of its own (ADR-0370 section 5): a Board is dressed by the Chromes the
 * family's Wrappers make for each product.
 */
export interface BoardChrome {
    /** The grids' Chrome, and the pivots' report grids' where `pivot` names no grid of its own. */
    readonly grid?: GridChrome<unknown>;
    /** The pivots' Chrome. */
    readonly pivot?: PivotChrome;
    /** The charts' Chrome, and the 3D surfaces' (ADR-0969). */
    readonly chart?: ChartChrome;
    /** The sheets' Chrome (ADR-0800); left out, `grid` dresses the grid they are drawn by, and the built-in markup the rest. */
    readonly sheet?: SheetChrome;
}

/** A Board drawn into an element, handed back by {@link createBoard}. */
export interface BoardHandle {
    /** Takes the options again, whole. A new Board, new data, another locale or a new Diff binds it again; another
     * width redraws its charts; the rest costs nothing. */
    update(options: BoardOptions): void;
    /** Stops the Board: its views are destroyed and its element emptied. */
    destroy(): void;
    /** The Board as bound now, or undefined while it is refused. */
    readonly bound: BoundBoard | undefined;
}

/**
 * The mounts a Board draws its views with: the family's own ({@link familyMounts}), or those a Framework Adapter wraps
 * around them to keep each view's handle by the element it draws into, as Blazor's does for its Razor slots, which
 * hold the Settled Mark and the inputs of the view they stand in (ADR-0410 section 5).
 */
export interface BoardMounts {
    /** Draws a grid view into `element`. */
    readonly grid: (element: HTMLElement, options: GridOptions<ShapedRow>) => GridHandle<ShapedRow>;
    /** Draws a pivot view into `element`. */
    readonly pivot: (element: HTMLElement, options: PivotViewOptions) => PivotHandle;
    /** Draws a chart view into `element`. */
    readonly chart: (element: HTMLElement, options: ChartOptions) => ChartHandle;
    /** Draws a chart view of a 3D surface or a contour map into `element` (ADR-0965); the family's own where it is left out. */
    readonly surface?: (element: HTMLElement, options: SurfaceOptions) => SurfaceHandle;
    /** Draws a sheet view into `element`. */
    readonly sheet: (element: HTMLElement, options: SheetOptions) => SheetHandle;
}

// How the reader has a 3D surface: the view it is turned to and the slices beside it, `null` for what its spec says, and the spec that was.
interface Turned {
    readonly spec: string;
    readonly view: SurfaceView | null;
    readonly slices: readonly SurfaceSlice[] | null;
}

/** The family's own mounts, `createGrid`, `createPivot`, `createChart` and `createSheet`, which {@link createBoard} draws with. */
// The sheet's is called by its name, not held: Blazor's script has it only once a Board draws a sheet (ADR-0803).
export const familyMounts: BoardMounts = Object.freeze({ grid: createGrid<ShapedRow>, pivot: createPivot, chart: createChart, sheet: (element: HTMLElement, options: SheetOptions) => createSheet(element, options) });

/**
 * Draws a Board into `element`, which becomes its root (ADR-0370 section 1): its views laid out in its rows, each
 * input bound to the Snapshot `data` holds under its name and checked against its declaration first (ADR-0341). A
 * Board that does not bind draws nothing but the refusal, naming the input or the path. A Framework Adapter renders
 * the element and hands the Board its props; nothing here assumes React's lifecycle or Blazor's.
 */
export function createBoard(element: HTMLElement, options: BoardOptions): BoardHandle {
    return createBoardWith(element, options, familyMounts);
}

/**
 * Draws a Board as {@link createBoard} does, each view with `mounts`: for a Framework Adapter whose Chrome's contents
 * arrive later than their slot, and so hold the Settled Mark and the inputs of the view the slot stands in, as Blazor's
 * Razor slots do (ADR-0410 section 5). It wraps {@link familyMounts} to keep each view's handle by its element.
 */
export function createBoardWith(element: HTMLElement, options: BoardOptions, mounts: BoardMounts): BoardHandle {
    const view = new BoardDrawing(element, options, mounts);
    return Object.freeze({
        update: (next: BoardOptions) => { view.update(next); },
        destroy: () => { view.destroy(); },
        get bound() { return view.bound; },
    });
}

interface Mounted {
    readonly destroy: () => void;
    /** Hears the Board narrowed, or the width changed. */
    readonly redraw: () => void;
    /** Hands the view the Board's Chrome again, another one. */
    readonly dress: () => void;
}

// What stands in a chart view's stage, drawn again with all its view now holds.
interface Plotted {
    readonly draw: () => void;
    readonly destroy: () => void;
}

// A Sheet a Board drew, which the next Board draws its view of the same id with, so that its undo stack stays (ADR-0804).
interface KeptSheet {
    readonly id: string;
    readonly host: HTMLElement;
    readonly sheet: SheetHandle;
    /** The document the Sheet has: the one it was given, or raised, last. */
    given: WorkbookDocument;
    /** Whether the user had moved cells before the Sheet was made, which its undo stack does not know. */
    movedBefore: boolean;
    /** What a Board changed of it that the user has not gone through (ADR-0890). */
    review?: SheetReview;
}

/** @internal Draws a Board with the mounts it is given; {@link createBoard} hands it the family's. */
export class BoardDrawing {
    readonly #element: HTMLElement;
    readonly #mounts: BoardMounts;
    #options: BoardOptions;
    #pivotCharts: Mounted[] = [];
    #laidPivot: { readonly from: BoardChrome | undefined; readonly pivot: PivotChrome | undefined } | undefined;
    #bound: BoundBoard | undefined;
    // The Diff last handed in: one handed again is not new, and one that differs from it is, even an earlier one.
    #handedDiff: BoardDiff | undefined;
    // The inline style the Board writes on its root, and what the root held there before.
    readonly #ownStyle: Readonly<Record<'display' | 'flexDirection' | 'gap', string>>;
    #raised: BoardDiff | undefined;
    // The Board last bound, on which the user's changes kept are made, through a refusal between too (ADR-0722).
    #drawn: BoardReading | undefined;
    #mounted: Mounted[] = [];
    // Each view's section told its share of the Board's width again, where the width changes.
    #placed: (() => void)[] = [];
    // The Sheets drawn, and those of the Board before while the next is bound.
    #sheets: KeptSheet[] = [];
    #kept: KeptSheet[] = [];
    // How each 3D surface was last turned, the slices opened beside it (ADR-0969), and the spec it was turned under: the reader's own, and no change of the Board, so it is no part of the
    // Diff (ADR-0965).
    readonly #turned = new Map<string, Turned>();
    #keptLocale: string | undefined;
    // The Chart Sync each chart drawn is read and narrowed with, by its view's id (ADR-0932).
    #syncs: ReadonlyMap<string, ChartSync> = new Map();
    #unsubscribe: (() => void)[] = [];
    // Each AI Column asked for on the Board as bound, by its input and name: what stops it while it is, and what was said once it ended.
    readonly #asks = new Map<string, { readonly stop: AbortController | undefined; readonly ended: string | undefined }>();
    // What tells each line under a grid how far its AI Column is.
    #askLines: (() => void)[] = [];
    // Set while a binding is under way, and left set by one that threw, so the next update binds again rather than
    // keep the emptied Board.
    #binding = false;
    // Each binding's number: a binding over sources answered after another began is dropped, never drawn over it
    // (spine rule 6).
    #generation = 0;
    #asking: AbortController | undefined;
    #destroyed = false;

    constructor(element: HTMLElement, options: BoardOptions, mounts: BoardMounts) {
        this.#element = element;
        this.#mounts = mounts;
        this.#options = options;
        element.classList.add('ex-board');
        const { display, flexDirection, gap } = element.style;
        this.#ownStyle = Object.freeze({ display, flexDirection, gap });
        Object.assign(element.style, { display: 'flex', flexDirection: 'column', gap: `${boardGap}px` });
        this.#handedDiff = options.diff;
        this.#bind(options.diff);
    }

    get bound(): BoundBoard | undefined {
        return this.#bound;
    }

    update(options: BoardOptions): void {
        if (this.#destroyed) return;
        const was = this.#options;
        this.#options = options;
        const bound = this.#bound;
        // A Diff handed in again is not new; another is new unless it is what the Board already shows, as when the host
        // hands back each Diff raised.
        const newDiff = options.diff !== this.#handedDiff;
        this.#handedDiff = options.diff;
        const shown = () => bound !== undefined && (options.diff === undefined ? bound.diff.isEmpty : options.diff.sameAs(bound.diff));
        if (!this.#binding && options.board === was.board && options.data === was.data && options.sources === was.sources
            && options.locale === was.locale && options.temporal === was.temporal && (!newDiff || shown())) {
            if (options.chrome !== was.chrome) for (const mounted of this.#mounted) mounted.dress();
            if (options.ai !== was.ai) this.#sayAsks();
            if (options.width !== was.width) {
                for (const place of this.#placed) place();
                for (const mounted of this.#mounted) mounted.redraw();
            }
            return;
        }
        // Bound again for a new Board or new data, the user's changes since are kept, through a refusal between too (the
        // Diff last raised is them): only a new Diff replaces them. Kept over a new Board, they were made on the Board
        // shown, and each part the new one sets anew is its own (ADR-0722).
        if (newDiff) this.#bind(options.diff);
        else this.#bind(bound?.diff ?? this.#raised ?? options.diff, options.board === was.board ? undefined : this.#drawn);
    }

    destroy(): void {
        if (this.#destroyed) return;
        this.#destroyed = true;
        this.#clear();
        this.#dropKept();
        this.#element.classList.remove('ex-board');
        Object.assign(this.#element.style, this.#ownStyle);
    }

    #clear(): void {
        // A binding over sources still on its way is dropped when it comes, and asks them nothing more.
        this.#generation++;
        this.#asking?.abort();
        this.#asking = undefined;
        for (const { stop } of this.#asks.values()) stop?.abort();
        this.#asks.clear();
        this.#askLines = [];
        for (const unsubscribe of this.#unsubscribe) unsubscribe();
        this.#unsubscribe = [];
        for (const mounted of this.#mounted) mounted.destroy();
        this.#mounted = [];
        this.#placed = [];
        this.#element.replaceChildren();
        // The Board shown lets go of its questions to its sources.
        this.#bound?.dispose();
        this.#bound = undefined;
    }

    #bind(laid: BoardDiff | undefined, drawn?: BoardReading): void {
        this.#keepSheets();
        this.#clear();
        this.#binding = true;
        const { board, data, sources, locale = 'invariant' } = this.#options;
        const root = this.#element;
        if (board.title !== '') root.append(made('h2', 'ex-board-title', board.title));
        const options = laid === undefined ? { locale } : drawn === undefined ? { locale, diff: laid } : { locale, diff: laid, drawn };
        if (sources !== undefined && Object.keys(sources).length > 0) {
            // Its sources are asked their shapes before anything is drawn (ADR-0341), and the Board says so meanwhile.
            const generation = this.#generation;
            const asking = new AbortController();
            this.#asking = asking;
            const said = made('div', 'ex-board-binding', 'Asking the sources for their shapes.');
            said.setAttribute('role', 'status');
            root.append(said);
            this.#binding = false;
            // A Board that does not bind is drawn as its refusal. Sources that fail are said in its place too, and the
            // failure goes on to the host's error path; the next update asks them again, as a binding that threw does.
            bindBoardThrough(board, data, sources, { ...options, signal: asking.signal }).then(bound => { // oxlint-disable-line ex-grid/no-catch -- a refusal is drawn in the Board's place, and any other failure is said there and rethrown
                if (generation !== this.#generation || this.#destroyed) {
                    bound.dispose();
                    return;
                }
                said.remove();
                this.#adopt(bound);
            }, (error: unknown) => {
                if (generation !== this.#generation || this.#destroyed) return;
                said.remove();
                if (error instanceof BoardRefusedError) {
                    this.#refuse(error);
                    return;
                }
                this.#refuse(new BoardRefusedError('', `The sources did not answer: ${messageOf(error)}`, { cause: error }));
                this.#binding = true;
                throw error;
            });
            return;
        }
        let bound: BoundBoard;
        try {
            bound = bindBoard(board, data, options);
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- a Board that does not bind is drawn as its refusal, naming the path
            if (!(error instanceof BoardRefusedError)) throw error;
            this.#refuse(error);
            this.#binding = false;
            return;
        }
        this.#adopt(bound);
    }

    // Takes the Sheets the next Board draws too out of what is cleared, their elements with them. Another locale is another
    // culture's Workbook, so it keeps none.
    #keepSheets(): void {
        const { board } = this.#options;
        const stay = (kept: KeptSheet) => this.#keptLocale === this.#locale() && board.views.some(view => view.kind === 'sheet' && view.id === kept.id);
        const all = [...this.#kept, ...this.#sheets];
        this.#sheets = [];
        this.#kept = all.filter(stay);
        for (const kept of all) if (!this.#kept.includes(kept)) kept.sheet.destroy();
    }

    #dropKept(): void {
        for (const { sheet } of this.#kept) sheet.destroy();
        this.#kept = [];
    }

    #refuse(error: BoardRefusedError): void {
        this.#dropKept();
        const refusal = made('div', 'ex-board-refusal', error.path === '' ? error.message : `${error.path}: ${error.message}`);
        refusal.setAttribute('role', 'alert');
        this.#element.append(refusal);
    }

    // Draws a bound Board's views and hears them.
    #adopt(bound: BoundBoard): void {
        this.#binding = true;
        const { board } = this.#options;
        const root = this.#element;
        // A grid the core would refuse is the Board's refusal, said before any view is drawn: a part drawn beside it
        // would look like the whole.
        const undrawable = this.#undrawable(bound);
        if (undrawable !== undefined) {
            bound.dispose();
            this.#refuse(undrawable);
            this.#binding = false;
            return;
        }
        this.#bound = bound;
        this.#drawn = bound.board;
        if (bound.dropped.length > 0) {
            // What of the user's last changes no longer fits is said, never applied to something else (ADR-0340, Q7;
            // spine rule 1).
            const said = made('div', 'ex-board-dropped');
            said.setAttribute('role', 'status');
            const list = made('ul', 'ex-board-dropped-list');
            for (const dropped of bound.dropped) list.append(made('li', 'ex-board-dropped-part', dropped));
            said.append(made('span', 'ex-board-dropped-lead', 'Not laid over, as the Board has changed:'), list);
            root.append(said);
        }
        this.#syncs = new Map(board.sync.flatMap(together => {
            const sync = new ChartSync();
            return together.map(id => [id, sync] as const);
        }));
        try {
            for (const row of board.layout) root.append(this.#row(bound, row));
        } finally {
            // A view whose mount threw leaves none of the others running behind it.
            if (this.#mounted.length !== bound.views.length) this.#clear();
            this.#dropKept();
        }
        this.#keptLocale = this.#locale();
        this.#unsubscribe.push(bound.subscribe(() => { for (const mounted of this.#mounted) mounted.redraw(); }));
        // A grid's sort and filter are its source's (ADR-0001), which says when they move; a narrowing moves only its
        // rows, and raises no Diff.
        for (const view of bound.views) {
            if (view.kind !== 'grid') continue;
            let { sorts, filter } = view.source.snapshot();
            this.#unsubscribe.push(view.source.subscribe(() => {
                const now = view.source.snapshot();
                if (now.sorts === sorts && now.filter === filter) return;
                ({ sorts, filter } = now);
                this.#changed();
            }));
        }
        // What is laid over is not the user's change: only a change from it is raised, and the Diff that applied, when
        // some of it did not.
        this.#raised = bound.dropped.length > 0 ? undefined : bound.diff;
        this.#binding = false;
        this.#changed();
        // A few rows the host says need no press (ADR-0893), after what the host hears of the Board as drawn, which may bind it again.
        const upTo = this.#options.ai?.upTo;
        if (upTo === undefined) return;
        for (const view of bound.views) {
            if (view.kind !== 'grid') continue;
            const { data } = view.view.grid;
            for (const column of view.asked) {
                const left = bound.unanswered(data, column).length;
                if (this.#bound === bound && left > 0 && left <= upTo && !this.#asks.has(JSON.stringify([data, column]))) this.#ask(bound, data, column);
            }
        }
    }

    // A grid whose filter offers dates is made with Temporal, which the core refuses to draw without (ADR-0350 section
    // 16); the first such grid of a Board given none, named by its path.
    #undrawable(bound: BoundBoard): BoardRefusedError | undefined {
        if (this.#options.temporal !== undefined) return undefined;
        for (const [at, view] of bound.views.entries()) {
            if (view.kind !== 'grid') continue;
            const dated = view.columns.find(column => column.type === 'date' && column.queryable !== false);
            if (dated !== undefined) {
                return new BoardRefusedError(`views[${at}].grid`, `Column '${dated.name}' holds dates, and a date typed into its filter is made with `
                    + 'Temporal, which the Board was not given: pass `temporal`, the browser\'s Temporal or a polyfill\'s (ADR-0350 section 16).');
            }
        }
        return undefined;
    }

    // Raises the Diff when it now differs from the one last raised.
    #changed(): void {
        const bound = this.#bound;
        // What a Sheet that stays says as the Board's changes are done on it is the Board's, raised once all is drawn.
        if (bound === undefined || this.#binding) return;
        const diff = bound.diff;
        if (this.#raised !== undefined && diff.sameAs(this.#raised)) return;
        this.#raised = diff;
        this.#options.onDiff?.(diff);
    }

    #row(bound: BoundBoard, row: BoardRow): HTMLElement {
        const shares = row.cells.reduce((sum, cell) => sum + cell.width, 0);
        const line = made('div', 'ex-board-row');
        // A row's height is each view's own: a grid's or a pivot's viewport, a chart's stage. A chart's toolbar sits
        // above its stage at the height its stylesheet gives it, so the row grows to hold it; nothing is clipped.
        Object.assign(line.style, { display: 'flex', gap: `${boardGap}px`, alignItems: 'flex-start' });
        for (const cell of row.cells) line.append(this.#cell(bound, row, cell, shares));
        return line;
    }

    #cell(bound: BoundBoard, row: BoardRow, cell: BoardCell, shares: number): HTMLElement {
        const view = bound.view(cell.view);
        const section = made('section', 'ex-board-view');
        section.dataset['exView'] = cell.view;
        // A number nobody named says nothing, so a Figure View with no title is given what it is (ADR-0760, section 8).
        const name = view.view.title === '' && view.kind === 'figure' ? figureName(view.view.figure) : view.view.title;
        section.setAttribute('aria-label', name === '' ? cell.view : name);
        Object.assign(section.style, { flex: `${cell.width} 1 0`, minWidth: '0', display: 'flex', flexDirection: 'column' });
        // In an element as wide as what it holds, as the Wrappers' is, a view asks for its share of the Board's width and no more
        // and no less: a pivot that lost its columns would draw the Board in, and leave the chart beside it, which is drawn
        // at its share, standing out of it.
        const place = (): void => { section.style.setProperty('contain-intrinsic-inline-size', `${this.#share(row, cell, shares)}px`); };
        section.style.setProperty('contain', 'inline-size');
        this.#placed.push(place);
        place();
        if (name !== '') {
            const title = made('h3', 'ex-board-view-title', name);
            Object.assign(title.style, {
                margin: '0', height: `${boardTitleHeight}px`, lineHeight: `${boardTitleHeight}px`, fontSize: 'inherit', overflow: 'hidden',
                whiteSpace: 'nowrap', textOverflow: 'ellipsis',
            });
            section.append(title);
        }
        const host = made('div', 'ex-board-view-host');
        section.append(host);
        switch (view.kind) {
            case 'grid': this.#mounted.push(this.#grid(bound, view, row, host, section)); break;
            case 'pivot': this.#mounted.push(this.#pivot(bound, view, row, host, section)); break;
            case 'chart': this.#mounted.push(this.#chart(bound, view, row, cell, shares, host)); break;
            case 'pivotChart': this.#mounted.push(this.#pivotChart(bound, view, row, cell, shares, host)); break;
            case 'figure': this.#mounted.push(drawnFigure(view, host, () => this.#share(row, cell, shares))); break;
            case 'sheet': this.#mounted.push(this.#sheet(bound, view, row, cell, shares, host, section)); break;
            default: throw new Error(`Internal: ${String(view satisfies never)} is not a view.`);
        }
        return section;
    }

    #grid(bound: BoundBoard, view: BoundGridView, row: BoardRow, host: HTMLElement, section: HTMLElement): Mounted {
        const id = view.view.id;
        const statuses: HTMLElement[] = [];
        // Over a source held on a server, what a selection could not read and what the source did not answer are said
        // under the grid (ADR-0343; spine rule 1).
        const linkStatus = made('span', 'ex-board-link-status');
        linkStatus.setAttribute('role', 'status');
        const say = () => { linkStatus.textContent = statusOf(view); };
        // A gesture the view takes redraws the grid with what it now shows; one it refuses, a round trip behind a
        // hide, changes nothing (spine rule 6).
        const taken = (took: boolean) => {
            if (!took || this.#bound !== bound) return;
            grid.update(options());
            this.#changed();
        };
        // The groups' rows and the grand total's are drawn as what they are, and only where the Board makes any (ADR-0801).
        const { rowToggleColumn, pinnedTrailingRowCount } = view;
        const gathered: Partial<GridOptions<ShapedRow>> = {
            ...(rowToggleColumn === undefined && pinnedTrailingRowCount === 0 ? {} : { rowKind: shapedRowKind, pinnedTrailingRowCount }),
            ...(rowToggleColumn === undefined ? {} : {
                rowToggleColumn, rowOpen: view.rowOpen, rowToggleLabel: view.rowToggleLabel,
                // The source tells the grid of the rows this shows or takes away.
                onRowToggled: ({ row: toggled, open }) => {
                    if (this.#bound === bound && view.toggle(toggled, open)) this.#changed();
                },
            }),
        };
        const cellAppearance = gridAppearance(view.view, bound.board, this.#locale());
        const entry = view.isEntered ? this.#entering(bound, view) : undefined;
        const options = (): GridOptions<ShapedRow> => ({
            columns: view.columns,
            source: view.source,
            pinnedColumnCount: view.pinnedColumnCount,
            ...gathered,
            ...(cellAppearance === undefined ? {} : { cellAppearance }),
            viewportHeight: row.height,
            viewportWidth: 'stretch',
            locale: this.#locale(),
            ...(this.#options.temporal === undefined ? {} : { temporal: this.#options.temporal }),
            ...(this.#options.chrome?.grid === undefined ? {} : { chrome: this.#options.chrome.grid }),
            onSelectionChanged: next => {
                // A selection a grid raises after the Board was bound again is of a grid no longer shown.
                if (this.#bound !== bound) return;
                // A selection narrows the views its links reach; a dropped one, raised as an empty one, takes the
                // narrowing away with it (ADR-0011).
                entry?.selected(next.focus?.column);
                bound.select(id, next);
                for (const status of statuses) status.textContent = '';
                say();
            },
            ...entry?.options,
            onColumnWidthChanged: change => { taken(view.resize(change.column, change.widthPx)); },
            onColumnOrderChanged: order => { taken(view.reorder(order)); },
            onColumnHidden: column => { taken(view.hide(column)); },
            onPinnedCountChanged: pinned => { taken(view.pin(pinned)); },
        });
        const grid = this.#mounts.grid(host, options());
        if (view.fetched !== undefined) {
            section.append(linkStatus);
            this.#unsubscribe.push(view.fetched.subscribe(say));
        }
        const counts: (() => void)[] = [];
        for (const output of bound.board.outputs.filter(o => o.from === id)) {
            // Never disabled: with nothing selected, a press says so (spine rule 6).
            const line = made('div', 'ex-board-confirm-row');
            Object.assign(line.style, { marginTop: `${boardGap / 2}px`, display: 'flex', gap: `${boardGap / 2}px`, alignItems: 'center' });
            const button = made('button', 'ex-board-confirm', output.confirm);
            button.type = 'button';
            button.dataset['exOutput'] = output.name;
            const status = made('span', 'ex-board-confirm-status');
            status.setAttribute('role', 'status');
            statuses.push(status);
            button.addEventListener('click', () => {
                if (this.#bound !== bound) return;
                // The grid raises its Selection in the microtask after the gesture that made it, before the browser
                // dispatches the next event, so a press reads the selection it was made against.
                const raised = bound.confirm(output.name);
                if (raised === undefined) {
                    // Over a server, a selection reaching rows not fetched says so, and one holding a group without its
                    // rows that, rather than that none was made.
                    status.textContent = output.entered ? 'Nothing is filled in yet.' : whyNothing(view);
                    return;
                }
                status.textContent = '';
                this.#options.onOutput?.(raised);
            });
            line.append(button);
            if (output.entered) {
                // Some of the rows filled in may be out of sight, so how many are handed on is said before they are (ADR-0806).
                const said = made('span', 'ex-board-entered-count');
                said.setAttribute('role', 'status');
                const tell = () => {
                    const filled = bound.filledRows(view.view.grid.data);
                    // What an AI wrote and no person has gone over is said as well, as whoever presses answers for it (ADR-0893).
                    const byAi = filled.filter(at => view.asked.some(column => bound.isFromAi(view.view.grid.data, at, column))).length;
                    said.textContent = `${count(filled.length, 'row')} filled in${byAi === 0 ? '' : `, ${grouped(byAi)} with a value from the AI`}`;
                };
                tell();
                counts.push(tell);
                line.append(said);
            }
            line.append(status);
            section.append(line);
        }
        // Last, so that what is said moves no button.
        if (entry !== undefined) section.append(entry.status);
        counts.push(...view.asked.map(column => this.#asked(bound, view, column, section)));
        // Its source tells it of the rows a link lets through; a narrowing lets go of what was said of its selection.
        const redraw = (): void => {
            say();
            for (const tell of counts) tell();
        };
        return { destroy: () => { grid.destroy(); }, redraw, dress: () => { grid.update(options()); } };
    }

    // What a grid the user fills in is given beside a grid's own options (ADR-0806): each write read by its column's kind and handed
    // to the Board, whole or not at all. What a paste cannot be read as is said under the grid, for a grid says only that it was
    // refused.
    #entering(bound: BoundBoard, view: BoundGridView): {
        readonly options: Partial<GridOptions<ShapedRow>>; readonly status: HTMLElement; readonly selected: (column: number | undefined) => void;
    } {
        const input = view.view.grid.data;
        const asked = view.asked;
        const status = made('span', 'ex-board-entry-status');
        status.setAttribute('role', 'status');
        let focused: string | undefined;
        const written = (entries: readonly BoardEntry[]): string | undefined => {
            const refusal = bound.enter(input, entries);
            if (refusal === undefined) this.#changed();
            return refusal;
        };
        // The cells of a write over positions, which were judged against the rows' order then: one that moved since is refused.
        const cellsOf = (targets: readonly SelectionRange[], version: number): readonly { readonly at: number; readonly row: number; readonly column: string; readonly index: number }[] | undefined => {
            const { window, windowStart, rowSequenceVersion } = view.source.snapshot();
            if (version !== rowSequenceVersion || this.#bound !== bound) return undefined;
            return targets.flatMap(range => Array.from({ length: range.rowCount * range.columnCount }, (_, i) => {
                const row = range.topRow + Math.floor(i / range.columnCount);
                const index = range.leftColumn + i % range.columnCount;
                const held = elementAt(window, row - windowStart);
                if (held.kind !== 'detail') throw new Error('Internal: a grid wrote over a row that is none of the data.');
                return { at: held.at, row, index, column: elementAt(view.columns, index).name };
            }));
        };
        const options: Partial<GridOptions<ShapedRow>> = {
            cellState: (row, column) => (row.kind !== 'detail' ? 'normal' : bound.isEntered(input, row.at, column.name) ? 'modified' : bound.isFromAi(input, row.at, column.name) ? 'generated' : 'normal'),
            ...(asked.length === 0 ? {} : { cellMessage: (row, column) => view.writtenOver(bound, row, column.name) }),
            editorText: (row, column) => view.typedText(row, column.name),
            completeEditorText: text => {
                const choices = focused === undefined ? [] : view.choicesFor(focused, text);
                return new EditorCompletion({ candidates: choices.map(choice => ({ insert: choice, label: choice, start: 0, length: text.length })), endsEntry: true });
            },
            onEdit: intent => {
                const { row, column } = intent;
                if (row.kind !== 'detail' || this.#bound !== bound) return;
                status.textContent = '';
                // The one choice that begins so is what the editor offered, taken with the key that ends the entry as with Tab.
                const [offered, ...others] = intent.value.trim() === '' ? [] : view.choicesFor(column, intent.value);
                const typed = view.readTyped(column, intent.value, this.#options.temporal);
                const read = typed.refusal !== undefined && offered !== undefined && others.length === 0 ? view.readTyped(column, offered, this.#options.temporal) : typed;
                const refusal = read.refusal === undefined ? written([{ row: row.at, column, value: read.value }]) : read.refusal;
                if (refusal !== undefined) intent.refuse(refusal);
            },
            onClear: intent => {
                const cells = cellsOf(intent.targets, intent.rowSequenceVersion);
                if (cells === undefined) return;
                const refusal = written(cells.map(({ at, column }) => ({ row: at, column, value: undefined })));
                status.textContent = refusal === undefined ? '' : `Nothing was cleared: ${refusal}`;
            },
            // A column of decisions copied from elsewhere is pasted onto its first cell, as a spreadsheet takes one.
            pasteMaySpill: true,
            onRefused: refusal => {
                if (refusal.kind === 'paste') status.textContent = `Nothing was pasted: ${pasteRefused(refusal.reason)}`;
            },
            onPaste: intent => {
                const cells = cellsOf(intent.plan.targets, intent.rowSequenceVersion);
                if (cells === undefined) {
                    intent.refuse();
                    return;
                }
                const refused = (why: string): void => {
                    intent.refuse();
                    status.textContent = `Nothing was pasted: ${why}`;
                };
                const entries: BoardEntry[] = [];
                for (const { at, row, index, column } of cells) {
                    const target = { row, column: index };
                    const read = view.readTyped(column, intent.valueFor(target), this.#options.temporal, intent.originFor(target) === 'invariant');
                    if (read.refusal !== undefined) {
                        refused(read.refusal);
                        return;
                    }
                    entries.push({ row: at, column, value: read.value });
                }
                const refusal = written(entries);
                if (refusal === undefined) status.textContent = '';
                else refused(refusal);
            },
        };
        return { options, status, selected: column => { focused = column === undefined ? undefined : view.columns[column]?.name; } };
    }

    // What stands under a grid of an AI Column it shows (ADR-0893): how far the AI is, and the button that has it answer. Two grids
    // that show the column say the same, and either stops what the other started. Answers what tells it again.
    #asked(bound: BoundBoard, view: BoundGridView, column: string, section: HTMLElement): () => void {
        const input = view.view.grid.data;
        const key = JSON.stringify([input, column]);
        // Called what the grid's header calls it.
        const shown = view.view.grid.columns.find(one => one.column === column);
        const named = shown?.header === undefined ? column : shown.header;
        const line = made('div', 'ex-board-ask-row');
        Object.assign(line.style, { marginTop: `${boardGap / 2}px`, display: 'flex', flexWrap: 'wrap', gap: `${boardGap / 2}px`, alignItems: 'center' });
        const button = made('button', 'ex-board-ask');
        button.type = 'button';
        button.dataset['exAsk'] = column;
        const said = made('span', 'ex-board-ask-status');
        said.setAttribute('role', 'status');
        button.addEventListener('click', () => {
            if (this.#bound !== bound) return;
            const asking = this.#asks.get(key)?.stop;
            if (asking === undefined) this.#ask(bound, input, column);
            else {
                asking.abort();
                this.#asks.set(key, { stop: undefined, ended: undefined });
                this.#sayAsks();
            }
        });
        line.append(button, said);
        section.append(line);
        const say = (): void => {
            const left = bound.unanswered(input, column).length;
            const { rowCount } = defined(bound.data.get(input), `input '${input}'`);
            const answers = left > 0 ? [] : Array.from({ length: rowCount }, (_, row) => bound.isEntered(input, row, column) ? undefined : bound.answered(input, row, column));
            const untold = answers.filter(answer => answer === null).length;
            const { stop, ended } = this.#asks.get(key) ?? { stop: undefined, ended: undefined };
            button.hidden = stop === undefined && (left === 0 || this.#options.ai === undefined);
            button.textContent = stop === undefined ? `Have the AI fill in ${named}` : 'Stop';
            const state = stop !== undefined ? `The AI is filling in ${named}: ${count(left, 'row')} left.`
                : left === 0 ? `Every row has its ${named}${answers.some(answer => answer !== undefined && answer !== null) ? ', the AI\'s marked \u2726' : ''}${untold === 0 ? '' : `, but for ${count(untold, 'row')} that ${untold === 1 ? 'does' : 'do'} not tell`}.`
                    : `${grouped(left)} of ${count(rowCount, 'row')} ${left === 1 ? 'has' : 'have'} no ${named} yet${this.#options.ai === undefined ? ', and this application has no AI that fills it in' : ''}.`;
            said.textContent = ended === undefined ? state : `${state} ${ended}`;
        };
        say();
        this.#askLines.push(say);
        return say;
    }

    #sayAsks(): void {
        for (const say of this.#askLines) say();
    }

    // Has the host's AI fill in what has no answer. Asked again while it is under way, or for a Board no longer shown, it is not.
    #ask(bound: BoundBoard, input: string, column: string): void {
        const { ai } = this.#options;
        if (ai === undefined) return;
        const key = JSON.stringify([input, column]);
        const stop = new AbortController();
        this.#asks.set(key, { stop, ended: undefined });
        this.#sayAsks();
        const over = (ended: string | undefined): void => {
            if (this.#bound !== bound || this.#asks.get(key)?.stop !== stop) return;
            this.#asks.set(key, { stop: undefined, ended });
            this.#sayAsks();
        };
        // The Board tells its views of each batch as it is written; the host is told of the Diff.
        const told = { signal: stop.signal, onAnswered: () => { if (this.#bound === bound) this.#changed(); } };
        askColumn(bound, input, column, ai, told).then(({ refused, reason }) => {
            over(refused === 0 || reason === undefined ? undefined : `${count(refused, 'answer')} ${refused === 1 ? 'was' : 'were'} not taken: ${reason}.`);
        }).catch((error: unknown) => { // oxlint-disable-line ex-grid/no-catch -- ADR-0893: the AI's failure is said under the grid
            over(`The AI did not answer: ${messageOf(error)}`);
        });
    }

    #pivot(bound: BoundBoard, view: BoundPivotView, row: BoardRow, host: HTMLElement, section: HTMLElement): Mounted {
        const id = view.view.id;
        const status = made('span', 'ex-board-link-status');
        status.setAttribute('role', 'status');
        section.append(status);
        const linked = bound.board.links.some(link => link.from === id && link.by === 'selection');
        let shown = view.source;
        // What a selection could not do is said until the next one; what the source did not answer for the filters, until it does.
        let ofSelection = '';
        const say = (selection: string) => {
            ofSelection = selection;
            status.textContent = [selection, view.filterFailure].filter(said => said !== undefined && said !== '').join(' ');
        };
        say('');
        const options = (): PivotViewOptions => ({
            source: view.source,
            layout: view.layout,
            locale: this.#locale(),
            showFieldList: false,
            viewportHeight: row.height,
            viewportWidth: 'stretch',
            ...this.#pivotChrome(),
            // A pivot's cells narrow by the Items they stand for, read from the report its grid held as it raised the
            // selection. One the pivot cannot read narrows nothing, and says so.
            ...(linked ? {
                onSelectionChanged: (event: PivotSelectionChangedEvent) => {
                    if (this.#bound !== bound) return;
                    const cells = event.selection.ranges.length === 0 ? [] : event.items;
                    say(cells === undefined ? 'The selection cannot be read from the report as drawn, so it narrows nothing.' : '');
                    if (!view.served) {
                        bound.selectCells(id, cells);
                        return;
                    }
                    // Over a server, the source is asked for the values under the cells (ADR-0345); one that does not
                    // answer says so here, and the views it reached are let go.
                    bound.selectCellsThrough(id, cells).catch((error: unknown) => { // oxlint-disable-line ex-grid/no-catch -- the source's failure is said in the pivot's place
                        if (this.#bound !== bound) return;
                        say(`The source did not answer for the cells selected, so they narrow nothing: ${messageOf(error)}`);
                    });
                },
            } : {}),
            onLayoutChanged: ({ layout }) => {
                if (this.#bound !== bound) return;
                // A new layout is a new report, so what its cells narrowed is let go now, as a narrowing of it lets go
                // (ADR-0011).
                view.changeLayout(layout);
                // An empty selection asks no source, so it is done here and now.
                void bound.selectCellsThrough(id, []);
                // Its filters may have changed with it: the views its links by filters reach follow them (ADR-0884).
                void bound.applyFiltersThrough(id);
                pivot.update(options());
                // Its charts are of the report as laid out now (ADR-0895).
                for (const chart of this.#pivotCharts) chart.redraw();
                this.#changed();
            },
        });
        const pivot = this.#mounts.pivot(host, options());
        return {
            destroy: () => { pivot.destroy(); },
            redraw: () => {
                // A new source is a refresh: the rows a link lets through now. The report drawn again holds no
                // selection (ADR-0011), so what was said of one goes with it.
                if (view.source === shown) {
                    say(ofSelection);
                    return;
                }
                shown = view.source;
                say('');
                pivot.update(options());
            },
            dress: () => { pivot.update(options()); },
        };
    }

    // A view's share of its row at the Board's width, in pixels.
    #share(row: BoardRow, cell: BoardCell, shares: number): number {
        const { width = 1200 } = this.#options;
        return shareOf(width, cell.width, shares, row.cells.length);
    }

    // What a chart is given beside its definition and its title, whichever of the two it is.
    #chartOptions(bound: BoundBoard, view: BoundChartView | BoundPivotChartView, row: BoardRow, width: number, changed: () => void): Omit<ChartOptions, 'definition' | 'title'> {
        return {
            width,
            height: row.height,
            hiddenSeries: view.hiddenSeries,
            // The chart's whole range is null; the view's, undefined.
            range: view.range === undefined ? null : view.range,
            ...(view.scale === undefined ? {} : { scale: view.scale }),
            sanitizeFormulas: this.#options.sanitizeFormulas === true,
            ...(this.#options.chrome?.chart === undefined ? {} : { chrome: this.#options.chrome.chart }),
            onSeriesVisibilityChanged: ({ key, hidden }) => { if (this.#bound === bound) view.changeVisibility(key, hidden); changed(); },
            onRangeChanged: range => { if (this.#bound === bound) view.changeRange(range === null ? undefined : range); changed(); },
            onScaleChanged: scale => { if (this.#bound === bound) view.changeScale(scale); changed(); },
        };
    }

    // The chart of a pivot of the Board (ADR-0895), made of a report source of its own over the pivot's source, and again as
    // that source or the layout moves. Until the first is made the room is empty; until the next is, the last one stands.
    #pivotChart(bound: BoundBoard, view: BoundPivotChartView, row: BoardRow, cell: BoardCell, shares: number, host: HTMLElement): Mounted {
        const { pivot: _, ...drawing } = view.view.chart;
        const refusal = made('div', 'ex-board-refusal');
        refusal.setAttribute('role', 'alert');
        refusal.style.height = `${row.height}px`;
        const stage = made('div', 'ex-board-chart');
        host.style.minHeight = `${row.height}px`;
        let chart: ChartHandle | undefined;
        let shown: PivotChart | undefined;
        let following: { readonly pivots: BoundPivotView['source']; readonly reports: LocalPivotReportSource; readonly charts: PivotChartFollowing } | undefined;
        let laid: BoundPivotView['layout'] | undefined;
        const draw = (): void => {
            if (shown === undefined) return;
            const options: ChartOptions = {
                definition: shown.definition,
                title: shown.title,
                ...this.#chartOptions(bound, view, row, this.#share(row, cell, shares), () => {
                    if (this.#bound !== bound) return;
                    draw();
                    this.#changed();
                }),
            };
            if (chart === undefined) chart = this.#mounts.chart(stage, options);
            else chart.update(options);
        };
        const stop = (): void => {
            following?.charts.stop();
            following?.reports.dispose();
        };
        const follow = (): void => {
            const { source, layout } = view.pivot;
            if (following?.pivots !== source) {
                stop();
                const reports = new LocalPivotReportSource(source);
                laid = undefined;
                following = {
                    pivots: source,
                    reports,
                    charts: followPivotChart(reports, {
                        onChart: next => {
                            shown = next;
                            draw();
                            host.replaceChildren(stage);
                        },
                        // The last chart is of another report than the pivot's now, so it does not stand beside it (spine rule 1).
                        onFailed: error => {
                            refusal.textContent = `The chart cannot be made: ${messageOf(error)}`;
                            host.replaceChildren(refusal);
                        },
                    }),
                };
            }
            if (laid === layout) return;
            laid = layout;
            following.charts.follow(layout, { ...drawing, settings: { locale: this.#locale() } });
        };
        follow();
        const mounted: Mounted = {
            destroy: () => {
                stop();
                chart?.destroy();
                this.#pivotCharts = this.#pivotCharts.filter(other => other !== mounted);
            },
            redraw: () => {
                follow();
                draw();
            },
            dress: draw,
        };
        this.#pivotCharts.push(mounted);
        return mounted;
    }

    #chart(bound: BoundBoard, view: BoundChartView, row: BoardRow, cell: BoardCell, shares: number, host: HTMLElement): Mounted {
        const refusal = made('div', 'ex-board-refusal');
        refusal.setAttribute('role', 'alert');
        refusal.style.height = `${row.height}px`;
        const stage = made('div', 'ex-board-chart');
        const chart = view.view.isSurface ? this.#surfaceIn(stage, view, row, cell, shares) : this.#seriesIn(stage, bound, view, row, cell, shares, () => { redraw(); });
        const show = () => {
            // The rows a link lets through are not a chart its spec draws: said in its place, never the chart of other
            // rows (spine rule 1).
            if (view.refusal === undefined) host.replaceChildren(stage);
            else {
                refusal.textContent = view.refusal;
                host.replaceChildren(refusal);
            }
        };
        show();
        // Where the refusal stands in its place, what was read before is not drawn, and a surface that waits has read nothing yet.
        const shownNow = () => ({ reading: view.refusal === undefined ? view.reading : undefined, refusal: view.refusal, width: this.#options.width, selected: view.selected });
        let drawn = shownNow();
        const drawAgain = () => {
            drawn = shownNow();
            chart.draw();
            show();
        };
        const redraw = () => {
            // Told of every narrowing on the Board: only one that reached this chart, what is selected in it, or another width, redraws it.
            const now = shownNow();
            if (now.reading === drawn.reading && now.refusal === drawn.refusal && now.width === drawn.width && now.selected === drawn.selected) return;
            drawAgain();
        };
        return {
            destroy: () => { chart.destroy(); },
            redraw,
            // Dressed again, it is drawn with all the Board now holds, so a width changed with the Chrome is not drawn twice.
            dress: drawAgain,
        };
    }

    // A 3D surface or a contour map (ADR-0965).
    #surfaceIn(stage: HTMLElement, view: BoundChartView, row: BoardRow, cell: BoardCell, shares: number): Plotted {
        const { id, spec } = view.view;
        const before = this.#turned.get(id);
        let seen: Turned = before?.spec === spec ? before : { spec, view: null, slices: null };
        const turned = (next: Turned): void => {
            seen = next;
            this.#turned.set(id, next);
            draw();
        };
        const options = (): SurfaceOptions => ({
            definition: defined(view.reading.surface, `the surface of view '${id}'`),
            title: view.reading.title,
            width: this.#share(row, cell, shares),
            height: row.height,
            view: seen.view,
            slices: seen.slices,
            ...(this.#options.chrome?.chart === undefined ? {} : { chrome: this.#options.chrome.chart }),
            onViewChanged: next => { turned({ ...seen, view: next }); },
            onSlicesChanged: next => { turned({ ...seen, slices: next }); },
        });
        const { surface: mount = createSurface } = this.#mounts;
        let surface: SurfaceHandle | undefined;
        const draw = (): void => {
            // One that waits for a selection has nothing to draw yet, and says so in its place.
            if (view.refusal !== undefined) return;
            if (surface === undefined) surface = mount(stage, options());
            else surface.update(options());
        };
        draw();
        return { draw, destroy: () => { surface?.destroy(); } };
    }

    // A chart of series: what its reader hides, narrows, opens and selects in it is told to the Board, and `redraw` draws it again where that reached it.
    #seriesIn(stage: HTMLElement, bound: BoundBoard, view: BoundChartView, row: BoardRow, cell: BoardCell, shares: number, redraw: () => void): Plotted {
        const id = view.view.id;
        const linked = bound.board.links.some(link => link.from === id);
        const sync = this.#syncs.get(id);
        const changed = () => {
            if (this.#bound !== bound) return;
            chart.update(options());
            this.#changed();
        };
        const options = (): ChartOptions => {
            return {
                definition: view.reading.definition,
                title: view.reading.title,
                ...this.#chartOptions(bound, view, row, this.#share(row, cell, shares), changed),
                // Read and narrowed with the charts the Board lists it with; each raises its own range, which is its view's (ADR-0932).
                ...(sync === undefined ? {} : { sync }),
                // Drawn on where the Board's spec says so, or the user has already (ADR-0966).
                ...(view.sketches === undefined ? {} : {
                    sketches: view.sketches,
                    onSketchesChanged: (sketches: readonly Sketch[]) => { if (this.#bound === bound) view.changeSketches(sketches); changed(); },
                }),
                opened: view.opened,
                onOpenedChanged: opened => { if (this.#bound === bound) bound.openChart(id, opened); changed(); },
                // The points selected narrow the views the chart's links reach (ADR-0936); where none starts at it, selecting would do nothing, and is not offered.
                ...(linked ? {
                    selected: view.selected,
                    onSelectionChanged: (points: readonly SelectedPoint[]) => {
                        if (this.#bound !== bound) return;
                        bound.selectPoints(id, points);
                        redraw();
                    },
                } : {}),
            };
        };
        const chart = this.#mounts.chart(stage, options());
        return { draw: () => { chart.update(options()); }, destroy: () => { chart.destroy(); } };
    }

    // A Sheet of the Board before that shows this view now, and whether it does: as it is, or with what the Board changes done on
    // it as one step the user undoes (ADR-0804). The rest are drawn anew.
    #keptSheet(view: BoundSheetView): KeptSheet | undefined {
        const at = this.#kept.findIndex(kept => kept.id === view.view.id);
        const kept = this.#kept[at];
        if (kept === undefined) return undefined;
        const shown = kept.sheet.workbook.toDocument();
        if (!sameWorkbook(shown, view.document)) {
            // Cells the user moved are not those the Board writes at their addresses.
            if (kept.movedBefore || kept.sheet.cellsMoved || !kept.sheet.revise(view.document)) return undefined;
        }
        this.#kept.splice(at, 1);
        return kept;
    }

    #sheet(bound: BoundBoard, view: BoundSheetView, row: BoardRow, cell: BoardCell, shares: number, empty: HTMLElement, section: HTMLElement): Mounted {
        const had = this.#kept.find(kept => kept.id === view.view.id);
        const [was, movedBefore] = [had?.sheet.workbook.toDocument(), had === undefined || had.movedBefore || had.sheet.cellsMoved];
        const before = this.#keptSheet(view);
        const host = before === undefined ? empty : before.host;
        if (before !== undefined) empty.replaceWith(host);
        // A Sheet stretches, and is as wide as Excel's last column. In an element as wide as what it holds, as the Wrappers'
        // is, it would be given that width and paint every column of it: it holds nothing open, and asks for its share of
        // the Board's width, as a figure does (ADR-0800).
        const place = (): void => { host.style.setProperty('contain-intrinsic-inline-size', `${this.#share(row, cell, shares)}px`); };
        host.style.setProperty('contain', 'inline-size');
        place();
        const options = (document: WorkbookDocument): SheetOptions => ({
            document,
            locale: this.#locale(),
            // The height is the cells' (ADR-0800): the Sheet Tabs stand only where there is more than one Sheet to choose.
            showSheetTabs: view.document.sheets.length > 1,
            viewportHeight: row.height,
            viewportWidth: 'stretch',
            ...this.#sheetChrome(),
            onWorkbookChanged: raised => {
                if (this.#bound !== bound) return;
                drawn.given = raised;
                const moved = drawn.movedBefore || drawn.sheet.cellsMoved;
                view.edit(raised, moved);
                if (!this.#binding) drawn.review?.edited(raised, moved);
                this.#changed();
            },
        });
        const drawn: KeptSheet = before === undefined
            ? { id: view.view.id, host, sheet: this.#mounts.sheet(host, options(view.document)), given: view.document, movedBefore: view.change?.moved === true }
            : before;
        const { sheet } = drawn;
        if (before !== undefined) sheet.update(options(drawn.given));
        let read = view.tables;
        const push = (): void => {
            for (const [name, rows] of read) sheet.pushLinkedTable(name, rows);
            // An AI cannot see that a figure does not fit, so a column it gave no width is as wide as what it shows.
            sheet.fitColumns();
        };
        push();
        // What the Board changed of the sheet the user had is told from the two documents, however the sheet came to it. Cells the user had moved
        // stand where the Board writes others, so the new sheet is not compared with theirs.
        if (this.#options.reviewChanges === true && was !== undefined && !movedBefore && !sameWorkbook(was, view.document)) {
            drawn.review ??= new SheetReview(sheet, view.view.id, view.document, made);
            drawn.review.changed(was, sheet.workbook.toDocument());
        }
        if (drawn.review !== undefined) section.append(drawn.review.element);
        this.#sheets.push(drawn);
        return {
            destroy: () => {
                // One the next Board may draw with is no longer among these, and is let go when it does not.
                if (!this.#sheets.includes(drawn)) return;
                this.#sheets = this.#sheets.filter(other => other !== drawn);
                sheet.destroy();
            },
            redraw: () => {
                place();
                if (view.tables === read) return;
                read = view.tables;
                push();
            },
            dress: () => { sheet.update(options(drawn.given)); },
        };
    }

    // The pivots' Chrome: the Board's grid Chrome dresses their report grids where the pivot Chrome names none, as the
    // Razor ExBoard hands its Chrome to its pivots. Laid once for each Chrome handed, so a pivot handed the Board's
    // options again is handed the same object, and does not draw its parts again.
    #pivotChrome(): { readonly chrome?: PivotChrome } {
        const chrome = this.#options.chrome;
        if (this.#laidPivot === undefined || this.#laidPivot.from !== chrome) {
            const grid = chrome?.pivot?.grid ?? chrome?.grid;
            const pivot = chrome?.pivot === undefined && grid === undefined ? undefined
                : { ...chrome?.pivot, ...(grid === undefined ? {} : { grid }) };
            this.#laidPivot = { from: chrome, pivot };
        }
        const { pivot } = this.#laidPivot;
        return pivot === undefined ? {} : { chrome: pivot };
    }

    // The sheets' Chrome: their own, or the Board's grid Chrome, whose slots a Sheet hands to its grid.
    #sheetChrome(): { readonly chrome?: SheetChrome } {
        const chrome = this.#options.chrome;
        if (chrome?.sheet !== undefined) return { chrome: chrome.sheet };
        return chrome?.grid === undefined ? {} : { chrome: chrome.grid };
    }

    #locale(): string {
        const { locale = 'invariant' } = this.#options;
        return locale;
    }
}

// What a grid's cells are painted with: what it highlights (ADR-0896), and the small chart beside a number (ADR-0958).
function gridAppearance({ grid, highlight, trends }: BoardGridView, board: BoardReading, locale: string): ((row: ShapedRow, column: GridColumn<ShapedRow>) => CellAppearance) | undefined {
    const looks = highlight.length === 0 ? undefined : highlightAppearance(highlight);
    if (trends.length === 0) return looks;
    const drawn = trendSparklines(trends, grid, declaredInput(board, grid.data).shape, locale);
    return (row, column) => {
        const [look, sparkline] = [looks === undefined ? {} : looks(row, column), drawn(row, column)];
        return sparkline === undefined ? look : { ...look, sparkline };
    };
}

// A Figure View (ADR-0760, section 8): its text, drawn by the Board itself, as tall as it is. The figure takes the size
// the token gives, or the one its text fits its view at, in CSS alone; at the least size it wraps, and it is never cut.
function drawnFigure(view: BoundFigureView, host: HTMLElement, share: () => number): Mounted {
    const box = made('div', 'ex-board-figure');
    box.style.setProperty('container-type', 'inline-size');
    const value = made('div', 'ex-board-figure-value');
    Object.assign(value.style, { fontWeight: '600', lineHeight: '1.25', overflowWrap: 'anywhere' });
    box.append(value);
    host.append(box);
    const quiet = { fontSize: '13px', lineHeight: '1.5', overflowWrap: 'anywhere' };
    let drawn: { readonly shown: BoundFigureView['shown']; readonly failure: string | undefined } | undefined;
    const draw = (): void => {
        // Sized by its view, its text holds nothing open, so in an element as wide as what it holds, as the Wrappers' is,
        // it asks for its share of the Board's width, as a chart takes it.
        box.style.setProperty('contain-intrinsic-inline-size', `${share()}px`);
        const { shown, failure } = view;
        // Told of every narrowing on the Board: only one that reached this figure draws it again.
        if (drawn !== undefined && drawn.shown === shown && drawn.failure === failure) return;
        drawn = { shown, failure };
        if (failure !== undefined) {
            const refusal = made('div', 'ex-board-refusal', failure);
            refusal.setAttribute('role', 'alert');
            box.removeAttribute('aria-busy');
            box.replaceChildren(refusal);
            return;
        }
        // While its source is asked under a new narrowing, the number of other rows is not shown as this one's.
        const text = shown === undefined ? '…' : shown.text;
        if (shown === undefined) box.setAttribute('aria-busy', 'true');
        else box.removeAttribute('aria-busy');
        value.textContent = text;
        value.style.fontSize = `max(16px, min(var(--ex-board-figure-size, 34px), calc(100cqi / ${emsOf(text).toFixed(2)})))`;
        toned(value, shown?.tone);
        const lines: Element[] = [value];
        for (const { label, text: compared, difference, tone } of shown === undefined ? [] : shown.compared) {
            const line = made('div', 'ex-board-figure-compared', `${label} ${compared}`);
            Object.assign(line.style, quiet);
            if (difference !== undefined) {
                const by = made('span', 'ex-board-figure-difference', difference);
                by.style.marginLeft = '0.75em';
                toned(by, tone);
                // The space is for a reader who hears the line: 175-225 would be one figure.
                line.append(' ', by);
            }
            lines.push(line);
        }
        if (shown?.trend !== undefined) {
            if (shown.trend.points.length > 1 && shown.trend.points.some(point => point.value !== undefined)) lines.push(trendLine(shown.trend.points));
            const scale = made('div', 'ex-board-figure-scale', shown.trend.scale);
            Object.assign(scale.style, quiet, { fontSize: '12px', opacity: '0.75' });
            lines.push(scale);
        }
        // What it keeps is said, so that a title claiming more than the rows do can be seen to.
        const kept = keptText(view.view.figure);
        if (kept !== '') {
            const line = made('div', 'ex-board-figure-where', kept);
            Object.assign(line.style, quiet, { fontSize: '12px', opacity: '0.75' });
            lines.push(line);
        }
        box.replaceChildren(...lines);
    };
    draw();
    return { destroy: () => { box.remove(); }, redraw: draw, dress: draw };
}

// A trend as a line in a box a hundred by a hundred, stretched to its view's width by the browser: nothing is measured. The
// scale written under it is what a reader who sees no line reads, so the drawing itself is hidden from one.
function trendLine(points: readonly FigureTrendPoint[]): SVGSVGElement {
    const svg = drawnAs('svg', { class: 'ex-board-figure-trend', viewBox: '0 0 100 100', preserveAspectRatio: 'none', width: '100%', height: '40', 'aria-hidden': 'true' });
    Object.assign(svg.style, { display: 'block', overflow: 'visible', margin: '6px 0' });
    const values = points.flatMap(point => point.value === undefined ? [] : [point.value]);
    const [least, greatest] = [Math.min(...values), Math.max(...values)];
    const [from, to] = [elementAt(points, 0).position, elementAt(points, points.length - 1).position];
    const x = (position: number) => ((position - from) / (to - from) * 100).toFixed(2);
    // A line that never moved stands in the middle, not on a floor or a ceiling it was not measured against.
    const y = (value: number) => (greatest === least ? 50 : 100 - (value - least) / (greatest - least) * 100).toFixed(2);
    if (least < 0 && greatest > 0) svg.append(drawnAs('path', { d: `M0 ${y(0)}H100`, stroke: 'currentColor', 'stroke-opacity': '0.3', ...hairline }));
    // A position with no value breaks the line. Each run starts with a line of no length, whose round ends are a dot, so
    // that a value between two breaks is seen.
    let path = '';
    let joined = false;
    for (const { position, value } of points) {
        if (value === undefined) { joined = false; continue; }
        path += joined ? `L${x(position)} ${y(value)}` : `M${x(position)} ${y(value)}h0`;
        joined = true;
    }
    const line = drawnAs('path', { d: path, fill: 'none', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' });
    line.style.stroke = 'var(--ex-board-trend-color, currentColor)';
    svg.append(line);
    return svg;
}

const hairline = { fill: 'none', 'stroke-width': '1', 'vector-effect': 'non-scaling-stroke' };

function drawnAs<K extends 'svg' | 'path'>(name: K, attributes: Readonly<Record<string, string>>): SVGElementTagNameMap[K] {
    const element = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
}

// The theme's colour of a tone (ADR-0006), or the text's own where the theme sets none.
function toned(element: HTMLElement, tone: 'positive' | 'negative' | undefined): void {
    if (tone === undefined) {
        element.style.removeProperty('color');
        delete element.dataset['exTone'];
        return;
    }
    element.style.color = `var(--ex-tone-${tone}-color, inherit)`;
    element.dataset['exTone'] = tone;
}

// What is said under a grid: why its selection narrows nothing, or why its source did not answer; nothing otherwise.
function statusOf(view: BoundGridView): string {
    if (view.unread !== undefined) return view.unread;
    if (view.failure !== undefined) return view.failure;
    return '';
}

// Why a press on an output's button handed nothing on.
function whyNothing({ unread, withheld }: BoundGridView): string {
    if (unread !== undefined) return unread;
    return withheld === undefined ? 'Select the rows to hand on first.' : withheld;
}

function made<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
    const one = document.createElement(tag);
    one.className = className;
    if (text !== undefined) one.textContent = text;
    return one;
}

// Why a grid took no paste, for the user to read under it: the grid says so to a screen reader alone.
function pasteRefused(reason: PasteRefusalReason): string {
    switch (reason) {
        case 'targetNotEditable':
        case 'targetCellNotEditable': return 'it would write over a column that is not one to fill in.';
        case 'spillPastExtent': return 'more was copied than there are rows and columns here.';
        case 'singleCellTarget':
        case 'shapeMismatch':
        case 'disjointTarget':
        case 'multipleRanges': return 'what was copied does not fit the cells selected.';
        case 'emptySelection': return 'no cell is selected.';
        case 'tooLarge': return 'it is larger than a grid takes.';
        case 'nothingToFillFrom': return 'there is nothing beside these cells to fill from.';
        case 'sourceUnavailable':
        case 'sourceChanged':
        case 'targetRowsUnavailable':
        case 'orderMoved': return 'the rows changed meanwhile. Paste it again.';
        case 'unreadable': return 'the clipboard could not be read.';
        case 'cancelled': return 'it was cancelled.';
        default: return unreachable(reason);
    }
}
