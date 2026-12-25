// A Value Field's value at a row and a column, shown as its Show Values As says (ADR-0060, ADR-0780): read from the
// cube as it stands, a share of one of the totals, or calculated in a Base Field — against another of its Items, or
// along its Items in the order the report shows them. The C# engine's CellReader.

import {
    addDoubleToSum, addExactToSum, finishSum, noSum, type AggregateSum,
} from '@ex-grid/data';
import { decimalAdd, decimalCompare } from '../aggregates/exact-decimal';
import {
    divideByZeroValue, doubleValue, emptyValue, exactValue, notAvailableValue, nullValue, numberErrorValue, type AggregateValue,
} from '../aggregates/parts';
import type { PivotExpression } from '../aggregates/expression';
import { cubeParts, readValueField, type AxisNode, type PivotCube } from '../cube/cube';
import { fromPublicKey, keyIdOf } from '../items/item-key';
import type { PivotShowValuesAs } from '../layout/pivot-enums';
import { takenBaseField, type PivotBaseItem, type PivotLayout, type PivotValueField } from '../layout/pivot-layout';
import { defined, elementAt, unreachable } from '../must';

/** Where a Base Field stands: its axis, and its level there from 0. */
export interface BasePlace {
    readonly rows: boolean;
    readonly level: number;
}

/** Where the layout places the Base Field `value` is calculated in: `unplaced` where it stands in neither Rows nor
 * Columns, and `undefined` for a Show Values As that takes none. */
export function basePlaceOf(layout: PivotLayout, value: PivotValueField): BasePlace | 'unplaced' | undefined {
    const field = takenBaseField(value);
    if (field === undefined) return undefined;
    const row = layout.rows.findIndex(placement => placement.field === field);
    if (row >= 0) return { rows: true, level: row };
    const column = layout.columns.findIndex(placement => placement.field === field);
    return column >= 0 ? { rows: false, level: column } : 'unplaced';
}

/** A Value Field as the report reads it. */
export interface ValueFieldPlan {
    readonly value: PivotValueField;
    /** What it computes in place of its Aggregation: a Custom Aggregation's expression, or a calculated field's. */
    readonly computed: PivotExpression | undefined;
    readonly caption: string;
    readonly showValuesAs: PivotShowValuesAs;
    readonly numberFormat: string | undefined;
    /** Where its Base Field stands, `undefined` for a Show Values As that takes none, and `unplaced` for a Base
     * Field that stands in neither Rows nor Columns: every value is then `#N/A`, as Excel shows it. */
    readonly base: BasePlace | 'unplaced' | undefined;
    readonly baseItem: PivotBaseItem | undefined;
}

/** A row or column parent's children in the order the report shows them. */
export type OrderedChildren = (parent: AxisNode, rows: boolean) => readonly AxisNode[];

// The Items of one parent at a Base Field's level, in the report's order, and each one's place among them.
interface Siblings {
    readonly nodes: readonly AxisNode[];
    readonly places: ReadonlyMap<number, number>;
}

// The cells a Show Values As runs along: one cell under each of the siblings, at the same Items below them and at
// one node of the other axis.
interface Line {
    readonly key: string;
    readonly siblings: Siblings;
    readonly place: number;
    readonly at: (place: number) => AggregateValue;
}

// A running total as far as it has been asked for: the values so far, and what the next one starts from.
interface Running {
    readonly values: AggregateValue[];
    readonly sum: AggregateSum;
    any: boolean;
    error: AggregateValue | undefined;
}

/** Whether the report orders by a Value Field as it is shown, which it does for a value as it is computed and for
 * a share of the grand, column or row total (ADR-0060); by any other it orders by the value under it, as Excel
 * does, since a value calculated along the order cannot decide it (ADR-0780). */
function ordersAsShown(showValuesAs: PivotShowValuesAs): boolean {
    return showValuesAs === 'noCalculation' || showValuesAs === 'percentOfGrandTotal' || showValuesAs === 'percentOfColumnTotal'
        || showValuesAs === 'percentOfRowTotal';
}

/**
 * Reads a Value Field at a row and a column, and shows it as its Show Values As says. What it keeps for a running
 * total or a rank is one value a cell of the lines asked for, so a report read whole reads each of its cells a
 * bounded number of times, and a report Window only the lines it reaches.
 */
export class CellReader {
    readonly #cube: PivotCube;
    readonly values: readonly ValueFieldPlan[];
    readonly #ordered: OrderedChildren;
    readonly #siblings = new Map<string, Siblings>();
    readonly #children = new Map<string, ReadonlyMap<string, AxisNode>>();
    readonly #running = new Map<string, Running>();
    readonly #ranks = new Map<string, readonly AggregateValue[]>();

    constructor(cube: PivotCube, values: readonly ValueFieldPlan[], ordered: OrderedChildren) {
        this.#cube = cube;
        this.values = values;
        this.#ordered = ordered;
    }

    /** The value as it is computed, before any Show Values As. */
    read(row: AxisNode, column: AxisNode, vf: number): AggregateValue {
        const plan = elementAt(this.values, vf);
        return readValueField(cubeParts(this.#cube), row, column, plan.value, plan.computed);
    }

    /** The value an Item is ordered by. */
    orderValue(row: AxisNode, column: AxisNode, vf: number): AggregateValue {
        return ordersAsShown(elementAt(this.values, vf).showValuesAs) ? this.shown(row, column, vf) : this.read(row, column, vf);
    }

    /** The value as the report shows it. */
    shown(row: AxisNode, column: AxisNode, vf: number): AggregateValue {
        const plan = elementAt(this.values, vf);
        const { base } = plan;
        if (base === 'unplaced') return notAvailableValue;
        const { rows: { root: rowRoot }, columns: { root: columnRoot } } = cubeParts(this.#cube);
        switch (plan.showValuesAs) {
            case 'noCalculation': return this.read(row, column, vf);
            case 'percentOfGrandTotal': return share(this.read(row, column, vf), this.read(rowRoot, columnRoot, vf));
            case 'percentOfColumnTotal': return share(this.read(row, column, vf), this.read(rowRoot, column, vf));
            case 'percentOfRowTotal': return share(this.read(row, column, vf), this.read(row, columnRoot, vf));
            case 'percentOfParentRowTotal': return share(this.read(row, column, vf), this.read(parentOr(row), column, vf));
            case 'percentOfParentColumnTotal': return share(this.read(row, column, vf), this.read(row, parentOr(column), vf));
            case 'index': return index(this.read(row, column, vf), this.read(rowRoot, columnRoot, vf), this.read(row, columnRoot, vf), this.read(rowRoot, column, vf));
            case 'percentOfParentTotal':
            case 'percentOf':
            case 'differenceFrom':
            case 'percentDifferenceFrom':
            case 'runningTotalIn':
            case 'percentRunningTotalIn':
            case 'rankSmallestToLargest':
            case 'rankLargestToSmallest': return this.#based(row, column, vf, plan, defined(base, "a Base Field's place"));
            default: return unreachable(plan.showValuesAs);
        }
    }

    // A value calculated in a Base Field. A total above the Base Field's Items is of several of them, and is empty.
    #based(row: AxisNode, column: AxisNode, vf: number, plan: ValueFieldPlan, base: BasePlace): AggregateValue {
        const node = base.rows ? row : column;
        const at = ancestorAt(node, base.level);
        if (at === undefined) return emptyValue;
        if (plan.showValuesAs === 'percentOfParentTotal') {
            return share(this.read(row, column, vf), base.rows ? this.read(at, column, vf) : this.read(row, at, vf));
        }
        const line = this.#line(at, node, base.rows ? column : row, vf, base.rows);
        if (plan.baseItem !== undefined) return this.#against(line, plan.showValuesAs, plan.baseItem, at, base.rows);
        if (plan.showValuesAs === 'runningTotalIn') return this.#runningTotal(line, line.place);
        if (plan.showValuesAs === 'percentRunningTotalIn') {
            return share(this.#runningTotal(line, line.place), this.#runningTotal(line, line.siblings.nodes.length - 1));
        }
        return this.#rank(line, plan.showValuesAs === 'rankLargestToSmallest');
    }

    // A value against its Base Item's. The Base Item itself, the first Item for `previous` and the last for `next`
    // have nothing to differ from: their difference is empty, and their percentage of it is the whole.
    #against(line: Line, showValuesAs: PivotShowValuesAs, baseItem: PivotBaseItem, at: AxisNode, rows: boolean): AggregateValue {
        const value = line.at(line.place);
        const place = this.#basePlace(line, baseItem, at, rows);
        if (place === undefined) return notAvailableValue;
        const itself = place === line.place || place < 0 || place >= line.siblings.nodes.length;
        if (value.kind === 'error') return value;
        if (showValuesAs === 'differenceFrom') return itself ? emptyValue : difference(value, line.at(place));
        if (itself && showValuesAs === 'percentDifferenceFrom') return emptyValue;
        if (value.kind === 'empty') return nullValue;
        if (itself) return doubleValue(1);
        const base = line.at(place);
        if (base.kind === 'empty') return emptyValue;
        return share(showValuesAs === 'percentOf' ? value : difference(value, base), base);
    }

    // The Base Item's place among the siblings, outside them for `previous` at the first and `next` at the last, and
    // `undefined` where the Item is not one of them.
    #basePlace(line: Line, baseItem: PivotBaseItem, at: AxisNode, rows: boolean): number | undefined {
        if (baseItem === 'previous') return line.place - 1;
        if (baseItem === 'next') return line.place + 1;
        const item = this.#childrenByItem(parentOf(at), rows).get(keyIdOf(fromPublicKey(baseItem)));
        return item === undefined ? undefined : defined(line.siblings.places.get(item.id), "a Base Item's place");
    }

    // The line of cells a cell stands on: under each of its Base Item's siblings, at the cell's own Items below it.
    #line(at: AxisNode, node: AxisNode, other: AxisNode, vf: number, rows: boolean): Line {
        const siblings = this.#siblingsOf(parentOf(at), rows);
        const path: string[] = [];
        for (let below = node; below !== at; below = parentOf(below)) path.unshift(keyIdOf(itemKeyOf(below)));
        return {
            key: `${vf} ${other.id} ${parentOf(at).id} ${path.join('\u0000')}`,
            siblings,
            place: defined(siblings.places.get(at.id), "an Item's place among its siblings"),
            at: place => {
                let found: AxisNode | undefined = elementAt(siblings.nodes, place);
                for (const id of path) {
                    if (found === undefined) return emptyValue;
                    found = this.#childrenByItem(found, rows).get(id);
                }
                if (found === undefined) return emptyValue;
                return rows ? this.read(found, other, vf) : this.read(other, found, vf);
            },
        };
    }

    // The sum of a line's values as far as a place, the values as the cells show them before any Show Values As: a
    // missing one adds nothing and shows the total so far, and an error is every later one's.
    #runningTotal(line: Line, place: number): AggregateValue {
        let running = this.#running.get(line.key);
        if (running === undefined) {
            running = { values: [], sum: noSum(), any: false, error: undefined };
            this.#running.set(line.key, running);
        }
        while (running.values.length <= place) {
            const next = line.at(running.values.length);
            if (running.error === undefined && next.kind === 'error') running.error = next;
            if (running.error === undefined && next.kind === 'number') {
                if (next.exact === undefined) addDoubleToSum(running.sum, next.number, !running.any);
                else addExactToSum(running.sum, next.exact, !running.any);
                running.any = true;
            }
            if (running.error !== undefined) running.values.push(running.error);
            else if (next.kind === 'number') running.values.push(sumSoFar(running.sum));
            else running.values.push(running.values.at(-1) ?? emptyValue); // before the first value there is no total
        }
        return elementAt(running.values, place);
    }

    // A value's place among its line's distinct values, from 1: values alike share a rank and the next takes the
    // next number, as Excel's does. A missing value has none, and an error stays itself and takes no place.
    #rank(line: Line, descending: boolean): AggregateValue {
        let ranks = this.#ranks.get(line.key);
        if (ranks === undefined) {
            const values = line.siblings.nodes.map((_, place) => line.at(place));
            const numbers = values.filter(value => value.kind === 'number');
            const exact = numbers.every(value => value.exact !== undefined);
            const compare = (a: AggregateNumber, b: AggregateNumber): number => exact
                ? decimalCompare(defined(a.exact, 'an exact value'), defined(b.exact, 'an exact value'))
                : a.number < b.number ? -1 : a.number > b.number ? 1 : 0;
            const ordered = numbers.toSorted((a, b) => (descending ? compare(b, a) : compare(a, b)));
            const rankOf = new Map<AggregateValue, AggregateValue>();
            let rank = 0;
            ordered.forEach((value, i) => {
                if (i === 0 || compare(elementAt(ordered, i - 1), value) !== 0) rank++;
                rankOf.set(value, doubleValue(rank));
            });
            ranks = values.map(value => value.kind === 'number' ? defined(rankOf.get(value), "a value's rank") : value);
            this.#ranks.set(line.key, ranks);
        }
        return elementAt(ranks, line.place);
    }

    #siblingsOf(parent: AxisNode, rows: boolean): Siblings {
        const key = nodeKey(parent, rows);
        let siblings = this.#siblings.get(key);
        if (siblings === undefined) {
            const nodes = this.#ordered(parent, rows);
            siblings = { nodes, places: new Map(nodes.map((node, place) => [node.id, place])) };
            this.#siblings.set(key, siblings);
        }
        return siblings;
    }

    #childrenByItem(parent: AxisNode, rows: boolean): ReadonlyMap<string, AxisNode> {
        const key = nodeKey(parent, rows);
        let children = this.#children.get(key);
        if (children === undefined) {
            const { rows: rowAxis, columns: columnAxis } = cubeParts(this.#cube);
            children = new Map((rows ? rowAxis : columnAxis).childrenOf(parent).map(child => [keyIdOf(itemKeyOf(child)), child]));
            this.#children.set(key, children);
        }
        return children;
    }
}

type AggregateNumber = Extract<AggregateValue, { readonly kind: 'number' }>;

function nodeKey(node: AxisNode, rows: boolean): string {
    return `${rows ? 'r' : 'c'}${node.id}`;
}

function itemKeyOf(node: AxisNode): ReturnType<typeof fromPublicKey> {
    return defined(node.item, "a node's Item").key;
}

function parentOf(node: AxisNode): AxisNode {
    return defined(node.parent, "an Item's parent");
}

// A node's parent, or the grand total itself, which is the whole of itself.
function parentOr(node: AxisNode): AxisNode {
    return node.parent === undefined ? node : node.parent;
}

function ancestorAt(node: AxisNode, level: number): AxisNode | undefined {
    if (node.level < level) return undefined;
    let at = node;
    while (at.level > level) at = parentOf(at);
    return at;
}

// A value as a share of another: a missing or an error value stays itself, and nothing is a share of zero, of a
// missing value or of an error.
function share(value: AggregateValue, whole: AggregateValue): AggregateValue {
    if (value.kind !== 'number') return value;
    if (whole.kind !== 'number' || whole.number === 0) return divideByZeroValue;
    return finite(value.number / whole.number);
}

// Excel's Index: the value times the grand total, over the row's total times the column's.
function index(value: AggregateValue, grand: AggregateValue, rowTotal: AggregateValue, columnTotal: AggregateValue): AggregateValue {
    if (value.kind !== 'number') return value;
    if (grand.kind !== 'number' || rowTotal.kind !== 'number' || columnTotal.kind !== 'number') return divideByZeroValue;
    const divisor = rowTotal.number * columnTotal.number;
    return divisor === 0 ? divideByZeroValue : finite(value.number * grand.number / divisor);
}

// One value less another, exact where both are: a missing one counts as zero beside one that is there.
function difference(value: AggregateValue, base: AggregateValue): AggregateValue {
    if (value.kind === 'error') return value;
    if (base.kind === 'error' || base.kind === 'empty') return base.kind === 'error' ? base : value;
    if (value.kind === 'empty') return base.exact === undefined ? doubleValue(-base.number) : exactValue(negated(base.exact));
    if (value.exact !== undefined && base.exact !== undefined) {
        const less = decimalAdd(value.exact, negated(base.exact));
        if (less !== undefined) return exactValue(less);
    }
    return finite(value.number - base.number);
}

function negated(value: { readonly mantissa: bigint; readonly scale: number }): { readonly mantissa: bigint; readonly scale: number } {
    return { mantissa: -value.mantissa, scale: value.scale };
}

function sumSoFar(sum: AggregateSum): AggregateValue {
    const now = { ...sum };
    finishSum(now);
    return now.inexact ? finite(now.double) : exactValue(now.exact);
}

function finite(value: number): AggregateValue {
    return Number.isFinite(value) ? doubleValue(value) : numberErrorValue;
}
