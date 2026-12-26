// The contract between a grid and where its rows come from (ADR-0001, ADR-0350 section 16). The grid neither
// holds nor executes: it tells a Grid Source the Columns, the Sort and the Filter, and reads back a
// Window. A Source is read the way React's `useSyncExternalStore` reads a store: `subscribe` to hear that
// something changed, `snapshot` to read it, the same object until it changes.

import type { QueryColumn } from '../query/columns';
import type { GridFilter } from '../query/filter';
import type { SortSpec } from '../query/sort';
import { InMemoryGridSource, type GroupedGridSource, type InMemorySourceOptions, type TrackedGridSource, type TreeGridSource, type RowPanelsGridSource } from './in-memory-source';
import type { RebaseRow } from './unsaved-changes';
import type { GridRowGrouping } from './row-groups';
import type { GridRowTree } from './row-tree';
import type { GridRowPanels } from './row-panels';
import { FetchingGridSource, type FetchingSourceOptions, type GridPage, type GridQuery } from './fetching-source';
import type { GridFindRequest, GridFindResult } from '../finding/find';
import type { GridFindAllPage, GridFindAllRequest } from '../finding/find-all';
import type { GridSummaryRequest, GridSummaryResult } from '../summary/grid-summary';
import type { RowMarks } from '../rows/row-marks';
import type { GridRowFit } from './row-fit';
import type { RowKey, RowKeyOf } from './row-key';
import type { MergedRanges } from '../selection/merged-ranges';
import type { RowHeights } from '../viewport/row-heights';
import type { RowRange } from '../viewport/row-range';
import type { GridRestored } from '../history/restored';

/** What a Grid Source holds at one moment, frozen. A new object whenever any of it changes, and the same
 * one until then. */
export interface GridSourceState<Row> {
    /** The rows in hand, from `windowStart` of the result on. */
    readonly window: readonly Row[];
    /** Where the Window starts in the result. */
    readonly windowStart: number;
    /** The number of rows the result holds, or `undefined` while it is not known. */
    readonly totalCount: number | undefined;
    /** Whether an answer is in flight. */
    readonly loading: boolean;
    /** What the last answer asked for failed with, or `undefined` once one lands: left out by a source that asks nobody. A
     * grid with no rows does not say that there are none while it stands (ADR-0859). */
    readonly lastError?: unknown;
    /** Names the sequence of the rows, not their values: it moves when, and only when, the result's order
     * or membership moved (ADR-0011). */
    readonly rowSequenceVersion: number;
    /** The Sort in force, outermost first; empty for the source's own order. */
    readonly sorts: readonly SortSpec[];
    /** The Filter in force, or `undefined` for none. */
    readonly filter: GridFilter | undefined;
    /** Rows the source's Window holds beyond the rows it hands over, each at its place in the result: a source that
     * hands over a slice of a Window it holds names here the row of the key the grid holds (`holdKey`), so an open
     * edit follows its row there (ADR-0440 section 5, LV-20). One with `holdPosition` names the row at the position the
     * grid holds (ADR-0051). One with `mergedCells` names the first row of each that
     * runs on into the Window from above it, so that cell is read and edited as any in sight (ADR-0877). The grid reads
     * them only to find a key and the row at a position, and never paints them. Left out by a source that hands over its whole Window. */
    readonly beyond?: readonly BeyondRow<Row>[];
    /** The Pinned Rows the grid asked for with `setPinnedRows`, each at its place in the result, wherever the Window
     * stands (ADR-0600). A row the Window holds as well may be left out, and is the same row. One not yet in hand is
     * left out, and the grid paints a Placeholder for it as it does for a row on its way. */
    readonly pinned?: readonly BeyondRow<Row>[];
    /** The group rows that stand over the Window's rows, which the grid holds under its header while their groups scroll
     * by (ADR-0711). Left out by a source whose rows are not grouped, or that wants none held. */
    readonly groupSpans?: GroupSpans<Row>;
    /** What the last undo or redo put back, which the grid selects, brings into view and says (ADR-0790). A new object
     * for each step, kept in every state until the next; left out while there has been none. */
    readonly restored?: GridRestored<Row>;
    /** The heights of the result's rows that are not the grid's row height, by position in the result as it is sorted and
     * filtered now, the rows outside the Window among them (ADR-0870): the grid places every row by them and measures
     * none. The same object while no height has changed. Left out by a source whose rows are all of one height. */
    readonly rowHeights?: RowHeights;
    /** The rows a Row Panel is open under, each with its panel's height, by position in the result as `rowHeights` names
     * them (ADR-0876). The same object while none has changed. Left out while none is open. */
    readonly rowPanelHeights?: RowHeights;
    /** The cells that are merged, each merge one cell to select, edit and paint (ADR-0877): rectangles by position in the
     * result as `rowHeights` names its rows, and by the grid's columns from 0. Every cell of one answers for the whole: a
     * covered cell's value, text, type, alignment and appearance are the merge's, so the grid never needs the row of its
     * first cell. The same object while none has changed. Left out by a source that merges none. */
    readonly mergedCells?: MergedRanges;
}

/** The group rows that stand over a source's rows (ADR-0711). */
export interface GroupSpans<Row> {
    /** The most group rows that stand over one row of the result, whether or not the Window shows such a row now: what
     * the grid keeps clear above a row it scrolls to before the source has said what stands over it. */
    readonly levels: number;
    /** Every open group with a row in the Window, in the order of their group rows' positions. Each is whole inside
     * another or apart from it. */
    readonly spans: readonly GroupSpan<Row>[];
}

/** One group row and the rows it stands over (ADR-0711). */
export interface GroupSpan<Row> {
    /** Where the group row stands in the result. */
    readonly position: number;
    /** Where the last row of its group stands, a subtotal row after them included. */
    readonly through: number;
    /** The group row itself. Left out where the Window holds it; one that is neither here nor there is painted as a
     * Placeholder. */
    readonly row?: Row;
}

/** A row the source's Window holds beyond the rows it hands over, at its place in the result (ADR-0440 section 5). */
export interface BeyondRow<Row> {
    /** Where the row stands in the result. */
    readonly position: number;
    /** The row. */
    readonly row: Row;
}

/** The distinct values a column holds under every Filter but its own (ADR-0009), in order of first
 * appearance, a Blank as `null`; or too many to list, past which the panel offers a condition instead. */
export type DistinctValues =
    | { readonly kind: 'values'; readonly values: readonly unknown[] }
    | { readonly kind: 'tooMany' };

/** What a reader of a source's rows says of its reading (ADR-0980): a hint, which a source may leave aside. */
export interface GridRowsReading {
    /** The names of the only columns whose values are read of the rows, or every column where absent. A source that fetches
     * its rows may leave the others out of them. */
    readonly columns?: readonly string[];
    /** Hears how many of the rows asked for have come so far, from a source they come to a part at a time: what a copy's
     * progress is drawn from. A source that has every row at once tells nothing. */
    readonly onProgress?: (rows: number) => void;
}

/** Where a grid's rows come from. */
export interface GridSource<Row> {
    /** Hears every change to the snapshot; the answer stops hearing. */
    subscribe(listener: () => void): () => void;
    /** What the source holds now. */
    snapshot(): GridSourceState<Row>;
    /** Takes the grid's columns, which every Sort and Filter names. */
    setColumns(columns: readonly QueryColumn<Row>[]): void;
    /** Applies a Sort. */
    setSorts(sorts: readonly SortSpec[]): void;
    /** Applies a Filter, or none. */
    setFilter(filter: GridFilter | undefined): void;
    /** Says the grid is about to show these rows of the result. */
    needRange(range: RowRange): Promise<void>;
    /** The rows of the result in the range, for a copy that reaches past the Window (ADR-0005). `reading` says what is read of
     * them, for a source whose rows are elsewhere; one that has them in hand may take no notice of it. */
    rows(range: RowRange, signal: AbortSignal, reading?: GridRowsReading): Promise<readonly Row[]>;
    /** A column's distinct values, for the filter's value list (ADR-0009). */
    distinctValues(column: string, signal: AbortSignal): Promise<DistinctValues>;
    /** The Row Key the source names its rows by (ADR-0140), where it has one: the grid pairs a row's next
     * version with the one it painted by it. */
    readonly rowKey?: RowKeyOf<Row> | undefined;
    /** True when the source refuses a repeated key, so no Window it hands over holds a row twice, and the
     * grid need not check (ADR-0141). */
    readonly vouchesDistinctRows?: boolean;
    /** Puts out at once the live changes the source gathered and has not yet published, so the Window is the
     * newest version it holds; the grid calls it just before it judges a write (ADR-0141, ADR-0142). */
    publishGathered?(): void;
    /** Answers a Find step (ADR-0055), where this source searches: the grid asks only a source that has
     * this member, and otherwise refuses Find as unavailable. `findStep` is the reference for what a match
     * is. */
    find?(request: GridFindRequest, signal: AbortSignal): Promise<GridFindResult>;
    /** Answers a page of a Find All (ADR-0470), where this source lists every match: the grid offers Find All only
     * for a source that has this member beside `find`. `findAll` is the reference for the list and its order. */
    findAll?(request: GridFindAllRequest, signal: AbortSignal): Promise<GridFindAllPage>;
    /** Answers a Selection Summary (ADR-0130), where this source summarises: the grid asks only a source
     * that has this member, and otherwise shows no figure. `summaryOf` is the reference for what each
     * figure is. */
    summarize?(request: GridSummaryRequest, signal: AbortSignal): Promise<GridSummaryResult>;
    /** The Consumer's half of Row Marks, where this source keeps them (ADR-0043). */
    readonly marks?: RowMarks<Row> | undefined;
    /** Told how many leading and trailing rows of the result the grid holds at the Viewport's edges (ADR-0600), and
     * told again when either changes: the source hands those rows in its state's `pinned` wherever its Window stands,
     * under every Sort and Filter, until it is told 0 and 0. A grid given Pinned Rows over a source without this
     * member refuses them by name. */
    setPinnedRows?(leading: number, trailing: number): void;
    /** Told how tall each row stands to show its wrapped cells' text whole (ADR-0872), and told again whenever that may
     * have changed, `undefined` once no column wraps or the grid lets the source go: the source names the heights in its state's `rowHeights`, a height
     * of the row's own, one its user gave it, say, before the one its text asks for. Over a source without this member
     * the rows keep the grid's height, and a wrapped cell shows the lines they have room for. */
    setRowFit?(fit: GridRowFit<Row> | undefined): void;
    /** Told the key an open edit follows, and `undefined` once none does (ADR-0440 section 5): a source that hands over
     * a slice of its Window names that key's row in `beyond` wherever its Window holds it outside the slice. */
    holdKey?(key: RowKey | undefined): void;
    /** Told the position in the result the Focus stands at, told again when it moves, and `undefined` once there is none
     * or the grid lets the source go (ADR-0051's section of 2026-12-25): the source names that row in `beyond`, as it is
     * now, wherever its Window stands. So the Formula Bar goes on showing the cell the Focus is on, and an edit of it is
     * entered, after the rows were scrolled away from it. Over a source without this member the bar is empty while the
     * Window does not hold the row, and an edit scrolled that far away is given up. */
    holdPosition?(position: number | undefined): void;
}

// A source made with a grouping has its groups for certain, so a page reads them without asking (ADR-0710), and one made with
// Row Panels has those (ADR-0876).
function from<Row>(rows: readonly Row[], options: InMemorySourceOptions<Row> & { readonly trackUnsaved: true | { readonly rebase: RebaseRow<Row> } } & { readonly grouping: GridRowGrouping<Row> }): GroupedGridSource<Row> & TrackedGridSource<Row>;
function from<Row>(rows: readonly Row[], options: InMemorySourceOptions<Row> & { readonly trackUnsaved: true | { readonly rebase: RebaseRow<Row> } } & { readonly rowKey: RowKeyOf<Row>; readonly tree: GridRowTree<Row> }): TrackedGridSource<Row> & TreeGridSource<Row>;
function from<Row>(rows: readonly Row[], options: InMemorySourceOptions<Row> & { readonly trackUnsaved: true | { readonly rebase: RebaseRow<Row> } }): TrackedGridSource<Row>;
function from<Row>(rows: readonly Row[], options: InMemorySourceOptions<Row> & { readonly grouping: GridRowGrouping<Row>; readonly rowPanels: GridRowPanels<Row> }): GroupedGridSource<Row> & RowPanelsGridSource<Row>;
function from<Row>(rows: readonly Row[], options: InMemorySourceOptions<Row> & { readonly rowKey: RowKeyOf<Row>; readonly tree: GridRowTree<Row>; readonly rowPanels: GridRowPanels<Row> }): TreeGridSource<Row> & RowPanelsGridSource<Row>;
function from<Row>(rows: readonly Row[], options: InMemorySourceOptions<Row> & { readonly rowPanels: GridRowPanels<Row> }): RowPanelsGridSource<Row>;
function from<Row>(rows: readonly Row[], options: InMemorySourceOptions<Row> & { readonly grouping: GridRowGrouping<Row> }): GroupedGridSource<Row>;
function from<Row>(rows: readonly Row[], options: InMemorySourceOptions<Row> & { readonly rowKey: RowKeyOf<Row>; readonly tree: GridRowTree<Row> }): TreeGridSource<Row>;
function from<Row>(rows: readonly Row[], options?: InMemorySourceOptions<Row>): InMemoryGridSource<Row>;
function from<Row>(rows: readonly Row[], options?: InMemorySourceOptions<Row>): InMemoryGridSource<Row> {
    return InMemoryGridSource.from(rows, options);
}

/** Makes Grid Sources. */
export const GridSource: Readonly<{
    /** A source over rows held in memory that groups them and opens panels under them (ADR-0710, ADR-0876). */
    from<Row>(rows: readonly Row[], options: InMemorySourceOptions<Row> & { readonly grouping: GridRowGrouping<Row>; readonly rowPanels: GridRowPanels<Row> }): GroupedGridSource<Row> & RowPanelsGridSource<Row>;
    /** A source over rows held in memory that opens a tree of them, and panels under them (ADR-0860, ADR-0876). */
    from<Row>(rows: readonly Row[], options: InMemorySourceOptions<Row> & { readonly rowKey: RowKeyOf<Row>; readonly tree: GridRowTree<Row>; readonly rowPanels: GridRowPanels<Row> }): TreeGridSource<Row> & RowPanelsGridSource<Row>;
    /** A source over rows held in memory that opens panels under them (ADR-0876): its `rowPanels` say which are open. */
    from<Row>(rows: readonly Row[], options: InMemorySourceOptions<Row> & { readonly rowPanels: GridRowPanels<Row> }): RowPanelsGridSource<Row>;
    /** A source over rows held in memory that groups them (ADR-0710): its `groups` say which are open. Name the row
     * type, `from<Trade>(…)`, where a group row holds a literal: TypeScript widens it to a `string` otherwise. */
    from<Row>(rows: readonly Row[], options: InMemorySourceOptions<Row> & { readonly trackUnsaved: true | { readonly rebase: RebaseRow<Row> } } & { readonly grouping: GridRowGrouping<Row> }): GroupedGridSource<Row> & TrackedGridSource<Row>;
    from<Row>(rows: readonly Row[], options: InMemorySourceOptions<Row> & { readonly trackUnsaved: true | { readonly rebase: RebaseRow<Row> } } & { readonly rowKey: RowKeyOf<Row>; readonly tree: GridRowTree<Row> }): TrackedGridSource<Row> & TreeGridSource<Row>;
    from<Row>(rows: readonly Row[], options: InMemorySourceOptions<Row> & { readonly trackUnsaved: true | { readonly rebase: RebaseRow<Row> } }): TrackedGridSource<Row>;
    from<Row>(rows: readonly Row[], options: InMemorySourceOptions<Row> & { readonly grouping: GridRowGrouping<Row> }): GroupedGridSource<Row>;
    /** A source over rows held in memory that shows them as a tree, each under the row its `parentKey` names (ADR-0861): its
     * `tree` says which are open. */
    from<Row>(rows: readonly Row[], options: InMemorySourceOptions<Row> & { readonly rowKey: RowKeyOf<Row>; readonly tree: GridRowTree<Row> }): TreeGridSource<Row>;
    /** A source over rows held in memory, the reference implementation of a Sort and a Filter (ADR-0001);
     * given a Row Key, one that takes live data (ADR-0141). */
    from<Row>(rows: readonly Row[], options?: InMemorySourceOptions<Row>): InMemoryGridSource<Row>;
    /** A source over a result a server holds (ADR-0025): `fetch` answers each Query with a page, and the
     * source reads ahead, coalesces while scrolling, and discards an answer to a question that changed. */
    fetch<Row>(fetch: (query: GridQuery, signal: AbortSignal) => Promise<GridPage<Row>>, options?: FetchingSourceOptions<Row>): FetchingGridSource<Row>;
}> = Object.freeze({
    from,
    fetch<Row>(fetch: (query: GridQuery, signal: AbortSignal) => Promise<GridPage<Row>>, options?: FetchingSourceOptions<Row>): FetchingGridSource<Row> {
        return FetchingGridSource.fetch(fetch, options);
    },
});
