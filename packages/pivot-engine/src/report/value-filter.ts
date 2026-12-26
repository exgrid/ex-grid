// Value Filters and Top 10 (ADR-0641): the engine judges them, a Pivot Source only leaves out. Each filter is judged
// from an answer of its own, the filtered field's axis down to it with the other axis at its grand total, under
// the Report Filters and every field's Hidden Items and judged filters; fields on the axes apply outermost first,
// the rows before the columns, each on what the ones before it left. A filter on the outermost field of its axis
// hides Items; one on a field below hides Item paths, one list a parent, which the question carries as
// `hiddenPaths`. The C# engine's PivotValueFilters.

import { cubeParts, readValueField, type AxisNode, type PivotCube } from '../cube/cube';
import { hiddenPathsOf, queryForLayout, withHiddenPaths, type PivotQuery, type PivotQueryField } from '../cube/query';
import { computedBy } from '../layout/calculated-field';
import type { PivotItemKey } from '../items/item-key';
import {
    createPivotFieldPlacement, createPivotLayout, withLayout, type PivotFieldPlacement, type PivotLayout, type PivotValueFilter,
} from '../layout/pivot-layout';
import { elementAt } from '../must';
import { withItems } from './effective-layout';

/** Whether the layout carries a Value Filter on a row or column field. */
export function hasValueFilters(layout: PivotLayout): boolean {
    return [...layout.rows, ...layout.columns].some(placement => placement.valueFilter !== undefined);
}

/** One Value Filter to judge: its field's axis and place there. */
export interface ValueFilterStep {
    readonly axis: 'rows' | 'columns';
    readonly level: number;
}

/** The Value Filters of a layout in the order they apply: the rows' outermost first, then the columns'. */
export function valueFilterSteps(layout: PivotLayout): readonly ValueFilterStep[] {
    const steps: ValueFilterStep[] = [];
    for (const axis of ['rows', 'columns'] as const) {
        layout[axis].forEach((placement, level) => {
            if (placement.valueFilter !== undefined) steps.push(Object.freeze({ axis, level }));
        });
    }
    return Object.freeze(steps);
}

function bare(placement: PivotFieldPlacement): PivotFieldPlacement {
    const { valueFilter, labelFilter: _label, dateFilter: _date, showItemsWithNoData, ...rest } = placement;
    return createPivotFieldPlacement(valueFilter === undefined && showItemsWithNoData === true ? { ...rest, showItemsWithNoData } : rest);
}

/**
 * The question a step's filter is judged from, asked of `working`: the layout as judged so far, its Label Filters
 * already Hidden Items. The filtered axis down to the field; the other axis down to its deepest field that hides
 * Item paths, or none; every other field that hides Items, and the hiding Report Filters, in Filters; the Value
 * Field's field alone in Values.
 */
export function valueFilterQuestion(working: PivotLayout, step: ValueFilterStep, maxLeaves: number): { readonly layout: PivotLayout; readonly query: PivotQuery } {
    const placement = elementAt(working[step.axis], step.level);
    const filter = placement.valueFilter;
    if (filter === undefined) throw new Error(`Internal: '${placement.field}' carries no Value Filter to judge.`);
    const valueField = working.values[filter.value];
    if (valueField === undefined) throw new Error(`'${placement.field}' is filtered by Value Field ${filter.value}, and the layout has ${working.values.length} (ADR-0641).`);
    const other = step.axis === 'rows' ? 'columns' : 'rows';
    const deepest = working[other].reduce((at, each, level) => (hiddenPathsOf(working, each.field).length > 0 ? level : at), -1);
    const own = working[step.axis].slice(0, step.level + 1).map(bare);
    const across = working[other].slice(0, deepest + 1).map(bare);
    const filters = [
        ...working.filters,
        ...working[step.axis].slice(step.level + 1).map(bare),
        ...working[other].slice(deepest + 1).map(bare),
    ].filter(each => each.hiddenItems.length > 0);
    const asked = createPivotLayout({
        rows: step.axis === 'rows' ? own : across,
        columns: step.axis === 'rows' ? across : own,
        filters,
        values: [{
            field: valueField.field, aggregation: valueField.aggregation,
            ...(valueField.customAggregation === undefined ? {} : { customAggregation: valueField.customAggregation }),
        }],
        ...(working.groups === undefined ? {} : { groups: working.groups }),
        ...(working.calculatedFields === undefined ? {} : { calculatedFields: working.calculatedFields }),
    });
    const paths = new Map([...own, ...across].map(each => [each.field, hiddenPathsOf(working, each.field)] as const));
    const layout = withHiddenPaths(asked, paths);
    return Object.freeze({ layout, query: queryForLayout(layout, maxLeaves) });
}

/** The Item paths a step's filter hides, from the cube of the answer to {@link valueFilterQuestion}: each the Items
 * of the filtered axis from the outermost down to the field's. */
export function failingPaths(working: PivotLayout, step: ValueFilterStep, cube: PivotCube): readonly (readonly PivotItemKey[])[] {
    const placement = elementAt(working[step.axis], step.level);
    const filter = placement.valueFilter;
    if (filter === undefined) throw new Error(`Internal: '${placement.field}' carries no Value Filter to judge.`);
    const valueField = elementAt(working.values, filter.value);
    const parts = cubeParts(cube);
    const axis = step.axis === 'rows' ? parts.rows : parts.columns;
    const otherRoot = step.axis === 'rows' ? parts.columns.root : parts.rows.root;
    const computed = computedBy(working, valueField);
    const figure = (node: AxisNode): number | undefined => {
        const read = step.axis === 'rows' ? readValueField(parts, node, otherRoot, valueField, computed) : readValueField(parts, otherRoot, node, valueField, computed);
        return read.kind === 'number' ? read.number : undefined;
    };
    const failing: (readonly PivotItemKey[])[] = [];
    // Each parent's children at the field's level are judged together: Top 10 keeps a count under each parent.
    const parents: AxisNode[] = [axis.root];
    for (let level = 0; level < step.level; level++) {
        const next = parents.flatMap(parent => axis.childrenOf(parent));
        parents.length = 0;
        parents.push(...next);
    }
    for (const parent of parents) {
        const siblings = axis.childrenOf(parent);
        const kept = keptSiblings(filter, siblings.map(figure));
        siblings.forEach((sibling, i) => {
            if (!elementAt(kept, i)) failing.push(pathOf(sibling));
        });
    }
    return Object.freeze(failing);
}

function pathOf(node: AxisNode): readonly PivotItemKey[] {
    const keys: PivotItemKey[] = [];
    for (let at: AxisNode | undefined = node; at?.item !== undefined; at = at.parent) keys.unshift(at.item.publicKey);
    return Object.freeze(keys);
}

/**
 * Which of a parent's children a Value Filter keeps, by their figures (ADR-0641): a figure that is not a number
 * passes no comparison and is never kept by Top 10. A comparison judges each alone, a between including both
 * bounds in either order. Top 10 orders them, the largest first for `top` and the smallest first for `bottom`, and
 * keeps a count of Items, or Items until their figures reach a percentage of the children's total or a sum, the
 * one that reaches it included; every Item that shares the last place kept is kept too.
 */
export function keptSiblings(filter: PivotValueFilter, figures: readonly (number | undefined)[]): readonly boolean[] {
    const { comparison, operand } = filter;
    if (comparison !== 'top' && comparison !== 'bottom') {
        return Object.freeze(figures.map(figure => figure !== undefined && compares(filter, figure)));
    }
    const top = comparison === 'top';
    const ranked = figures.map((figure, at) => ({ figure, at })).filter((entry): entry is { figure: number; at: number } => entry.figure !== undefined)
        .toSorted((a, b) => (top ? b.figure - a.figure : a.figure - b.figure));
    let taken = 0;
    if (filter.basis === 'items') {
        taken = Math.min(operand, ranked.length);
    } else {
        const target = filter.basis === 'percent' ? ranked.reduce((sum, entry) => sum + entry.figure, 0) * operand / 100 : operand;
        let reached = 0;
        while (taken < ranked.length) {
            reached += elementAt(ranked, taken).figure;
            taken++;
            if (reached >= target) break;
        }
    }
    const kept = figures.map(() => false);
    if (taken === 0) return Object.freeze(kept);
    const last = elementAt(ranked, taken - 1).figure;
    for (const entry of ranked) {
        if (top ? entry.figure >= last : entry.figure <= last) kept[entry.at] = true;
    }
    return Object.freeze(kept);
}

function compares(filter: PivotValueFilter, figure: number): boolean {
    const { operand } = filter;
    const low = Math.min(operand, filter.operand2 ?? operand);
    const high = Math.max(operand, filter.operand2 ?? operand);
    switch (filter.comparison) {
        case 'equals': return figure === operand;
        case 'doesNotEqual': return figure !== operand;
        case 'greaterThan': return figure > operand;
        case 'greaterThanOrEqual': return figure >= operand;
        case 'lessThan': return figure < operand;
        case 'lessThanOrEqual': return figure <= operand;
        case 'between': return figure >= low && figure <= high;
        case 'notBetween': return figure < low || figure > high;
        case 'top':
        case 'bottom':
            throw new Error('Internal: Top 10 is not a comparison.');
        default: {
            const unknown: never = filter.comparison;
            throw new Error(`Unknown Value Filter comparison (${String(unknown)}).`);
        }
    }
}

/** `working` with a step's filter replaced by what it hides: Hidden Items for the outermost field of its axis,
 * Item paths below it. */
export function withJudged(working: PivotLayout, step: ValueFilterStep, failing: readonly (readonly PivotItemKey[])[]): PivotLayout {
    const placements = [...working[step.axis]];
    const placement = elementAt(placements, step.level);
    // Judged, it shows only Items with a value: those with no data have none to pass by (ADR-0885).
    const { valueFilter: _judged, showItemsWithNoData: _shown, ...rest } = placement;
    const paths = new Map([...working.rows, ...working.columns].map(each => [each.field, hiddenPathsOf(working, each.field)] as const));
    if (step.level === 0) {
        placements[0] = createPivotFieldPlacement({ ...rest, hiddenItems: withItems(placement.hiddenItems, failing.map(path => elementAt(path, 0))) });
    } else {
        placements[step.level] = createPivotFieldPlacement(rest);
        paths.set(placement.field, failing);
    }
    return withHiddenPaths(withLayout(working, { [step.axis]: Object.freeze(placements) }), paths);
}

/** The fields that carry a Label, a Date or a Value Filter, rows first and Filters last. */
export function filteredPlacements(layout: PivotLayout): readonly PivotFieldPlacement[] {
    return [...layout.rows, ...layout.columns, ...layout.filters].filter(isFiltered);
}

function isFiltered(placement: PivotFieldPlacement): boolean {
    return placement.labelFilter !== undefined || placement.dateFilter !== undefined || placement.valueFilter !== undefined;
}

/** What a judged layout hides of each field `layout` filters (ADR-0641): its Hidden Items, and its Item paths
 * where a Value Filter below the outermost field hides those. */
export function judgedHiding(layout: PivotLayout, judged: PivotLayout): readonly PivotQueryField[] {
    return Object.freeze(filteredPlacements(layout).map(filtered => {
        const placement = [...judged.rows, ...judged.columns, ...judged.filters].find(each => each.field === filtered.field);
        if (placement === undefined) throw new Error(`Internal: the report was laid out without '${filtered.field}'.`);
        const paths = hiddenPathsOf(judged, filtered.field);
        return Object.freeze(paths.length === 0
            ? { field: filtered.field, hiddenItems: placement.hiddenItems }
            : { field: filtered.field, hiddenItems: placement.hiddenItems, hiddenPaths: paths });
    }));
}

/** The layout judged as `hiding` says (ADR-0641): each filtered field with no filter, and what `hiding` gives it
 * hidden. A filtered field `hiding` does not name is refused: it would be shown unfiltered. */
export function layoutJudgedAs(layout: PivotLayout, hiding: readonly PivotQueryField[]): PivotLayout {
    const given = new Map(hiding.map(field => [field.field, field] as const));
    const paths = new Map<string, readonly (readonly PivotItemKey[])[]>();
    const resolve = (placements: readonly PivotFieldPlacement[]): readonly PivotFieldPlacement[] => Object.freeze(placements.map(placement => {
        if (!isFiltered(placement)) return placement;
        const judged = given.get(placement.field);
        if (judged === undefined) throw new Error(`Internal: the filter of '${placement.field}' was not judged.`);
        if (judged.hiddenPaths !== undefined) paths.set(placement.field, judged.hiddenPaths);
        return createPivotFieldPlacement({ ...bare(placement), hiddenItems: judged.hiddenItems });
    }));
    return withHiddenPaths(withLayout(layout, { rows: resolve(layout.rows), columns: resolve(layout.columns), filters: resolve(layout.filters) }), paths);
}

/** The layout with its Label and Value Filters taken off and nothing hidden in their place: its fields, collapse
 * and orders, for a caller that reads only those. */
export function withoutJudgedFilters(layout: PivotLayout): PivotLayout {
    return layoutJudgedAs(layout, filteredPlacements(layout).map(placement => ({ field: placement.field, hiddenItems: [] })));
}
