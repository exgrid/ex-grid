// `GridSource.from`: every row is in hand, so the Window is the whole result and nothing is ever loading
// (ADR-0001). The reference implementation of what a Sort and a Filter mean (ADR-0023).
//
// Columns reach the source when the grid binds, and the declaration stays the grid's: until they arrive
// the Window is the input order, and a Sort or a Filter is refused, since it cannot come through the grid.
// A refused change leaves the source as it was: every change is computed first, and kept only once it
// is computed.
//
// Given a Row Key, it takes live data (ADR-0141): a Change Batch through `apply`, or a whole new list paired
// by key through `replaceAll`. The changes are gathered on the source's clock and reach the grid at most
// once every `gatherInterval`, from the newest version, never half a batch; the result is brought up to
// date incrementally, equal to a whole requery; the Row Sequence Version moves exactly when the result's
// sequence moved; and the source names its rows by the key and vouches that no Window holds a row twice.
// Without a key it is the source it always was.

import { entryFor, textFor, textOf } from '../cells/display-text';
import { frozenList } from '../frozen-list';
import { defined, itemAt } from '../must';
import type { QueryColumn } from '../query/columns';
import { dateIdentity } from '../query/dates';
import type { GridFilter } from '../query/filter';
import { applyQuery, queryPositions } from '../query/query-engine';
import { sortsEqual, type SortSpec } from '../query/sort';
import { RowHeights } from '../viewport/row-heights';
import { rowRange, type RowRange } from '../viewport/row-range';
import type { GridChangeBatch, GridChangeBy, GridChangeOptions } from './change-batch';
import { ChangeGatherer } from './change-gatherer';
import { filtersEqual, filterWithout, snapshotFilter } from './filters';
import { systemClock, type GridClock } from './grid-clock';
import type { DistinctValues, GridSource, GridSourceState, GroupSpans } from './grid-source';
import { CellChangeTimes, defaultChangeTimesKeptFor, type CellChangedAt, type ChangedPair } from './cell-change-times';
import { InMemoryRowMarks } from './in-memory-row-marks';
import { orderPutBack, refuseUntrackable, UnsavedChanges, type RebaseRow } from './unsaved-changes';
import { findStep, type GridFindRequest, type GridFindResult } from '../finding/find';
import { FindAllMatches, type GridFindAllPage, type GridFindAllRequest } from '../finding/find-all';
import { planReplace, replacedCells, type EditableDeclaration, type GridReplaceAnswer, type GridReplacedRow, type GridReplaceRequest, type GridReplaceWrite } from '../finding/replace';
import { KeyedRows } from './keyed-rows';
import { summaryOf, type GridSummaryRequest, type GridSummaryResult } from '../summary/grid-summary';
import { liveRequery, type LiveRequeryOutcome, type RowChange } from './live-requery';
import type { GridRowFit } from './row-fit';
import { checkedKey, quoted, type RowKey, type RowKeyOf } from './row-key';
import { RowGroupArranger, type GridRowGrouping, type RowGroups } from './row-groups';
import { RowTreeArranger, type GridRowTree, type RowTree } from './row-tree';
import { RowPanelKeeper, type GridRowPanels, type RowPanels } from './row-panels';
import { distinctKeyOf, refuseRepeatedRow, refuseRepeatedRows } from './distinct-rows';
import type { GridStepDirection, GridStepRefusal } from '../history/grid-history';
import { restoredProperties, type GridRestored } from '../history/restored';
import { planStep, RowsPart, runsOf, type RowRun, type RowsWrite, type StepPlan, type StepRows } from '../history/rows-step';
import { GridUndoStack } from '../history/undo-stack';

/** Past this many distinct values the answer is too many (ADR-0009), and the panel offers a condition,
 * Excel's own shape for a large domain. */
const distinctValueCap = 1000;

/** How `GridSource.from` takes its rows. */
export interface InMemorySourceOptions<Row> {
    /** The Row Key (ADR-0140, ADR-0141): given one, the source takes live data, and pairs a row's versions by
     * it. Every row's key is checked when the source is made, and a repeated key, or one that names no row,
     * is refused by name. */
    readonly rowKey?: RowKeyOf<Row>;
    /** The clock live changes are gathered by; the browser's unless given. Read only under a Row Key. */
    readonly clock?: GridClock;
    /** What a Find All's list calls a row, in place of its position (ADR-0470 §3): a trade's id, say. */
    readonly findAllRowLabel?: (row: Row) => string;
    /**
     * Rows the source puts after the result, from the result (ADR-0600, section 7): a totals row, say, computed
     * from the rows the Filter and the Sort in force leave, in their order. Asked again each time the result
     * changes, and held after it whatever the Sort, so the grid's `pinnedTrailingRowCount` can hold them at the
     * Viewport's bottom edge. They are rows of the result like any other: selected, copied and found, and their
     * count is in `totalCount`. They are not this source's rows: `replaceRow` and a Replace All do not reach them,
     * the value list does not offer their values, and a Row Mark is not kept for them. Each is a row of its own,
     * neither one of the result's nor, under a Row Key, under one of its keys, or it is refused by name.
     */
    readonly trailingRows?: (result: readonly Row[]) => readonly Row[];
    /**
     * Groups the rows (ADR-0710): the rows the Filter leaves are gathered by the values of the columns named, under group
     * rows and before subtotal rows that you make, and the source's `groups` says which groups are open. A closed
     * group's rows are not in the Window or in `totalCount`, so a copy, a Find and a Replace All do not reach them; its
     * figures, and `trailingRows`, still count them. The group and subtotal rows are no more this source's rows than the
     * trailing ones are, under the same rules. Tell the grid their roles with `rowKind`.
     */
    readonly grouping?: GridRowGrouping<Row>;
    /**
     * Shows the rows as a tree (ADR-0861): each names the row it stands under by Row Key, so a `rowKey` is required, and the
     * source's `tree` says which are open. The rows under a closed row are not in the Window or in `totalCount`, so a copy, a
     * Find and a Replace All do not reach them; the figures of `parentRow`, and `trailingRows`, still count them. Not
     * together with `grouping`: rows gathered by a value and rows under their parents are two arrangements.
     */
    readonly tree?: GridRowTree<Row>;
    /**
     * Keeps what the user has changed and not saved (ADR-0858): every `replaceRow`, `replace`, `insertRows` and `deleteRows`,
     * in the source's `unsaved`, so the changes can be saved together, marked in the grid and put back. Needs a Row Key.
     * Live changes are the server's: they are not unsaved, and where one reaches a row the user has changed, what the user
     * changed stays on top of it, property by property. Rows that are not plain objects need a `rebase` of your own for that.
     */
    readonly trackUnsaved?: boolean | { readonly rebase: RebaseRow<Row> };
    /**
     * The undo stack this source records the user's writes in (ADR-0790): what `replaceRow`, `replaceRows`, `replace`,
     * `insertRows`, `deleteRows` and the Unsaved Changes' `discard` write. Give the grid the same one. Live data, `apply` and `replaceAll`, is never recorded. An application whose
     * store owns the rows and has a history of its own gives none here.
     */
    readonly history?: GridUndoStack;
    /**
     * Puts back a row that a live change has replaced since the step (ADR-0790 section 6): answers `now` with what
     * differs between `from` and `to` as `to` has it, or `undefined` where that cannot be done, and the step is refused.
     * Unless given, a row that is a plain object is put back property by property, each only where `now` still holds
     * what `from` does; a step over any other row is refused once a live change has replaced it. One of your own makes
     * that check itself: answer `undefined` where `now` no longer holds what the step wrote, or the undo takes back
     * somebody else's change unseen.
     */
    readonly restoreRow?: (now: Row, from: Row, to: Row) => Row | undefined;
    /** Hears each step of `history` that was undone or redone in this source, once the stack has moved, with the rows as
     * they stood and stand: where an application that saves each edit saves its undo (ADR-0790 section 7). */
    readonly onRestored?: (restored: GridRestored<Row>) => void;
    /**
     * The height of a row that is not the grid's row height, in CSS pixels, and `undefined` for one that is (ADR-0870),
     * which where a column wraps is the height its text takes (ADR-0872).
     * Asked of every row of the result each time the result changes, the group, subtotal and trailing rows among them, so
     * the grid knows where each row stands without painting it: answer from the row, and do no measuring here. Heights
     * kept beside the rows, one the user dragged, say, are asked again by `rowHeightsChanged`.
     */
    readonly rowHeightOf?: (row: Row) => number | undefined;
    /**
     * Room that opens under a row for the content the grid's `rowPanel` paints (ADR-0876): how tall it is for each row, and
     * the source's `rowPanels` says which are open. It is no row: the count, the Selection, a copy and a Find know nothing of
     * it. Needs a `rowKey`, which is what keeps one open through a Sort, a Filter and live data.
     */
    readonly rowPanels?: GridRowPanels<Row>;
}

/** The version of a row the result was last computed from, if one was held then. */
type Before<Row> = { readonly row: Row; readonly ordinal: number } | undefined;

/** A row changed since the Window was last computed: the version it was computed from, and, after the
 * Consumer's own edit (`replaceRow`), the version just before it, which the Change Highlight compares up
 * to, so the edit marks nothing of its own. */
interface Pending<Row> {
    readonly before: Before<Row>;
    userEdit: { readonly before: Row } | undefined;
}

/** What a batch or a list does, checked whole before any of it is taken in. A list that puts the rows in
 * another order than a batch would also carries its keys in its order (D7). */
interface ChangePlan<Row> {
    readonly added: readonly (readonly [RowKey, Row])[];
    readonly changed: readonly (readonly [RowKey, Row])[];
    readonly removed: readonly RowKey[];
    readonly order: readonly RowKey[] | undefined;
}

/** A Query as the source keeps it: the columns, and its own frozen copies of the Filter and the Sort. */
interface Query<Row> {
    readonly columns: readonly QueryColumn<Row>[];
    readonly filter: GridFilter | undefined;
    readonly sorts: readonly SortSpec[];
}

/** What puts the rows of a result under one another: a grouping, or a tree, and what it hands the Consumer. */
interface Arranging<Row> {
    /** The rows to show for a result; the rows as last arranged again where `base`, every row held, is not given. */
    readonly arrange: (result: readonly Row[], base: readonly Row[] | undefined, columns: readonly QueryColumn<Row>[], sorts: readonly SortSpec[]) => {
        readonly rows: readonly Row[];
        readonly madeFor: readonly (string | undefined)[];
        readonly spans: GroupSpans<Row> | undefined;
        /** The rows `trailingRows` is handed. */
        readonly left: readonly Row[];
        /** What the grid paints of each row that its object does not say, where that can change under the same objects: a
         * closed row whose last child is removed is the same row without its toggle. */
        readonly signs?: readonly number[];
    };
    readonly groups: RowGroups<Row> | undefined;
    readonly tree: { readonly arranger: RowTreeArranger<Row>; readonly handed: RowTree<Row> } | undefined;
    /** Beside each row of a Window shown, what names a row the grouping made. */
    readonly madeFor: WeakMap<readonly Row[], readonly (string | undefined)[]>;
    /** Beside each such Window, how far its open groups reach (ADR-0711). */
    readonly spans: WeakMap<readonly Row[], GroupSpans<Row> | undefined>;
    /** Beside each such Window, its rows' signs. */
    readonly signs: WeakMap<readonly Row[], readonly number[] | undefined>;
}

/** What a live source holds besides the state: its rows by key, its gathering, and the changes gathered. */
interface Live<Row> {
    readonly keyed: KeyedRows<Row>;
    readonly gatherer: ChangeGatherer;
    readonly times: CellChangeTimes<Row>;
    /** The rows changed since the Window was last computed, by key, recorded at the first change. What the
     * next publication pairs with what is held then. */
    readonly pending: Map<RowKey, Pending<Row>>;
    /** Each Window row's ordinal, beside it: what the incremental requery merges into. */
    ordinals: readonly number[];
    /** A whole new list put the rows in another order since the Window was last computed (D7): the next
     * publication requeries whole. */
    reordered: boolean;
}

/** Where the user's own rows are inserted (ADR-0858), in the source's own order: beside a row it holds, or at the end where
 * neither is given. */
export interface GridRowPlace<Row> {
    /** The row they come before. */
    readonly before?: Row | undefined;
    /** The row they come after. Not beside `before`. */
    readonly after?: Row | undefined;
}

/** An in-memory source made with `trackUnsaved` (ADR-0858): one whose `unsaved` is there. */
export interface TrackedGridSource<Row> extends InMemoryGridSource<Row> {
    /** What the user has changed in this source and not saved. */
    readonly unsaved: UnsavedChanges<Row>;
}

/** An in-memory source made with a grouping (ADR-0710): one whose `groups` are there. */
export interface GroupedGridSource<Row> extends InMemoryGridSource<Row> {
    /** The groups of this source's rows, and which are open. */
    readonly groups: RowGroups<Row>;
}

/** An in-memory source made with a tree (ADR-0861): one whose `tree` is there. */
export interface TreeGridSource<Row> extends InMemoryGridSource<Row> {
    /** The tree of this source's rows, and which are open. */
    readonly tree: RowTree<Row>;
}
/** An in-memory source made with Row Panels (ADR-0876): one whose `rowPanels` are there. */
export interface RowPanelsGridSource<Row> extends InMemoryGridSource<Row> {
    /** Which panels are open. */
    readonly rowPanels: RowPanels<Row>;
}

/** A Grid Source over rows held in memory: the counterpart of C#'s `InMemoryGridSource`. */
export class InMemoryGridSource<Row> implements GridSource<Row> {
    #rows: readonly Row[];
    readonly #listeners = new Set<() => void>();
    readonly #rowKey: RowKeyOf<Row> | undefined;
    readonly #live: Live<Row> | undefined;
    readonly #marks: InMemoryRowMarks<Row>;
    #columns: readonly QueryColumn<Row>[] | undefined;
    #state: GridSourceState<Row>;
    // The result without the rows `trailingRows` puts after it (ADR-0600): what the Query, a change and an edit
    // are compared with. The Window is this and the trailing rows.
    #result: readonly Row[];
    readonly #trailingRows: ((result: readonly Row[]) => readonly Row[]) | undefined;
    readonly #arranging: Arranging<Row> | undefined;
    // The trailing rows of the Windows made under a grouping, which stand under no group (ADR-0860). Weak, as what a
    // group row stands for is: one the grid still paints is known until it is painted again.
    readonly #trailed = new WeakSet<object>();
    readonly #unsaved: UnsavedChanges<Row> | undefined;
    readonly #rowHeightOf: ((row: Row) => number | undefined) | undefined;
    readonly #panels: RowPanelKeeper<Row> | undefined;
    // The fit the grid asks for, and what it answered for each row (ADR-0872): a row's text is broken over lines once, not
    // again for every Sort, Filter and change of another row.
    #rowFit: { readonly fit: GridRowFit<Row>; readonly heights: WeakMap<object, number | undefined> } | undefined;
    // The last Find All's matches, kept while the result, the columns and the question stand, so a list scrolled
    // through is walked once (ADR-0470 §2).
    readonly #findAllRowLabel: ((row: Row) => string) | undefined;
    readonly #history: GridUndoStack | undefined;
    readonly #restoreRow: (now: Row, from: Row, to: Row) => Row | undefined;
    readonly #onRestored: ((restored: GridRestored<Row>) => void) | undefined;
    // What the last undo or redo put back: in every state shown from then on.
    #restored: GridRestored<Row> | undefined;
    #findAll: { readonly key: string; readonly window: readonly Row[]; readonly columns: readonly QueryColumn<Row>[]; readonly matches: FindAllMatches<Row> } | undefined;

    private constructor(rows: readonly Row[], {
        rowKey, clock = systemClock, findAllRowLabel, trailingRows, grouping, tree, trackUnsaved = false,
        history, restoreRow = restoredProperties, onRestored, rowHeightOf, rowPanels,
    }: InMemorySourceOptions<Row>) {
        if (history !== undefined && !(history instanceof GridUndoStack)) {
            throw new TypeError('A source records in a GridUndoStack. A history of your own, a store\'s, is the grid\'s to be given, and the '
                + 'source is told of its steps by `replaceAll(rows, { by: \'undo\' })` (ADR-0790).');
        }
        this.#history = history;
        this.#restoreRow = restoreRow;
        this.#onRestored = onRestored;
        this.#rowKey = rowKey;
        this.#arranging = this.#arrangingOf(grouping, tree);
        this.#trailingRows = trailingRows;
        this.#rowHeightOf = rowHeightOf;
        this.#findAllRowLabel = findAllRowLabel;
        let window: readonly Row[];
        if (rowKey === undefined) {
            // A copy: the Consumer changing the list it passed cannot move the Window under the grid, nor the
            // order the next sequence is compared with. A row is told from every other by its identity, so a null
            // row, or one object handed twice, is refused here, and no Window this source hands over holds a row
            // twice (ADR-0003, ADR-0141).
            refuseRepeatedRows(rows, 0, undefined);
            this.#rows = frozenList([...rows]);
            this.#live = undefined;
            window = this.#rows;
        } else {
            // Keys are checked before anything is kept: a repeated key, or one that names no row, is refused.
            const keyed = new KeyedRows(rows, rowKey);
            const held = keyed.snapshot();
            this.#rows = Object.freeze([]);
            this.#live = {
                keyed,
                gatherer: new ChangeGatherer(clock, () => { this.#gatherDue(); }),
                times: new CellChangeTimes(rowKey, clock),
                pending: new Map(),
                ordinals: frozenList(held.ordinals),
                reordered: false,
            };
            window = frozenList(held.rows);
        }
        this.#unsaved = trackUnsaved === false ? undefined : this.#tracking(trackUnsaved === true ? undefined : trackUnsaved.rebase);
        this.#panels = rowPanels === undefined ? undefined : this.#panelKeeper(rowPanels);
        this.#marks = new InMemoryRowMarks({
            current: () => this.#state,
            shown: key => this.#shownUnder(key),
            heldRows: () => this.#baseRows(),
        }, rows, rowKey);
        this.#result = window;
        const shown = this.#windowOver(window, this.#baseRows(), noColumns, []);
        this.#state = Object.freeze({
            window: shown,
            ...this.#spansOf(shown),
            ...this.#heightsOf(shown, undefined),
            ...this.#panelsOf(shown, undefined),
            windowStart: 0,
            totalCount: shown.length,
            loading: false,
            rowSequenceVersion: 0,
            sorts: Object.freeze([]),
            filter: undefined,
        });
    }

    /** A source over these rows, in this order until a Sort says otherwise; given a Row Key, a live one. */
    static from<Row>(rows: readonly Row[], options: InMemorySourceOptions<Row> = {}): InMemoryGridSource<Row> {
        return new InMemoryGridSource(rows, options);
    }

    /** The Row Key this source was given (ADR-0140, ADR-0141), or `undefined` for none. The grid pairs a
     * row's next version with the one it painted by it. */
    get rowKey(): RowKeyOf<Row> | undefined {
        return this.#rowKey;
    }

    /** True: the source refuses a repeated Row Key, or without one a null row or an object handed twice, when it is
     * made and in every change, so no Window it hands over holds a row twice, and the grid need not check
     * (ADR-0003, ADR-0141). */
    get vouchesDistinctRows(): boolean {
        return true;
    }

    /**
     * The shortest time, in milliseconds, between two live changes reaching the grid (ADR-0141, ADR-0067):
     * 250 unless set. The first change after a quiet interval reaches it at once; the changes within an
     * interval reach it as one, at the interval's end, from the newest version. Zero passes every change as
     * it comes. A negative interval is refused, and so is setting it without a Row Key.
     */
    get gatherInterval(): number {
        return this.#requireLive('gatherInterval').gatherer.interval;
    }

    set gatherInterval(milliseconds: number) {
        this.#requireLive('gatherInterval').gatherer.interval = milliseconds;
        if (this.#shouldPublish()) this.#publishNow();
    }

    /** The groups of this source's rows, and which are open (ADR-0710); `undefined` for a source made without a
     * `grouping`. */
    get groups(): RowGroups<Row> | undefined {
        return this.#arranging?.groups;
    }

    /** The tree of this source's rows, and which are open (ADR-0861); `undefined` for a source made without a `tree`. */
    get tree(): RowTree<Row> | undefined {
        return this.#arranging?.tree?.handed;
    }

    /** What the user has changed in this source and not saved (ADR-0858); `undefined` for a source made without
     * `trackUnsaved`. */
    get unsaved(): UnsavedChanges<Row> | undefined {
        return this.#unsaved;
    }

    /** Which Row Panels of this source are open (ADR-0876); `undefined` for a source made without `rowPanels`. */
    get rowPanels(): RowPanels<Row> | undefined {
        return this.#panels?.panels;
    }

    /** The Row Marks of this source (ADR-0043): kept per row it holds, by identity, or under a Row Key by
     * key. A changed row keeps its mark, and a removed row takes its mark with it when its removal is shown. */
    get marks(): InMemoryRowMarks<Row> {
        return this.#marks;
    }

    /**
     * The Change Highlight of this source (ADR-0141, on ADR-0067's rules), to hand to the grid's
     * `cellChangedAt`; `undefined` without a Row Key, which pairs nothing. One function for the source's life,
     * so only a row with a new object asks again (LV-9).
     * - A cell is marked when a changed row's displayed text differs from its previous version's; a change
     *   the format hides is not marked.
     * - Every cell of a row that comes into the result is marked.
     * - A Sort, a Filter or new columns mark nothing; neither does the Consumer's own edit through
     *   `replaceRow`.
     *
     * The displayed text is the column's `format`, or the value's own text (`textOf`). Nothing is compared
     * until this is first read. A change time answers for `changeTimesKeptFor`.
     */
    get cellChangedAt(): CellChangedAt<Row> | undefined {
        return this.#live?.times.lookup;
    }

    /**
     * How long, in milliseconds, the source keeps a cell's change time for `cellChangedAt`: a minute unless
     * set. A time older than this answers nothing, so set it to at least the grid's mark duration. Bounding it
     * is what keeps the memory of a source whose rows all change in the end to the rows that changed lately.
     * One not above zero is refused, and so is setting it without a Row Key: nothing is paired, so nothing is
     * kept.
     */
    get changeTimesKeptFor(): number {
        return this.#live === undefined ? defaultChangeTimesKeptFor : this.#live.times.keptFor;
    }

    set changeTimesKeptFor(milliseconds: number) {
        this.#requireLive('changeTimesKeptFor').times.keptFor = milliseconds;
    }

    /** Hears every change to the snapshot; the answer stops hearing. */
    subscribe(listener: () => void): () => void {
        this.#listeners.add(listener);
        return () => this.#listeners.delete(listener);
    }

    /** What the source holds now: the whole result, from its start. */
    snapshot(): GridSourceState<Row> {
        return this.#state;
    }

    /** Takes the grid's columns and requeries under the Filter and Sort in force. The same columns again
     * are no change; new ones are heard only when the result's sequence moved, since the grid that pushed
     * them already knows. */
    setColumns(columns: readonly QueryColumn<Row>[]): void {
        this.#commit(columns, this.#state.filter, this.#state.sorts);
    }

    /** Applies a Sort, moving the Row Sequence Version only when the result's sequence moved. */
    setSorts(sorts: readonly SortSpec[]): void {
        this.#commit(this.#requireColumns(), this.#state.filter, sorts);
    }

    /** Applies a Filter, or none, moving the Row Sequence Version only when the result's sequence moved. */
    setFilter(filter: GridFilter | undefined): void {
        this.#commit(this.#requireColumns(), filter, this.#state.sorts);
    }

    /**
     * The Consumer's half of an Edit Intent (ADR-0007): the edited row is replaced by a new object, since
     * identity, not a change in place, is what says a row changed (ADR-0003), and the result is requeried.
     * The Row Sequence Version moves only when the result's sequence did, so an ordinary edit keeps the
     * Selection. `row` is the object the grid painted, found by identity, never by value.
     *
     * Under a Row Key it is a user's own edit, and it is not gathered (ADR-0141): it reaches the grid at
     * once, bringing the live changes gathered so far with it. `row` must be the version the source holds
     * under its key; one a live change has replaced since is refused by name rather than written over, since
     * a replacement built from it would quietly undo that change. The replacement keeps the key.
     */
    replaceRow(row: Row, replacement: Row): void {
        if (row === replacement) {
            throw new TypeError('The replacement is the row itself. A change made in place does not reach the screen: '
                + 'hand over a new object, since identity is what says a row changed (ADR-0003, ADR-0007).');
        }
        if (this.#live !== undefined) {
            this.#replaceKeyedRow(this.#live, row, replacement);
            this.#record({ kind: 'replaced', pairs: [{ before: row, after: replacement }] });
            return;
        }
        const index = this.#rows.indexOf(row);
        if (index < 0) {
            throw new TypeError('The row is not in this source. An Edit Intent carries the object the grid painted; '
                + 'another, or an earlier version, cannot be found in it (ADR-0007).');
        }
        distinctKeyOf(replacement, index, undefined);
        const other = this.#rows.indexOf(replacement);
        if (other >= 0) refuseRepeatedRow(other, index, replacement, false);
        const columns = this.#requireColumns();
        const rows = this.#rows.with(index, replacement);
        const next = applyQuery(rows, columns, this.#state.filter, this.#state.sorts);
        const window = this.#result;
        // The edited row standing where its earlier version stood is the same sequence, not a reorder.
        const moved = next.length !== window.length
            || next.some((each, at) => each !== window[at] && !(each === replacement && window[at] === row));
        const arranged = this.#arranged(next, columns, this.#state.sorts);
        this.#rows = frozenList(rows);
        this.#marks.replaced(index, row, replacement);
        this.#show(next, this.#state.rowSequenceVersion + (moved ? 1 : 0), { arranged, stoodFor: new Map([[replacement, row]]) });
        this.#notify();
        this.#record({ kind: 'replaced', pairs: [{ before: row, after: replacement }] });
    }

    /**
     * Several rows replaced as one change, each as `replaceRow` replaces one (ADR-0790): one requery, one move of the Row
     * Sequence Version at most, and one step of the undo stack. A paste, a fill or a Delete writes its rows so. Every row
     * is checked before any is taken in, and one that is refused, or named twice, leaves them all as they were.
     */
    replaceRows(changes: readonly GridReplacedRow<Row>[]): void {
        const named = new Set<Row>();
        for (const { before, after } of changes) {
            if (before === after) {
                throw new TypeError('A replacement is the row itself. A change made in place does not reach the screen: '
                    + 'hand over a new object, since identity is what says a row changed (ADR-0003, ADR-0007).');
            }
            if (named.has(before)) throw new TypeError('A row is replaced twice in one change: hand over the last replacement alone (ADR-0790).');
            named.add(before);
        }
        if (changes.length === 0) return;
        if (!this.#replaceRows(changes)) {
            throw new TypeError('A row changed since this version of it was taken: a live change replaced it, or it is not in this source. '
                + 'A replacement built from it would quietly undo that change, so nothing was written (ADR-0141, ADR-0142); build the '
                + 'edits on the rows as the source holds them now.');
        }
        this.#record({ kind: 'replaced', pairs: changes });
    }

    /**
     * Adds the user's own rows (ADR-0858): in their order, before the row given, after it, or at the end where neither is.
     * It is one change: one requery, one move of the Row Sequence Version at most. A Sort in force places them by their
     * values, and a Filter that leaves them out does not show them; the place given is the source's own order. Under a Row
     * Key they reach the grid at once, with the live changes gathered so far, and the Change Highlight marks nothing of
     * them. A row or a key the source already holds, and a neighbour it does not hold, are refused by name, and nothing is
     * added.
     */
    insertRows(rows: readonly Row[], place: GridRowPlace<Row> = {}): void {
        if (place.before !== undefined && place.after !== undefined) {
            throw new TypeError('Rows are inserted before a row or after one, and this names both (ADR-0858).');
        }
        if (rows.length === 0) return;
        const beside = place.before ?? place.after;
        const step = place.before === undefined ? 1 : 0;
        const live = this.#live;
        if (live !== undefined) {
            const { keyed } = live;
            const plan = this.#planOf(keyed, { added: rows });
            const named = beside === undefined ? undefined : this.#heldKey(keyed, beside);
            // At the end is where a row added goes already; elsewhere the keys say the order.
            const added = new Map(plan.added);
            const recorded = this.#records;
            const keys = named === undefined && !recorded ? undefined : [...orderedKeys(keyed)];
            keys?.splice(named === undefined ? keys.length : keys.indexOf(named) + step, 0, ...added.keys());
            const runs = keys === undefined || !recorded ? undefined
                : runsOf(keys, new Set(added.keys()), key => added.get(key as RowKey) ?? this.#heldUnder(keyed, key as RowKey)); // oxlint-disable-line typescript/no-unsafe-type-assertion -- the names are the keys just listed
            this.#takeOwn(live, { ...plan, order: named === undefined ? undefined : keys });
            if (runs !== undefined) this.#record({ kind: 'added', runs });
            return;
        }
        const at = beside === undefined ? this.#rows.length : this.#indexOf(beside) + step;
        this.#takeOwnRows(this.#rows.toSpliced(at, 0, ...rows));
        this.#record({ kind: 'added', runs: runsOf(this.#rows, new Set(rows), row => row as Row) }); // oxlint-disable-line typescript/no-unsafe-type-assertion -- without a Row Key a row is its own name
    }

    /**
     * Takes the user's own rows out (ADR-0858), each the object the grid painted, as one change. One that is not in this
     * source, an earlier version of a row a live change has replaced, or one named twice, is refused by name and nothing is
     * taken out: the user pressed Delete over what they saw, and it is no longer that.
     */
    deleteRows(rows: readonly Row[]): void {
        if (rows.length === 0) return;
        const gone = new Set(rows);
        if (gone.size !== rows.length) throw new TypeError('A row is deleted twice in one change (ADR-0858).');
        const live = this.#live;
        if (live !== undefined) {
            const removed = rows.map(row => this.#heldKey(live.keyed, row));
            const names = new Set(removed);
            if (names.size !== rows.length) throw new TypeError('A row is deleted twice in one change (ADR-0858).');
            const runs = this.#records ? this.#runsHeld(live.keyed, names) : undefined;
            this.#takeOwn(live, { added: [], changed: [], removed, order: undefined });
            if (runs !== undefined) this.#record({ kind: 'deleted', runs });
            return;
        }
        for (const row of rows) this.#indexOf(row);
        const runs = runsOf(this.#rows, gone, row => row as Row); // oxlint-disable-line typescript/no-unsafe-type-assertion -- without a Row Key a row is its own name
        this.#takeOwnRows(this.#rows.filter(row => !gone.has(row)));
        this.#record({ kind: 'deleted', runs });
    }

    /**
     * This source's own rows at these positions of the result, each once and from top to bottom: what a Delete Rows
     * Intent names (ADR-0858). A group row, a subtotal row and a trailing row are not its own, and are left out. The
     * positions are read under `rowSequenceVersion`, and refused where the order has moved since.
     */
    ownRowsAt(ranges: readonly RowRange[], rowSequenceVersion: number): readonly Row[] {
        const { window, rowSequenceVersion: version } = this.#state;
        if (version !== rowSequenceVersion) {
            throw new RangeError(`The positions were read under the Row Sequence Version ${rowSequenceVersion.toString()} and this source is at `
                + `${version.toString()}: they name other rows now (ADR-0011, ADR-0858).`);
        }
        const madeFor = this.#arranging?.madeFor.get(window);
        const own = madeFor === undefined ? this.#result.length : madeFor.length;
        const named = new Set<number>();
        for (const range of ranges) {
            const { start, count } = checked(range);
            for (let at = start; at < Math.min(start + count, own); at++) if (madeFor?.[at] === undefined) named.add(at);
        }
        return Object.freeze([...named].toSorted((a, b) => a - b).map(at => this.ownRowOf(itemAt(window, at))));
    }

    /** The row of this source a painted row stands for: what a tree's `parentRow` made stands for the row it was made of
     * (ADR-0861), and any other row for itself.
     * @internal */
    ownRowOf(row: Row): Row {
        const made = this.#arranging?.tree?.arranger.madeOf(row);
        return made === undefined ? row : made;
    }

    #tracking(rebase: RebaseRow<Row> | undefined): UnsavedChanges<Row> {
        const live = this.#live;
        if (live === undefined) refuseUntrackable();
        const { keyed } = live;
        return new UnsavedChanges<Row>({
            keyOf: row => keyed.keyOf(row, 'The row'),
            ownOf: row => this.ownRowOf(row),
            putBack: ({ changed, removed, restored }, taken) => {
                const rows = restored.map(({ row, after }) => ({ row, key: keyed.keyOf(row, 'The row'), after }));
                const gone = new Set(removed);
                const order = rows.length === 0 ? undefined : orderPutBack(orderedKeys(keyed).filter(key => !gone.has(key)), rows);
                const plan: ChangePlan<Row> = { added: rows.map(({ key, row }) => [key, row]), changed: changed.map(row => [keyed.keyOf(row, 'The row'), row]), removed, order };
                // Putting everything back is the user's own change too, and one step of their history (ADR-0790).
                const out: RowsWrite<Row> = { kind: 'deleted', runs: this.#records && removed.length > 0 ? this.#runsHeld(keyed, gone) : [] };
                const pairs = plan.changed.map(([key, after]) => ({ before: this.#heldUnder(keyed, key), after }));
                this.#fold(live, plan, true);
                const back: RowsWrite<Row> = { kind: 'added', runs: this.#records && rows.length > 0 ? this.#runsHeld(keyed, new Set(rows.map(({ key }) => key))) : [] };
                taken();
                this.#publishOwn();
                this.#record(out, { kind: 'replaced', pairs }, back);
            },
        }, rebase);
    }

    #heldUnder(keyed: KeyedRows<Row>, key: RowKey): Row {
        return defined(keyed.get(key), `the row held under ${quoted(key)}`).row;
    }

    /** The runs the rows under `keys` make among the rows held. */
    #runsHeld(keyed: KeyedRows<Row>, keys: ReadonlySet<unknown>): readonly RowRun<Row>[] {
        return runsOf(orderedKeys(keyed), keys, key => this.#heldUnder(keyed, key as RowKey)); // oxlint-disable-line typescript/no-unsafe-type-assertion -- the names are the keys just listed
    }

    /** The key of a row this source holds, in this version of it. */
    #heldKey(keyed: KeyedRows<Row>, row: Row): RowKey {
        const own = this.ownRowOf(row);
        const key = keyed.keyOf(own, 'The row');
        if (keyed.get(key)?.row === own) return key;
        throw new TypeError(`The row under the Row Key ${quoted(key)} is not this version of it in this source: a live change replaced it, or took it `
            + 'out. Nothing was written (ADR-0141, ADR-0858).');
    }

    /** Where a row stands in the source's order, without a Row Key. */
    #indexOf(row: Row): number {
        const index = this.#rows.indexOf(row);
        if (index < 0) throw new TypeError('The row is not in this source, or is an earlier version of one that is. Nothing was written (ADR-0858).');
        return index;
    }

    /** Without a Row Key, the rows as the user's own insertion or deletion leaves them, or a step that takes one back, with
     * the rows it changed beside, requeried once. */
    #takeOwnRows(rows: readonly Row[], changes: readonly GridReplacedRow<Row>[] = [], restored?: GridRestored<Row>): void {
        refuseRepeatedRows(rows, 0, undefined);
        const columns = this.#queryColumns();
        const next = applyQuery(rows, columns, this.#state.filter, this.#state.sorts);
        const arranged = this.#arranged(next, columns, this.#state.sorts);
        const stoodFor = new Map(changes.map(({ before, after }) => [after, before]));
        const moved = !sameRows(next.map(row => stoodFor.get(row) ?? row), this.#result);
        if (changes.length > 0) {
            const at = new Map(this.#rows.map((row, index) => [row, index]));
            for (const { before, after } of changes) this.#marks.replaced(defined(at.get(before), 'the place of a row held'), before, after);
        }
        this.#rows = frozenList([...rows]);
        this.#marks.rearranged(rows);
        if (restored !== undefined) this.#restored = this.#whereFrom(restored);
        // Rows none of which the Query shows change no figure the grid reads, and nobody is told.
        const shown = moved || changes.length > 0;
        if (shown) this.#show(next, this.#state.rowSequenceVersion + (moved ? 1 : 0), { arranged, stoodFor });
        if (this.#saysRestored() || shown) this.#notify();
    }

    /**
     * Applies a Change Batch whole (ADR-0141, LV-3): the rows it changes, found by their Row Key, each keep
     * the place of the row they replace; the rows it adds go at the end; the keys it removes leave. A key
     * that repeats (within the batch, or an added key the source already holds), a changed or removed key
     * the source does not hold, a key that names no row, a changed row that is the object already held, or
     * a row whose values the Query in force refuses, refuses the whole batch by name, and nothing of it is
     * applied. It is gathered: the first change after a quiet interval reaches the grid at once, and the
     * changes after it within the interval reach it as one at its end (LV-6). A change the user made, handed over by the
     * application's own store, says so with `by`, and is not (ADR-0790).
     */
    apply(batch: GridChangeBatch<Row>, options: GridChangeOptions = {}): void {
        const live = this.#requireLive('apply');
        const by = checkedBy(options);
        if (by !== undefined) {
            this.#takeIn(live, this.#planOf(live.keyed, batch), by);
            return;
        }
        const rebased = this.#unsaved?.rebasedBatch(batch);
        const plan = this.#planOf(live.keyed, rebased === undefined ? batch : rebased.taken);
        if (isEmpty(plan)) {
            rebased?.commit();
            this.#unsaved?.tell();
            return;
        }
        // What is unsaved moves once the change is taken in: one that would leave no tree is refused here (ADR-0861).
        this.#fold(live, plan);
        rebased?.commit();
        if (this.#shouldPublish()) this.#publishNow();
    }

    /**
     * Takes a whole new list, paired with the rows held by Row Key (ADR-0141, LV-4), as ag-grid takes new
     * `rowData` under `getRowId`: a new key is a row added, a key missing is a row removed, another object
     * under a key is a row changed, and the same object is a row unchanged. Pairing compares objects, never
     * values. A key that repeats in the list refuses it by name.
     *
     * The source's own order follows the list (D7): a reload whose rows come back in a new order is shown in
     * that order, and under a Sort their ties fall in it. The Row Sequence Version moves when the result's
     * sequence of keys moved, and only then. It is gathered like a batch.
     *
     * An application whose store owns the rows hands each new list over here, and says with `by` whose the change is: the
     * user's own write, or the undo or redo of one (ADR-0790 section 4).
     */
    replaceAll(rows: readonly Row[], options: GridChangeOptions = {}): void {
        const live = this.#requireLive('replaceAll');
        const by = checkedBy(options);
        if (by !== undefined) {
            this.#takeIn(live, this.#pairWithHeld(live.keyed, rows), by);
            return;
        }
        const rebased = this.#unsaved?.rebasedList(rows, orderedKeys(live.keyed));
        const plan = this.#pairWithHeld(live.keyed, rebased === undefined ? rows : rebased.taken);
        if (isEmpty(plan)) {
            rebased?.commit();
            this.#unsaved?.tell();
            return;
        }
        // What is unsaved moves once the change is taken in: one that would leave no tree is refused here (ADR-0861).
        this.#fold(live, plan);
        rebased?.commit();
        if (this.#shouldPublish()) this.#publishNow();
    }

    /** Takes in what the user did through the application's own store: at once, with whatever was gathered. */
    #takeIn(live: Live<Row>, plan: ChangePlan<Row>, by: GridChangeBy): void {
        if (isEmpty(plan)) return;
        const held = (key: RowKey): Row => defined(live.keyed.get(key), `the row held under ${quoted(key)}`).row;
        this.#takeOwn(live, plan, by === 'user' ? undefined : Object.freeze({
            direction: by,
            rows: Object.freeze([
                ...plan.changed.map(([key, after]) => ({ before: held(key), after })),
                ...plan.added.map(([, after]) => ({ after })),
                ...plan.removed.map(key => ({ before: held(key) })),
            ]),
        }));
    }

    /** Takes in a checked change of the user's own, at once and with whatever was gathered (ADR-0141), and tells the Unsaved
     * Changes of it (ADR-0858). `restored` is what it puts back, where it is an undo or a redo. */
    #takeOwn(live: Live<Row>, plan: ChangePlan<Row>, restored?: GridRestored<Row>): void {
        const { keyed } = live;
        const unsaved = this.#unsaved;
        const edited = unsaved === undefined ? [] : plan.changed.map(([key, after]) => ({ key, before: this.#heldUnder(keyed, key), after }));
        const removed = new Set(plan.removed);
        // In the source's order, so rows deleted together come back in it.
        const deleted = unsaved === undefined || removed.size === 0 ? []
            : [...keyBefore(orderedKeys(keyed), key => unsaved.isAdded(key))].flatMap(([key, after]) => removed.has(key) ? [{ key, row: this.#heldUnder(keyed, key), after }] : []);
        this.#fold(live, plan, true);
        for (const { key, row, after } of deleted) unsaved?.deleted(key, row, after);
        for (const { key, before, after } of edited) unsaved?.edited(key, before, after);
        for (const [key, row] of plan.added) unsaved?.inserted(key, row);
        this.#publishOwn(restored);
    }

    /**
     * Puts out at once the live changes gathered and not yet published (ADR-0141, ADR-0142, LV-16), so the
     * Window is the newest version this source holds: the grid calls it just before it judges a write, so a
     * `replaceRow` built on the row it then reads is taken. It is a publication like the one at an
     * interval's end: the next live change waits the interval from it. It is heard when it put something
     * out, and never when it did not. Nothing gathered, or no Row Key, and it does nothing.
     */
    publishGathered(): void {
        if (this.#live !== undefined) this.#publishNow();
    }

    /** Asks `rowHeightOf` again for every row of the result (ADR-0870): call it when a height kept beside the rows changed.
     * The grid keeps the row at its top edge where it is. The rows, their order and the Selection stand. Refused on a
     * source made without `rowHeightOf`. */
    rowHeightsChanged(): void {
        if (this.#rowHeightOf === undefined) {
            throw new Error('This source was given no rowHeightOf, so no row of it has a height of its own to ask again (ADR-0870).');
        }
        const before = this.#state;
        const heights = this.#heightsOf(before.window, before.rowHeights);
        if (heights.rowHeights === before.rowHeights) return;
        this.#state = Object.freeze({ ...before, ...heights });
        this.#notify();
    }

    /** Every row is in hand, so each is as tall as its wrapped cells' text takes (ADR-0872), unless `rowHeightOf` names a
     * height of its own for it. A row's text is counted once, and again when the row, a wrapped column or its width changes. */
    setRowFit(fit: GridRowFit<Row> | undefined): void {
        if (fit === this.#rowFit?.fit) return;
        this.#rowFit = fit === undefined ? undefined : { fit, heights: new WeakMap() };
        const { rowHeights: before, ...state } = this.#state;
        const heights = this.#heightsOf(state.window, before);
        if (heights.rowHeights === before) return;
        this.#state = Object.freeze({ ...state, ...heights });
        this.#notify();
    }

    /** Everything is in hand, so the Pinned Rows are in the Window wherever the Viewport stands, and nothing is
     * fetched for them (ADR-0600, section 6). Counts that are not whole numbers of at least 0 are refused. */
    setPinnedRows(leading: number, trailing: number): void {
        for (const count of [leading, trailing]) {
            if (!Number.isSafeInteger(count) || count < 0) {
                throw new RangeError(`A count of Pinned Rows is a whole number of at least 0, not ${String(count)} (ADR-0600).`);
            }
        }
    }

    /** Everything is in hand, so a range needs no answer; a range past the rows is no error, since a
     * request can cross a change to the data. A range that names no rows is refused as the call is made,
     * not in the promise, since the grid does not wait on a notification. */
    needRange(range: RowRange): Promise<void> {
        checked(range);
        return Promise.resolve();
    }

    /** The rows of the result in the range, as many of them as there are (ADR-0005). */
    async rows(range: RowRange, signal: AbortSignal): Promise<readonly Row[]> {
        checked(range);
        signal.throwIfAborted();
        return frozenList(this.#state.window.slice(range.start, range.start + range.count));
    }

    /** The reference semantics of the value list (ADR-0009): the column's distinct values under every
     * Filter but its own, in order of first appearance, a Blank as `null` (ADR-0023). */
    async distinctValues(column: string, signal: AbortSignal): Promise<DistinctValues> {
        signal.throwIfAborted();
        const columns = this.#requireColumns();
        const named = columns.find(each => each.name === column);
        if (named === undefined) throw new Error(`No column is named '${column}'.`);
        const others = filterWithout(this.#state.filter, column);
        const all = this.#baseRows();
        const rows = others === undefined ? all : applyQuery(all, columns, others, undefined);
        const seen = new Set<unknown>();
        const values: unknown[] = [];
        for (const row of rows) {
            signal.throwIfAborted();
            const read = named.value(row);
            const value = read === undefined ? null : read;
            // A date is one value however many objects hold it, as a C# DateTime is.
            const identity = dateIdentity(value) ?? value;
            if (seen.has(identity)) continue;
            seen.add(identity);
            values.push(value);
            if (values.length > distinctValueCap) return Object.freeze({ kind: 'tooMany' });
        }
        return Object.freeze({ kind: 'values', values: Object.freeze(values) });
    }

    /**
     * The reference Find (ADR-0055): `findStep` over the current result, matching each column's displayed
     * text as the grid handed it over (`textOf`). A column this source was not told about, or one with no
     * value of its own, is skipped. A request read under another version is answered anyway: the grid
     * discards it by the version, which is the one place that knows.
     */
    async find(request: GridFindRequest, signal: AbortSignal): Promise<GridFindResult> {
        signal.throwIfAborted();
        const columns = this.#queryColumns();
        return findStep(this.#state.window, request, name => textsOf(columns, name, textFor));
    }

    /**
     * The reference Find All (ADR-0470): `findAll` over the current result, matching each column's displayed text as
     * `find` does. The matches are found once for a question and read a page at a time while the result stands. A
     * request read under another version is answered anyway, under this source's: the grid discards it by the
     * version.
     */
    async findAll(request: GridFindAllRequest, signal: AbortSignal): Promise<GridFindAllPage> {
        signal.throwIfAborted();
        const columns = this.#queryColumns();
        const { window, rowSequenceVersion } = this.#state;
        const key = JSON.stringify([request.text, request.matchCase, request.wholeCell, request.scope, request.columns]);
        let held = this.#findAll;
        if (held?.key !== key || held.window !== window || held.columns !== columns) {
            held = { key, window, columns, matches: FindAllMatches.of(window, request, name => textsOf(columns, name, textFor), this.#findAllRowLabel) };
            this.#findAll = held;
        }
        return held.matches.page(request.start, request.count, rowSequenceVersion);
    }

    /**
     * The reference Selection Summary (ADR-0130): `summaryOf` over the current result, reading each column's
     * value. A column this source was not told about, or one with no value of its own, is blank. It never
     * declines, at any size. A request read under another version is answered anyway: the grid discards it
     * by the version.
     */
    async summarize(request: GridSummaryRequest, signal: AbortSignal): Promise<GridSummaryResult> {
        signal.throwIfAborted();
        const columns = this.#queryColumns();
        return summaryOf(this.#state.window, request, name => {
            const column = columns.find(each => each.name === name);
            return column === undefined || column.queryable === false ? undefined : column.value;
        });
    }

    /**
     * The reference Replace All (ADR-0332 §3), for the grid's `onReplace`: `planReplace` over the current
     * result and, when every match can be written, the rewritten rows applied as one change: one requery,
     * one move of the Row Sequence Version at most, and under a Row Key the user's own write, as
     * `replaceRow` is. When any match cannot be written, nothing is applied and the answer names every such
     * cell. A request read under another version than this source's plans nothing, and the grid refuses
     * the answer as the order having moved. It is one step of the undo stack this source records in (ADR-0790); with a
     * history of your own, keep the answer's `changes` as one step of it. Hand the grid its `result`.
     *
     * `write` is your write of one cell: the row as written so far, the column's name and the replaced
     * entry, answered with a new row holding it or a refusal in your words. It must only plan; this source
     * applies. `entryOf` answers the entry a cell's editor opens with, where you give the grid one: the row
     * and the column's name, answered with the entry, or `undefined` for the default. Without it, every
     * entry is what the editor opens with by default: the column's displayed text, but a number in a column
     * with no format whole, so a Replace never writes the 15 digits it shows back over the value.
     *
     * `editableColumns` is the grid's columns, where any of them asks the row whether a cell takes a write
     * (ADR-0520 section 5): the columns you gave the grid, which are read for each one's `editable` by its name.
     * A match in such a column with no columns given throws, as `planReplace` says.
     */
    replace(
        request: GridReplaceRequest,
        write: (row: Row, column: string, text: string) => GridReplaceWrite<Row>,
        entryOf?: (row: Row, column: string) => string | undefined,
        editableColumns?: readonly EditableDeclaration<Row>[],
    ): GridReplaceAnswer<Row> {
        const columns = this.#queryColumns();
        // Over the result only: the trailing rows are not this source's, and no write reaches them (ADR-0600). Under a
        // grouping, over the rows shown, whose positions the request and its answer name: a row the grouping made has
        // no entry, which nothing matches, and a closed group's rows are not there to be found (ADR-0710).
        const { window, rowSequenceVersion } = this.#state;
        const madeFor = this.#arranging?.madeFor.get(window);
        const made = new Set<Row>(madeFor === undefined ? [] : window.filter((_, at) => madeFor[at] !== undefined));
        // A parent of a tree is planned on as the row held, under what `parentRow` shows of it: a cell that shows another
        // value than the row's own is a figure of the rows under it, which no write reaches (ADR-0861).
        const arranger = this.#arranging?.tree?.arranger;
        const shownFor = new Map<Row, Row>();
        const planned = madeFor === undefined ? this.#result : window.slice(0, madeFor.length).map(row => {
            const own = arranger?.madeOf(row);
            if (own === undefined) return row;
            shownFor.set(own, row);
            return own;
        });
        const answer = planReplace(planned, rowSequenceVersion, request, name => {
            const entry = textsOf(columns, name, entryFor);
            if (entry === undefined || (entryOf === undefined && made.size === 0 && shownFor.size === 0)) return entry;
            return (row: Row) => {
                if (made.has(row)) return '';
                const shown = shownFor.get(row);
                if (shown !== undefined && entry(shown) !== entry(row)) return '';
                return entryOf?.(row, name) ?? entry(row);
            };
        }, write, editableColumns === undefined ? undefined : (row, name) => {
            const declared = editableColumns.find(column => column.name === name);
            if (declared === undefined) {
                throw new TypeError(`Column '${name}' is not among the columns replace was given: they are the columns the grid holds (ADR-0520).`);
            }
            const { editable } = declared;
            return typeof editable === 'function' ? editable(row) : editable === true;
        });
        // A row changed under the plan, by a change taken in while the Consumer's write planned: nothing is
        // applied, and the answer is under no version the request was read in, which the grid refuses as the
        // order having moved rather than write over the newer row.
        if (answer.changes.length > 0 && !this.#replaceRows(answer.changes)) {
            return Object.freeze({ result: replacedCells(0, -1 - request.rowSequenceVersion), changes: Object.freeze([]) });
        }
        this.#record({ kind: 'replaced', pairs: answer.changes });
        return answer;
    }

    /** Applies rewritten rows, a Replace All's, a paste's or a step's, as one change (ADR-0332 §3, ADR-0790): each by
     * identity, as `replaceRow` places one, every one checked before any is taken in, and the result requeried once.
     * False, with nothing applied, when a row under a Row Key is no longer the version planned on. `restored` is what
     * the change puts back, where it is an undo or a redo. */
    #replaceRows(changes: readonly GridReplacedRow<Row>[], restored?: GridRestored<Row>): boolean {
        const columns = this.#requireColumns();
        const live = this.#live;
        if (live !== undefined) {
            const { keyed } = live;
            const changed: (readonly [RowKey, Row])[] = [];
            for (const { before, after } of changes) {
                const key = keyed.keyOf(before, 'The row');
                if (keyed.get(key)?.row !== before) return false;
                const afterKey = keyed.keyOf(after, 'The replacement');
                if (afterKey !== key) {
                    throw new TypeError(`A replacement changes the Row Key ${quoted(key)} to ${quoted(afterKey)}. A Row Key stays the same `
                        + 'when a row\'s data changes (ADR-0140).');
                }
                changed.push([key, after]);
            }
            this.#checkValues(changes.map(change => change.after));
            this.#takeOwn(live, { added: [], changed, removed: [], order: undefined }, restored);
            return true;
        }
        const at = new Map<Row, number>();
        this.#rows.forEach((row, index) => { if (!at.has(row)) at.set(row, index); });
        const places = changes.map(({ before }) => {
            const index = at.get(before);
            if (index === undefined) {
                throw new TypeError('A rewritten row is not in this source, or is an earlier version of one that is: the rows of one change are '
                    + 'rewritten from those this source holds (ADR-0332, ADR-0790).');
            }
            return index;
        });
        const rows = [...this.#rows];
        // What each new object stands for, so the sequence compares as one edit per row.
        const stoodFor = new Map<Row, Row>();
        changes.forEach(({ before, after }, i) => {
            rows[itemAt(places, i)] = after;
            stoodFor.set(after, before);
        });
        refuseRepeatedRows(rows, 0, undefined);
        // Requeried before anything is taken in, as replaceRow is: a value the Query in force refuses
        // leaves the rows and their marks as they were.
        const next = applyQuery(rows, columns, this.#state.filter, this.#state.sorts);
        const arranged = this.#arranged(next, columns, this.#state.sorts);
        changes.forEach(({ before, after }, i) => this.#marks.replaced(itemAt(places, i), before, after));
        const window = this.#result;
        const moved = next.length !== window.length || next.some((row, i) => {
            const was = stoodFor.get(row);
            return (was === undefined ? row : was) !== window[i];
        });
        this.#rows = frozenList(rows);
        if (restored !== undefined) this.#restored = this.#whereFrom(restored);
        this.#show(next, this.#state.rowSequenceVersion + (moved ? 1 : 0), { arranged, stoodFor });
        this.#saysRestored();
        this.#notify();
        return true;
    }

    // The state says what the last step put back, where showing the rows did not already: rows that a Filter hides change
    // nothing the grid paints, and the user is still told (ADR-0790 section 3). True where the state is another for it.
    #saysRestored(): boolean {
        if (this.#restored === undefined || this.#state.restored === this.#restored) return false;
        this.#state = Object.freeze({ ...this.#state, restored: this.#restored });
        return true;
    }

    get #records(): boolean {
        return this.#history?.records === true;
    }

    // The user's own write, recorded as a step, or as part of the one being made: this source's rows are one part of a step
    // however many writes made it, so a paste written row by row is undone in one requery (ADR-0790 section 5).
    #record(...writes: readonly RowsWrite<Row>[]): void {
        const history = this.#history;
        const made = writes.filter(write => (write.kind === 'replaced' ? write.pairs : write.runs).length > 0);
        if (history === undefined || !history.records || made.length === 0) return;
        const open = history.openParts.find((part): part is RowsPart<Row> => part instanceof RowsPart && part.owner === this);
        const part = open ?? new RowsPart<Row>(this, {
            plan: (each, direction) => this.#planStep(each, direction),
            take: (plan, puttingBack) => { this.#takeStep(plan, puttingBack ? undefined : plan.restored); },
            told: restored => { this.#onRestored?.(restored); },
        });
        for (const write of made) part.add(write);
        if (open === undefined) history.recordPart(part);
    }

    // What undoing or redoing the rows of a step would write, or why it cannot be done (ADR-0790 section 6).
    #planStep(writes: readonly RowsWrite<Row>[], direction: GridStepDirection): StepPlan<Row> | GridStepRefusal {
        const plan = planStep(this.#stepRows(), writes, direction);
        const arranger = this.#arranging?.tree?.arranger;
        if ('kind' in plan || arranger === undefined
            || plan.rows.every(({ before, after }) => before !== undefined && after !== undefined && arranger.parentOf(before) === arranger.parentOf(after))) return plan;
        // In a tree a row goes with what stands under it, and comes back under its parent (ADR-0861): a live change may have
        // put a row under one that would go, or taken away the one a row would come back to.
        const { keyed } = this.#requireLive('A step in a tree');
        const now = new Map(plan.rows.map(({ name, after }) => [name, after]));
        const names = plan.names === undefined ? orderedKeys(keyed) : plan.names;
        const alone = arranger.withoutParent(names.map(name => now.get(name) ?? this.#heldUnder(keyed, name as RowKey))); // oxlint-disable-line typescript/no-unsafe-type-assertion -- under a Row Key the names are the keys
        if (alone === undefined) return plan;
        const held = keyed.get(keyed.keyOf(alone, 'The row'))?.row;
        return Object.freeze({ kind: 'refused', ...(held === undefined ? {} : { row: held }) });
    }

    #stepRows(): StepRows<Row> {
        const live = this.#live;
        const columns = this.#queryColumns();
        const putBack = (now: Row, from: Row, to: Row): Row | undefined => this.#putBack(now, from, to);
        if (live !== undefined) {
            const { keyed } = live;
            return {
                columns, keyed: true, putBack,
                nameOf: row => keyed.keyOf(row, 'The row'),
                heldUnder: name => keyed.get(name as RowKey)?.row, // oxlint-disable-line typescript/no-unsafe-type-assertion -- the names are the keys nameOf answers
                names: () => orderedKeys(keyed),
                broughtBack: row => this.#unsaved === undefined ? row : this.#unsaved.broughtBack(keyed.keyOf(row, 'The row'), row),
            };
        }
        const held = new Set<unknown>(this.#rows);
        return {
            columns, keyed: false, putBack,
            nameOf: row => row,
            heldUnder: name => held.has(name) ? name as Row : undefined, // oxlint-disable-line typescript/no-unsafe-type-assertion -- without a Row Key a row is its own name
            names: () => this.#rows,
            broughtBack: row => row,
        };
    }

    // Writes a step as it was planned just before, as one change.
    #takeStep({ rows, names, placed }: StepPlan<Row>, restored: GridRestored<Row> | undefined): void {
        const changes = rows.flatMap(({ before, after }) => before === undefined || after === undefined ? [] : [{ before, after }]);
        const live = this.#live;
        if (live === undefined && names !== undefined) {
            const now = new Map(rows.map(({ name, after }) => [name, after]));
            this.#takeOwnRows(names.map(name => now.get(name) ?? name as Row), changes, restored); // oxlint-disable-line typescript/no-unsafe-type-assertion -- without a Row Key a row is its own name
            return;
        }
        if (live === undefined) {
            if (!this.#replaceRows(changes, restored)) throw new Error('Internal: a step was planned on rows this source no longer holds.');
            return;
        }
        const { keyed } = live;
        const under = (row: Row): readonly [RowKey, Row] => [keyed.keyOf(row, 'The row'), row];
        this.#checkValues(rows.flatMap(({ after }) => after === undefined ? [] : [after]));
        this.#takeOwn(live, {
            added: rows.flatMap(({ before, after }) => before === undefined && after !== undefined ? [under(after)] : []),
            changed: changes.map(({ after }) => under(after)),
            removed: rows.flatMap(({ before, after }) => before !== undefined && after === undefined ? [under(before)[0]] : []),
            order: placed ? names as readonly RowKey[] | undefined : undefined, // oxlint-disable-line typescript/no-unsafe-type-assertion -- under a Row Key the names are the keys
        }, restored);
    }

    // What a step put back, with where the rows it took out stood where there is nothing else of it to show: the grid takes
    // the Focus there, as after a deletion (ADR-0858). Asked while the Window is still the one they stand in.
    #whereFrom(restored: GridRestored<Row>): GridRestored<Row> {
        if (restored.rows.some(({ after }) => after !== undefined)) return restored;
        const nameOf = (row: Row): unknown => this.#rowKey === undefined ? row : this.#rowKey(row);
        const went = new Set(restored.rows.flatMap(({ before }) => before === undefined ? [] : [nameOf(before)]));
        const at = this.#state.window.findIndex(row => went.has(nameOf(row)));
        return at < 0 ? restored : Object.freeze({ ...restored, wentFrom: at });
    }

    #putBack(now: Row, from: Row, to: Row): Row | undefined {
        const put = this.#restoreRow(now, from, to);
        if (put === now) {
            throw new TypeError('restoreRow answered the row it was given. A row put back is a new object, since identity is what says a row '
                + 'changed (ADR-0003, ADR-0790); answer undefined where it cannot be put back.');
        }
        return put;
    }

    /** The rows held, in the source's order. */
    #baseRows(): readonly Row[] {
        return this.#live === undefined ? this.#rows : this.#live.keyed.snapshot().rows;
    }

    #requireColumns(): readonly QueryColumn<Row>[] {
        if (this.#columns === undefined) {
            throw new Error('Columns have not been received yet; call setColumns first. '
                + 'Bound to a grid this cannot happen: the grid pushes its columns when it binds.');
        }
        return this.#columns;
    }

    #requireLive(member: string): Live<Row> {
        if (this.#live === undefined) {
            throw new Error(`${member} needs a Row Key, and this source was given none: GridSource.from(rows, { rowKey }) `
                + 'takes live data, and pairs a row\'s versions by the key (ADR-0141).');
        }
        return this.#live;
    }

    #commit(columns: readonly QueryColumn<Row>[], filter: GridFilter | undefined, sorts: readonly SortSpec[]): void {
        // The same Query pushed again changes nothing and is not heard: an adapter that pushes on every
        // render and renders on every change would otherwise never stop (ADR-0023).
        const sortsChanged = !sortsEqual(sorts, this.#state.sorts);
        const filterChanged = !filtersEqual(filter, this.#state.filter);
        const columnsChanged = this.#columns === undefined || !columnsEqual(columns, this.#columns);
        if (!sortsChanged && !filterChanged && !columnsChanged) return;
        // Computed first, from what was pushed: a Query the engine refuses leaves the source as it was. Then
        // kept as copies, so the Consumer's own objects behind them can change without reaching the source
        // (ADR-0023); a part that did not change keeps the copy in force.
        const query = { columns, filter, sorts };
        const kept = (): Query<Row> => ({
            columns: Object.freeze([...columns]),
            filter: filterChanged ? snapshotFilter(filter) : this.#state.filter,
            sorts: sortsChanged ? Object.freeze(sorts.map(sort => Object.freeze({ ...sort }))) : this.#state.sorts,
        });
        const heard = this.#live === undefined ? this.#commitPlain(query, kept) : this.#commitKeyed(this.#live, query, kept);
        if (heard || sortsChanged || filterChanged) this.#notify();
    }

    /** A new Query over rows that have no key: heard when the sequence moved. Only new columns, and a result
     * as it was, keep the snapshot the same object, since nobody is told. */
    #commitPlain(pushed: Query<Row>, kept: () => Query<Row>): boolean {
        const next = applyQuery(this.#rows, pushed.columns, pushed.filter, pushed.sorts);
        const arranged = this.#arranged(next, pushed.columns, pushed.sorts);
        const query = kept();
        const window = this.#result;
        const moved = next.length !== window.length || next.some((row, at) => row !== window[at]);
        this.#columns = query.columns;
        // Under a grouping, columns read otherwise can order the groups otherwise over a result that did not move.
        if (this.#arranging !== undefined) return this.#show(next, this.#state.rowSequenceVersion, { query, arranged });
        if (!moved && query.filter === this.#state.filter && query.sorts === this.#state.sorts) return false;
        this.#show(next, this.#state.rowSequenceVersion + (moved ? 1 : 0), { query });
        return moved;
    }

    /**
     * A new Query under a Row Key: the changes gathered so far are published first, under the Query they
     * were gathered under; then the result is requeried whole under the new one. The version moves when the
     * result's sequence of keys differs from the one the grid had: the grid sees this whole commit as one
     * change, whatever the gathered changes did on the way.
     */
    #commitKeyed(live: Live<Row>, pushed: Query<Row>, kept: () => Query<Row>): boolean {
        const before = this.#state;
        const result = this.#result;
        // The rows held are already the newest version, the gathered changes among them.
        const { rows, ordinals } = live.keyed.snapshot();
        const positions = queryPositions(rows, pushed.columns, pushed.filter, pushed.sorts);
        const next = positions.map(at => itemAt(rows, at));
        const made = this.#arranged(next, pushed.columns, pushed.sorts);
        const query = kept();
        // What was gathered is in the rows requeried here, so it reaches the grid with this commit. Under the
        // Change Highlight it is published first, under the Query it was gathered under, which is what its
        // marks are compared against; otherwise it is let go, and the marks of the rows it removed go with this
        // commit.
        const removed = live.times.wanted ? [] : this.#removedUnshown(live);
        if (live.times.wanted) this.#publishPending();
        else this.#dropPending(live);
        // A tree answers for the arrangement made last, which a publication just before this one is.
        const arranged = live.times.wanted && this.#arranging?.tree !== undefined ? this.#arranged(next, pushed.columns, pushed.sorts) : made;
        live.ordinals = frozenList(positions.map(at => itemAt(ordinals, at)));
        this.#columns = query.columns;
        const sequenceMoved = !this.#sameKeys(result, next);
        const windowChanged = !sameRows(result, next);
        if (this.#arranging !== undefined) {
            const changed = this.#show(windowChanged ? next : result, before.rowSequenceVersion, { query, before, arranged });
            this.#marks.published(removed);
            return changed;
        }
        if (!sequenceMoved && !windowChanged && query.filter === before.filter && query.sorts === before.sorts) {
            // Nothing the grid reads changed: the snapshot is the one it had, whatever was published meanwhile.
            this.#state = before;
            this.#result = result;
            this.#marks.published(removed);
            return false;
        }
        // An unchanged result keeps its object, so the grid has nothing new to take.
        this.#show(windowChanged ? next : result, before.rowSequenceVersion + (sequenceMoved ? 1 : 0), { query });
        this.#marks.published(removed);
        return sequenceMoved || windowChanged;
    }

    /** Checks a batch against what is held, all of it, before anything is taken in (LV-3). */
    #planOf(keyed: KeyedRows<Row>, batch: GridChangeBatch<Row>): ChangePlan<Row> {
        const { added = [], changed = [], removedKeys = [] } = batch;
        const seen = new Set<RowKey>();
        const once = (key: RowKey, where: string): void => {
            if (seen.has(key)) {
                throw new TypeError(`The Change Batch names the Row Key ${quoted(key)} more than once (${where}). A batch says one `
                    + 'thing of each row; nothing of it was applied (ADR-0141).');
            }
            seen.add(key);
        };
        const removed = removedKeys.map((written, i) => {
            const key = checkedKey(written, `Removed key ${i.toString()}`);
            once(key, `removed key ${i.toString()}`);
            if (!keyed.holds(key)) {
                throw new TypeError(`The Change Batch removes the Row Key ${quoted(key)}, and this source holds no row under it. `
                    + 'Nothing of the batch was applied (ADR-0141).');
            }
            return key;
        });
        const changedRows = changed.map((row, i): readonly [RowKey, Row] => {
            const key = keyed.keyOf(row, `Changed row ${i.toString()}`);
            once(key, `changed row ${i.toString()}`);
            const held = keyed.get(key);
            if (held === undefined) {
                throw new TypeError(`The Change Batch changes the row under the Row Key ${quoted(key)}, and this source holds no `
                    + 'row under it; a new row is added, not changed. Nothing of the batch was applied (ADR-0141).');
            }
            if (held.row === row) {
                throw new TypeError(`The Change Batch changes the row under the Row Key ${quoted(key)} to the object already `
                    + 'held. A row changed in place does not reach the screen; a change is a new object (ADR-0003, ADR-0141). '
                    + 'Nothing of the batch was applied.');
            }
            return [key, row];
        });
        const addedRows = added.map((row, i): readonly [RowKey, Row] => {
            const key = keyed.keyOf(row, `Added row ${i.toString()}`);
            once(key, `added row ${i.toString()}`);
            if (keyed.holds(key)) {
                throw new TypeError(`The Change Batch adds a row under the Row Key ${quoted(key)}, which this source already `
                    + 'holds; two rows under one key would be painted as one (ADR-0140). A new version is a changed row. '
                    + 'Nothing of the batch was applied (ADR-0141).');
            }
            return [key, row];
        });
        const newRows = [...changedRows, ...addedRows].map(([, row]) => row);
        this.#checkValues(newRows);
        return { added: addedRows, changed: changedRows, removed, order: undefined };
    }

    /** A whole new list, paired with what is held by key (LV-4), and whether its order is the one the batch
     * that says the same would give: the rows held in their order, the rows added after them all (D7). */
    #pairWithHeld(keyed: KeyedRows<Row>, rows: readonly Row[]): ChangePlan<Row> {
        const listed = new Map<RowKey, number>();
        const added: (readonly [RowKey, Row])[] = [];
        const changed: (readonly [RowKey, Row])[] = [];
        let lastOrdinal = -1;
        let addedBefore = false;
        let reordered = false;
        const keys: RowKey[] = [];
        for (const [i, row] of rows.entries()) {
            const key = keyed.keyOf(row, `Row ${i.toString()} of the list`);
            keys.push(key);
            const first = listed.get(key);
            if (first !== undefined) {
                throw new TypeError(`Rows ${first.toString()} and ${i.toString()} of the list both have the Row Key ${quoted(key)}; `
                    + 'two rows under one key would be painted as one (ADR-0140). Nothing of the list was taken (ADR-0141).');
            }
            listed.set(key, i);
            const held = keyed.get(key);
            if (held === undefined) {
                added.push([key, row]);
                addedBefore = true;
                continue;
            }
            // A row held that stands before one it followed, or after a row added.
            reordered ||= addedBefore || held.ordinal < lastOrdinal;
            lastOrdinal = held.ordinal;
            if (held.row !== row) changed.push([key, row]);
        }
        // Every held key the list names is kept or changed; when fewer are named than are held, the rest are
        // removed.
        const removed = listed.size - added.length < keyed.count ? [...keyed.keys()].filter(key => !listed.has(key)) : [];
        const newRows = [...changed, ...added].map(([, row]) => row);
        this.#checkValues(newRows);
        return { added, changed, removed, order: reordered ? keys : undefined };
    }

    /** The new rows' values, held to the Query in force as a requery would hold them: a value whose type
     * contradicts its column's declaration is refused now, by name, rather than when the change reaches the
     * grid (ADR-0023). */
    #checkValues(rows: readonly Row[]): void {
        if (this.#columns === undefined || rows.length === 0) return;
        queryPositions(rows, this.#columns, this.#state.filter, this.#state.sorts);
        // Under the Change Highlight each new row's text is compared at publication: a format that throws on
        // one refuses it now, before anything is taken in, rather than leaving a change held and unpublished.
        if (this.#live?.times.wanted === true) {
            for (const row of rows) for (const column of this.#columns) if (column.queryable !== false) textOf(column, row);
        }
    }

    /** Refuses a plan whose rows would be no tree, before anything is taken in (ADR-0861): a removed parent leaves with its
     * children or not at all. Rows whose places do not move are not read again, so a tick of figures costs what it did. */
    #checkTree(keyed: KeyedRows<Row>, { added, changed, removed }: ChangePlan<Row>): void {
        const arranger = this.#arranging?.tree?.arranger;
        if (arranger === undefined) return;
        const moved = changed.some(([key, row]) => arranger.parentOf(row) !== arranger.parentOf(defined(keyed.get(key), `the row held under ${quoted(key)}`).row));
        if (added.length === 0 && removed.length === 0 && !moved) return;
        const gone = new Set(removed);
        const now = new Map(changed);
        const rows = keyed.snapshot().rows.flatMap(row => {
            const key = keyed.keyOf(row, 'A row held');
            if (gone.has(key)) return [];
            const newer = now.get(key);
            return [newer === undefined ? row : newer];
        });
        arranger.check([...rows, ...added.map(([, row]) => row)]);
    }

    /** Takes a checked plan in: the rows move to the newest version, and each key it touches remembers the
     * version the Window was computed from. */
    #fold(live: Live<Row>, plan: ChangePlan<Row>, byUser = false): void {
        this.#checkTree(live.keyed, plan);
        const { keyed, pending } = live;
        const remember = (key: RowKey): Pending<Row> => {
            let gathered = pending.get(key);
            if (gathered === undefined) {
                gathered = { before: keyed.get(key), userEdit: undefined };
                pending.set(key, gathered);
            }
            return gathered;
        };
        for (const key of plan.removed) {
            remember(key);
            keyed.remove(key);
        }
        for (const [key, row] of plan.changed) {
            const gathered = remember(key);
            if (byUser) gathered.userEdit = { before: defined(keyed.get(key), `the row held under ${quoted(key)}`).row };
            keyed.change(key, row);
        }
        for (const [key, row] of plan.added) {
            const gathered = remember(key);
            // The user's own row comes in unmarked, as an edit of theirs does (ADR-0067).
            if (byUser) gathered.userEdit = { before: row };
            keyed.add(key, row);
        }
        if (plan.order !== undefined) {
            // The list's order is the source's now (D7). The rows take new ordinals, so the next publication
            // cannot place them among the Window by the old ones: it requeries whole.
            keyed.reorder(plan.order);
            live.reordered = true;
        }
    }

    /** Whether the changes waiting should be published now. */
    #shouldPublish(): boolean {
        const live = this.#live;
        if (live === undefined || (live.pending.size === 0 && !live.reordered)) return false;
        return live.gatherer.shouldAskNow();
    }

    /** Puts out what is gathered, and tells who listens; the Unsaved Changes' listeners after the grid's, and where the grid
     * has nothing new to paint as well: a row changed out of sight is unsaved all the same. */
    #publishNow(): void {
        if (this.#publishPending()) this.#notify();
        this.#unsaved?.tell();
    }

    /** The same for a change of the user's own. Where every row a step put back is hidden, the grid is told all the same. */
    #publishOwn(restored?: GridRestored<Row>): void {
        if (restored !== undefined) this.#restored = this.#whereFrom(restored);
        const shown = this.#publishPending();
        if (this.#saysRestored() || shown) this.#notify();
        this.#unsaved?.tell();
    }

    /** The gathering timer fired. */
    #gatherDue(): void {
        this.#live?.gatherer.fired();
        if (this.#shouldPublish()) this.#publishNow();
    }

    /**
     * The Window brought up to the newest version from the changes gathered, by the incremental requery; the
     * version moved when the sequence did (LV-7). True when the grid has something new to paint. Every
     * publication disarms the wait for the interval's end, which has nothing left to wait for.
     */
    #publishPending(): boolean {
        const live = this.#live;
        if (live === undefined || (live.pending.size === 0 && !live.reordered)) return false;
        const { keyed, pending, reordered } = live;
        const changes: RowChange<Row>[] = [];
        const gathered: Pending<Row>[] = [];
        for (const [key, each] of pending) {
            const old = each.before;
            const now = keyed.get(key);
            // Changed and changed back, or added and removed again, within one gathering: nothing to show.
            const unchanged = old === undefined ? now === undefined
                : now !== undefined && now.row === old.row && now.ordinal === old.ordinal;
            if (unchanged) continue;
            changes.push({ key, old, new: now });
            gathered.push(each);
        }
        // Requeried before anything gathered is let go: a requery that throws leaves the changes waiting.
        const { filter, sorts } = this.#state;
        const window = this.#result;
        const outcome = changes.length === 0 && !reordered ? undefined
            : liveRequery(window, live.ordinals, changes, { columns: this.#queryColumns(), filter, sorts }, keyed.count, () => keyed.snapshot(), reordered);
        const arranged = outcome === undefined ? undefined : this.#arranged(outcome.result, this.#queryColumns(), sorts);
        if (outcome !== undefined) this.#recordChanges(live.times, changes, gathered, outcome);
        this.#dropPending(live);
        if (outcome === undefined) return false;
        live.ordinals = frozenList(outcome.ordinals);
        // A row a tree shows over one that matched is not in the result, so what changed is only known once it is arranged.
        const tree = this.#arranging?.tree;
        let shown = tree !== undefined || outcome.result !== window || outcome.moved;
        if (shown) {
            const painted = this.#show(outcome.result, this.#state.rowSequenceVersion + (outcome.moved ? 1 : 0), { arranged });
            if (tree !== undefined) shown = painted;
        }
        // A removed row's mark goes when its removal is shown, here, once the Window is the new one. A key
        // removed and added again within one gathering is a changed row, and keeps its mark.
        this.#marks.published(changes.flatMap(change => change.new === undefined ? [change.key] : []));
        return shown;
    }

    /** The Change Highlight of one publication (ADR-0141, ADR-0067, LV-9): a row that stood in the result and
     * still does is compared cell by cell; one that was not in it and now is has come in, and every cell is
     * marked; a key removed is forgotten. The Consumer's own edit is compared only up to the version before
     * it, and a row it brings in is not marked. */
    #recordChanges(times: CellChangeTimes<Row>, changes: readonly RowChange<Row>[], gathered: readonly Pending<Row>[], outcome: LiveRequeryOutcome<Row>): void {
        if (!times.wanted) return;
        const pairs: ChangedPair<Row>[] = [];
        const appeared: RowKey[] = [];
        const removed: RowKey[] = [];
        changes.forEach((change, j) => {
            if (change.new === undefined) {
                removed.push(change.key);
                return;
            }
            if (itemAt(outcome.newIndex, j) < 0) return;
            const { userEdit } = itemAt(gathered, j);
            if (itemAt(outcome.oldIndex, j) >= 0 && change.old !== undefined) {
                pairs.push({ key: change.key, old: change.old.row, new: userEdit === undefined ? change.new.row : userEdit.before });
            } else if (userEdit === undefined) {
                appeared.push(change.key);
            }
        });
        times.record(this.#queryColumns(), pairs, appeared, removed);
    }

    /** The version of the row under `key` that the grid shows: until a gathered change is published, the one
     * before it. */
    #shownUnder(key: RowKey): Row | undefined {
        const live = this.#live;
        if (live === undefined) return undefined;
        const gathered = live.pending.get(key);
        return gathered === undefined ? live.keyed.get(key)?.row : gathered.before?.row;
    }

    /** The keys whose removal was gathered and not yet shown. */
    #removedUnshown(live: Live<Row>): RowKey[] {
        return [...live.pending].flatMap(([key, each]) => each.before !== undefined && live.keyed.get(key) === undefined ? [key] : []);
    }

    /** Lets go of what was gathered, which reached the grid, and the wait for it. */
    #dropPending(live: Live<Row>): void {
        if (live.pending.size === 0 && !live.reordered) return;
        live.gatherer.disarm();
        live.pending.clear();
        live.reordered = false;
        live.gatherer.shown();
    }

    /** The columns the Query in force reads. Before the grid binds none have come, and no Sort or Filter can
     * be in force either, since both name columns: the rows stand in the source's order, which no column
     * is needed to read. */
    #queryColumns(): readonly QueryColumn<Row>[] {
        return this.#columns === undefined ? noColumns : this.#columns;
    }

    /** The Consumer's own edit under a Row Key: not gathered, so it reaches the grid at once with whatever
     * was gathered. */
    #replaceKeyedRow(live: Live<Row>, row: Row, replacement: Row): void {
        const { keyed } = live;
        const key = keyed.keyOf(row, 'The row');
        const held = keyed.get(key);
        if (this.#arranging?.tree?.arranger.madeOf(row) !== undefined) {
            throw new TypeError(`The row under the Row Key ${quoted(key)} is what the tree's parentRow made, with figures from the rows under it. An edit built on `
                + 'it would write them into the data as the row\'s own: build it on the row held, tree.nodeOf(row).row (ADR-0861).');
        }
        if (held === undefined) {
            throw new TypeError(`The row is not in this source: it holds no row under the Row Key ${quoted(key)}. An Edit Intent `
                + 'carries the object the grid painted (ADR-0007, ADR-0141).');
        }
        if (held.row !== row) {
            throw new TypeError(`The row under the Row Key ${quoted(key)} changed since this version of it was taken: a live change `
                + 'replaced it. A replacement built from it would quietly undo that change, so it is refused (ADR-0141, ADR-0142); '
                + 'build the edit on the row as the source holds it now.');
        }
        const replacementKey = keyed.keyOf(replacement, 'The replacement');
        if (replacementKey !== key) {
            throw new TypeError(`The replacement has the Row Key ${quoted(replacementKey)}, and the row it replaces ${quoted(key)}. `
                + 'A Row Key stays the same when a row\'s data changes (ADR-0140); a row under another key is a row removed and a '
                + 'row added, a Change Batch.');
        }
        this.#requireColumns();
        this.#checkValues([replacement]);
        this.#takeOwn(live, { added: [], changed: [[key, replacement]], removed: [], order: undefined });
    }

    #sameKeys(a: readonly Row[], b: readonly Row[]): boolean {
        const rowKey = this.#rowKey;
        if (rowKey === undefined) return sameRows(a, b);
        return a.length === b.length && a.every((row, at) => {
            const other = itemAt(b, at);
            return row === other || rowKey(row) === rowKey(other);
        });
    }

    /** Replaces the state with a frozen one showing `result` under `version`, and the Query given, or the one in force.
     * Under a grouping the version is counted here, from `before`, by what the grid is shown: a change that stays
     * inside a closed group moves no row the user can see. True when the grid has something new to paint. */
    #show(result: readonly Row[], version: number, { query = this.#state, before = this.#state, arranged, stoodFor }: ShowOptions<Row> = {}): boolean {
        const { window: was } = this.#state;
        const trailed = was.length - this.#result.length;
        this.#result = frozenList(result);
        if (this.#arranging !== undefined) {
            const window = defined(arranged, 'the groups of the result shown');
            const same = sameRows(window, before.window);
            const { signs } = this.#arranging;
            const painted = !same || !sameNumbers(signs.get(window), signs.get(before.window));
            if (!painted && query.filter === before.filter && query.sorts === before.sorts) {
                // Nothing the grid reads changed, so the snapshot is the one it had.
                this.#state = before;
                return false;
            }
            const moved = !same && this.#windowMoved(this.#arranging, before.window, window, stoodFor);
            const shown = painted ? window : before.window;
            const heights = this.#heightsOf(shown, before.rowHeights);
            this.#state = Object.freeze({
                window: shown,
                ...this.#spansOf(shown),
                ...heights,
                ...this.#panelsOf(shown, before.rowPanelHeights),
                windowStart: 0,
                totalCount: window.length,
                loading: false,
                rowSequenceVersion: before.rowSequenceVersion + (moved ? 1 : 0),
                sorts: query.sorts,
                filter: query.filter,
                ...this.#restoredNow(),
            });
            return painted;
        }
        const window = this.#withTrailing(this.#result);
        // Under a Row Key the trailing rows are named by their keys, and the sequence moves when those move; without
        // one, a trailing row asked for again is the row at its place changed, and only their count moves it.
        const trailingMoved = window.length - this.#result.length !== trailed
            || (this.#rowKey !== undefined && !this.#sameKeys(was.slice(was.length - trailed), window.slice(this.#result.length)));
        const heights = this.#heightsOf(window, this.#state.rowHeights);
        this.#state = Object.freeze({
            window,
            ...heights,
            ...this.#panelsOf(window, this.#state.rowPanelHeights),
            windowStart: 0,
            totalCount: window.length,
            loading: false,
            rowSequenceVersion: trailingMoved && version === this.#state.rowSequenceVersion ? version + 1 : version,
            sorts: query.sorts,
            filter: query.filter,
            ...this.#restoredNow(),
        });
        return true;
    }

    // What the last step put back, which every state says until the next (ADR-0790).
    #restoredNow(): Pick<GridSourceState<Row>, 'restored'> {
        return this.#restored === undefined ? {} : { restored: this.#restored };
    }

    /** Whether two Windows of a grouped source differ in more than their rows' versions. A row the grouping made is the
     * same row while it stands for the same group; a row of the data by its Row Key, or without one by its identity,
     * an edit's replacement standing for the row it replaced; and a trailing row as `#show` says. */
    #windowMoved({ madeFor }: Arranging<Row>, before: readonly Row[], now: readonly Row[], stoodFor: ReadonlyMap<Row, Row> | undefined): boolean {
        const wasMade = defined(madeFor.get(before), 'the groups of the Window before');
        const isMade = defined(madeFor.get(now), 'the groups of the Window made');
        if (before.length !== now.length || wasMade.length !== isMade.length) return true;
        return now.some((row, at) => {
            const was = itemAt(before, at);
            if (row === was) return false;
            if (at < isMade.length && (isMade[at] !== undefined || wasMade[at] !== undefined)) return isMade[at] !== wasMade[at];
            if (this.#rowKey !== undefined) return this.#rowKey(row) !== this.#rowKey(was);
            return at < isMade.length && stoodFor?.get(row) !== was;
        });
    }

    #arrangingOf(grouping: GridRowGrouping<Row> | undefined, tree: GridRowTree<Row> | undefined): Arranging<Row> | undefined {
        if (tree === undefined) return grouping === undefined ? undefined : this.#grouping(grouping);
        if (grouping !== undefined) throw new TypeError('A source groups its rows or shows them as a tree, not both: grouping gathers them by a value, a tree by their parents (ADR-0861).');
        if (this.#rowKey === undefined) throw new TypeError('A tree needs a Row Key: a row names the row it stands under by it, GridSource.from(rows, { rowKey, tree }) (ADR-0861).');
        return this.#treeing(tree, this.#rowKey);
    }

    // The result as it was last shown, arranged again: nothing gathered is put out by opening a row.
    // A Consumer's function that throws leaves what was open as it was.
    #rearrange({ held }: { readonly held: () => () => void }, making: () => void): void {
        const undo = held();
        let shown: boolean;
        try {
            making();
            const { sorts, rowSequenceVersion } = this.#state;
            shown = this.#show(this.#result, rowSequenceVersion, { arranged: this.#windowOver(this.#result, undefined, this.#queryColumns(), sorts) });
        } catch (error) {
            undo();
            throw error;
        }
        if (shown) this.#notify();
    }

    #treeing(options: GridRowTree<Row>, rowKey: RowKeyOf<Row>): Arranging<Row> {
        const arranger = new RowTreeArranger(options, rowKey);
        const change = (making: () => void): void => { this.#rearrange({ held: () => arranger.held() }, making); };
        const handed: RowTree<Row> = Object.freeze({
            isOpen: (row: Row) => arranger.isOpen(row),
            depthOf: (row: Row) => arranger.depthOf(row),
            nodeOf: (row: Row) => arranger.nodeOf(row),
            setOpen: (row: Row, open: boolean) => { change(() => { arranger.setOpen(row, open); }); },
            openLevels: (count: number) => { change(() => { arranger.openLevels(count); }); },
            openTo: (key: RowKey) => { change(() => { arranger.openTo(key); }); },
        });
        return {
            arrange: (result, base, columns, sorts) => {
                const arranged = arranger.arrange(result, base, columns, sorts);
                // Every row is one of the data, named by its Row Key, what `parentRow` made among them.
                return { ...arranged, madeFor: arranged.rows.map(() => undefined) };
            },
            groups: undefined, tree: { arranger, handed }, madeFor: new WeakMap(), spans: new WeakMap(), signs: new WeakMap(),
        };
    }

    #grouping(grouping: GridRowGrouping<Row>): Arranging<Row> {
        const arranger = new RowGroupArranger(grouping);
        const change = (making: () => void): void => { this.#rearrange({ held: () => arranger.held() }, making); };
        const groups: RowGroups<Row> = Object.freeze({
            get by() { return arranger.by; },
            setBy: (by: readonly QueryColumn<Row>[]) => { change(() => { arranger.setBy(by); }); },
            groupOf: (row: Row) => arranger.groupOf(row),
            isOpen: (row: Row) => arranger.isOpen(row),
            depthOf: (row: Row) => (typeof row === 'object' && row !== null && this.#trailed.has(row) ? 0 : arranger.depthOf(row)),
            setOpen: (row: Row, open: boolean) => { change(() => { arranger.setOpen(row, open); }); },
            openLevels: (count: number) => { change(() => { arranger.openLevels(count); }); },
            get toggled() { return arranger.toggled; },
            setToggled: (paths: Iterable<readonly unknown[]>) => { change(() => { arranger.setToggled(paths); }); },
        });
        return {
            arrange: (result, _, columns, sorts) => ({ ...arranger.arrange(result, columns, sorts), left: result }),
            groups, tree: undefined, madeFor: new WeakMap(), spans: new WeakMap(), signs: new WeakMap(),
        };
    }

    /** Under a grouping, the Window over a result about to be shown, made before anything of the change is taken in: the
     * Consumer's functions run here, and one that throws, or a Sort their rows refuse, leaves the source as it was. */
    #arranged(result: readonly Row[], columns: readonly QueryColumn<Row>[], sorts: readonly SortSpec[]): readonly Row[] | undefined {
        return this.#arranging === undefined ? undefined : this.#windowOver(result, this.#baseRows(), columns, sorts);
    }

    /** The Window over `result`: arranged where the source groups or shows a tree, then the trailing rows. */
    #windowOver(result: readonly Row[], base: readonly Row[] | undefined, columns: readonly QueryColumn<Row>[], sorts: readonly SortSpec[]): readonly Row[] {
        if (this.#arranging === undefined) return this.#withTrailing(result);
        const { rows, madeFor, spans, left, signs } = this.#arranging.arrange(result, base, columns, sorts);
        const trailing = this.#trailingOf(left);
        const window = frozenList([...rows, ...trailing]);
        refuseRepeatedRows(window, 0, this.#rowKey);
        for (const row of trailing) if (typeof row === 'object' && row !== null) this.#trailed.add(row);
        this.#arranging.madeFor.set(window, madeFor);
        this.#arranging.spans.set(window, spans);
        this.#arranging.signs.set(window, signs);
        return window;
    }

    // How far the open groups of a Window reach, where the grid is to hold their rows (ADR-0711).
    #spansOf(window: readonly Row[]): Pick<GridSourceState<Row>, 'groupSpans'> {
        const spans = this.#arranging?.spans.get(window);
        return spans === undefined ? {} : { groupSpans: spans };
    }

    // The heights of a Window's rows (ADR-0870), the ones held before where none of them changed.
    #heightsOf(window: readonly Row[], before: RowHeights | undefined): Pick<GridSourceState<Row>, 'rowHeights'> {
        const own = this.#rowHeightOf;
        const fitted = this.#rowFit;
        if (own === undefined && fitted === undefined) return {};
        const heights = RowHeights.ofRows(window.length, at => {
            const row = itemAt(window, at);
            return own?.(row) ?? (fitted === undefined ? undefined : fittedHeight(fitted, row));
        });
        return { rowHeights: before?.equals(heights) === true ? before : heights };
    }

    // The heights of the panels open under a Window's rows (ADR-0876), the ones held before where none of them changed.
    #panelsOf(window: readonly Row[], before: RowHeights | undefined): Pick<GridSourceState<Row>, 'rowPanelHeights'> {
        const heights = this.#panels?.heightsOver(window);
        return heights === undefined ? {} : { rowPanelHeights: before?.equals(heights) === true ? before : heights };
    }

    #panelKeeper(rowPanels: GridRowPanels<Row>): RowPanelKeeper<Row> {
        const { rowKey } = this;
        if (rowKey === undefined) {
            throw new TypeError('A source with rowPanels has a rowKey: what is open is kept by it, and without one a row\'s next version is another row, whose panel is closed (ADR-0876, ADR-0140).');
        }
        return new RowPanelKeeper(rowPanels, {
            rowKey,
            holds: key => this.#requireLive('rowPanels').keyed.holds(key),
            rows: () => this.#baseRows(),
            // Nothing gathered is put out by opening a panel, and no row moves (ADR-0141, ADR-0011).
            show: () => {
                const { rowPanelHeights: before, ...state } = this.#state;
                const panels = this.#panelsOf(state.window, before);
                if (panels.rowPanelHeights === before) return false;
                this.#state = Object.freeze({ ...state, ...panels });
                return true;
            },
            notify: () => { this.#notify(); },
        });
    }

    // The Window over `result`: the result, then the rows `trailingRows` puts after it, each checked to be a row of its
    // own (ADR-0600, section 7).
    #withTrailing(result: readonly Row[]): readonly Row[] {
        const after = this.#trailingOf(result);
        if (after.length === 0) return result;
        const window = frozenList([...result, ...after]);
        refuseRepeatedRows(window, 0, this.#rowKey);
        return window;
    }

    #trailingOf(result: readonly Row[]): readonly Row[] {
        if (this.#trailingRows === undefined) return noRows;
        const after = this.#trailingRows(result);
        const answered: unknown = after;
        if (!Array.isArray(answered)) {
            throw new TypeError('trailingRows answered something other than a list of rows. It answers the rows to put after the result, '
                + 'or an empty list for none (ADR-0600).');
        }
        return after;
    }

    #notify(): void {
        // A copy, so a listener that subscribes another meanwhile is heard from the next change on.
        for (const listener of Array.from(this.#listeners)) listener();
    }
}

/** Whose a change is, refused where it names nobody: only an untyped caller can. */
function checkedBy({ by }: GridChangeOptions): GridChangeBy | undefined {
    const given: unknown = by;
    if (by !== undefined && given !== 'user' && given !== 'undo' && given !== 'redo') {
        throw new TypeError(`A change is by 'user', 'undo' or 'redo', or left out for live data, not ${String(given)} (ADR-0790).`);
    }
    return by;
}

// What the fit answers for a row, asked once: a row changed is another object (ADR-0003).
function fittedHeight<Row>({ fit, heights }: { readonly fit: GridRowFit<Row>; readonly heights: WeakMap<object, number | undefined> }, row: Row): number | undefined {
    if (typeof row !== 'object' || row === null) return fit.heightOf(row);
    const known = heights.get(row);
    if (known !== undefined || heights.has(row)) return known;
    const height = fit.heightOf(row);
    heights.set(row, height);
    return height;
}

/** What `#show` is told beside the result. */
interface ShowOptions<Row> {
    /** The Query the result is of; the one in force unless given. */
    readonly query?: Pick<GridSourceState<Row>, 'filter' | 'sorts'>;
    /** The state the grid has, where changes were published within this same commit; the one held unless given. */
    readonly before?: GridSourceState<Row>;
    /** Under a grouping, the Window over the result, made by `#arranged`. */
    readonly arranged?: readonly Row[] | undefined;
    /** Without a Row Key, the row each replacement of an edit stands for. */
    readonly stoodFor?: ReadonlyMap<Row, Row>;
}

/** No rows after the result. */
const noRows: readonly never[] = Object.freeze([]);

/** No columns: the Query of a source the grid has not bound yet. */
const noColumns: readonly never[] = Object.freeze([]);

/** A column's texts by name, `text` of each row's value: its displayed text (`textFor`), as Find reads it
 * (ADR-0055), or its entry (`entryFor`), as Replace All reads and rewrites it where the Consumer gives none
 * (ADR-0332, ADR-0006 note of 2026-10-26). `undefined` for a column this source was not told about or one with
 * no value of its own, which is skipped. */
function textsOf<Row>(
    columns: readonly QueryColumn<Row>[],
    name: string,
    text: (column: QueryColumn<Row>, value: unknown) => string,
): ((row: Row) => string) | undefined {
    const column = columns.find(each => each.name === name);
    return column === undefined || column.queryable === false ? undefined : (row: Row) => text(column, column.value(row));
}

function isEmpty<Row>(plan: ChangePlan<Row>): boolean {
    return plan.added.length === 0 && plan.changed.length === 0 && plan.removed.length === 0 && plan.order === undefined;
}

/** The range, refused when it names no rows: a start before the first, or fewer than one row (ADR-0001). */
function checked(range: RowRange): RowRange {
    return rowRange(range.start, range.count);
}

function sameRows<Row>(a: readonly Row[], b: readonly Row[]): boolean {
    return a.length === b.length && a.every((row, at) => row === b[at]);
}

function sameNumbers(a: readonly number[] | undefined, b: readonly number[] | undefined): boolean {
    return a === b || (a !== undefined && b !== undefined && a.length === b.length && a.every((each, at) => each === b[at]));
}

/** Two column lists are the same columns when each says the same: a grid that keeps its column objects
 * pushes the same ones, and one that rebuilds them from the same declaration pushes equal ones. */
function columnsEqual<Row>(a: readonly QueryColumn<Row>[], b: readonly QueryColumn<Row>[]): boolean {
    return a.length === b.length && a.every((column, at) => {
        const other = b[at];
        return other !== undefined && (column === other || (column.name === other.name && column.type === other.type
            && column.value === other.value && column.queryable === other.queryable && column.dateType === other.dateType
            && column.format === other.format));
    });
}

/** The keys held, in the source's order. */
function orderedKeys<Row>(keyed: KeyedRows<Row>): readonly RowKey[] {
    return keyed.snapshot().rows.map(row => keyed.keyOf(row, 'The row'));
}

/** Each key with the one before it that `passed` does not pass over, `undefined` where there is none. */
function keyBefore(keys: readonly RowKey[], passed: (key: RowKey) => boolean): ReadonlyMap<RowKey, RowKey | undefined> {
    const before = new Map<RowKey, RowKey | undefined>();
    let last: RowKey | undefined;
    for (const key of keys) {
        before.set(key, last);
        if (!passed(key)) last = key;
    }
    return before;
}
