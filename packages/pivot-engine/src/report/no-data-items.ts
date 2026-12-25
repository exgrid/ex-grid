// The Items with no data (ADR-0885): what a field that shows them lays out beside the Items its records carry, and the cube
// with those Items in its trees. The cube's cells are not touched: a node added here has none, so every figure under it
// reads as no value. The C# engine's PivotNoDataItems.

import { AxisNode, cubeParts, filledCube, ItemRef, unfilledCube, type CubeAxis, type PivotCube } from '../cube/cube';
import type { FieldMeta } from '../fields/pivot-field';
import { ItemKeys, fromPublicKey, keyIdOf, toPublicKey, type ItemKey, type PivotItemKey } from '../items/item-key';
import { itemKeyOfValue, readRecordValue } from '../items/record-value';
import type { PivotFieldPlacement, PivotLayout } from '../layout/pivot-layout';
import { elementAt } from '../must';
import { pieceUnits } from '../source/slicing';
import { CollapseState } from './report';

/** The fields of Rows and Columns that show their Items with no data, rows first. One with a Value Filter does not: the
 * filter keeps only Items with a value it can judge. */
export function noDataPlacements(layout: PivotLayout): readonly PivotFieldPlacement[] {
    return [...layout.rows, ...layout.columns].filter(showsNoData);
}

function showsNoData(placement: PivotFieldPlacement): boolean {
    return placement.showItemsWithNoData === true && placement.valueFilter === undefined;
}

/**
 * Every Item a field that shows its Items with no data has: those `items` its data carries, those it declares an order for,
 * and the ones between: each group of a field in groups, and each month, quarter or year of a field that is a part of a
 * date. `undefined` past `limit` of them.
 */
export function everyItem(meta: FieldMeta, items: readonly PivotItemKey[], limit: number): readonly PivotItemKey[] | undefined {
    const keys = items.map(fromPublicKey);
    const between = meta.grouping === undefined ? partsBetween(meta, keys) : meta.grouping.groupsBetween(keys, limit);
    if (between === undefined) return undefined;
    const held = new Set(keys.map(keyIdOf));
    const every = [...items];
    for (const key of [...meta.field.itemOrder.map(value => itemKeyOfValue(readRecordValue(value))), ...between]) {
        const id = keyIdOf(key);
        if (held.has(id)) continue;
        held.add(id);
        every.push(toPublicKey(key));
    }
    return every.length > limit ? undefined : Object.freeze(every);
}

function partsBetween(meta: FieldMeta, keys: readonly ItemKey[]): readonly ItemKey[] {
    switch (meta.field.datePart) {
        case undefined: return [];
        case 'quarter': return numbers(1, 4);
        case 'month': return numbers(1, 12);
        case 'year': {
            const years = keys.filter(key => key.kind === 'number').map(key => key.number);
            return years.length === 0 ? [] : numbers(Math.min(...years), Math.max(...years));
        }
        default: throw new RangeError(`Unknown PivotDatePart '${String(meta.field.datePart satisfies never)}'.`);
    }
}

function numbers(first: number, last: number): readonly ItemKey[] {
    return Array.from({ length: last - first + 1 }, (_, i) => ItemKeys.number(first + i));
}

/**
 * The cube with every Item of `items`, by field, that no Hidden Item hides under each parent the layout shows expanded, its
 * children the same way. `undefined` where that would add more than `limit` Items to an axis: they are refused, never cut.
 */
export function* withNoDataItems(cube: PivotCube, layout: PivotLayout, items: ReadonlyMap<string, readonly PivotItemKey[]>, limit: number): Generator<void, PivotCube | undefined> {
    const base = unfilledCube(cube);
    const parts = cubeParts(base);
    const rows = yield* filled(parts.rows, layout.rows, items, limit);
    const columns = rows === undefined ? undefined : yield* filled(parts.columns, layout.columns, items, limit);
    return rows === undefined || columns === undefined ? undefined : filledCube(base, rows, columns);
}

function* filled(axis: CubeAxis, placements: readonly PivotFieldPlacement[], items: ReadonlyMap<string, readonly PivotItemKey[]>, limit: number): Generator<void, CubeAxis | undefined> {
    // Each level's Items to lay out, one reference an Item, or none for a field that shows only those with data.
    const levels = placements.map(placement => {
        if (!showsNoData(placement)) return undefined;
        const every = items.get(placement.field);
        if (every === undefined) throw new Error(`Internal: the Items of '${placement.field}' were not asked for.`);
        const hidden = new Set(placement.hiddenItems.map(key => keyIdOf(fromPublicKey(key))));
        return every.map(key => ItemRef.of(key)).filter(item => !hidden.has(keyIdOf(item.key))).map(item => ({ item, id: keyIdOf(item.key) }));
    });
    const last = levels.findLastIndex(level => level !== undefined);
    if (last < 0) return axis;
    const collapse = placements.map(placement => new CollapseState(placement));
    const added: AxisNode[] = [];
    const children = new Map<number, readonly AxisNode[]>();
    const pending = [axis.root];
    let units = 0;
    for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
        const level = node.level + 1;
        const held = node.id < axis.size ? axis.childrenOf(node) : [];
        const every = levels[level];
        let under = held;
        if (every !== undefined) {
            const present = new Set(held.map(child => keyIdOf(itemOf(child).key)));
            const missing = every.filter(({ id }) => !present.has(id));
            if (added.length + missing.length > limit) return undefined;
            const parent = node;
            under = Object.freeze([...held, ...missing.map(({ item }) => {
                const child = new AxisNode(axis.size + added.length, level, parent, item);
                added.push(child);
                return child;
            })]);
            children.set(node.id, under);
        }
        units += 1 + under.length;
        if (level < last) {
            const state = elementAt(collapse, level);
            for (const child of under) if (!state.isCollapsed(itemOf(child))) pending.push(child);
        }
        if (units >= pieceUnits) {
            units = 0;
            yield;
        }
    }
    return new FilledAxis(axis, added, children, levels.map(level => level !== undefined && level.length > 0));
}

// An axis with the Items with no data among its own: the nodes added have ids past the axis's, which no cell names.
class FilledAxis implements CubeAxis {
    readonly root: AxisNode;
    readonly size: number;
    readonly #axis: CubeAxis;
    readonly #added: readonly AxisNode[];
    readonly #children: ReadonlyMap<number, readonly AxisNode[]>;
    readonly #lists: readonly boolean[];

    constructor(axis: CubeAxis, added: readonly AxisNode[], children: ReadonlyMap<number, readonly AxisNode[]>, lists: readonly boolean[]) {
        this.root = axis.root;
        this.size = axis.size + added.length;
        this.#axis = axis;
        this.#added = added;
        this.#children = children;
        this.#lists = lists;
    }

    node(id: number): AxisNode {
        return id < this.#axis.size ? this.#axis.node(id) : elementAt(this.#added, id - this.#axis.size);
    }

    nodeOf(node: AxisNode): AxisNode {
        return node.id < this.#axis.size ? this.#axis.nodeOf(node) : node;
    }

    childrenOf(node: AxisNode): readonly AxisNode[] {
        const children = this.#children.get(node.id);
        if (children !== undefined) return children;
        return node.id < this.#axis.size ? this.#axis.childrenOf(node) : [];
    }

    // No record carries the Item, and the field below shows only Items some record carries: nothing is under it, collapsed
    // or not.
    isBare(node: AxisNode): boolean {
        return node.id >= this.#axis.size && this.#lists[node.level + 1] !== true;
    }
}

function itemOf(node: AxisNode): ItemRef {
    if (node.item === undefined) throw new Error('Internal: the root has no Item.');
    return node.item;
}
