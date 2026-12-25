// The dropdowns on the report's headers (ADR-0912), Excel's "Row Labels ▾" and "Column Labels ▾": which fields one stands
// for, what its button shows, which of a field's commands its menu holds, and how a change made there reaches a pending
// layout. The grid draws the buttons as Header Buttons (ADR-0911); the menu and its panels are the pivot's.

import type { GridHeaderButton, GridHeaderPlace } from '@ex-grid/core';
import { filtersCarried, type PivotFieldPlacement, type PivotLayout, type PivotReportMetadata } from '@ex-grid/pivot-engine';
import type { EntryMenuCommand } from './entry-menu';

/** The `id` of the Header Group over the label columns, which carries the column fields' dropdown. */
export const columnLabelsGroup = 'ex-pivot-column-labels';

/** The fields a header's dropdown stands for, outermost first: one row field of the outline and tabular forms, every row
 * field of the Compact form's one label column, or every column field. */
export interface HeaderFields {
    readonly area: 'rows' | 'columns';
    readonly fields: readonly string[];
}

/** What the dropdown at `place` stands for in the report `metadata` describes; `undefined` where a header carries none. */
export function headerFieldsAt({ labelColumns, layout }: PivotReportMetadata, place: GridHeaderPlace): HeaderFields | undefined {
    if (place.group !== undefined) {
        return place.group === columnLabelsGroup ? { area: 'columns', fields: layout.columns.map(placement => placement.field) } : undefined;
    }
    const label = labelColumns.find(({ name }) => name === place.column);
    if (label === undefined) return undefined;
    if (label.field !== undefined) return { area: 'rows', fields: [label.field] };
    // Σ Values's own label column in the outline and tabular forms stands for no field.
    return layout.form === 'compact' && layout.rows.length > 0 ? { area: 'rows', fields: layout.rows.map(placement => placement.field) } : undefined;
}

/** What a dropdown's button shows: the funnel while a field it stands for carries a filter, and an arrow for the first that
 * is in another order than ascending by its Items, the order a field has until the user gives it one. */
export function headerButtonOf(layout: PivotLayout, { area, fields }: HeaderFields, label: string, expanded: boolean): GridHeaderButton {
    const placements = layout[area].filter(placement => fields.includes(placement.field));
    const sorted = placements.find(({ sort }) => sort.direction === 'descending' || sort.byValue !== undefined);
    return Object.freeze({
        label, expanded, filtered: placements.some(placement => filtersCarried(placement) > 0), ...(sorted === undefined ? {} : { sorted: sorted.sort.direction }),
    });
}

const sortsAndFilters: ReadonlySet<string> = new Set([
    'sort-ascending', 'sort-descending', 'clear-filter', 'label-filters', 'date-filters', 'value-filters', 'top-10', 'filter-items',
]);

/** A field's commands under a header, as Excel's dropdown has them: those that sort and filter. */
export function headerCommands(commands: readonly EntryMenuCommand[]): readonly EntryMenuCommand[] {
    return commands.filter(command => sortsAndFilters.has(command.id));
}

/**
 * `made`, a change of `field`'s order and filters taken against `against`, carried to `now`. The layout it was taken against
 * becomes `made` itself; a pending layout, which Defer Layout Update holds, takes the field's order and filters alone. One that
 * no longer has the field on an axis, or whose Value Fields are others while the change reads one of them, stays as it is: a
 * place among the Value Fields names another there.
 */
export function carriedTo(now: PivotLayout, against: PivotLayout, made: PivotLayout, field: string): PivotLayout | undefined {
    if (now === against) return made;
    const from = [...made.rows, ...made.columns].find(placement => placement.field === field);
    if (from === undefined) throw new Error(`Internal: a header's change left '${field}' on no axis.`);
    if ((from.valueFilter !== undefined || from.sort.byValue !== undefined) && now.values !== against.values) return undefined;
    const carry = (placement: PivotFieldPlacement): PivotFieldPlacement => {
        if (placement.field !== field) return placement;
        const { labelFilter: _label, valueFilter: _value, dateFilter: _date, ...rest } = placement;
        return Object.freeze({
            ...rest, sort: from.sort, hiddenItems: from.hiddenItems,
            ...(from.labelFilter === undefined ? {} : { labelFilter: from.labelFilter }),
            ...(from.valueFilter === undefined ? {} : { valueFilter: from.valueFilter }),
            ...(from.dateFilter === undefined ? {} : { dateFilter: from.dateFilter }),
        });
    };
    const on = (['rows', 'columns'] as const).find(area => now[area].some(placement => placement.field === field));
    return on === undefined ? undefined : Object.freeze({ ...now, [on]: Object.freeze(now[on].map(carry)) });
}
