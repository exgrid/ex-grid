// The layout the engine asks and lays out for a layout that carries Label Filters (ADR-0641): each filtered
// field's placement with the Items that fail its filter as its Hidden Items, and no filter. The engine judges
// the labels — a Pivot Source only leaves Items out — so everything after this step reads Hidden Items alone.
// The C# engine's PivotEffectiveLayout.

import { ItemRef } from '../cube/cube';
import { pivotQuery, type PivotQuery } from '../cube/query';
import type { FieldMeta } from '../fields/pivot-field';
import { groupNamed, type PivotFieldGroup } from '../layout/field-group';
import type { PivotItemKey } from '../items/item-key';
import { createPivotFieldPlacement, withLayout, type PivotFieldPlacement, type PivotLayout } from '../layout/pivot-layout';
import { passesLabelFilter } from './label-filter';
import { ItemLabels, type ResolvedOptions } from './labels';

/** The row and column fields that carry a Label Filter, rows first. */
export function labelFilteredPlacements(layout: PivotLayout): readonly PivotFieldPlacement[] {
    return [...layout.rows, ...layout.columns].filter(placement => placement.labelFilter !== undefined);
}

/** The question whose answer lists a field's Items: the field alone in Rows, in the groups the layout gives it, nothing
 * hidden and no value. */
export function labelQuestion(field: string, groups: readonly PivotFieldGroup[] | undefined, maxLeaves: number): PivotQuery {
    const group = groupNamed(groups, field);
    return pivotQuery({ rows: [field], maxLeaves, ...(group === undefined ? {} : { groups: [group] }) });
}

/** The Items among `items` that fail the placement's Label Filter, in their order: what the effective layout
 * hides of the field. */
export function failingItems(placement: PivotFieldPlacement, items: readonly PivotItemKey[], meta: FieldMeta, options: ResolvedOptions): readonly PivotItemKey[] {
    const filter = placement.labelFilter;
    if (filter === undefined) throw new Error(`Internal: '${placement.field}' carries no Label Filter to judge.`);
    const labels = new ItemLabels(options);
    return Object.freeze(items.filter(key => {
        const item = ItemRef.of(key);
        return !passesLabelFilter(filter, { label: labels.of(item, meta), isBlank: key.kind === 'blank', number: ItemLabels.numberOf(item, meta) }, options.culture.name);
    }));
}

/** The layout with each Label Filter replaced by the Hidden Items `hidden` gives its field; a layout with no
 * Label Filter is itself. A filtered field `hidden` does not name is refused: it would be shown unfiltered. */
export function effectiveLayout(layout: PivotLayout, hidden: ReadonlyMap<string, readonly PivotItemKey[]>): PivotLayout {
    if (labelFilteredPlacements(layout).length === 0) return layout;
    const resolve = (placements: readonly PivotFieldPlacement[]): readonly PivotFieldPlacement[] => Object.freeze(placements.map(placement => {
        if (placement.labelFilter === undefined) return placement;
        const failing = hidden.get(placement.field);
        if (failing === undefined) throw new Error(`Internal: the Label Filter of '${placement.field}' was not judged.`);
        if (placement.hiddenItems.length > 0) {
            throw new Error(`'${placement.field}' carries Hidden Items and a Label Filter; a field carries one filter at a time (ADR-0641).`);
        }
        const { labelFilter: _judged, ...rest } = placement;
        return createPivotFieldPlacement({ ...rest, hiddenItems: failing });
    }));
    return withLayout(layout, { rows: resolve(layout.rows), columns: resolve(layout.columns) });
}
