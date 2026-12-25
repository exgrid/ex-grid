// Row grouping in `GridSource.from` (ADR-0710): the result's rows gathered under the group rows and the subtotal
// rows the Consumer makes, with what is open held by the source. The grid still groups nothing and sums nothing
// (ADR-0024): it is handed a Window in which some rows play the Group and the Total role.
//
// The result a Query leaves is the input, already filtered and sorted, so the detail rows of a group keep the
// order the Sort gave them. Sibling groups are ordered by the same Sort, read from the group rows the Consumer
// made or by the numbers it answers for them (ADR-0801), and then by their own values, so a Sort by an amount puts the
// largest desk first.

import { AggregateAccumulator, aggregatePartsOf, type Aggregation, type AggregateResult } from '@ex-grid/data';
import { frozenList } from '../frozen-list';
import { itemAt } from '../must';
import type { QueryColumn } from '../query/columns';
import { numberRefusal } from '../query/numbers';
import { identityOf, isBlank, rowOrder, valueIdentity } from '../query/query-engine';
import type { SortSpec } from '../query/sort';
import type { GroupSpans } from './grid-source';
import { foldValue } from '../summary/summary-accumulator';

/** One group of the rows a grouped source holds (ADR-0710): what a group row and a subtotal row are made from. */
export interface GridRowGroup<Row> {
    /** How deep the group stands: 0 for the outermost level. */
    readonly level: number;
    /** The value its rows share in the level's column, a Blank as `null`: as the first of them holds it, since two texts
     * that differ only in case are one group, as they are one value to a Sort and a Filter (ADR-0023). */
    readonly value: unknown;
    /** The values from the outermost level down to this group's own, which name it. */
    readonly path: readonly unknown[];
    /** Every row of the data under it that the Filter left, in the Sort's order, whether the group is open or not. */
    readonly rows: readonly Row[];
    /** Whether its rows are shown under it. */
    readonly open: boolean;
    /** An Aggregation of a value over {@link GridRowGroup.rows}, by the family's one definition (ADR-0130), so a
     * subtotal and the status bar cannot disagree. A sum of money is exact, which adding `number`s is not. The
     * answer is a number, nothing at all, or an error, and says which. */
    aggregate(aggregation: Aggregation, value: (row: Row) => unknown): AggregateResult;
}

/** How `GridSource.from` groups its rows (ADR-0710). */
export interface GridRowGrouping<Row> {
    /** The columns to group by, outermost first; none shows the rows ungrouped. Each is read by its own `value`, so a
     * column the grid does not show, or one made for grouping alone (a date's month), groups as well. */
    readonly by: readonly QueryColumn<Row>[];
    /**
     * Makes the row that stands above a group and is shown whether it is open or not. A row of your own type, with
     * whatever you want in each column: the group's name, its figures. It is asked again when the group's rows, or
     * whether it is open, change, and answers a new object each time (ADR-0003). Under a Row Key it has a key of its
     * own, the same for the same group. It must only read.
     */
    readonly groupRow: (group: GridRowGroup<Row>) => Row;
    /** Makes the row that stands after an open group's rows, as Excel's Subtotal puts it, or `undefined` for a group
     * that has none. Under the same rules as `groupRow`. */
    readonly subtotalRow?: (group: GridRowGroup<Row>) => Row | undefined;
    /**
     * The number by which sibling groups are ordered when a Sort names a column, given its `name`; `undefined` for a
     * group that has none, which stands last in both directions, as a Blank does (ADR-0801). For group rows whose figure is
     * not a value of the column's type, as a count in a column of text, which cannot be sorted by. Given, it is asked for
     * every column the Sort names but the one the level is grouped by, in place of the group row's own value there. Groups
     * it calls equal, to the fifteen digits a grid's number has, stand by their own value. It must only read.
     */
    readonly orderValue?: (group: GridRowGroup<Row>, column: string) => number | undefined;
    /** How many levels are open at first: every level unless given, 0 for none. */
    readonly openLevels?: number;
    /** Whether the grid holds an open group's row under its header while the group's rows scroll by (ADR-0711): yes
     * unless given `false`. */
    readonly holdGroupRows?: boolean;
}

/** The groups of a grouped source: which are open, and by what the rows are grouped (ADR-0710). Reached through the
 * source's `groups`. What is open is held by the groups' values, so it outlives a Sort, a Filter and live data. */
export interface RowGroups<Row> {
    /** The columns grouped by, outermost first. */
    readonly by: readonly QueryColumn<Row>[];
    /** Groups by other columns, or by none. What was open is forgotten: the groups are others. */
    readonly setBy: (by: readonly QueryColumn<Row>[]) => void;
    /** The group that a group row or a subtotal row this source shows stands for; `undefined` for any other row. */
    readonly groupOf: (row: Row) => GridRowGroup<Row> | undefined;
    /** Whether a group row's group is open, and `undefined` for a row that is not a group row. One function for the
     * source's life, to hand to the grid. */
    readonly isOpen: (row: Row) => boolean | undefined;
    /** How deep a row this source shows stands, to hand to the grid's `rowDepth` (ADR-0860): a group row and a subtotal row by
     * their group's level, a row of the data one level inside its group, and a trailing row at 0. One function for the
     * source's life. */
    readonly depthOf: (row: Row) => number;
    /** Opens or closes the group of a group row or a subtotal row; one already so changes nothing. A row this source does
     * not show as one is refused by name. */
    readonly setOpen: (row: Row, open: boolean) => void;
    /** Opens this many levels and closes the rest, as Excel's outline level buttons do: 0 closes every group. */
    readonly openLevels: (count: number) => void;
    /** The groups opened or closed one by one: those whose state is not the one the count of open levels gives them, each by
     * the values of its path, in the order it was opened or closed (ADR-0801): what a Consumer keeps to open them again with
     * `setToggled`. */
    readonly toggled: readonly (readonly unknown[])[];
    /** Opens or closes, one by one, exactly the groups whose paths these are, over the levels open: a closed level's are
     * opened, an open level's closed, and every other group stands as its level does. A path no row of the data is under is
     * kept, and holds when one comes. One longer than the levels grouped by, or holding a value not of its column's type, is
     * refused (ADR-0801). */
    readonly setToggled: (paths: Iterable<readonly unknown[]>) => void;
}

/** A group as the source keeps it between arrangements, so a group none of whose rows changed keeps its rows'
 * objects, and the grid skips painting them (ADR-0003). */
interface Kept<Row> {
    readonly group: GridRowGroup<Row>;
    readonly groupRow: Row;
    /** Made when the group is first shown open; the outer object tells "not asked yet" from "asked, and none". */
    subtotal: { readonly row: Row | undefined } | undefined;
}

/** The Window over a result: its rows, and beside each the group it stands for, `undefined` for a row of the data. */
export interface ArrangedRows<Row> {
    /** The rows in the order they are shown. */
    readonly rows: readonly Row[];
    /** Beside each, what names a row the grouping made; `undefined` for a row of the result. */
    readonly madeFor: readonly (string | undefined)[];
    /** The open groups' rows and how far each reaches (ADR-0711); `undefined` where none is to be held. */
    readonly spans: GroupSpans<Row> | undefined;
}

interface Gathering<Row> {
    readonly id: string;
    readonly value: unknown;
    readonly rows: Row[];
}

/** The grouping of one source: arranges a result into the Window the grid is shown. */
export class RowGroupArranger<Row> {
    readonly #groupRow: (group: GridRowGroup<Row>) => Row;
    readonly #subtotalRow: ((group: GridRowGroup<Row>) => Row | undefined) | undefined;
    readonly #orderValue: GridRowGrouping<Row>['orderValue'];
    #by: readonly QueryColumn<Row>[];
    readonly #holds: boolean;
    #openLevels: number;
    // The paths of the groups opened or closed one by one, by what names each: those whose state is not `openLevels`' own.
    #toggled: ReadonlyMap<string, readonly unknown[]> = new Map();
    #kept = new Map<string, Kept<Row>>();
    // Weak, so a group row the grid still paints can be named until it is painted again.
    readonly #stands = new WeakMap<object, { readonly id: string; readonly group: GridRowGroup<Row>; readonly heads: boolean }>();

    constructor(grouping: GridRowGrouping<Row>) {
        const { by, groupRow, subtotalRow, orderValue, openLevels = Number.POSITIVE_INFINITY, holdGroupRows = true }: {
            readonly by: readonly QueryColumn<Row>[]; readonly groupRow: unknown; readonly subtotalRow?: unknown; readonly orderValue?: unknown;
            readonly openLevels?: number; readonly holdGroupRows?: unknown;
        } = grouping;
        if (typeof groupRow !== 'function') {
            throw new TypeError('A grouping\'s groupRow is a function of the group, answering the row that stands above it (ADR-0710).');
        }
        if (subtotalRow !== undefined && typeof subtotalRow !== 'function') {
            throw new TypeError('A grouping\'s subtotalRow is a function of the group, answering the row that stands after its rows, or undefined for none (ADR-0710).');
        }
        if (orderValue !== undefined && typeof orderValue !== 'function') {
            throw new TypeError('A grouping\'s orderValue is a function of the group and a column\'s name, answering the number the group is ordered by, or undefined for none (ADR-0801).');
        }
        if (typeof holdGroupRows !== 'boolean') throw new TypeError('A grouping\'s holdGroupRows is true or false (ADR-0711).');
        this.#by = checkedLevels(by);
        this.#holds = holdGroupRows;
        this.#groupRow = grouping.groupRow;
        this.#subtotalRow = grouping.subtotalRow;
        this.#orderValue = grouping.orderValue;
        this.#openLevels = checkedCount(openLevels);
    }

    get by(): readonly QueryColumn<Row>[] {
        return this.#by;
    }

    setBy(by: readonly QueryColumn<Row>[]): void {
        this.#by = checkedLevels(by);
        this.#toggled = new Map();
        this.#kept = new Map();
    }

    openLevels(count: number): void {
        this.#openLevels = checkedCount(count);
        this.#toggled = new Map();
    }

    get toggled(): readonly (readonly unknown[])[] {
        return Object.freeze([...this.#toggled.values()]);
    }

    setToggled(paths: Iterable<readonly unknown[]>): void {
        const by = this.#by;
        const toggled = new Map<string, readonly unknown[]>();
        for (const given of paths) {
            const path: unknown = given;
            if (!Array.isArray(path)) throw new TypeError('A group is named by the values of its path, a list from the outermost level down (ADR-0801).');
            if (path.length === 0 || path.length > by.length) {
                throw new RangeError(`A group's path holds a value for each level down to its own, and one here holds ${path.length} where the rows are grouped by ${by.length} (ADR-0801).`);
            }
            toggled.set(path.reduce<string>((above, value, level) => idUnder(above, identityOf(itemAt(by, level), value)), ''), Object.freeze([...given]));
        }
        this.#toggled = toggled;
    }

    groupOf(row: Row): GridRowGroup<Row> | undefined {
        return this.#standing(row)?.group;
    }

    isOpen(row: Row): boolean | undefined {
        const standing = this.#standing(row);
        return standing?.heads === true ? standing.group.open : undefined;
    }

    /** How deep a row stands that this grouping shows; a trailing row, which stands under no group, is the source's to say. */
    depthOf(row: Row): number {
        const level = this.#standing(row)?.group.level;
        return level === undefined ? this.#by.length : level;
    }

    /** What is grouped by, what is open and what is kept, as it stands: the answer puts it back. */
    held(): () => void {
        const [by, levels, toggled, kept] = [this.#by, this.#openLevels, this.#toggled, this.#kept];
        return () => { [this.#by, this.#openLevels, this.#toggled, this.#kept] = [by, levels, toggled, kept]; };
    }

    setOpen(row: Row, open: boolean): void {
        const standing = this.#standing(row);
        if (standing === undefined) {
            throw new TypeError('The row is no group\'s: a group is opened or closed by its group row or its subtotal row, as this source shows it (ADR-0710).');
        }
        const { id, group: { level, path } } = standing;
        if (this.#isOpen(id, level) === open) return;
        const toggled = new Map(this.#toggled);
        if (!toggled.delete(id)) toggled.set(id, path);
        this.#toggled = toggled;
    }

    /** The Window over `result`, which `sorts` put in order reading `columns`. */
    arrange(result: readonly Row[], columns: readonly QueryColumn<Row>[], sorts: readonly SortSpec[]): ArrangedRows<Row> {
        if (this.#by.length === 0) return { rows: result, madeFor: result.map(() => undefined), spans: undefined };
        const identities = this.#by.map(column => valueIdentity(column));
        const rows: Row[] = [];
        const madeFor: (string | undefined)[] = [];
        const kept = new Map<string, Kept<Row>>();
        const spans: { readonly position: number; through: number }[] = [];

        const walk = (within: readonly Row[], level: number, path: readonly unknown[], pathId: string): void => {
            const by = this.#by[level];
            if (by === undefined) {
                for (const row of within) {
                    rows.push(row);
                    madeFor.push(undefined);
                }
                return;
            }
            const gathered = gather(within, by, itemAt(identities, level), pathId);
            const made = gathered.map(each => {
                const group = this.#made(each, level, path);
                kept.set(each.id, group);
                return { id: each.id, group };
            });
            for (const { id, group } of inOrder(made, by, orderedBy(this.#orderValue, made, by, columns, sorts), sorts)) {
                rows.push(group.groupRow);
                madeFor.push(`g${id}`);
                if (!group.group.open) continue;
                const span = { position: rows.length - 1, through: 0 };
                spans.push(span);
                walk(group.group.rows, level + 1, group.group.path, id);
                const subtotal = this.#subtotalOf(id, group);
                if (subtotal !== undefined) {
                    rows.push(subtotal);
                    madeFor.push(`s${id}`);
                }
                span.through = rows.length - 1;
            }
        };
        walk(result, 0, [], '');
        // Taken in only once every row was made: a groupRow that throws leaves what was kept as it was.
        this.#kept = kept;
        return { rows, madeFor, spans: this.#holds ? Object.freeze({ levels: this.#by.length, spans: frozenList(spans) }) : undefined };
    }

    #standing(row: Row): { readonly id: string; readonly group: GridRowGroup<Row>; readonly heads: boolean } | undefined {
        return isObject(row) ? this.#stands.get(row) : undefined;
    }

    #isOpen(id: string, level: number): boolean {
        return this.#toggled.has(id) !== (level < this.#openLevels);
    }

    #made({ id, value, rows }: Gathering<Row>, level: number, above: readonly unknown[]): Kept<Row> {
        const open = this.#isOpen(id, level);
        const was = this.#kept.get(id);
        if (was !== undefined && was.group.open === open && Object.is(was.group.value, value) && sameItems(was.group.rows, rows)) return was;
        const group: GridRowGroup<Row> = Object.freeze({
            level, value, path: Object.freeze([...above, value]), rows: frozenList(rows), open,
            aggregate: (aggregation: Aggregation, read: (row: Row) => unknown) => {
                const accumulator = new AggregateAccumulator(aggregatePartsOf(aggregation));
                for (const row of rows) foldValue(accumulator, read(row));
                return accumulator.read(aggregation);
            },
        });
        const groupRow = this.#groupRow(group);
        this.#stand(groupRow, 'groupRow', id, group, true);
        return { group, groupRow, subtotal: undefined };
    }

    #subtotalOf(id: string, kept: Kept<Row>): Row | undefined {
        if (this.#subtotalRow === undefined) return undefined;
        if (kept.subtotal === undefined) {
            const row = this.#subtotalRow(kept.group);
            if (row !== undefined) this.#stand(row, 'subtotalRow', id, kept.group, false);
            kept.subtotal = { row };
        }
        return kept.subtotal.row;
    }

    #stand(row: Row, asked: string, id: string, group: GridRowGroup<Row>, heads: boolean): void {
        if (!isObject(row)) {
            throw new TypeError(`${asked} answered ${row === null ? 'null' : typeof row} for the group ${named(group)}. It answers a row, an object of its own (ADR-0710).`);
        }
        const other = this.#stands.get(row);
        if (other !== undefined) {
            throw new TypeError(`${asked} answered, for the group ${named(group)}, an object it had answered before. A group row asked for again is a new `
                + 'object, since identity is what says a row changed (ADR-0003, ADR-0710).');
        }
        this.#stands.set(row, { id, group, heads });
    }
}

/** What names the group of a value under the group `above` names, the empty text for none. Written so that no text can spell
 * another path: a Blank, and a text of any content, apart from each other. */
function idUnder(above: string, identity: string | null): string {
    return `${above}/${JSON.stringify(identity)}`;
}

/** The rows of one group gathered by the next level's value, in order of first appearance. */
function gather<Row>(rows: readonly Row[], by: QueryColumn<Row>, identityIn: (row: Row) => string | null, pathId: string): readonly Gathering<Row>[] {
    const groups = new Map<string, Gathering<Row>>();
    for (const row of rows) {
        const id = idUnder(pathId, identityIn(row));
        const held = groups.get(id);
        if (held !== undefined) {
            held.rows.push(row);
            continue;
        }
        const read = by.value(row);
        groups.set(id, { id, value: read === undefined ? null : read, rows: [row] });
    }
    return [...groups.values()];
}

/** The columns with those the Sort names, but for the one grouped by, read as the numbers `orderValue` answers, where the
 * grouping has one (ADR-0801): each group is asked once for each, before any two are compared. */
function orderedBy<Row>(
    orderValue: GridRowGrouping<Row>['orderValue'], made: readonly { readonly group: Kept<Row> }[], by: QueryColumn<Row>,
    columns: readonly QueryColumn<Row>[], sorts: readonly SortSpec[],
): readonly QueryColumn<Row>[] {
    if (orderValue === undefined || made.length < 2) return columns;
    return columns.map(column => {
        const { name } = column;
        if (name === by.name || !sorts.some(sort => sort.column === name)) return column;
        const numbers = new Map(made.map(({ group: { group, groupRow } }) => [groupRow, checkedOrder(orderValue(group, name), group, name)]));
        return { name, type: 'number', value: row => numbers.get(row) };
    });
}

function checkedOrder<Row>(answered: unknown, group: GridRowGroup<Row>, column: string): number | undefined {
    if (isBlank(answered)) return undefined;
    if (typeof answered !== 'number') {
        throw new TypeError(`orderValue answered ${typeof answered} for the group ${named(group)} and column '${column}'. It answers a number, or undefined for none (ADR-0801).`);
    }
    const refusal = numberRefusal(answered);
    if (refusal !== undefined) {
        throw new Error(`orderValue answered ${answered} for the group ${named(group)} and column '${column}', which ${refusal} (ADR-0801).`);
    }
    return answered;
}

/** Sibling groups in the Sort's order, read from their group rows, and then by their own value, ascending and a Blank
 * last. A level of the Sort that names the column grouped by reads the group's value, whatever its row shows there. */
function inOrder<Row>(
    made: readonly { readonly id: string; readonly group: Kept<Row> }[], by: QueryColumn<Row>, columns: readonly QueryColumn<Row>[], sorts: readonly SortSpec[],
): readonly { readonly id: string; readonly group: Kept<Row> }[] {
    if (made.length < 2) return made;
    const values = new Map<Row, unknown>(made.map(({ group }) => [group.groupRow, group.group.value]));
    const own: QueryColumn<Row> = {
        name: by.name, type: by.type, value: row => values.get(row), ...(by.dateType === undefined ? {} : { dateType: by.dateType }),
    };
    const order = rowOrder(
        [...columns.filter(column => column.name !== by.name), own],
        sorts.some(sort => sort.column === by.name) ? sorts : [...sorts, { column: by.name, direction: 'ascending' }]);
    return made.map(each => ({ each, keys: order.keysOf(each.group.groupRow) }))
        .toSorted((a, b) => order.compare(a.each.group.groupRow, b.keys))
        .map(({ each }) => each);
}

function checkedLevels<Row>(by: readonly QueryColumn<Row>[]): readonly QueryColumn<Row>[] {
    const given: unknown = by;
    if (!Array.isArray(given)) throw new TypeError('A grouping\'s by is a list of columns, outermost first; empty for none (ADR-0710).');
    const names = new Set<string>();
    for (const column of by) {
        const { name, value, queryable }: { readonly name: unknown; readonly value: unknown; readonly queryable?: unknown } = column;
        if (typeof name !== 'string' || name === '' || typeof value !== 'function') {
            throw new TypeError('A grouping groups by a column: its name, its type and how its value is read (ADR-0710).');
        }
        if (queryable === false) throw new TypeError(`Column '${name}' carries no value to group by (ADR-0020, ADR-0710).`);
        if (names.has(name)) throw new TypeError(`The rows are grouped by column '${name}' twice (ADR-0710).`);
        names.add(name);
    }
    return Object.freeze([...by]);
}

function checkedCount(count: number): number {
    if (count !== Number.POSITIVE_INFINITY && (!Number.isInteger(count) || count < 0)) {
        throw new RangeError(`A count of open levels is a whole number of at least 0, not ${String(count)} (ADR-0710).`);
    }
    return count;
}

function named<Row>(group: GridRowGroup<Row>): string {
    return group.path.map(value => (value === null ? '(Blank)' : typeof value === 'bigint' ? value.toString() : JSON.stringify(value))).join(' / ');
}

function isObject(value: unknown): value is object {
    return typeof value === 'object' && value !== null;
}

function sameItems<Row>(a: readonly Row[], b: readonly Row[]): boolean {
    return a.length === b.length && a.every((row, at) => row === b[at]);
}
