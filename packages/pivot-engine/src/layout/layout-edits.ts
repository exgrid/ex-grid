// What each Field List gesture means (ADR-0061), as pure functions from a layout to the next. The
// component, a substituted Chrome and a server apply the same rules: a field stands at most once across
// Filters, Rows and Columns and its settings travel with it; it may stand in Values any number of times;
// Σ Values stands in Rows or Columns only, at any place among their fields (ADR-0782); and an index is where the
// entry is inserted among the Area's entries as they stand (`entriesIn`), Σ Values counted where it stands, the
// entries' count being the end. The C# engine's PivotLayoutEdits.

import { fieldMetas, numberFormatProblem, type PivotField } from '../fields/pivot-field';
import { itemKeysEqual, publicKeyId, type PivotItemKey } from '../items/item-key';
import { elementAt } from '../must';
import { resolveOptions, type PivotOptions } from '../report/labels';
import { valueCaptions } from '../report/report';
import { compareOrdinalIgnoringCase, foldedText, isWhiteSpaceOnly } from '../text/casing';
import { fillWord } from '../words/pivot-words';
import { readPivotFormula, type PivotFormulaRefusal } from '../aggregates/formula';
import { calculatedNamed, calculatedProblem, calculatedReading, pivotCalculatedFields, type PivotCalculatedField } from './calculated-field';
import {
    endsBeforeStart, fieldGroupsEqual, groupNamed, noRoomForDays, pivotDateUnits, pivotFieldGroups, sameGroupOf, tooManyRanges, type PivotDateUnit, type PivotFieldGroup,
} from './field-group';
import { isPivotTimeline, type PivotAggregation, type PivotArea, type PivotAxis, type PivotReportForm, type PivotSlicer } from './pivot-enums';
import {
    createPivotFieldPlacement, createPivotLayout, createPivotValueField, dateFiltersEqual, filtersCarried, isItemCollapsed, labelFiltersEqual, pivotDateFilter, placementOf, placementsIn, pivotLabelFilter, pivotSort, pivotValueFilter, sortsEqual, valueFiltersEqual, withLayout,
    valuesPlace, withPlacement, type PivotFieldPlacement, type PivotDateFilter, type PivotFieldPlacementInput, type PivotLabelFilter, type PivotLayout, type PivotSort, type PivotValueFilter, type PivotValueField, type PivotValueFieldInput,
} from './pivot-layout';

/** A placed entry of an Area, as the Field List shows it (ADR-0061): a field in Filters, Rows or Columns,
 * a Value Field, or Σ Values, whose index is −1 wherever it stands among them. */
export interface PivotEntry {
    /** The Area it stands in. */
    readonly area: PivotArea;
    /** Its index in that Area's list of the layout; −1 for Σ Values. */
    readonly index: number;
}

/** Σ Values, standing in the Area its axis names. */
export function valuesPseudoField(axis: PivotAxis): PivotEntry {
    return Object.freeze({ area: axis === 'rows' ? 'rows' : 'columns', index: -1 });
}

/** Whether an entry is Σ Values. */
export function isValuesPseudoField(entry: PivotEntry): boolean {
    return entry.index === -1;
}

/** An Area's entries in the order the Field List shows them, Σ Values among them where it stands (ADR-0782): the
 * entries the indexes of {@link placeField} and {@link moveEntry} count. */
export function entriesIn(layout: PivotLayout, area: PivotArea): readonly PivotEntry[] {
    const entries: PivotEntry[] = (area === 'values' ? layout.values : placementsIn(layout, area)).map((_, index) => Object.freeze({ area, index }));
    const place = area === 'rows' || area === 'columns' ? valuesPlace(layout, area) : undefined;
    if (place !== undefined) entries.splice(place, 0, valuesPseudoField(area === 'rows' ? 'rows' : 'columns'));
    return Object.freeze(entries);
}

/** What the Field List reads of a field: its name, caption and declared type. */
export type PivotFieldInfo = Pick<PivotField, 'name' | 'caption' | 'type'>;

/** Why the Field List refused an edit (ADR-0060/0061). */
export type PivotRefusal = 'hidesEveryItem' | 'captionTaken' | 'captionEmpty' | 'numberFormatInvalid';

/** An edit that may be refused: the layout it produced, or the unchanged layout and why not. */
export interface PivotEditResult {
    /** The new layout, or the one given when refused. */
    readonly layout: PivotLayout;
    /** Why the edit was refused. */
    readonly refusal?: PivotRefusal;
}

const refusalWords: Readonly<Record<PivotRefusal, string>> = Object.freeze({
    hidesEveryItem: 'refused-hides-every-item',
    captionTaken: 'refused-caption-taken',
    captionEmpty: 'refused-caption-empty',
    numberFormatInvalid: 'refused-number-format',
});

/** The id of a refusal's sentence among the report's words. */
export function refusalWord(refusal: PivotRefusal): string {
    return refusalWords[refusal];
}

function made(layout: PivotLayout): PivotEditResult {
    return Object.freeze({ layout });
}

function refused(layout: PivotLayout, refusal: PivotRefusal): PivotEditResult {
    return Object.freeze({ layout, refusal });
}

/**
 * One choice of the Layout menu on the Pivot Toolbar (ADR-0061): Excel's Design tab settings, under
 * Excel's names, in Excel's order — Subtotals, Grand Totals, then Report Layout. Excel's Blank Rows is left
 * out: the engine has no blank row.
 */
export type PivotLayoutChoice =
    | 'doNotShowSubtotals' | 'showSubtotalsAtBottom' | 'showSubtotalsAtTop'
    | 'grandTotalsOff' | 'grandTotalsOn' | 'grandTotalsOnRowsOnly' | 'grandTotalsOnColumnsOnly'
    | 'compactForm' | 'outlineForm' | 'tabularForm' | 'repeatItemLabels' | 'doNotRepeatItemLabels';

/** The Layout menu's choices, in Excel's order. */
export const pivotLayoutChoices: readonly PivotLayoutChoice[] = Object.freeze([
    'doNotShowSubtotals', 'showSubtotalsAtBottom', 'showSubtotalsAtTop',
    'grandTotalsOff', 'grandTotalsOn', 'grandTotalsOnRowsOnly', 'grandTotalsOnColumnsOnly',
    'compactForm', 'outlineForm', 'tabularForm', 'repeatItemLabels', 'doNotRepeatItemLabels',
]);

/** The Aggregation a new Value Field of a field takes: Sum for a field declared Number, Count for any
 * other (ADR-0060). */
export function defaultAggregation(field: PivotFieldInfo): PivotAggregation {
    return field.type === 'number' ? 'sum' : 'count';
}

function newValue(field: string, aggregation: PivotAggregation): PivotValueField {
    return createPivotValueField({ field, aggregation });
}

/** Ticking a field (ADR-0061): one standing nowhere goes to the end of Values when it is declared Number,
 * and last among the fields of Rows otherwise, before Σ Values where that is innermost (ADR-0782); one in groups goes to
 * Rows whatever it is declared (ADR-0783). A field already standing somewhere is left where it is. */
export function tickField(layout: PivotLayout, field: PivotFieldInfo): PivotLayout {
    if (placementOf(layout, field.name) !== undefined || layout.values.some(v => v.field === field.name)) return layout;
    return field.type === 'number' && groupNamed(layout.groups, field.name) === undefined
        ? withLayout(layout, { values: Object.freeze([...layout.values, newValue(field.name, defaultAggregation(field))]) })
        : insert(layout, 'rows', createPivotFieldPlacement(field.name), lastFieldIndex(layout, 'rows'));
}

// The index that puts a field last among an Area's fields and leaves an innermost Σ Values innermost (ADR-0782): where
// an edit that names no place puts one.
function lastFieldIndex(layout: PivotLayout, area: PivotArea): number {
    const entries = entriesIn(layout, area);
    const last = entries.at(-1);
    return last !== undefined && isValuesPseudoField(last) ? entries.length - 1 : entries.length;
}

/** Unticking a field: it leaves every Area it stands in, each of its Value Fields included (ADR-0061). */
export function untickField(layout: PivotLayout, field: string): PivotLayout {
    let result = layout;
    for (let at = placementOf(result, field); at !== undefined; at = placementOf(result, field)) result = removePlacement(result, at.area, at.index);
    for (let i = result.values.length - 1; i >= 0; i--) {
        if (elementAt(result.values, i).field === field) result = removeValue(result, i);
    }
    return same(layout, result) ? layout : result;
}

/** A field dropped from the list of fields on an Area at `index` (ADR-0061): in Values it is a new Value
 * Field, whatever else it stands in; in Filters, Rows or Columns it is placed there, moving out of
 * whichever of them it stood in, with its settings. A group with a name of its own takes no place in Values, where a
 * field is the source's (ADR-0783), and a calculated field none anywhere else (ADR-0914): the layout is the one given. */
export function placeField(layout: PivotLayout, field: PivotFieldInfo, area: PivotArea, index: number): PivotLayout {
    if (area !== 'values' && isCalculated(layout, field.name)) return layout;
    if (area === 'values') return isOwnGroup(layout, field.name) ? layout : insertValue(layout, newValue(field.name, defaultAggregation(field)), index);
    checkArea(area);
    const at = placementOf(layout, field.name);
    if (at !== undefined) return moveEntry(layout, at, area, index, field);
    return insert(layout, area, createPivotFieldPlacement(field.name), index);
}

/**
 * A placed entry dropped on an Area at `index` (ADR-0061). Within its own Area it is a reorder. A field
 * moving between Filters, Rows and Columns keeps its settings; one moving to Values leaves its Area and
 * becomes a Value Field; a Value Field moving to another Area leaves Values and its field is placed there.
 * Σ Values moves within and between Rows and Columns only (ADR-0782); anywhere else it stays. `field` is the dragged entry's field, whose declared type decides a new Value Field's Aggregation; it is not read
 * for Σ Values.
 */
export function moveEntry(layout: PivotLayout, entry: PivotEntry, area: PivotArea, index: number, field: PivotFieldInfo | undefined): PivotLayout {
    if (isValuesPseudoField(entry)) return area === 'rows' || area === 'columns' ? moveValuesPseudoField(layout, area, index) : layout;
    if (field === undefined) throw new TypeError('A dragged field entry names its field.');

    if (entry.area === 'values') {
        checkIndex(layout.values.length, entry.index);
        const value = elementAt(layout.values, entry.index);
        if (field.name !== value.field) throw new TypeError(`The dragged Value Field is '${value.field}', not '${field.name}'.`);
        if (area === 'values') return moveValue(layout, entry.index, index);
        if (isCalculated(layout, value.field)) return layout;
        const withoutValue = removeValue(layout, entry.index);
        // Σ Values, which the index counts, may have left with the Value Field.
        const values = placeIn(layout, area);
        const target = values !== undefined && index > values && placeIn(withoutValue, area) === undefined ? index - 1 : index;
        const placed = placementOf(withoutValue, value.field);
        if (placed !== undefined) return moveEntry(withoutValue, placed, area, target, field);
        return insert(withoutValue, area, createPivotFieldPlacement(value.field), target);
    }

    checkArea(entry.area);
    const from = placementsIn(layout, entry.area);
    checkIndex(from.length, entry.index);
    const placement = elementAt(from, entry.index);
    if (field.name !== placement.field) throw new TypeError(`The dragged field is '${placement.field}', not '${field.name}'.`);
    if (area === 'values') {
        if (isOwnGroup(layout, placement.field)) return layout;
        const without = removePlacement(layout, entry.area, entry.index);
        return insertValue(without, newValue(placement.field, defaultAggregation(field)), index);
    }
    checkArea(area);
    if (area === entry.area) {
        const entries = entriesIn(layout, area);
        const at = entries.findIndex(candidate => candidate.index === entry.index);
        const target = clamp(index, entries.length);
        if (target === at || target === at + 1) return layout;
        return insert(removePlacement(layout, area, entry.index), area, placement, target > at ? target - 1 : target);
    }
    const removed = removePlacement(layout, entry.area, entry.index);
    // A field in Filters carries no Label or Value Filter (ADR-0641): one moving there leaves it behind. Its Date Filter
    // goes with it (ADR-0882).
    const moved = area === 'filters' && isFiltered(placement) ? createPivotFieldPlacement(withoutAxisFilters(placement)) : placement;
    return insert(removed, area, moved, index);
}

/** Removing an entry — Remove Field, or dragging it back to the list of fields (ADR-0061). Σ Values cannot
 * be removed: it leaves when fewer than two Value Fields remain. */
export function removeEntry(layout: PivotLayout, entry: PivotEntry): PivotLayout {
    if (isValuesPseudoField(entry)) return layout;
    if (entry.area === 'values') {
        checkIndex(layout.values.length, entry.index);
        return removeValue(layout, entry.index);
    }
    checkArea(entry.area);
    checkIndex(placementsIn(layout, entry.area).length, entry.index);
    return removePlacement(layout, entry.area, entry.index);
}

/**
 * A field's Hidden Items, as Filter… applies them (ADR-0060/0061): refused when they would hide every one
 * of `items` — the field's Items in the data — because a report of nothing reads as "no data". A key hidden
 * that no Item carries is kept: it hides the Item if later data brings it.
 */
export function setHiddenItems(layout: PivotLayout, field: string, hidden: Iterable<PivotItemKey>, items: readonly PivotItemKey[]): PivotEditResult {
    const set: PivotItemKey[] = [];
    const ids = new Set<string>();
    for (const key of hidden) {
        const id = publicKeyId(key);
        if (ids.has(id)) continue;
        ids.add(id);
        set.push(key);
    }
    if (items.length > 0 && items.every(item => ids.has(publicKeyId(item)))) return refused(layout, 'hidesEveryItem');
    return made(update(layout, field, p => createPivotFieldPlacement({ ...besideOthers(layout, p), hiddenItems: set })));
}

function isCalculated(layout: PivotLayout, field: string): boolean {
    return calculatedNamed(layout.calculatedFields, field) !== undefined;
}

/** Why a calculated field is not added or changed (ADR-0914), for a sentence in the user's language. */
export type PivotCalculatedFieldProblem =
    | { readonly reason: 'name-empty' }
    | { readonly reason: 'name-taken'; readonly name: string }
    | { readonly reason: 'unknown-field'; readonly name: string }
    | { readonly reason: 'reads-itself' }
    | { readonly reason: 'too-large' }
    | PivotFormulaRefusal;

/** Why `field` cannot be a calculated field of the layout over these fields, in place of the one of its name where there is
 * one, or `undefined` where it can. */
export function calculatedFieldProblem(layout: PivotLayout, field: PivotCalculatedField, fields: readonly PivotField[]): PivotCalculatedFieldProblem | undefined {
    const { name, formula } = field;
    if (name.trim() === '' || /[\r\n\t]/u.test(name)) return { reason: 'name-empty' };
    const folded = foldedText(name);
    const others = (layout.calculatedFields ?? []).filter(other => other.name !== name); // oxlint-disable-line ex-grid/no-stand-in-default -- a layout with none has no other
    const names = [...fields.flatMap(each => [each.name, each.caption]), ...(layout.groups ?? []).map(group => group.name), ...others.map(other => other.name)]; // oxlint-disable-line ex-grid/no-stand-in-default -- a layout with no groups names none
    if (names.some(taken => foldedText(taken) === folded)) return { reason: 'name-taken', name };
    const reading = readPivotFormula(formula);
    if ('refusal' in reading) return reading.refusal;
    if (reading.fields.includes(name)) return { reason: 'reads-itself' };
    const unknown = reading.fields.find(read => !fields.some(each => each.name === read) && !others.some(other => other.name === read));
    if (unknown !== undefined) return { reason: 'unknown-field', name: unknown };
    const changed = pivotCalculatedFields([...others, field]);
    if (ringsBack(changed, name)) return { reason: 'reads-itself' };
    return changed.some(each => calculatedProblem(changed, each.name) !== undefined) ? { reason: 'too-large' } : undefined;
}

function ringsBack(fields: readonly PivotCalculatedField[], name: string): boolean {
    const met = new Set<string>();
    const pending = [name];
    for (let at = pending.pop(); at !== undefined; at = pending.pop()) {
        for (const reader of calculatedReading(fields, at)) {
            if (reader.name === name) return true;
            if (met.has(reader.name)) continue;
            met.add(reader.name);
            pending.push(reader.name);
        }
    }
    return false;
}

/** The layout with the calculated field, in the place of the one of its name where there is one: a Value Field of it then
 * computes the new formula. Refused by name where {@link pivotCalculatedFieldProblem} finds a problem is the caller's to ask. */
export function setCalculatedField(layout: PivotLayout, field: PivotCalculatedField): PivotLayout {
    const held = layout.calculatedFields ?? []; // oxlint-disable-line ex-grid/no-stand-in-default -- a layout with none has none to keep
    const at = held.findIndex(each => each.name === field.name);
    if (at >= 0 && elementAt(held, at).formula === field.formula) return layout;
    return withLayout(layout, { calculatedFields: pivotCalculatedFields(at < 0 ? [...held, field] : held.with(at, field)) });
}

/** The layout without the calculated field and every Value Field of it.
 * @throws Error Another calculated field reads it. */
export function removeCalculatedField(layout: PivotLayout, name: string): PivotLayout {
    const held = layout.calculatedFields;
    if (held === undefined || calculatedNamed(held, name) === undefined) return layout;
    const reader = calculatedReading(held, name).find(field => field.name !== name);
    if (reader !== undefined) throw new Error(`The calculated field '${name}' is read by '${reader.name}' (ADR-0914).`);
    const { calculatedFields: _held, ...rest } = untickField(layout, name);
    const left = held.filter(field => field.name !== name);
    return Object.freeze(left.length === 0 ? rest : { ...rest, calculatedFields: Object.freeze(left) });
}

function isFiltered(placement: PivotFieldPlacement): boolean {
    return placement.labelFilter !== undefined || placement.valueFilter !== undefined;
}

// The placement without the filters only a row or column field carries.
function withoutAxisFilters(placement: PivotFieldPlacement): PivotFieldPlacementInput {
    const { labelFilter: _label, valueFilter: _value, ...rest } = placement;
    return rest;
}

// The placement a filter is set on: with nothing else that filters it, since a field carries one filter at a time
// (ADR-0641), or with all it carries where the layout lets it carry several (ADR-0882).
function besideOthers(layout: PivotLayout, placement: PivotFieldPlacement): PivotFieldPlacementInput {
    return layout.multipleFilters === true ? placement : withoutEveryFilter(placement);
}

function withoutEveryFilter(placement: PivotFieldPlacement): PivotFieldPlacementInput {
    const { labelFilter: _label, valueFilter: _value, dateFilter: _date, hiddenItems: _hidden, ...rest } = placement;
    return rest;
}

function withoutValueFilter(placement: PivotFieldPlacement): PivotFieldPlacementInput {
    const { valueFilter: _dropped, ...rest } = placement;
    return rest;
}

/** Everything that filters a field taken away, as Clear Filter does: its Hidden Items and each filter it carries. */
export function clearFilters(layout: PivotLayout, field: string): PivotLayout {
    return update(layout, field, p => {
        return filtersCarried(p) === 0 ? p : createPivotFieldPlacement(withoutEveryFilter(p));
    });
}

/** Whether a field of the layout carries more than one filter, which only a layout that allows it does (ADR-0882). */
export function carriesSeveralFilters(layout: PivotLayout): boolean {
    return [...layout.filters, ...layout.rows, ...layout.columns].some(placement => filtersCarried(placement) > 1);
}

/** Whether a field may carry several filters at once: Excel's "Allow multiple filters per field" (ADR-0882). Refused
 * turned off while a field carries several, which would drop some of them and change the figures unasked. */
export function setMultipleFilters(layout: PivotLayout, allowed: boolean): PivotLayout {
    if ((layout.multipleFilters === true) === allowed) return layout;
    if (allowed) return withLayout(layout, { multipleFilters: true });
    if (carriesSeveralFilters(layout)) throw new TypeError('A field of the layout carries several filters; clear all but one before a field may carry one alone (ADR-0882).');
    const { multipleFilters: _allowed, ...rest } = layout;
    return Object.freeze(rest);
}

/** The Date Filter of a field of dates, as Date Filters… applies it, or `undefined` for none (ADR-0882). It clears the
 * field's other filters, unless the layout lets a field carry several. A field in any Area but Values carries one. */
export function setDateFilter(layout: PivotLayout, field: string, filter: PivotDateFilter | undefined): PivotLayout {
    return update(layout, field, p => {
        if (filter === undefined) {
            if (p.dateFilter === undefined) return p;
            const { dateFilter: _dropped, ...rest } = p;
            return createPivotFieldPlacement(rest);
        }
        const checked = pivotDateFilter(filter.comparison, filter.value, filter.value2);
        if (dateFiltersEqual(p.dateFilter, checked)) return p;
        return createPivotFieldPlacement({ ...besideOthers(layout, p), dateFilter: checked });
    });
}

/**
 * A field's Label Filter, as Label Filters… applies it, or `undefined` for none (ADR-0641). It clears the field's other
 * filters and its Hidden Items, unless the layout lets a field carry several (ADR-0882). Refused for a field in Filters,
 * which carries none.
 */
export function setLabelFilter(layout: PivotLayout, field: string, filter: PivotLabelFilter | undefined): PivotLayout {
    const at = placementOf(layout, field);
    if (at?.area === 'filters') throw new TypeError(`'${field}' stands in Filters; only a row or column field carries a Label Filter (ADR-0641).`);
    return update(layout, field, p => {
        if (filter === undefined) {
            if (p.labelFilter === undefined) return p;
            const { labelFilter: _dropped, ...rest } = p;
            return createPivotFieldPlacement(rest);
        }
        const checked = pivotLabelFilter(filter.comparison, filter.value, filter.value2);
        if (labelFiltersEqual(p.labelFilter, checked)) return p;
        return createPivotFieldPlacement({ ...besideOthers(layout, p), labelFilter: checked });
    });
}

/**
 * A field's Value Filter, as Value Filters… or Top 10… applies it, or `undefined` for none (ADR-0641). It clears the
 * field's other filters and its Hidden Items, unless the layout lets a field carry several (ADR-0882). Refused for a field in Filters, and
 * for a Value Field the layout does not have.
 */
export function setValueFilter(layout: PivotLayout, field: string, filter: PivotValueFilter | undefined): PivotLayout {
    const at = placementOf(layout, field);
    if (at?.area === 'filters') throw new TypeError(`'${field}' stands in Filters; only a row or column field carries a Value Filter (ADR-0641).`);
    return update(layout, field, p => {
        if (filter === undefined) return p.valueFilter === undefined ? p : createPivotFieldPlacement(withoutValueFilter(p));
        const checked = pivotValueFilter(filter);
        if (checked.value >= layout.values.length) {
            throw new RangeError(`The layout has ${layout.values.length} Value Fields, and the Value Filter names ${checked.value}.`);
        }
        if (valueFiltersEqual(p.valueFilter, checked)) return p;
        return createPivotFieldPlacement({ ...besideOthers(layout, p), valueFilter: checked });
    });
}

/**
 * A field's slicer, as Add as Slicer and Remove Slicer set it, or `undefined` for none (ADR-0881). A field that stands
 * nowhere among Filters, Rows and Columns is placed last in Filters, since what filters a report stands in an Area; one
 * that has its slicer taken away stays where it stands, and its filter with it. A timeline's level is changed the same way
 * (ADR-0883).
 */
export function setSlicer(layout: PivotLayout, field: string, slicer: PivotSlicer | undefined): PivotLayout {
    if (placementOf(layout, field) === undefined) {
        return slicer === undefined ? layout : insert(layout, 'filters', createPivotFieldPlacement({ field, slicer }), layout.filters.length);
    }
    return update(layout, field, p => {
        if (p.slicer === slicer) return p;
        const { slicer: _held, ...rest } = p;
        return createPivotFieldPlacement(slicer === undefined ? rest : { ...rest, slicer });
    });
}

/** Whether a field shows its Items with no data, as Excel's "Show items with no data" sets it (ADR-0885). */
export function setShowItemsWithNoData(layout: PivotLayout, field: string, show: boolean): PivotLayout {
    return update(layout, field, p => {
        if ((p.showItemsWithNoData === true) === show) return p;
        const { showItemsWithNoData: _held, ...rest } = p;
        return createPivotFieldPlacement({ ...rest, showItemsWithNoData: show });
    });
}

/** What a value cell with no value shows, or nothing for empty text (ADR-0885). */
export function setEmptyCells(layout: PivotLayout, text: string): PivotLayout {
    if ((layout.emptyCells ?? '') === text) return layout; // oxlint-disable-line ex-grid/no-stand-in-default -- a layout that says nothing shows nothing
    const { emptyCells: _held, ...rest } = layout;
    return createPivotLayout({ ...rest, emptyCells: text });
}

/** A field's Item order — Sort A to Z, Z to A, or by a Value Field. */
export function setSort(layout: PivotLayout, field: string, sort: PivotSort): PivotLayout {
    const byValue = sort.byValue;
    if (byValue !== undefined && (byValue < 0 || byValue >= layout.values.length)) {
        throw new RangeError(`The layout has ${layout.values.length} Value Fields, and the sort names ${byValue}.`);
    }
    const checked = pivotSort(sort.direction, byValue);
    return update(layout, field, p => (sortsEqual(p.sort, checked) ? p : withPlacement(p, { sort: checked })));
}

/** A field's subtotals: Automatic (true) or None. */
export function setSubtotals(layout: PivotLayout, field: string, subtotals: boolean): PivotLayout {
    return update(layout, field, p => (p.subtotals === subtotals ? p : withPlacement(p, { subtotals })));
}

/** One Item collapsed or expanded, wherever it appears (ADR-0060). */
export function setCollapsed(layout: PivotLayout, field: string, item: PivotItemKey, collapsed: boolean): PivotLayout {
    return update(layout, field, p => {
        if (isItemCollapsed(p, item) === collapsed) return p;
        const toggled = p.toggledItems.some(key => itemKeysEqual(key, item))
            ? p.toggledItems.filter(key => !itemKeysEqual(key, item))
            : [...p.toggledItems, item];
        return createPivotFieldPlacement({ ...p, toggledItems: toggled });
    });
}

/** Expand or Collapse Entire Field: every Item of the field, with no exception. */
export function setFieldCollapsed(layout: PivotLayout, field: string, collapsed: boolean): PivotLayout {
    return update(layout, field, p => (p.collapsed === collapsed && p.toggledItems.length === 0
        ? p
        : withPlacement(p, { collapsed, toggledItems: Object.freeze([]) })));
}

/**
 * A Value Field's settings, as Value Field Settings… applies them (ADR-0060/0061): refused when its own
 * caption is empty, or is another Value Field's caption or a Pivot Field's, or when its number format
 * cannot be used. A caption is compared with the captions the report shows, in its words.
 */
export function setValueField(layout: PivotLayout, index: number, value: PivotValueFieldInput, fields: readonly PivotField[],
    options?: PivotOptions): PivotEditResult {
    checkIndex(layout.values.length, index);
    const caption = value.caption;
    if (caption !== undefined) {
        if (isWhiteSpaceOnly(caption)) return refused(layout, 'captionEmpty');
        const others = layout.values.filter((_, i) => i !== index);
        const otherCaptions = valueCaptions(others, fieldMetas(fields), resolveOptions(options), layout.calculatedFields);
        if (otherCaptions.some(c => compareOrdinalIgnoringCase(c, caption) === 0)
            || fields.some(f => compareOrdinalIgnoringCase(f.caption, caption) === 0)
            || layout.calculatedFields?.some(f => compareOrdinalIgnoringCase(f.name, caption) === 0) === true) {
            return refused(layout, 'captionTaken');
        }
    }
    if (value.numberFormat !== undefined && numberFormatProblem(value.numberFormat) !== undefined) return refused(layout, 'numberFormatInvalid');
    const values = [...layout.values];
    values[index] = createPivotValueField(value);
    return made(withLayout(layout, { values: Object.freeze(values) }));
}

/**
 * Each Value Field's caption as the Field List shows it in Values, and the report heads its columns (ADR-0060):
 * its own caption, or the default in the report's words, `Sum of Amount`, numbered to stay unique. A layout
 * not yet answered is captioned as the report will caption it.
 */
export function pivotValueCaptions(layout: PivotLayout, fields: readonly PivotField[], options?: PivotOptions): readonly string[] {
    return valueCaptions(layout.values, fieldMetas(fields), resolveOptions(options), layout.calculatedFields);
}

// ---- Group… and Ungroup (ADR-0783) --------------------------------------------------------------

/** What Group… is given: ranges of one width, or the units of dates chosen, with a start and an end where the boxes hold
 * one (ADR-0783). `days` is of the unit `day`. */
export type PivotGrouping =
    | { readonly kind: 'range'; readonly width: number; readonly start?: number; readonly end?: number }
    | { readonly kind: 'date'; readonly units: readonly PivotDateUnit[]; readonly days?: number; readonly start?: string; readonly end?: string };

/** Why a grouping's start, end and size do not go together (ADR-0783): the end is before the start; ranges so narrow that
 * numbers as large as a bound do not tell one from the next; ranges of days the calendar has no room for beside a bound. */
export type PivotGroupingProblem = 'endsBeforeStart' | 'tooNarrow' | 'noRoom';

/** Why {@link setGrouping} would refuse the bounds of `grouping`, for a panel to say in its reader's words before it is
 * applied; `undefined` where they go together. */
export function pivotGroupingProblem(grouping: PivotGrouping): PivotGroupingProblem | undefined {
    if (grouping.kind === 'range') {
        const { start, end, width } = grouping;
        if (start !== undefined && end !== undefined && end < start) return 'endsBeforeStart';
        return [start, end].some(bound => bound !== undefined && tooManyRanges(bound, width)) ? 'tooNarrow' : undefined;
    }
    const { start, end, days } = grouping;
    if (start !== undefined && end !== undefined && endsBeforeStart(start, end)) return 'endsBeforeStart';
    return days !== undefined && days > 1 && noRoomForDays(days, start, end) ? 'noRoom' : undefined;
}

/** How a layout groups a field of the source, or `undefined` where it does not: what Group… opens with. */
export function groupingOf(layout: PivotLayout, field: string): PivotGrouping | undefined {
    const its = groupsOf(layout, field);
    const first = its[0];
    if (first === undefined) return undefined;
    if (first.kind === 'range') return Object.freeze({ kind: 'range', width: first.width, ...bounds(first.start, first.end) });
    const units = its.flatMap(group => (group.kind === 'date' ? [group.unit] : []));
    const days = its.flatMap(group => (group.kind === 'date' && group.days !== undefined ? [group.days] : []))[0];
    return Object.freeze({
        kind: 'date', units: Object.freeze(pivotDateUnits.filter(unit => units.includes(unit))), ...(days === undefined ? {} : { days }), ...bounds(first.start, first.end),
    });
}

/**
 * A field of the source grouped, as Group… applies it, or `undefined` as Ungroup does (ADR-0783).
 *
 * Ranges, and the smallest unit of dates, take the field's own place; each larger unit is a field of its own, *Years
 * (Date)* in the report's words, placed before the next smaller one. Applied again, a larger unit still chosen keeps its
 * place and its name, and one no longer chosen leaves. Ungrouping takes them all away, and leaves the field where it
 * stands. A setting that names an Item goes where the Items change with the groups: the field's Hidden Items, toggled
 * Items and filters, and a Value Field shown against one of its Items, which shows No Calculation again. A layout
 * grouped so already is the layout given.
 */
export function setGrouping(layout: PivotLayout, field: string, grouping: PivotGrouping | undefined, fields: readonly PivotField[], options?: PivotOptions): PivotLayout {
    const source = fields.find(candidate => candidate.name === field);
    if (source === undefined || source.group !== undefined) throw new TypeError(`'${field}' is no field of the source, and only those are grouped (ADR-0783).`);
    const before = groupsOf(layout, field);
    const after = grouping === undefined ? [] : groupsMade(layout, source, grouping, before, fields, options);
    if (before.length === after.length && after.every(group => before.some(held => fieldGroupsEqual(held, group)))) return layout;
    const groups = Object.freeze([...(layout.groups ?? []).filter(group => group.field !== field), ...after]); // oxlint-disable-line ex-grid/no-stand-in-default -- a layout with no groups holds none
    const { groups: _groups, ...rest } = layout;
    let result: PivotLayout = Object.freeze(groups.length === 0 ? rest : { ...rest, groups });
    for (const name of new Set([field, ...before.map(group => group.name)])) {
        if (name !== field && !after.some(group => group.name === name)) {
            const at = placementOf(result, name);
            if (at !== undefined) result = removePlacement(result, at.area, at.index);
            result = withoutBaseField(result, name, () => true);
        } else if (!sameGroupOf(name, before, after)) {
            if (placementOf(result, name) !== undefined) {
                result = update(result, name, p => {
                    const { slicer, ...kept } = withoutEveryFilter(p);
                    // A timeline is of dates, and the field now holds groups (ADR-0883).
                    return createPivotFieldPlacement({ ...kept, ...(slicer === undefined || isPivotTimeline(slicer) ? {} : { slicer }), toggledItems: [] });
                });
            }
            result = withoutBaseField(result, name, value => typeof value.baseItem === 'object');
        }
    }
    // Each larger unit new to the layout, the smallest first, before the unit after it.
    for (let i = after.length - 2; i >= 0; i--) {
        const name = elementAt(after, i).name;
        if (placementOf(result, name) !== undefined || before.some(group => group.name === name)) continue;
        const next = placementOf(result, elementAt(after, i + 1).name);
        if (next !== undefined) result = insertBefore(result, next, createPivotFieldPlacement(name));
    }
    return result;
}

function groupsOf(layout: PivotLayout, field: string): readonly PivotFieldGroup[] {
    return (layout.groups ?? []).filter(group => group.field === field); // oxlint-disable-line ex-grid/no-stand-in-default -- a layout with no groups holds none
}

function bounds<T>(start: T | undefined, end: T | undefined): { start?: T; end?: T } {
    return { ...(start === undefined ? {} : { start }), ...(end === undefined ? {} : { end }) };
}

// Whether a name is a group's own, and no field's of the source: it takes no place in Values.
function isOwnGroup(layout: PivotLayout, name: string): boolean {
    const group = groupNamed(layout.groups, name);
    return group !== undefined && group.field !== name;
}

// The groups Group… makes of a field, the largest unit first, each named.
function groupsMade(layout: PivotLayout, source: PivotField, grouping: PivotGrouping, before: readonly PivotFieldGroup[], fields: readonly PivotField[],
    options: PivotOptions | undefined): readonly PivotFieldGroup[] {
    const field = source.name;
    // The last group takes the field's own place where the field stands somewhere, or stood in groups there.
    const inPlace = placementOf(layout, field) !== undefined || before.some(group => group.name === field);
    if (grouping.kind === 'range') {
        const held = before.find(group => group.kind === 'range');
        return pivotFieldGroups([{ kind: 'range', name: inPlace || held === undefined ? field : held.name, field, width: grouping.width, ...bounds(grouping.start, grouping.end) }]);
    }
    const units = pivotDateUnits.filter(unit => grouping.units.includes(unit));
    if (units.length === 0) throw new TypeError(`'${field}' is grouped by at least one unit of dates (ADR-0783).`);
    const words = resolveOptions(options);
    const taken = new Set([...fields.map(each => each.name), ...(layout.groups ?? []).map(group => group.name), ...(layout.calculatedFields ?? []).map(calculated => calculated.name)]); // oxlint-disable-line ex-grid/no-stand-in-default -- a layout with none holds none
    return pivotFieldGroups(units.map((unit, i) => {
        const held = before.find(group => group.kind === 'date' && group.unit === unit);
        const last = i === units.length - 1;
        let name = last && (inPlace || held === undefined) ? field : held?.name;
        if (name === undefined || (!last && name === field)) {
            const wanted = fillWord(words.word('group-field-name'), words.word(`group-unit-${unit}`), source.caption);
            name = wanted;
            for (let number = 2; taken.has(name); number++) name = `${wanted} ${number}`;
            taken.add(name);
        }
        return { kind: 'date' as const, name, field, unit, ...(unit === 'day' && grouping.days !== undefined ? { days: grouping.days } : {}), ...bounds(grouping.start, grouping.end) };
    }));
}

// The layout with each Value Field calculated in a Base Field that is gone, or against an Item it no longer has, showing
// No Calculation: another Item would be another figure (ADR-0783).
function withoutBaseField(layout: PivotLayout, name: string, named: (value: PivotValueField) => boolean): PivotLayout {
    if (!layout.values.some(value => value.baseField === name && named(value))) return layout;
    return withLayout(layout, {
        values: Object.freeze(layout.values.map(value => {
            if (value.baseField !== name || !named(value)) return value;
            const { baseField: _field, baseItem: _item, showValuesAs: _shown, ...rest } = value;
            return createPivotValueField(rest);
        })),
    });
}

// A field placed just before another of its Area, on the same side of Σ Values.
function insertBefore(layout: PivotLayout, at: { readonly area: PivotArea; readonly index: number }, placement: PivotFieldPlacement): PivotLayout {
    return insert(layout, at.area, placement, entriesIn(layout, at.area).findIndex(entry => entry.index === at.index));
}

// ---- The Layout menu (ADR-0061) -----------------------------------------------------------------

/**
 * A Layout menu choice applied (ADR-0061), as Excel's Design tab applies it. The Subtotals choices set
 * every field in Rows and Columns — Automatic, or None — and, for the two that show them, where they stand;
 * the Grand Totals choices set the two switches; the Report Layout choices set the form, or whether the
 * Outline and Tabular forms repeat their outer Items' labels. Everything else in the layout is kept, and a
 * choice that changes nothing returns the layout it was given.
 */
export function chooseLayout(layout: PivotLayout, choice: PivotLayoutChoice): PivotLayout {
    switch (choice) {
        case 'doNotShowSubtotals': return withSubtotals(layout, false);
        case 'showSubtotalsAtBottom': return withSubtotalsAt(withSubtotals(layout, true), false);
        case 'showSubtotalsAtTop': return withSubtotalsAt(withSubtotals(layout, true), true);
        case 'grandTotalsOff': return withGrandTotals(layout, false, false);
        case 'grandTotalsOn': return withGrandTotals(layout, true, true);
        case 'grandTotalsOnRowsOnly': return withGrandTotals(layout, false, true);
        case 'grandTotalsOnColumnsOnly': return withGrandTotals(layout, true, false);
        case 'compactForm': return withForm(layout, 'compact');
        case 'outlineForm': return withForm(layout, 'outline');
        case 'tabularForm': return withForm(layout, 'tabular');
        case 'repeatItemLabels': return layout.repeatItemLabels ? layout : withLayout(layout, { repeatItemLabels: true });
        case 'doNotRepeatItemLabels': return layout.repeatItemLabels ? withLayout(layout, { repeatItemLabels: false }) : layout;
        default: throw new RangeError(`Unknown PivotLayoutChoice (${String(choice satisfies never)}).`);
    }
}

/**
 * Whether a choice is what the report shows now — the Layout menu marks it (ADR-0061). Read from what is
 * painted: in the Tabular form, which puts every subtotal at the bottom, Show at Bottom is the current
 * Subtotals choice whatever the layout's setting; in the Compact form, which has no outer label columns,
 * neither label choice is. With no field in Rows or Columns no Subtotals choice is current, and with fields
 * that disagree, none is.
 */
export function isLayoutChosen(layout: PivotLayout, choice: PivotLayoutChoice): boolean {
    const fields = axisFields(layout);
    const atTop = subtotalsShownAtTop(layout);
    switch (choice) {
        case 'doNotShowSubtotals': return fields.length > 0 && fields.every(p => !p.subtotals);
        case 'showSubtotalsAtBottom': return fields.length > 0 && fields.every(p => p.subtotals) && !atTop;
        case 'showSubtotalsAtTop': return fields.length > 0 && fields.every(p => p.subtotals) && atTop;
        case 'grandTotalsOff': return !layout.grandTotalRow && !layout.grandTotalColumn;
        case 'grandTotalsOn': return layout.grandTotalRow && layout.grandTotalColumn;
        case 'grandTotalsOnRowsOnly': return !layout.grandTotalRow && layout.grandTotalColumn;
        case 'grandTotalsOnColumnsOnly': return layout.grandTotalRow && !layout.grandTotalColumn;
        case 'compactForm': return layout.form === 'compact';
        case 'outlineForm': return layout.form === 'outline';
        case 'tabularForm': return layout.form === 'tabular';
        case 'repeatItemLabels': return layout.form !== 'compact' && layout.repeatItemLabels;
        case 'doNotRepeatItemLabels': return layout.form !== 'compact' && !layout.repeatItemLabels;
        default: throw new RangeError(`Unknown PivotLayoutChoice (${String(choice satisfies never)}).`);
    }
}

/**
 * Whether a choice would change what the report shows (ADR-0061): the Layout menu disables one that would
 * not. The current choice never would. Nor would a Subtotals choice with no field in Rows or Columns, Show
 * at Top in the Tabular form, nor a label choice in the Compact form.
 */
export function layoutChoiceChanges(layout: PivotLayout, choice: PivotLayoutChoice): boolean {
    const fields = axisFields(layout);
    const someOff = fields.some(p => !p.subtotals);
    const atTop = subtotalsShownAtTop(layout);
    switch (choice) {
        case 'doNotShowSubtotals': return fields.some(p => p.subtotals);
        case 'showSubtotalsAtBottom': return fields.length > 0 && (someOff || atTop);
        case 'showSubtotalsAtTop': return fields.length > 0 && layout.form !== 'tabular' && (someOff || !atTop);
        case 'repeatItemLabels': return layout.form !== 'compact' && !layout.repeatItemLabels;
        case 'doNotRepeatItemLabels': return layout.form !== 'compact' && layout.repeatItemLabels;
        case 'grandTotalsOff':
        case 'grandTotalsOn':
        case 'grandTotalsOnRowsOnly':
        case 'grandTotalsOnColumnsOnly':
        case 'compactForm':
        case 'outlineForm':
        case 'tabularForm': return !isLayoutChosen(layout, choice);
        default: throw new RangeError(`Unknown PivotLayoutChoice (${String(choice satisfies never)}).`);
    }
}

function axisFields(layout: PivotLayout): readonly PivotFieldPlacement[] {
    return [...layout.rows, ...layout.columns];
}

// Where subtotals are painted: at the top only outside the Tabular form (ADR-0060).
function subtotalsShownAtTop(layout: PivotLayout): boolean {
    return layout.subtotalsAtTop && layout.form !== 'tabular';
}

function withSubtotals(layout: PivotLayout, subtotals: boolean): PivotLayout {
    if (axisFields(layout).every(p => p.subtotals === subtotals)) return layout;
    const set = (placements: readonly PivotFieldPlacement[]): readonly PivotFieldPlacement[] =>
        Object.freeze(placements.map(p => (p.subtotals === subtotals ? p : withPlacement(p, { subtotals }))));
    return withLayout(layout, { rows: set(layout.rows), columns: set(layout.columns) });
}

function withSubtotalsAt(layout: PivotLayout, atTop: boolean): PivotLayout {
    return layout.subtotalsAtTop === atTop ? layout : withLayout(layout, { subtotalsAtTop: atTop });
}

function withGrandTotals(layout: PivotLayout, row: boolean, column: boolean): PivotLayout {
    return layout.grandTotalRow === row && layout.grandTotalColumn === column
        ? layout
        : withLayout(layout, { grandTotalRow: row, grandTotalColumn: column });
}

function withForm(layout: PivotLayout, form: PivotReportForm): PivotLayout {
    return layout.form === form ? layout : withLayout(layout, { form });
}

// ---- The parts ----------------------------------------------------------------------------------

function clamp(index: number, count: number): number {
    return Math.min(Math.max(index, 0), count);
}

// The layout with Σ Values after `place` of its axis' fields: innermost, which the layout says by naming no position,
// where that is all of them.
function withValuesPlace(layout: PivotLayout, place: number): PivotLayout {
    const { valuesPosition: _position, ...rest } = layout;
    return place >= placementsIn(layout, layout.valuesAxis).length ? Object.freeze(rest) : Object.freeze({ ...rest, valuesPosition: place });
}

// Where Σ Values stands among an Area's fields, or `undefined` where it stands in another or nowhere.
function placeIn(layout: PivotLayout, area: PivotArea): number | undefined {
    return area === 'rows' || area === 'columns' ? valuesPlace(layout, area) : undefined;
}

// `index` counts the Area's entries, Σ Values among them: a field dropped before it moves it one along, and one dropped
// after it stands inside its blocks.
function insert(layout: PivotLayout, area: PivotArea, placement: PivotFieldPlacement, index: number): PivotLayout {
    const list = [...placementsIn(layout, area)];
    const values = placeIn(layout, area);
    const at = clamp(index, list.length + (values === undefined ? 0 : 1));
    const after = values !== undefined && at > values;
    list.splice(after ? at - 1 : at, 0, placement);
    const inserted = replace(layout, area, list);
    return values === undefined ? inserted : withValuesPlace(inserted, after ? values : values + 1);
}

function removePlacement(layout: PivotLayout, area: PivotArea, index: number): PivotLayout {
    const values = placeIn(layout, area);
    const removed = replace(layout, area, placementsIn(layout, area).filter((_, i) => i !== index));
    return values === undefined ? removed : withValuesPlace(removed, index < values ? values - 1 : values);
}

function moveValuesPseudoField(layout: PivotLayout, axis: PivotAxis, index: number): PivotLayout {
    const fields = placementsIn(layout, axis).length;
    const at = valuesPlace(layout, axis);
    if (at === undefined && layout.valuesAxis === axis) return layout;
    if (at === undefined) return withValuesPlace(withLayout(layout, { valuesAxis: axis }), clamp(index, fields));
    const target = clamp(index, fields + 1);
    return target === at || target === at + 1 ? layout : withValuesPlace(layout, target > at ? target - 1 : target);
}

function insertValue(layout: PivotLayout, value: PivotValueField, index: number): PivotLayout {
    const at = clamp(index, layout.values.length);
    const values = [...layout.values];
    values.splice(at, 0, value);
    // Value Fields at and after the insertion moved one along; an order by one follows it.
    return remap(withLayout(layout, { values: Object.freeze(values) }), old => (old >= at ? old + 1 : old));
}

function moveValue(layout: PivotLayout, from: number, index: number): PivotLayout {
    const target = clamp(index, layout.values.length);
    if (target === from || target === from + 1) return layout;
    const values = [...layout.values];
    const [moving] = values.splice(from, 1);
    if (moving === undefined) throw new Error('Internal: the moved Value Field was checked to stand in Values.');
    const to = target > from ? target - 1 : target;
    values.splice(to, 0, moving);
    return remap(withLayout(layout, { values: Object.freeze(values) }), old => {
        if (old === from) return to;
        if (from < to && old > from && old <= to) return old - 1;
        if (to < from && old >= to && old < from) return old + 1;
        return old;
    });
}

function removeValue(layout: PivotLayout, index: number): PivotLayout {
    const values = Object.freeze(layout.values.filter((_, i) => i !== index));
    // Σ Values leaves with the second-to-last Value Field, and stands innermost when it comes back (ADR-0782).
    const { valuesPosition: _position, ...innermost } = layout;
    const removed = values.length < 2 ? Object.freeze({ ...innermost, values }) : withLayout(layout, { values });
    // An order by the removed Value Field falls back to its label, in the same direction.
    return remap(removed, old => (old === index ? undefined : old > index ? old - 1 : old));
}

function remap(layout: PivotLayout, map: (old: number) => number | undefined): PivotLayout {
    const mapped = (placements: readonly PivotFieldPlacement[]): readonly PivotFieldPlacement[] => Object.freeze(placements.map(p => {
        const old = p.sort.byValue;
        const sorted = old === undefined ? p : withPlacement(p, { sort: pivotSort(p.sort.direction, map(old)) });
        // A Value Filter follows its Value Field, and leaves with it (ADR-0641).
        const filter = sorted.valueFilter;
        if (filter === undefined) return sorted;
        const now = map(filter.value);
        if (now === undefined) return createPivotFieldPlacement(withoutValueFilter(sorted));
        return now === filter.value ? sorted : withPlacement(sorted, { valueFilter: pivotValueFilter({ ...filter, value: now }) });
    }));
    return withLayout(layout, { filters: mapped(layout.filters), rows: mapped(layout.rows), columns: mapped(layout.columns) });
}

function update(layout: PivotLayout, field: string, change: (placement: PivotFieldPlacement) => PivotFieldPlacement): PivotLayout {
    const at = placementOf(layout, field);
    if (at === undefined) throw new TypeError(`'${field}' stands in none of Filters, Rows and Columns.`);
    const placements = [...placementsIn(layout, at.area)];
    const before = elementAt(placements, at.index);
    const changed = change(before);
    if (changed === before) return layout;
    placements[at.index] = changed;
    return replace(layout, at.area, placements);
}

function replace(layout: PivotLayout, area: PivotArea, placements: readonly PivotFieldPlacement[]): PivotLayout {
    const frozen = Object.freeze([...placements]);
    switch (area) {
        case 'filters': return withLayout(layout, { filters: frozen });
        case 'rows': return withLayout(layout, { rows: frozen });
        case 'columns': return withLayout(layout, { columns: frozen });
        case 'values': throw new RangeError('Filters, Rows or Columns.');
        default: throw new RangeError(`Unknown PivotArea (${String(area satisfies never)}).`);
    }
}

function sameList<T>(one: readonly T[], other: readonly T[]): boolean {
    return one.length === other.length && one.every((item, i) => item === other[i]);
}

function same(one: PivotLayout, other: PivotLayout): boolean {
    return sameList(one.filters, other.filters) && sameList(one.rows, other.rows)
        && sameList(one.columns, other.columns) && sameList(one.values, other.values);
}

function checkArea(area: PivotArea): void {
    if (area !== 'filters' && area !== 'rows' && area !== 'columns') throw new RangeError(`Filters, Rows or Columns, not ${area}.`);
}

function checkIndex(count: number, index: number): void {
    if (!Number.isInteger(index) || index < 0 || index >= count) throw new RangeError(`The Area holds ${count} entries, and ${index} is none of them.`);
}
