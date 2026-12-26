// What the user has changed in a `GridSource.from` source and the server has not been told yet (ADR-0858 section 5): per Row
// Key, the version the server is known to hold beside the user's own, so the changes can be handed over together, marked in
// the grid, and put back. The source tells it of every write of the user's, and asks it first what a live change means for a
// row the user has changed.

import type { GridColumn } from '../dom/grid-column';
import type { CellState } from '../paint/cell-classes';
import type { GridChangeBatch } from './change-batch';
import { sameValue } from './filters';
import { quoted, type RowKey } from './row-key';

/** A row the user has changed since it was last saved. */
export interface UnsavedRow<Row> {
    /** The row as the server is known to hold it: as it was loaded, saved, or last changed by live data. */
    readonly before: Row;
    /** The row as the user has it. */
    readonly after: Row;
    /** Whether live data has changed the row since the user first did, so `before` is not what the user started from. */
    readonly overtaken: boolean;
}

/** What the user has changed and not saved: one object until any of it moves. */
export interface UnsavedRows<Row> {
    /** The rows the user added, as they stand. */
    readonly added: readonly Row[];
    /** The rows the user changed. */
    readonly changed: readonly UnsavedRow<Row>[];
    /** The rows the user deleted, as the server is known to hold them. */
    readonly deleted: readonly Row[];
    /** The rows the user had changed that live data has since taken out, as the user had them: there is nothing left to save
     * them to. They are told until the next `saved` or `discard`. */
    readonly lost: readonly Row[];
    /** How many rows were added, changed and deleted. */
    readonly count: number;
}

/** Makes one row of the user's version and the server's newest: `mine` was made from `base`, and `theirs` has come since. It
 * is asked only where both differ from `base` and from each other. Answer `theirs` itself where nothing of the user's is left. */
export type RebaseRow<Row> = (mine: Row, base: Row, theirs: Row) => Row;

/** A row's two versions: `base` undefined for a row the server has not been told of, `mine` undefined for one deleted. */
interface Entry<Row> {
    readonly base: Row | undefined;
    readonly mine: Row | undefined;
    /** For a deleted row, the key of the row that stood before it. */
    readonly after: RowKey | undefined;
    readonly overtaken: boolean;
    /** For a deleted row, the server's version when the user deleted it. */
    readonly start?: Row | undefined;
}

/** What the source does for it. */
export interface UnsavedHost<Row> {
    keyOf(row: Row): RowKey;
    /** The row held that a painted one stands for: a tree's parent is shown with other figures (ADR-0861). */
    ownOf(row: Row): Row;
    /** Puts the rows back as one change, and calls `taken` once it is in and before anybody hears of it. */
    putBack(plan: PutBack<Row>, taken: () => void): void;
}

/** The rows as they were before the user's changes: those changed back, those taken out, and those put back in, each with the
 * key it stood after, the last deleted first. */
export interface PutBack<Row> {
    readonly changed: readonly Row[];
    readonly removed: readonly RowKey[];
    readonly restored: readonly { readonly row: Row; readonly after: RowKey | undefined }[];
}

/** A live change as the source takes it, and what to keep once it has been taken. */
export interface Rebased<Taken> {
    readonly taken: Taken;
    commit(): void;
}

/**
 * The Unsaved Changes of a source made with `trackUnsaved` (ADR-0858 section 5): every row the user has added, changed or
 * deleted since it was last saved, whichever gesture did it. Read `current` to save them together, hand it back to `saved`
 * once the server has them, and hand the grid `cellState` to mark them.
 */
export class UnsavedChanges<Row> {
    readonly #host: UnsavedHost<Row>;
    readonly #rebase: RebaseRow<Row>;
    readonly #entries = new Map<RowKey, Entry<Row>>();
    #lost: readonly Row[] = Object.freeze([]);
    // Each version of the user's and the server's beside it, by the object the grid paints, so a row painted before a live
    // change is published is judged against the version it was made from.
    readonly #bases = new WeakMap<object, { readonly base: Row | undefined }>();
    #cellState: (row: Row, column: GridColumn<Row>) => CellState;
    #current: UnsavedRows<Row> | undefined;
    #told: UnsavedRows<Row>;
    readonly #listeners = new Set<() => void>();

    /** Hears every change of `current` and of `cellState`; the answer stops hearing. It may be handed on as it is, as in
     * `useSyncExternalStore(unsaved.subscribe, () => unsaved.current)`. */
    readonly subscribe = (listener: () => void): (() => void) => {
        this.#listeners.add(listener);
        return () => { this.#listeners.delete(listener); };
    };

    /** @internal */
    constructor(host: UnsavedHost<Row>, rebase: RebaseRow<Row> = rebaseByProperty) {
        this.#host = host;
        this.#rebase = rebase;
        this.#cellState = this.#stateOver(this.#bases);
        this.#told = this.current;
    }

    /** What is unsaved now: the same object until it moves, so a store's reader can compare it. */
    get current(): UnsavedRows<Row> {
        if (this.#current !== undefined) return this.#current;
        const added: Row[] = [];
        const changed: UnsavedRow<Row>[] = [];
        const deleted: Row[] = [];
        for (const { base, mine, overtaken } of this.#entries.values()) {
            if (mine === undefined) {
                if (base !== undefined) deleted.push(base);
            } else if (base === undefined) {
                added.push(mine);
            } else if (!sameRow(base, mine)) {
                changed.push(Object.freeze({ before: base, after: mine, overtaken }));
            }
        }
        this.#current = Object.freeze({
            added: Object.freeze(added), changed: Object.freeze(changed), deleted: Object.freeze(deleted), lost: this.#lost,
            count: added.length + changed.length + deleted.length,
        });
        return this.#current;
    }

    /** Marks the cells that hold a value of the user's the server has not been told of as `'modified'`, for the grid's
     * `cellState`: every cell of a row the user added, and in a row they changed the cells whose value is another. It is
     * another function once a save has moved what the marks are made against, so the grid paints them again. */
    get cellState(): (row: Row, column: GridColumn<Row>) => CellState {
        return this.#cellState;
    }

    /** Says the server holds these: what `current` answered as the save began. What the user has changed since stays
     * unsaved, against the versions saved now. */
    saved(taken: UnsavedRows<Row>): void {
        const bases: (readonly [Row, Row | undefined])[] = [...taken.added.map(row => [row, undefined] as const), ...taken.changed.map(({ before, after }) => [after, before] as const)];
        for (const [row, before] of bases) {
            const key = this.#host.keyOf(row);
            const entry = this.#entries.get(key);
            // Live data that brought the saved row back has said so already.
            if (entry === undefined) continue;
            // Live data may have moved the row while the save was under way: what was saved then stands on top of it.
            const base = entry.base === before || entry.base === undefined ? row : before === undefined ? entry.base : this.#merged(row, before, entry.base);
            this.#keep(key, { ...entry, base });
        }
        for (const row of taken.deleted) {
            const key = this.#host.keyOf(row);
            const entry = this.#entries.get(key);
            if (entry === undefined) continue;
            // Added again under its key since: the server has none now.
            if (entry.mine === undefined) this.#entries.delete(key);
            else this.#keep(key, { ...entry, base: undefined });
        }
        this.#lost = Object.freeze(this.#lost.filter(row => !taken.lost.includes(row)));
        this.#repaint();
        this.#moved();
        this.tell();
    }

    /** Puts every row back as the server is known to hold it, as one change: the rows added go, those deleted come back where
     * they stood, and those changed are as they were. */
    discard(): void {
        const entries = [...this.#entries];
        const plan: PutBack<Row> = {
            changed: entries.flatMap(([, { base, mine }]) => base !== undefined && mine !== undefined ? [base] : []),
            removed: entries.flatMap(([key, { base, mine }]) => base === undefined && mine !== undefined ? [key] : []),
            restored: entries.flatMap(([, { base, mine, after }]) => base !== undefined && mine === undefined ? [{ row: base, after }] : []).toReversed(),
        };
        this.#host.putBack(plan, () => {
            this.#entries.clear();
            this.#lost = Object.freeze([]);
            this.#moved();
        });
        this.tell();
    }

    /** The user replaced a row. @internal */
    edited(key: RowKey, before: Row, after: Row): void {
        const entry = this.#entries.get(key);
        this.#hold(key, entry === undefined ? { base: before, mine: after, after: undefined, overtaken: false } : { ...entry, mine: after });
    }

    /** The user added a row. @internal */
    inserted(key: RowKey, row: Row): void {
        const entry = this.#entries.get(key);
        this.#hold(key, { base: entry?.base, mine: row, after: undefined, overtaken: entry?.overtaken === true });
    }

    /** Whether a row is here only because the user added it: no place to remember another row's by. @internal */
    isAdded(key: RowKey): boolean {
        const entry = this.#entries.get(key);
        return entry !== undefined && entry.base === undefined;
    }

    /** The user deleted a row, which stood after the one under `after`. @internal */
    deleted(key: RowKey, row: Row, after: RowKey | undefined): void {
        const entry = this.#entries.get(key);
        // Taken out first, so the deletions stand in the order they were made. A row the server was never told of is kept as
        // neither: a save under way may be telling it.
        this.#entries.delete(key);
        const base = entry === undefined ? row : entry.base;
        this.#entries.set(key, { base, mine: undefined, after, overtaken: entry?.overtaken === true, start: base });
        this.#moved();
    }

    /** A row deleted in a step, as undoing the step brings it back: the server's newest version, where live data has changed
     * the row since, with what was the user's own in it on top (ADR-0790 section 6). @internal */
    broughtBack(key: RowKey, row: Row): Row {
        const entry = this.#entries.get(key);
        if (entry?.base === undefined || entry.mine !== undefined || entry.start === undefined || entry.start === entry.base) return row;
        return sameRow(row, entry.start) ? entry.base : this.#merged(row, entry.start, entry.base);
    }

    /** What a Change Batch does to the rows here, where the user has changed some of those it names. @internal */
    rebasedBatch(batch: GridChangeBatch<Row>): Rebased<GridChangeBatch<Row>> {
        if (this.#entries.size === 0) return { taken: batch, commit: () => { /* nothing of the user's is touched */ } };
        const commits: (() => void)[] = [];
        const added: Row[] = [];
        const changed: Row[] = [];
        for (const row of listOf(batch.added)) {
            const entry = this.#entries.get(this.#host.keyOf(row));
            // A row the source shows under a key the server is adding is the user's own, saved and come back.
            if (entry === undefined || (entry.base !== undefined && entry.mine !== undefined)) added.push(row);
            else changed.push(...this.#rebased(row, entry, commits));
        }
        for (const row of listOf(batch.changed)) {
            const entry = this.#entries.get(this.#host.keyOf(row));
            changed.push(...entry === undefined ? [row] : this.#rebased(row, entry, commits));
        }
        const removedKeys = listOf(batch.removedKeys).filter(key => {
            const entry = this.#entries.get(key);
            if (entry === undefined) return true;
            commits.push(() => { this.#lose(key, entry); });
            return entry.mine !== undefined;
        });
        return { taken: { added, changed, removedKeys }, commit: () => { this.#commit(commits); } };
    }

    /** What a whole new list does: the server's rows, with the user's changes on top. `held` is the order here now. @internal */
    rebasedList(rows: readonly Row[], held: readonly RowKey[]): Rebased<readonly Row[]> {
        if (this.#entries.size === 0) return { taken: rows, commit: () => { /* nothing of the user's is touched */ } };
        const commits: (() => void)[] = [];
        const listed = new Set<RowKey>();
        const taken: Row[] = [];
        for (const row of rows) {
            const key = this.#host.keyOf(row);
            listed.add(key);
            const entry = this.#entries.get(key);
            if (entry === undefined) taken.push(row);
            else if (entry.base !== row) taken.push(...this.#rebased(row, entry, commits, true));
            else if (entry.mine !== undefined) taken.push(entry.mine);
        }
        const own = new Map<RowKey, Row>();
        for (const [key, entry] of this.#entries) {
            if (listed.has(key)) continue;
            // Not in the server's list because it was never told of it: it stays, where it stood.
            if (entry.base === undefined && entry.mine !== undefined) own.set(key, entry.mine);
            else commits.push(() => { this.#lose(key, entry); });
        }
        return { taken: own.size === 0 ? taken : this.#withOwn(taken, own, held), commit: () => { this.#commit(commits); } };
    }

    /** Tells the listeners, where anything moved since they were last told. @internal */
    tell(): void {
        const now = this.current;
        if (now === this.#told) return;
        this.#told = now;
        for (const listener of Array.from(this.#listeners)) listener();
    }

    // The server's newest version of a row the user has changed, as this source should hold it: none for a row the user has
    // deleted, whose deletion now is of the newest version, or where nothing the source holds moves.
    #rebased(theirs: Row, entry: Entry<Row>, commits: (() => void)[], whole = false): readonly Row[] {
        const key = this.#host.keyOf(theirs);
        const { base, mine } = entry;
        if (mine === undefined) {
            commits.push(() => { this.#entries.set(key, { ...entry, base: theirs, overtaken: true }); });
            return [];
        }
        // A row the server had not been told of has no version the two were made from: the user's stands, against the server's.
        const merged = base === undefined ? mine : this.#merged(mine, base, theirs);
        const row = sameRow(merged, theirs) ? theirs : merged;
        commits.push(() => {
            this.#keep(key, { base: theirs, mine: row, after: undefined, overtaken: entry.overtaken || (base !== undefined && !sameRow(base, theirs)) });
            if (row === mine) this.#repaint();
        });
        return row === mine && !whole ? [] : [row];
    }

    // One row of the two, asked of the Consumer's function only where both have moved from the version they share.
    #merged(mine: Row, base: Row, theirs: Row): Row {
        if (sameRow(mine, theirs)) return theirs;
        return sameRow(base, theirs) ? mine : this.#rebase(mine, base, theirs);
    }

    #commit(commits: readonly (() => void)[]): void {
        for (const commit of commits) commit();
        if (commits.length > 0) this.#moved();
    }

    // Live data took the row out: nothing is left to save the user's version to, and it is told rather than dropped.
    #lose(key: RowKey, entry: Entry<Row>): void {
        this.#entries.delete(key);
        if (entry.mine !== undefined) this.#lost = Object.freeze([...this.#lost, entry.mine]);
    }

    // The user's own rows back in a list of the server's, each after the nearest row it stood after that is still there.
    #withOwn(taken: readonly Row[], own: ReadonlyMap<RowKey, Row>, held: readonly RowKey[]): readonly Row[] {
        const present = new Set(taken.map(row => this.#host.keyOf(row)));
        const following = new Map<RowKey | undefined, Row[]>();
        let last: RowKey | undefined;
        for (const key of held) {
            const row = own.get(key);
            if (row !== undefined) following.set(last, [...listOf(following.get(last)), row]);
            else if (present.has(key)) last = key;
        }
        return [...listOf(following.get(undefined)), ...taken.flatMap(row => [row, ...listOf(following.get(this.#host.keyOf(row)))])];
    }

    // Keeps a row's two versions, or lets it go where the server holds the user's.
    #keep(key: RowKey, entry: Entry<Row>): void {
        this.#hold(key, entry);
        if (entry.base !== undefined && entry.mine !== undefined && sameRow(entry.base, entry.mine)) this.#entries.delete(key);
    }

    // Keeps a row's two versions, one the user has typed back to what it was as well: a save under way may be telling the
    // server of the version between.
    #hold(key: RowKey, entry: Entry<Row>): void {
        this.#entries.set(key, entry);
        const { base, mine } = entry;
        if (typeof mine === 'object' && mine !== null) this.#bases.set(mine, { base });
        this.#moved();
    }

    #moved(): void {
        this.#current = undefined;
    }

    // Another function over the same marks, since what a row painted already is judged against has moved.
    #repaint(): void {
        this.#cellState = this.#stateOver(this.#bases);
    }

    #stateOver(bases: WeakMap<object, { readonly base: Row | undefined }>): (row: Row, column: GridColumn<Row>) => CellState {
        return (painted, column) => {
            const row = this.#host.ownOf(painted);
            const held = typeof row === 'object' && row !== null ? bases.get(row) : undefined;
            if (held === undefined) return 'normal';
            if (held.base === undefined) return 'modified';
            return sameValue(column.value(held.base), column.value(row)) ? 'normal' : 'modified';
        };
    }
}

/** The user's changes on top of the server's newest version, property by property: one the user changed is theirs, and every
 * other is the server's. For rows that are plain objects; any other needs the Consumer's own `rebase`. */
export function rebaseByProperty<Row>(mine: Row, base: Row, theirs: Row): Row {
    if (!isPlain(mine) || !isPlain(base) || !isPlain(theirs)) {
        throw new TypeError('Live data changed a row the user has unsaved changes in, and the row is not a plain object, so the two cannot be put together '
            + 'property by property. Give trackUnsaved a rebase function that makes one row of them (ADR-0858).');
    }
    const row: Record<string, unknown> = { ...theirs };
    for (const name of new Set([...Object.keys(base), ...Object.keys(mine)])) {
        if (sameValue(mine[name], base[name])) continue;
        if (Object.hasOwn(mine, name)) row[name] = mine[name];
        else delete row[name];
    }
    return row as Row; // oxlint-disable-line typescript/no-unsafe-type-assertion -- each property is one of the two versions' own
}

/** Whether two versions of a row hold the same: one object, or plain objects whose properties hold the same values. */
function sameRow<Row>(a: Row, b: Row): boolean {
    if (a === b) return true;
    if (!isPlain(a) || !isPlain(b)) return false;
    const names = Object.keys(a);
    return names.length === Object.keys(b).length && names.every(name => Object.hasOwn(b, name) && sameValue(a[name], b[name]));
}

function isPlain(row: unknown): row is Readonly<Record<string, unknown>> {
    if (typeof row !== 'object' || row === null) return false;
    const prototype: unknown = Object.getPrototypeOf(row);
    return prototype === Object.prototype || prototype === null;
}

function listOf<T>(list: readonly T[] | undefined): readonly T[] {
    return list === undefined ? [] : list;
}

/** Puts deleted keys back where they stood: each after the key it followed, once that one is there, the last deleted first. */
export function orderPutBack(held: readonly RowKey[], restored: readonly { readonly key: RowKey; readonly after: RowKey | undefined }[]): readonly RowKey[] {
    const order = [...held];
    let waiting = restored;
    while (waiting.length > 0) {
        const left = waiting.filter(({ key, after }) => {
            const at = after === undefined ? 0 : order.indexOf(after) + 1;
            if (after !== undefined && at === 0) return true;
            order.splice(at, 0, key);
            return false;
        });
        // What they followed is gone for good: they come back at the end.
        if (left.length === waiting.length) return [...order, ...left.map(({ key }) => key).toReversed()];
        waiting = left;
    }
    return order;
}

/** Said where a source without a Row Key is asked to track. */
export function refuseUntrackable(): never {
    throw new TypeError(`trackUnsaved pairs a row's versions by the Row Key, and this source was given none: ${quoted('GridSource.from(rows, { rowKey, trackUnsaved })')} (ADR-0858).`);
}
