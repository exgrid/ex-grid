// A placed field's menu (ADR-0061): the commands the Razor component's ExPivot.MenuFor builds, in its order and
// under its ids, each enabled only where it would change something. Each says what it does as the next layout,
// taken against the layout the menu was drawn from, as a gesture in the Field List does (spine rule 6), and where
// the entry it was opened on stands in that layout, which the keyboard goes back to.
//
// Filter…, Label Filters…, Date Filters…, Value Filters…, Top 10…, Group…, Field Settings…, Value Field Settings… and Conditional
// Formatting… open a panel in the menu's place; Clear Filter takes everything that filters a field away (ADR-0641, ADR-0882).

import {
    clearFilters, entriesIn, filtersCarried, isPivotTimeline, isValuesPseudoField, moveEntry, placementOf, placementsIn, pivotFieldsUnder, removeEntry, setFieldCollapsed, setGrouping, setShowItemsWithNoData, setSlicer, setSort,
    valuesPseudoField, type PivotArea, type PivotEntry, type PivotField, type PivotLayout, type PivotSlicer,
} from '@ex-grid/pivot-engine';
import { fieldOf, lastFieldPlace, sameEntry, type FieldListEdit } from './field-list';
import type { PivotMenuCommand } from './menu';
import { defined, elementAt } from './must';
import type { PivotScreenWords } from './words';

/** What a field's menu is drawn from. */
export interface EntryMenuModel {
    /** The pane's layout, which the menu's commands are taken against. */
    readonly layout: PivotLayout;
    /** The fields the source offers. */
    readonly fields: readonly PivotField[];
    /** Whether the source sorts its records into groups: Group… is disabled where it does not (ADR-0783). */
    readonly groupsFields: boolean;
    /** The words. */
    readonly words: PivotScreenWords;
}

/** A command's change: the layout it makes, and where the entry its menu was opened on stands in that layout, or
 * `undefined` when its field left the Areas. */
export interface EntryMenuEdit extends FieldListEdit {
    readonly entry: PivotEntry | undefined;
}

/** A panel a field's menu opens. */
export type EntryPanel = 'filter-items' | 'label-filters' | 'date-filters' | 'value-filters' | 'top-10' | 'group' | 'field-settings' | 'value-field-settings' | 'conditional-formats';

/** One command of a field's menu: what it is, and the change it makes when pressed, or the panel it opens. */
export interface EntryMenuCommand extends Omit<PivotMenuCommand, 'invoke'> {
    readonly does: { readonly edit: () => EntryMenuEdit } | { readonly panel: EntryPanel };
}

/** Where `field` stands in `layout`, for the keyboard to go back to: at `near`, the entry a menu was opened on, if it
 * still stands for the field, else in Values beside it, else in the axis or Filters Area it is placed in, else in
 * Values; Σ Values (no field) on its axis while two Value Fields hold it there. `undefined` once it left the Areas. */
export function entryOfField(layout: PivotLayout, field: string | undefined, near: PivotEntry): PivotEntry | undefined {
    if (field === undefined) return layout.values.length >= 2 ? valuesPseudoField(layout.valuesAxis) : undefined;
    const inValues = layout.values.findIndex(value => value.field === field);
    if (near.area === 'values' && inValues >= 0) return layout.values[near.index]?.field === field ? near : { area: 'values', index: inValues };
    return placementOf(layout, field) ?? (inValues >= 0 ? { area: 'values', index: inValues } : undefined);
}

/** The source's field Group… and Ungroup are of, for a field a layout places (ADR-0783): the field itself, or the one its
 * group is made of. `undefined` where it is not grouped so: text, a Boolean, a part of a date. */
export function groupableField(layout: PivotLayout, fields: readonly PivotField[], name: string): PivotField | undefined {
    const source = layout.groups?.find(group => group.name === name)?.field;
    const field = defined(fields.find(f => f.name === (source === undefined ? name : source)), `the field '${name}'`);
    return (field.type === 'number' || field.type === 'date') && field.datePart === undefined ? field : undefined;
}

/** Whether a layout groups a field of the source. */
export function isGrouped(layout: PivotLayout, field: PivotField): boolean {
    return layout.groups?.some(group => group.field === field.name) === true;
}

/** The commands of the menu of `entry`. */
export function entryMenuCommands(model: EntryMenuModel, entry: PivotEntry): readonly EntryMenuCommand[] {
    const { layout, fields, words } = model;
    const commands: EntryMenuCommand[] = [];
    const add = (id: string, enabled: boolean, edit: () => EntryMenuEdit): void => {
        commands.push(Object.freeze({ id, label: words.word(id), enabled, does: Object.freeze({ edit }) }));
    };
    const opens = (panel: EntryPanel, enabled: boolean): void => {
        commands.push(Object.freeze({ id: panel, label: words.word(panel), enabled, does: Object.freeze({ panel }) }));
    };
    const edit = (next: PivotLayout, at: PivotEntry | undefined, moved?: { readonly field: string; readonly area: PivotArea }): EntryMenuEdit =>
        ({ layout: next, against: layout, moved, entry: at });

    // Within its Area an entry moves among the entries as the pane shows them, Σ Values one of them (ADR-0782): a field
    // moved down past Σ Values stands inside its blocks.
    const count = entriesIn(layout, entry.area).length;
    const at = entriesIn(layout, entry.area).findIndex(placed => sameEntry(placed, entry));
    const moves = (within: (place: number) => EntryMenuEdit): void => {
        add('move-up', at > 0, () => within(at - 1));
        add('move-down', at < count - 1, () => within(at + 2));
        add('move-to-beginning', at > 0, () => within(0));
        add('move-to-end', at < count - 1, () => within(count));
    };

    if (isValuesPseudoField(entry)) {
        // Σ Values moves within and between Rows and Columns only (ADR-0060, ADR-0782), and goes innermost in the other.
        const onRows = layout.valuesAxis === 'rows';
        moves(place => edit(moveEntry(layout, entry, entry.area, place, undefined), entry));
        add('move-to-rows', !onRows, () => edit(moveEntry(layout, entry, 'rows', lastFieldPlace(layout, 'rows'), undefined), valuesPseudoField('rows')));
        add('move-to-columns', onRows, () => edit(moveEntry(layout, entry, 'columns', lastFieldPlace(layout, 'columns'), undefined), valuesPseudoField('columns')));
        return Object.freeze(commands);
    }

    const name = fieldOf(layout, entry);
    const field = defined(pivotFieldsUnder(fields, layout.groups, layout.calculatedFields).find(f => f.name === name), `the field '${name}'`);
    // Moved to another Area, the entry stands last among the fields there, where a field already in that Area is moved to
    // (moveEntry).
    const to = (area: PivotArea): EntryMenuEdit => {
        const next = moveEntry(layout, entry, area, lastFieldPlace(layout, area), field);
        const index = area === 'values' ? next.values.length - 1 : placementsIn(next, area).findIndex(placement => placement.field === name);
        return edit(next, { area, index }, { field: name, area });
    };
    moves(place => {
        const next = moveEntry(layout, entry, entry.area, place, field);
        const index = entry.area === 'values' ? (place > at ? place - 1 : place) : placementsIn(next, entry.area).findIndex(placement => placement.field === name);
        return edit(next, { area: entry.area, index }, { field: name, area: entry.area });
    });
    // A calculated field stands in Values alone (ADR-0914).
    const values = field.calculated !== undefined;
    add('move-to-filters', entry.area !== 'filters' && !values, () => to('filters'));
    add('move-to-rows', entry.area !== 'rows' && !values, () => to('rows'));
    add('move-to-columns', entry.area !== 'columns' && !values, () => to('columns'));
    add('move-to-values', entry.area !== 'values', () => to('values'));
    // Removed from one Area, a field may still stand in another: Values beside Rows.
    add('remove-field', true, () => {
        const next = removeEntry(layout, entry);
        return edit(next, entryOfField(next, name, entry));
    });
    if (entry.area === 'values') {
        opens('value-field-settings', true);
        opens('conditional-formats', true);
    }
    // Excel's Date Filters, for a field of dates that is in no groups (ADR-0882).
    const dates = field.type === 'date' && field.datePart === undefined && layout.groups?.some(group => group.name === name) !== true;
    // Excel's Add as Slicer (ADR-0881), for a field that filters: any but one in Values.
    const slicer = (): void => {
        const shown = elementAt(placementsIn(layout, entry.area), entry.index).slicer;
        const sets = (id: string, kind: PivotSlicer | undefined): void => { add(id, true, () => edit(setSlicer(layout, name, kind), entry)); };
        if (shown === 'buttons') sets('remove-slicer', undefined);
        else sets('add-slicer', 'buttons');
        // Excel's Add as Timeline, by months first, for a field of dates (ADR-0883).
        if (isPivotTimeline(shown)) sets('remove-timeline', undefined);
        else if (dates) sets('add-timeline', 'months');
    };
    const clears = (): void => {
        const carries = filtersCarried(elementAt(placementsIn(layout, entry.area), entry.index)) > 0;
        add('clear-filter', carries, () => edit(clearFilters(layout, name), entry));
    };
    if (entry.area === 'filters') {
        if (dates) {
            clears();
            opens('date-filters', true);
        }
        opens('filter-items', true);
        slicer();
    }
    if (entry.area !== 'rows' && entry.area !== 'columns') return Object.freeze(commands);

    const placement = elementAt(placementsIn(layout, entry.area), entry.index);
    const bySort = (direction: 'ascending' | 'descending'): boolean => placement.sort.direction === direction && placement.sort.byValue === undefined;
    add('sort-ascending', !bySort('ascending'), () => edit(setSort(layout, name, { direction: 'ascending' }), entry));
    add('sort-descending', !bySort('descending'), () => edit(setSort(layout, name, { direction: 'descending' }), entry));
    // Excel's order under a row field's dropdown: Clear Filter, Label Filters, Date Filters, Value Filters (Top 10 among
    // them), then the Items (ADR-0641).
    clears();
    opens('label-filters', true);
    if (dates) opens('date-filters', true);
    // A Value Filter reads a Value Field: with none in the layout there is nothing to compare.
    opens('value-filters', layout.values.length > 0);
    opens('top-10', layout.values.length > 0);
    opens('filter-items', true);
    slicer();
    // The innermost field has nothing under its Items to collapse (ADR-0060).
    const outer = entry.index < placementsIn(layout, entry.area).length - 1;
    const toggled = placement.toggledItems.length > 0;
    add('expand-field', outer && (placement.collapsed || toggled), () => edit(setFieldCollapsed(layout, name, false), entry));
    add('collapse-field', outer && (!placement.collapsed || toggled), () => edit(setFieldCollapsed(layout, name, true), entry));
    // Excel's Group… and Ungroup, for a field of numbers or dates (ADR-0783). Ungrouped, a field that was only a group is
    // gone, and the keyboard goes to the field it was made of.
    const groupable = groupableField(layout, fields, name);
    if (groupable !== undefined) {
        opens('group', model.groupsFields);
        add('ungroup', isGrouped(layout, groupable), () => {
            const next = setGrouping(layout, groupable.name, undefined, fields);
            return edit(next, entryOfField(next, name, entry) ?? entryOfField(next, groupable.name, entry));
        });
    }
    // Excel's "Show items with no data" (ADR-0885). A field with a Value Filter keeps only the Items it can judge.
    if (placement.showItemsWithNoData === true) add('hide-items-with-no-data', true, () => edit(setShowItemsWithNoData(layout, name, false), entry));
    else add('show-items-with-no-data', placement.valueFilter === undefined, () => edit(setShowItemsWithNoData(layout, name, true), entry));
    opens('field-settings', true);
    return Object.freeze(commands);
}
