// A tree in `GridSource.from` (ADR-0861): the rows held, each naming its parent by Row Key, shown under one another with
// what is open held by the source. The grid still learns no parent and no children (ADR-0860): it is handed a Window,
// how deep each row stands and which rows are open.
//
// The input is the result a Query leaves, already filtered, and every row held in the source's order. A row the Filter
// left is shown under all its parents, whether the Filter left them or not, so its place is always read. Siblings are
// ordered by the Sort, read from the rows as they are shown, so a Sort by an amount `parentRow` rolled up puts the
// largest branch first; rows the Sort calls equal stand in the source's order.
//
// Nothing here recurses: a chain of parents as long as the data is a tree too.

import { AggregateAccumulator, aggregatePartsOf, type Aggregation, type AggregateResult } from '@ex-grid/data';
import { frozenList } from '../frozen-list';
import { defined, itemAt } from '../must';
import type { QueryColumn } from '../query/columns';
import { rowOrder } from '../query/query-engine';
import type { SortSpec } from '../query/sort';
import { foldValue } from '../summary/summary-accumulator';
import type { GroupSpans } from './grid-source';
import { checkedKey, quoted, type RowKey, type RowKeyOf } from './row-key';

/** One row of a tree and what stands under it (ADR-0861): what `parentRow` makes a parent's figures from. */
export interface GridTreeNode<Row> {
    /** The row as the source holds it, without what `parentRow` put in its place: what an edit is built on. */
    readonly row: Row;
    /** How many rows it stands under: 0 for an outermost one. */
    readonly depth: number;
    /** Whether the rows under it are shown. */
    readonly open: boolean;
    /** The row and every row under it at any depth that the Filter left, in the source's order from parent to child,
     * whether they are shown or not. A row shown only because one under it matched is not among them. */
    readonly rows: readonly Row[];
    /** Those of `rows` that have no children in the data: the rows an amount is entered on, where a parent only adds up. */
    readonly leaves: readonly Row[];
    /**
     * An Aggregation of a value by the family's one definition (ADR-0130), so a parent's figure and the status bar cannot
     * disagree; a sum of money is exact, which adding `number`s is not. Over `leaves` unless `over` is `'rows'`, which
     * counts what stands on the parents themselves too: a person who manages others has a salary of their own. The answer is a
     * number, nothing at all, or an error, and says which.
     */
    aggregate(aggregation: Aggregation, value: (row: Row) => unknown, over?: 'leaves' | 'rows'): AggregateResult;
}

/** How `GridSource.from` shows its rows as a tree (ADR-0861). It needs a `rowKey`, which parents are named by. */
export interface GridRowTree<Row> {
    /** The Row Key of the row this one stands under, `null` or `undefined` for an outermost row. A key no row held has, or
     * rows that stand under one another in a ring, are refused by name, whenever they arrive. It must only read. */
    readonly parentKey: (row: Row) => RowKey | null | undefined;
    /**
     * Makes the row shown for a row that has children in the data: its own columns, with figures from the rows under it.
     * A new object each time, under the same Row Key, asked again when the row, or one under it, or whether it is open,
     * changes. The row held is untouched, and is what an edit is built on (`tree.nodeOf(row).row`). Left out, a parent is
     * shown as it is. It must only read.
     */
    readonly parentRow?: (node: GridTreeNode<Row>) => Row;
    /** How many levels are open at first: every level unless given, 0 for none. */
    readonly openLevels?: number;
    /** What a Filter keeps beside the rows that match and the parents over them: nothing (`'parents'`), so every row shown
     * matches or stands over one that does, unless `'branches'`, which keeps every row under a match too. */
    readonly filterKeeps?: 'parents' | 'branches';
    /**
     * Whether a row none of whose children are in hand has any, so its toggle is drawn, closed, and you can bring them
     * when it is pressed: open it with `tree.setOpen` and add them through `apply`. Asked of every such row, whenever the
     * Window is made. Left out, a row without children in hand has none.
     */
    readonly hasChildren?: (row: Row) => boolean;
    /** Whether the grid holds an open parent's row under its header while the rows under it scroll by (ADR-0711): yes
     * unless given `false`. */
    readonly holdParentRows?: boolean;
}

/** The tree of a source made with one: which rows are open, and how deep each stands (ADR-0861). Reached through the
 * source's `tree`. What is open is held by Row Key, so it outlives a Sort, a Filter and live data. */
export interface RowTree<Row> {
    /** Whether a row's children are shown, and `undefined` for a row with none to show. One function for the source's
     * life, to hand to the grid's `rowOpen`. */
    readonly isOpen: (row: Row) => boolean | undefined;
    /** How deep a row stands, to hand to the grid's `rowDepth` (ADR-0860). One function for the source's life. */
    readonly depthOf: (row: Row) => number;
    /** The row as the tree has it: the version held, and what stands under it. `undefined` for a row it does not hold, a
     * trailing row among them. */
    readonly nodeOf: (row: Row) => GridTreeNode<Row> | undefined;
    /** Opens or closes a row; one already so changes nothing, and a row this source does not hold is refused by name. */
    readonly setOpen: (row: Row, open: boolean) => void;
    /** Opens this many levels and closes the rest: 0 closes every row. */
    readonly openLevels: (count: number) => void;
    /** Opens every row the one under this key stands under, so it is in the result unless the Filter leaves it out. A key
     * no row has is refused by name. */
    readonly openTo: (key: RowKey) => void;
}

/** The Window over a tree, and the rows its figures and `trailingRows` are made of. */
export interface ArrangedTree<Row> {
    readonly rows: readonly Row[];
    /** Beside each, how deep it stands and what its toggle shows, as one number: what the grid paints of it that its object
     * does not say. */
    readonly signs: readonly number[];
    /** The rows the Filter left, those it kept under a match among them: what `trailingRows` is handed. */
    readonly left: readonly Row[];
    readonly spans: GroupSpans<Row> | undefined;
}

// A row's place in the tree, made afresh by every arrangement.
interface Placed<Row> {
    readonly key: RowKey;
    readonly row: Row;
    readonly parent: RowKey | undefined;
    depth: number;
    readonly children: Placed<Row>[];
    /** Whether the Filter left it, and whether it or a row under it is left, so it is shown. */
    left: boolean;
    shown: boolean;
    open: boolean;
    /** Whether its toggle is drawn. */
    toggles: boolean;
    /** Whether it and every row under it are as the arrangement before had them. */
    same: boolean;
    node: GridTreeNode<Row> | undefined;
    /** What the Window holds for it, made when it is first asked for. */
    made: { readonly row: Row } | undefined;
}

/** What is kept of an arrangement: the next one compares with it, and what the grid asks is read from it. */
interface Held<Row> {
    readonly base: readonly Row[];
    readonly placed: ReadonlyMap<RowKey, Placed<Row>>;
}

/** The tree of one source: arranges a result into the Window the grid is shown. */
export class RowTreeArranger<Row> {
    readonly #keyOf: RowKeyOf<Row>;
    readonly #tree: GridRowTree<Row>;
    #openLevels: number;
    // The rows opened or closed one by one, which `openLevels` does not answer for.
    #set: ReadonlyMap<RowKey, boolean> = new Map();
    #held: Held<Row> = { base: [], placed: new Map() };
    // What `parentRow` made, and the row each stands for. Weak: the grid paints one until it paints the next.
    readonly #madeOf = new WeakMap<object, Row>();

    constructor(tree: GridRowTree<Row>, rowKey: RowKeyOf<Row>) {
        const { parentKey, parentRow, openLevels = Number.POSITIVE_INFINITY, filterKeeps = 'parents', hasChildren, holdParentRows = true }: {
            readonly parentKey: unknown; readonly parentRow?: unknown; readonly openLevels?: number; readonly filterKeeps?: unknown;
            readonly hasChildren?: unknown; readonly holdParentRows?: unknown;
        } = tree;
        if (typeof parentKey !== 'function') throw new TypeError('A tree\'s parentKey is a function of the row, answering the Row Key of the row it stands under (ADR-0861).');
        if (parentRow !== undefined && typeof parentRow !== 'function') throw new TypeError('A tree\'s parentRow is a function of a parent and what stands under it, answering the row to show (ADR-0861).');
        if (hasChildren !== undefined && typeof hasChildren !== 'function') throw new TypeError('A tree\'s hasChildren is a function of the row (ADR-0861).');
        if (filterKeeps !== 'parents' && filterKeeps !== 'branches') throw new TypeError(`A tree's filterKeeps is 'parents' or 'branches', not ${JSON.stringify(filterKeeps)} (ADR-0861).`);
        if (typeof holdParentRows !== 'boolean') throw new TypeError('A tree\'s holdParentRows is true or false (ADR-0711, ADR-0861).');
        this.#tree = tree;
        this.#keyOf = rowKey;
        this.#openLevels = checkedCount(openLevels);
    }

    /** Refuses rows that are no tree, before anything of a change is taken in: a parent that no row is, or a ring. */
    check(rows: readonly Row[]): void {
        this.#placedIn(rows);
    }

    /** The first of `rows` that stands under a row not among them, or `undefined` for none. */
    withoutParent(rows: readonly Row[]): Row | undefined {
        const keys = new Set(rows.map(row => this.#keyOf(row)));
        return rows.find(row => {
            const parent = this.parentOf(row);
            return parent !== undefined && !keys.has(parent);
        });
    }

    /** The Row Key of the row this one stands under, or `undefined` for an outermost row. */
    parentOf(row: Row): RowKey | undefined {
        const parent = this.#tree.parentKey(row);
        return parent === null || parent === undefined ? undefined : checkedKey(parent, 'The parent a row stands under');
    }

    openLevels(count: number): void {
        this.#openLevels = checkedCount(count);
        this.#set = new Map();
    }

    setOpen(row: Row, open: boolean): void {
        const placed = this.#placedOf(row);
        if (placed === undefined) throw new TypeError('The row is not one this source holds: a row is opened or closed as the source shows it (ADR-0861).');
        if (this.#isOpen(placed) !== open) this.#set = new Map([...this.#set, [placed.key, open]]);
    }

    openTo(key: RowKey): void {
        const { placed } = this.#held;
        let at = placed.get(key);
        if (at === undefined) throw new TypeError(`This source holds no row under the Row Key ${quoted(key)}, so nothing can be opened to it (ADR-0861).`);
        const set = new Map(this.#set);
        while (at.parent !== undefined) {
            at = defined(placed.get(at.parent), 'the parent of a row held');
            if (!this.#isOpen(at)) set.set(at.key, true);
        }
        this.#set = set;
    }

    isOpen(row: Row): boolean | undefined {
        const placed = this.#placedOf(row);
        return placed?.toggles === true ? placed.open : undefined;
    }

    depthOf(row: Row): number {
        const depth = this.#placedOf(row)?.depth;
        return depth === undefined ? 0 : depth;
    }

    nodeOf(row: Row): GridTreeNode<Row> | undefined {
        const placed = this.#placedOf(row);
        return placed === undefined ? undefined : this.#nodeOf(placed);
    }

    /** The row a row `parentRow` made stands for; `undefined` for any other. */
    madeOf(row: Row): Row | undefined {
        return isObject(row) ? this.#madeOf.get(row) : undefined;
    }

    /** What is open and what is kept, as it stands: the answer puts it back. */
    held(): () => void {
        const [levels, set, held] = [this.#openLevels, this.#set, this.#held];
        return () => { [this.#openLevels, this.#set, this.#held] = [levels, set, held]; };
    }

    /** The Window over `result`, the rows a Filter left of `base`, every row held in the source's order; the rows as last
     * arranged where none are given, since opening a row puts out nothing a live change has brought. */
    arrange(result: readonly Row[], base: readonly Row[] = this.#held.base, columns: readonly QueryColumn<Row>[] = [], sorts: readonly SortSpec[] = []): ArrangedTree<Row> {
        const { placed, roots, order, deepest } = this.#placedIn(base);
        for (const row of result) defined(placed.get(this.#keyOf(row)), 'a row of the result among the rows held').left = true;
        this.#keep(order);

        const rows: Row[] = [];
        const signs: number[] = [];
        const spans: { readonly position: number; through: number }[] = [];
        const siblings = siblingOrder(columns, sorts, (each: Placed<Row>) => this.#shownRow(each));
        // Rows still to show, the next at the end; a span is closed once what stands under it is shown.
        const waiting: (Placed<Row> | { through: number })[] = siblings(roots.filter(each => each.shown)).toReversed();
        for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) {
            if (!('key' in next)) {
                next.through = rows.length - 1;
                continue;
            }
            rows.push(this.#shownRow(next));
            signs.push(next.depth * 3 + (!next.toggles ? 0 : next.open ? 1 : 2));
            const under = next.open ? next.children.filter(each => each.shown) : [];
            if (under.length === 0) continue;
            const span = { position: rows.length - 1, through: 0 };
            spans.push(span);
            waiting.push(span, ...siblings(under).toReversed());
        }
        const left = this.#tree.filterKeeps === 'branches' && result.length < base.length ? order.filter(each => each.left).map(each => each.row) : result;
        // Taken in only once every row was made: a parentRow that throws leaves what was kept as it was.
        this.#held = { base, placed };
        return { rows, signs, left, spans: this.#tree.holdParentRows === false ? undefined : Object.freeze({ levels: deepest, spans: frozenList(spans) }) };
    }

    // Says of every row whether it is left, shown and open, and takes over the nodes and rows of the arrangement before
    // where nothing under a row changed, so the grid paints none of them again (ADR-0003).
    #keep(order: readonly Placed<Row>[]): void {
        const was = this.#held.placed;
        const branches = this.#tree.filterKeeps === 'branches';
        if (branches) for (const each of order) if (each.left) for (const child of each.children) child.left = true;
        for (let at = order.length - 1; at >= 0; at--) {
            const each = itemAt(order, at);
            const { children } = each;
            each.shown = each.left || children.some(child => child.shown);
            each.open = this.#isOpen(each);
            each.toggles = children.length === 0 ? this.#tree.hasChildren?.(each.row) === true : children.some(child => child.shown);
            const before = was.get(each.key);
            each.same = before !== undefined && before.row === each.row && before.left === each.left && before.depth === each.depth
                && before.children.length === children.length && children.every((child, i) => child.same && child.key === before.children[i]?.key);
            if (before === undefined || !each.same || before.open !== each.open) continue;
            each.node = before.node;
            each.made = before.made;
        }
    }

    #isOpen({ key, depth, children }: Placed<Row>): boolean {
        const set = this.#set.get(key);
        // A row whose children are still to be brought is open only once it was opened: what is not in hand is not shown.
        return set === undefined ? children.length > 0 && depth < this.#openLevels : set;
    }

    #placedOf(row: Row): Placed<Row> | undefined {
        return isObject(row) ? this.#held.placed.get(this.#keyOf(row)) : undefined;
    }

    #nodeOf(placed: Placed<Row>): GridTreeNode<Row> {
        placed.node ??= nodeOver(placed);
        return placed.node;
    }

    #shownRow(placed: Placed<Row>): Row {
        placed.made ??= { row: this.#rowFor(placed) };
        return placed.made.row;
    }

    #rowFor(placed: Placed<Row>): Row {
        const { parentRow } = this.#tree;
        if (parentRow === undefined || placed.children.length === 0) return placed.row;
        const row = parentRow(this.#nodeOf(placed));
        const which = `parentRow answered, for the row under the Row Key ${quoted(placed.key)},`;
        if (!isObject(row)) throw new TypeError(`${which} ${row === null ? 'null' : typeof row}. It answers a row, an object of its own (ADR-0861).`);
        if (row === placed.row) return row;
        const key = this.#keyOf(row);
        if (key !== placed.key) throw new TypeError(`${which} a row under another key, ${quoted(key)}. It is the same row with other figures, so it keeps its key (ADR-0140, ADR-0861).`);
        if (this.#madeOf.has(row)) {
            throw new TypeError(`${which} an object it had answered before. A row asked for again is a new object, since identity is what says a row changed (ADR-0003, ADR-0861).`);
        }
        this.#madeOf.set(row, placed.row);
        return row;
    }

    // Every row in its place, each before the rows under it, and how deep the deepest stands. A row under a key no row has,
    // or one that comes back to itself, is refused by name rather than shown somewhere made up.
    #placedIn(rows: readonly Row[]): { readonly placed: ReadonlyMap<RowKey, Placed<Row>>; readonly roots: readonly Placed<Row>[]; readonly order: readonly Placed<Row>[]; readonly deepest: number } {
        const placed = new Map<RowKey, Placed<Row>>();
        for (const row of rows) {
            const key = this.#keyOf(row);
            placed.set(key, {
                key, row, parent: this.parentOf(row), depth: 0, children: [], left: false, shown: false, open: false, toggles: false, same: false,
                node: undefined, made: undefined,
            });
        }
        const roots: Placed<Row>[] = [];
        for (const each of placed.values()) {
            if (each.parent === undefined) {
                roots.push(each);
                continue;
            }
            const parent = placed.get(each.parent);
            if (parent === undefined) {
                throw new TypeError(`The row under the Row Key ${quoted(each.key)} stands under ${quoted(each.parent)}, and no row has that key. `
                    + 'An outermost row answers null for its parentKey (ADR-0861).');
            }
            parent.children.push(each);
        }
        const order = fromParentToChild(roots);
        let deepest = 0;
        for (const { children, depth } of order) {
            if (children.length > 0 && depth + 1 > deepest) deepest = depth + 1;
            for (const child of children) child.depth = depth + 1;
        }
        if (order.length < placed.size) refuseRing(placed, new Set(order));
        return { placed, roots, order, deepest };
    }
}

// Names a row of a ring: from a row no outermost row stands over, its parents lead into one.
function refuseRing<Row>(placed: ReadonlyMap<RowKey, Placed<Row>>, reached: ReadonlySet<Placed<Row>>): never {
    const passed = new Set<Placed<Row>>();
    let at = defined([...placed.values()].find(each => !reached.has(each)), 'a row of a ring');
    while (!passed.has(at)) {
        passed.add(at);
        at = defined(at.parent === undefined ? undefined : placed.get(at.parent), 'the parent of a row in a ring');
    }
    throw new TypeError(`The row under the Row Key ${quoted(at.key)} stands under itself, through its parents, so it has no place in a tree (ADR-0861).`);
}

/** Every row, each before the rows under it, siblings in the source's order. */
function fromParentToChild<Row>(roots: readonly Placed<Row>[]): readonly Placed<Row>[] {
    const order: Placed<Row>[] = [];
    const waiting = roots.toReversed();
    for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) {
        order.push(next);
        for (let at = next.children.length - 1; at >= 0; at--) waiting.push(itemAt(next.children, at));
    }
    return order;
}

/** Orders siblings by the Sort, read from the rows as they are shown; those it calls equal keep the source's order. */
function siblingOrder<Row>(columns: readonly QueryColumn<Row>[], sorts: readonly SortSpec[], shown: (each: Placed<Row>) => Row): (siblings: readonly Placed<Row>[]) => readonly Placed<Row>[] {
    if (sorts.length === 0) return siblings => siblings;
    const order = rowOrder(columns, sorts);
    return siblings => (siblings.length < 2 ? siblings : siblings.map(each => ({ each, row: shown(each), keys: order.keysOf(shown(each)) }))
        .toSorted((a, b) => order.compare(a.row, b.keys))
        .map(({ each }) => each));
}

/** The node of a row, whose lists are made when they are first read: a chain of parents would otherwise hold every row
 * once for each row over it. */
function nodeOver<Row>(placed: Placed<Row>): GridTreeNode<Row> {
    let read: { readonly rows: readonly Row[]; readonly leaves: readonly Row[] } | undefined;
    const under = (): { readonly rows: readonly Row[]; readonly leaves: readonly Row[] } => {
        if (read === undefined) {
            const left = fromParentToChild([placed]).filter(each => each.left);
            read = { rows: frozenList(left.map(each => each.row)), leaves: frozenList(left.filter(each => each.children.length === 0).map(each => each.row)) };
        }
        return read;
    };
    return Object.freeze({
        row: placed.row, depth: placed.depth, open: placed.open,
        get rows() { return under().rows; },
        get leaves() { return under().leaves; },
        aggregate: (aggregation: Aggregation, value: (row: Row) => unknown, over: 'leaves' | 'rows' = 'leaves') => {
            // oxlint-disable-next-line typescript/no-unnecessary-condition -- an untyped caller can pass another word, which would silently count as one of these
            if (over !== 'leaves' && over !== 'rows') throw new TypeError(`A parent's figure is over its 'leaves' or its 'rows', not ${JSON.stringify(over)} (ADR-0861).`);
            const accumulator = new AggregateAccumulator(aggregatePartsOf(aggregation));
            for (const row of under()[over]) foldValue(accumulator, value(row));
            return accumulator.read(aggregation);
        },
    });
}

function checkedCount(count: number): number {
    if (count !== Number.POSITIVE_INFINITY && (!Number.isInteger(count) || count < 0)) {
        throw new RangeError(`A count of open levels is a whole number of at least 0, not ${String(count)} (ADR-0861).`);
    }
    return count;
}

function isObject(value: unknown): value is object {
    return typeof value === 'object' && value !== null;
}
