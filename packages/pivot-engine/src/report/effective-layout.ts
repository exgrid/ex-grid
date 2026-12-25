// The layout the engine asks and lays out for a layout that carries Label or Date Filters (ADR-0641, ADR-0882): each filtered
// field's placement with the Items that fail its filter as its Hidden Items, and no filter. The engine judges
// the labels — a Pivot Source only leaves Items out — so everything after this step reads Hidden Items alone.
// The C# engine's PivotEffectiveLayout.

import { ItemRef } from '../cube/cube';
import { pivotQuery, type PivotQuery } from '../cube/query';
import type { FieldMeta } from '../fields/pivot-field';
import { groupNamed, type PivotFieldGroup } from '../layout/field-group';
import { publicKeyId, type PivotItemKey } from '../items/item-key';
import { createPivotFieldPlacement, withLayout, type PivotFieldPlacement, type PivotLayout } from '../layout/pivot-layout';
import { localToday, passesDateFilter } from './date-filter';
import { passesLabelFilter } from './label-filter';
import { ItemLabels, type ResolvedOptions } from './labels';

/** The fields whose Items are judged one by one: those with a Label or a Date Filter, rows first and Filters last. */
export function itemFilteredPlacements(layout: PivotLayout): readonly PivotFieldPlacement[] {
    return [...layout.rows, ...layout.columns, ...layout.filters].filter(judgedByItem);
}

function judgedByItem(placement: PivotFieldPlacement): boolean {
    return placement.labelFilter !== undefined || placement.dateFilter !== undefined;
}

/** The day a report's periods are told from (ADR-0882): the one its options say, or the machine's own. */
export function todayOf(options: ResolvedOptions): string {
    return options.today ?? localToday();
}

/** The question whose answer lists a field's Items: the field alone in Rows, in the groups the layout gives it, nothing
 * hidden and no value. */
export function labelQuestion(field: string, groups: readonly PivotFieldGroup[] | undefined, maxLeaves: number): PivotQuery {
    const group = groupNamed(groups, field);
    return pivotQuery({ rows: [field], maxLeaves, ...(group === undefined ? {} : { groups: [group] }) });
}

/** The Items among `items` that fail the placement's Label or Date Filter, in their order: what the effective layout
 * hides of the field beside its Hidden Items. `today` is the day a period is told from. */
export function failingItems(placement: PivotFieldPlacement, items: readonly PivotItemKey[], meta: FieldMeta, options: ResolvedOptions, today: string): readonly PivotItemKey[] {
    const { labelFilter: filter, dateFilter: dates } = placement;
    if (filter === undefined && dates === undefined) throw new Error(`Internal: '${placement.field}' carries no filter of its Items to judge.`);
    const labels = new ItemLabels(options);
    return Object.freeze(items.filter(key => {
        if (dates !== undefined && !passesDateFilter(dates, key, today)) return true;
        if (filter === undefined) return false;
        const item = ItemRef.of(key);
        return !passesLabelFilter(filter, { label: labels.of(item, meta), isBlank: key.kind === 'blank', number: ItemLabels.numberOf(item, meta) }, options.culture.name);
    }));
}

/** The layout with each Label and Date Filter replaced by the Items `hidden` gives its field, hidden beside those its
 * Hidden Items name; a layout with neither is itself. A filtered field `hidden` does not name is refused: it would be shown unfiltered. */
export function effectiveLayout(layout: PivotLayout, hidden: ReadonlyMap<string, readonly PivotItemKey[]>): PivotLayout {
    if (itemFilteredPlacements(layout).length === 0) return layout;
    const resolve = (placements: readonly PivotFieldPlacement[]): readonly PivotFieldPlacement[] => Object.freeze(placements.map(placement => {
        if (!judgedByItem(placement)) return placement;
        const failing = hidden.get(placement.field);
        if (failing === undefined) throw new Error(`Internal: the filter of '${placement.field}' was not judged.`);
        const { labelFilter: _label, dateFilter: _date, ...rest } = placement;
        return createPivotFieldPlacement({ ...rest, hiddenItems: withItems(placement.hiddenItems, failing) });
    }));
    return withLayout(layout, { rows: resolve(layout.rows), columns: resolve(layout.columns), filters: resolve(layout.filters) });
}

/** The Items of both lists, each once. */
export function withItems(hidden: readonly PivotItemKey[], more: readonly PivotItemKey[]): readonly PivotItemKey[] {
    const held = new Set(hidden.map(publicKeyId));
    return [...hidden, ...more.filter(key => !held.has(publicKeyId(key)))];
}
