// The two parts of an Excel PivotTable (ADR-0889): the cache's definition over the records' Table, and the table's own,
// made from a Pivot Layout. Excel computes the figures when it opens the file, from the records; what is written here is
// what it computes them by. ExPivot.Xlsx's PivotTableParts writes the same text.

import type { PivotDateComparison, PivotFieldPlacement, PivotItemKey, PivotItemKind, PivotLabelComparison, PivotLayout, PivotShowValuesAs, PivotTopBasis, PivotValueComparison, PivotValueField } from '@ex-grid/pivot-engine';
import { formatCell } from '@ex-grid/data-xlsx';
import { defined, elementAt, unreachable } from './must';
import { roundTrip } from './round-trip';
import { element, flag, group, type XmlAttribute } from './xml';

const mainNamespace = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const x14 = 'http://schemas.microsoft.com/office/spreadsheetml/2009/9/main';

/** The field Σ Values is, among a table's row or column fields. */
const valuesField = '-2';

/** An Item as the cache holds it: a value of a field's own, or the label of a date part's or a group's. */
export interface TableItem {
    readonly key: PivotItemKey;
    /** The text the column holds in the key's place, for a field whose column holds labels. */
    readonly label: string | undefined;
}

/** A column of the records' Table, which is a field of the PivotTable. */
export interface TableField {
    /** Its header, no other column's in any case. */
    readonly caption: string;
    /** The number format its Items are shown in; 0 for General. */
    readonly numberFormatId: number;
    /** The area it stands in, if any. */
    readonly axis: 'filters' | 'rows' | 'columns' | undefined;
    /** Its settings, where it stands in an area. */
    readonly placement: PivotFieldPlacement | undefined;
    /** Its Items in the report's order, where it stands in an area. */
    readonly items: readonly TableItem[];
    /** The Items the user hid, and, in Filters, those a Date Filter hides; by index. */
    readonly hidden: ReadonlySet<number>;
    /** The Items collapsed, by index. */
    readonly collapsed: ReadonlySet<number>;
    /** Whether Excel orders its Items by their values as the report does; otherwise they keep the order written. */
    readonly sorts: boolean;
    /** Whether it stands in Values. */
    readonly isData: boolean;
}

/** A Value Field of the table. */
export interface TableValue {
    readonly value: PivotValueField;
    /** Its name, no column's and no other Value Field's. */
    readonly caption: string;
    /** The field it reads, by its column. */
    readonly field: number;
    readonly numberFormatId: number;
    /** The Base Field's column, where its Show Values As takes one. */
    readonly baseField: number | undefined;
    /** The Base Item: its index, or the ones Excel means the previous and the next by. */
    readonly baseItem: number | undefined;
}

/** Everything the two parts say. */
export interface TableModel {
    readonly layout: PivotLayout;
    readonly fields: readonly TableField[];
    readonly values: readonly TableValue[];
    /** Each area's fields, by their columns, in order. */
    readonly filters: readonly number[];
    readonly rows: readonly number[];
    readonly columns: readonly number[];
    /** The records' Table. */
    readonly source: string;
    /** The table's place, its report filters not counted. */
    readonly place: { readonly top: number; readonly left: number; readonly bottom: number; readonly right: number };
    /** The header's first row of column Items and the first row of values, counted from the place's top. */
    readonly firstHeaderRow: number;
    readonly firstDataRow: number;
    readonly firstDataColumn: number;
    readonly words: { readonly values: string; readonly rowLabels: string; readonly grandTotal: string };
}

/** `ST_ItemType` names nothing before or after an Item: Excel writes these for `(previous)` and `(next)`. */
export const previousItem = 1_048_828;
export const nextItem = 1_048_829;

/** The day Excel's serial counts from, as ticks: 1899-12-30. */
const excelEpoch = 599_264_352_000_000_000n;
const ticksPerDay = 864_000_000_000;

/** A date as Excel's serial number. */
export function serialOf(ticks: bigint): string {
    return roundTrip(Number(ticks - excelEpoch) / ticksPerDay);
}

function serialOfDay(day: string): string {
    return String(Math.round(Date.parse(`${day}T00:00:00Z`) / 86_400_000) + 25_569);
}

// ---- The cache ------------------------------------------------------------------------------------

/** The cache's definition: a Table of the workbook, its records not saved and read again when the file opens. */
export function cacheDefinition(model: TableModel): string {
    return element('pivotCacheDefinition', [
        ['saveData', '0'], ['refreshOnLoad', '1'], ['refreshedBy', 'ExPivot'], ['createdVersion', '6'], ['refreshedVersion', '6'],
        ['minRefreshableVersion', '3'], ['xmlns', mainNamespace],
    ], [
        element('cacheSource', [['type', 'worksheet']], [element('worksheetSource', [['name', model.source]])]),
        group('cacheFields', model.fields.map(field => element('cacheField',
            [['name', field.caption], ['numFmtId', String(field.numberFormatId)]], [sharedItems(field.items)]))),
    ]);
}

// A field's Items, with what Excel notes of their kinds, or nothing for a field in no area, whose records Excel reads.
function sharedItems(items: readonly TableItem[]): string {
    if (items.length === 0) return element('sharedItems', []);
    const kinds = new Set(items.map(item => (item.label === undefined ? item.key.kind : 'text')));
    const has = (...any: readonly PivotItemKind[]): boolean => any.some(kind => kinds.has(kind));
    const text = has('text', 'boolean', 'error');
    const blank = has('blank');
    const mixed = [text, has('number'), has('date')].filter(Boolean).length > 1;
    const numbers = items.flatMap(item => (item.label === undefined && item.key.kind === 'number' ? [Number(item.key.value)] : []));
    const dates = items.flatMap(item => (item.label === undefined && item.key.kind === 'date' ? [secondOf(defined(item.key.value, "a date's text"))] : [])).toSorted();
    return element('sharedItems', [
        ['containsSemiMixedTypes', flag(text || blank, true)],
        ['containsNonDate', flag(text || has('number'), true)],
        ['containsDate', flag(dates.length > 0, false)],
        ['containsString', flag(text, true)],
        ['containsBlank', flag(blank, false)],
        ['containsMixedTypes', flag(mixed, false)],
        ['containsNumber', flag(numbers.length > 0, false)],
        ['containsInteger', flag(numbers.length > 0 && numbers.every(number => Number.isInteger(number)), false)],
        ['minValue', numbers.length > 0 ? roundTrip(numbers.reduce((a, b) => Math.min(a, b))) : undefined],
        ['maxValue', numbers.length > 0 ? roundTrip(numbers.reduce((a, b) => Math.max(a, b))) : undefined],
        ['minDate', dates[0]],
        ['maxDate', dates.at(-1)],
        ['count', String(items.length)],
    ], items.map(sharedItem));
}

// A date Item to its second, which is what a cache writes.
function secondOf(value: string): string {
    return value.slice(0, 19);
}

function sharedItem({ key, label }: TableItem): string {
    if (label !== undefined) return element('s', [['v', label]]);
    switch (key.kind) {
        case 'blank': return element('m', []);
        case 'number': return element('n', [['v', key.value]]);
        case 'date': return element('d', [['v', secondOf(defined(key.value, "a date's text"))]]);
        case 'boolean': return element('b', [['v', key.value === 'TRUE' ? '1' : '0']]);
        case 'error': return element('e', [['v', key.value]]);
        case 'text': return element('s', [['v', key.value]]);
        default: return unreachable(key.kind);
    }
}

// ---- The table ------------------------------------------------------------------------------------

/** The table's definition, under the workbook's first cache. */
export function tableDefinition(model: TableModel): string {
    const { layout, place, values } = model;
    const several = values.length > 1;
    const onRows = several && layout.valuesAxis === 'rows';
    const axisLength = (onRows ? model.rows : model.columns).length;
    const at = several && layout.valuesPosition !== undefined && layout.valuesPosition < axisLength ? layout.valuesPosition : undefined;
    const axisFields = (fields: readonly number[], holdsValues: boolean): readonly string[] => {
        const names = fields.map(String);
        if (holdsValues) names.splice(at === undefined ? names.length : at, 0, valuesField);
        return names.map(x => element('field', [['x', x]]));
    };
    const compact = layout.form === 'compact';
    return element('pivotTableDefinition', [
        ['name', 'PivotTable1'], ['cacheId', '1'], ['dataOnRows', flag(onRows, false)], ['dataPosition', at === undefined ? undefined : String(at)],
        ['applyNumberFormats', '0'], ['applyBorderFormats', '0'], ['applyFontFormats', '0'], ['applyPatternFormats', '0'], ['applyAlignmentFormats', '0'],
        ['applyWidthHeightFormats', '1'], ['dataCaption', model.words.values], ['grandTotalCaption', model.words.grandTotal],
        ['missingCaption', layout.emptyCells], ['updatedVersion', '6'], ['minRefreshableVersion', '3'], ['useAutoFormatting', '1'],
        ['rowGrandTotals', flag(layout.grandTotalColumn, true)], ['colGrandTotals', flag(layout.grandTotalRow, true)], ['itemPrintTitles', '1'],
        ['createdVersion', '6'], ['indent', '0'], ['compact', flag(compact, true)], ['compactData', flag(compact, true)],
        ['outline', flag(layout.form !== 'tabular', false)], ['outlineData', flag(layout.form !== 'tabular', false)],
        ['multipleFieldFilters', flag(layout.multipleFilters === true, true)], ['rowHeaderCaption', compact ? model.words.rowLabels : undefined],
        ['xmlns', mainNamespace],
    ], [
        element('location', [
            ['ref', `${formatCell(place.top, place.left)}:${formatCell(place.bottom, place.right)}`],
            ['firstHeaderRow', String(model.firstHeaderRow)], ['firstDataRow', String(model.firstDataRow)], ['firstDataCol', String(model.firstDataColumn)],
            ['rowPageCount', model.filters.length === 0 ? undefined : String(model.filters.length)], ['colPageCount', model.filters.length === 0 ? undefined : '1'],
        ]),
        group('pivotFields', model.fields.map(field => pivotField(field, layout))),
        group('rowFields', axisFields(model.rows, onRows)),
        group('colFields', axisFields(model.columns, several && !onRows)),
        group('pageFields', model.filters.map(fld => pageField(elementAt(model.fields, fld), fld))),
        group('dataFields', values.map(dataField)),
        element('pivotTableStyleInfo', [['name', 'PivotStyleLight16'], ['showRowHeaders', '1'], ['showColHeaders', '1'], ['showRowStripes', '0'], ['showColStripes', '0'], ['showLastColumn', '1']]),
        group('filters', filtersOf(model)),
    ]);
}

const axes = Object.freeze({ filters: 'axisPage', rows: 'axisRow', columns: 'axisCol' });

// The one Item a report filter shows, which Excel names in its page field instead of hiding the rest.
function onlyShown(field: TableField): number | undefined {
    return field.axis === 'filters' && field.items.length > 1 && field.hidden.size === field.items.length - 1
        ? field.items.findIndex((_, index) => !field.hidden.has(index)) : undefined;
}

function pivotField(field: TableField, layout: PivotLayout): string {
    const { placement, axis } = field;
    const compact = layout.form === 'compact';
    const outline = layout.form !== 'tabular';
    const form: readonly XmlAttribute[] = [
        ['compact', flag(compact, true)], ['numFmtId', field.numberFormatId === 0 ? undefined : String(field.numberFormatId)], ['outline', flag(outline, true)],
    ];
    if (placement === undefined || axis === undefined) {
        return element('pivotField', [['dataField', flag(field.isData, false)], ...form, ['showAll', '0']]);
    }
    const listed = onlyShown(field) === undefined;
    const hides = listed && field.hidden.size > 0;
    const { sort, subtotals } = placement;
    const items = field.items.map((_, index) => element('item', [
        ['h', flag(listed && field.hidden.has(index), false)], ['sd', flag(!field.collapsed.has(index), true)], ['x', String(index)],
    ]));
    if (subtotals) items.push(element('item', [['t', 'default']]));
    return element('pivotField', [
        ['axis', axes[axis]], ['dataField', flag(field.isData, false)], ...form,
        ['subtotalTop', flag(layout.subtotalsAtTop && outline, true)], ['multipleItemSelectionAllowed', flag(axis === 'filters' && hides, false)],
        ['showAll', placement.showItemsWithNoData === true ? '1' : '0'],
        ['sortType', field.sorts || sort.byValue !== undefined ? sort.direction : undefined], ['defaultSubtotal', flag(subtotals, true)],
    ], [
        group('items', items),
        sort.byValue === undefined ? '' : element('autoSortScope', [], [element('pivotArea', [['dataOnly', '0'], ['outline', '0'], ['fieldPosition', '0']], [
            group('references', [element('reference', [['field', '4294967294'], ['count', '1'], ['selected', '0']], [element('x', [['v', String(sort.byValue)]])])]),
        ])]),
        layout.repeatItemLabels && !compact && axis === 'rows'
            ? extension('{2946ED86-A175-432a-8AC1-64E0C546D7DE}', element('x14:pivotField', [['fillDownLabels', '1']])) : '',
    ]);
}

function extension(uri: string, inside: string): string {
    return element('extLst', [], [element('ext', [['uri', uri], ['xmlns:x14', x14]], [inside])]);
}

function pageField(field: TableField, at: number): string {
    const only = onlyShown(field);
    return element('pageField', [['fld', String(at)], ['item', only === undefined ? undefined : String(only)], ['hier', '-1']]);
}

/** How Excel names an Aggregation, for those it has; Sum is what it takes for none. */
export const subtotalNames: ReadonlyMap<PivotValueField['aggregation'], string | undefined> = new Map<PivotValueField['aggregation'], string | undefined>([
    ['sum', undefined], ['count', 'count'], ['average', 'average'], ['max', 'max'], ['min', 'min'], ['product', 'product'], ['countNumbers', 'countNums'],
    ['stdDev', 'stdDev'], ['stdDevp', 'stdDevp'], ['var', 'var'], ['varp', 'varp'],
]);

const shownAs: Readonly<Record<PivotShowValuesAs, { readonly showDataAs?: string; readonly pivotShowAs?: string }>> = Object.freeze({
    noCalculation: {}, percentOfGrandTotal: { showDataAs: 'percentOfTotal' }, percentOfColumnTotal: { showDataAs: 'percentOfCol' },
    percentOfRowTotal: { showDataAs: 'percentOfRow' }, percentOf: { showDataAs: 'percent' }, percentOfParentRowTotal: { pivotShowAs: 'percentOfParentRow' },
    percentOfParentColumnTotal: { pivotShowAs: 'percentOfParentCol' }, percentOfParentTotal: { pivotShowAs: 'percentOfParent' },
    differenceFrom: { showDataAs: 'difference' }, percentDifferenceFrom: { showDataAs: 'percentDiff' }, runningTotalIn: { showDataAs: 'runTotal' },
    percentRunningTotalIn: { pivotShowAs: 'percentOfRunningTotal' }, rankSmallestToLargest: { pivotShowAs: 'rankAscending' },
    rankLargestToSmallest: { pivotShowAs: 'rankDescending' }, index: { showDataAs: 'index' },
});

function dataField({ value, caption, field, numberFormatId, baseField = 0, baseItem = 0 }: TableValue): string {
    const { showDataAs, pivotShowAs } = shownAs[value.showValuesAs];
    return element('dataField', [
        ['name', caption], ['fld', String(field)], ['subtotal', subtotalNames.get(value.aggregation)], ['showDataAs', showDataAs],
        ['baseField', String(baseField)], ['baseItem', String(baseItem)], ['numFmtId', numberFormatId === 0 ? undefined : String(numberFormatId)],
    ], pivotShowAs === undefined ? [] : [extension('{E15A36E0-9728-4e99-A89B-3F7291B0FE68}', element('x14:dataField', [['pivotShowAs', pivotShowAs]]))]);
}

// ---- The filters ----------------------------------------------------------------------------------

type Operator = 'notEqual' | 'greaterThan' | 'greaterThanOrEqual' | 'lessThan' | 'lessThanOrEqual' | undefined;

// The conditions a comparison is: each an operator and what it compares with; two are both to hold, or either.
function conditions(tests: readonly (readonly [Operator, string])[], both = false): string {
    return element('customFilters', [['and', flag(both, false)]], tests.map(([operator, val]) => element('customFilter', [['operator', operator], ['val', val]])));
}

/** The eight comparisons Excel's filters of labels, of days and of values share. */
type Compared = 'equals' | 'doesNotEqual' | 'greaterThan' | 'greaterThanOrEqual' | 'lessThan' | 'lessThanOrEqual' | 'between' | 'notBetween';

// A between is at least one and at most the other; not between is below the one or above the other.
function comparison(name: Compared, first: string, second: string | undefined): string {
    switch (name) {
        case 'equals': return conditions([[undefined, first]]);
        case 'doesNotEqual': return conditions([['notEqual', first]]);
        case 'between': return conditions([['greaterThanOrEqual', first], ['lessThanOrEqual', defined(second, "a between's second operand")]], true);
        case 'notBetween': return conditions([['lessThan', first], ['greaterThan', defined(second, "a between's second operand")]]);
        case 'greaterThan':
        case 'greaterThanOrEqual':
        case 'lessThan':
        case 'lessThanOrEqual': return conditions([[name, first]]);
        default: return unreachable(name);
    }
}

// Excel's name of each Label Filter, and the comparison it is or the part of the label its wildcards leave.
const labelTypes: Readonly<Record<PivotLabelComparison, readonly [type: string, is: Compared | ((value: string) => string)]>> = Object.freeze({
    equals: ['captionEqual', 'equals'], doesNotEqual: ['captionNotEqual', 'doesNotEqual'],
    beginsWith: ['captionBeginsWith', (value: string) => conditions([[undefined, `${value}*`]])],
    doesNotBeginWith: ['captionNotBeginsWith', (value: string) => conditions([['notEqual', `${value}*`]])],
    endsWith: ['captionEndsWith', (value: string) => conditions([[undefined, `*${value}`]])],
    doesNotEndWith: ['captionNotEndsWith', (value: string) => conditions([['notEqual', `*${value}`]])],
    contains: ['captionContains', (value: string) => conditions([[undefined, `*${value}*`]])],
    doesNotContain: ['captionNotContains', (value: string) => conditions([['notEqual', `*${value}*`]])],
    greaterThan: ['captionGreaterThan', 'greaterThan'], greaterThanOrEqual: ['captionGreaterThanOrEqual', 'greaterThanOrEqual'],
    lessThan: ['captionLessThan', 'lessThan'], lessThanOrEqual: ['captionLessThanOrEqual', 'lessThanOrEqual'],
    between: ['captionBetween', 'between'], notBetween: ['captionNotBetween', 'notBetween'],
} as const);

const valueTypes: Readonly<Record<Exclude<PivotValueComparison, 'top' | 'bottom'>, string>> = Object.freeze({
    equals: 'valueEqual', doesNotEqual: 'valueNotEqual', greaterThan: 'valueGreaterThan', greaterThanOrEqual: 'valueGreaterThanOrEqual',
    lessThan: 'valueLessThan', lessThanOrEqual: 'valueLessThanOrEqual', between: 'valueBetween', notBetween: 'valueNotBetween',
});

const topTypes: Readonly<Record<PivotTopBasis, string>> = Object.freeze({ items: 'count', percent: 'percent', sum: 'sum' });

const months: readonly PivotDateComparison[] = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const quarters: readonly PivotDateComparison[] = ['quarter1', 'quarter2', 'quarter3', 'quarter4'];
const dayTypes: ReadonlyMap<PivotDateComparison, readonly [type: string, is: Compared]> = new Map<PivotDateComparison, readonly [string, Compared]>([
    ['equals', ['dateEqual', 'equals']], ['doesNotEqual', ['dateNotEqual', 'doesNotEqual']], ['before', ['dateOlderThan', 'lessThan']],
    ['beforeOrEqual', ['dateOlderThanOrEqual', 'lessThanOrEqual']], ['after', ['dateNewerThan', 'greaterThan']],
    ['afterOrEqual', ['dateNewerThanOrEqual', 'greaterThanOrEqual']], ['between', ['dateBetween', 'between']], ['notBetween', ['dateNotBetween', 'notBetween']],
]);

// Excel's name of a period: `M1`, `Q1`, or the comparison's own.
function periodType(period: PivotDateComparison): string {
    const month = months.indexOf(period);
    if (month >= 0) return `M${String(month + 1)}`;
    const quarter = quarters.indexOf(period);
    return quarter >= 0 ? `Q${String(quarter + 1)}` : period;
}

// Each row and column field's Label, Date and Value Filter as Excel's own, outermost first, as the report applies them.
function filtersOf(model: TableModel): readonly string[] {
    const written: string[] = [];
    const add = (fld: number, type: string, values: readonly XmlAttribute[], condition: string): void => {
        written.push(element('filter', [['fld', String(fld)], ['type', type], ['evalOrder', '-1'], ['id', String(written.length + 1)], ...values],
            [element('autoFilter', [['ref', 'A1']], [element('filterColumn', [['colId', '0']], [condition])])]));
    };
    for (const fld of [...model.rows, ...model.columns]) {
        const { labelFilter, dateFilter, valueFilter } = defined(elementAt(model.fields, fld).placement, "a placed field's settings");
        if (labelFilter !== undefined) {
            const { value, value2 } = labelFilter;
            const [type, is] = labelTypes[labelFilter.comparison];
            add(fld, type, [['stringValue1', value], ['stringValue2', value2]], typeof is === 'string' ? comparison(is, value, value2) : is(value));
        }
        if (dateFilter !== undefined) {
            const { value, value2 } = dateFilter;
            const day = dayTypes.get(dateFilter.comparison);
            if (day === undefined) add(fld, periodType(dateFilter.comparison), [], element('dynamicFilter', [['type', periodType(dateFilter.comparison)]]));
            else add(fld, day[0], [], comparison(day[1], serialOfDay(defined(value, "a Date Filter's day")), value2 === undefined ? undefined : serialOfDay(value2)));
        }
        if (valueFilter !== undefined) {
            const { operand, operand2, basis } = valueFilter;
            const measure: readonly XmlAttribute[] = [['iMeasureFld', String(valueFilter.value)]];
            const first = roundTrip(operand);
            if (valueFilter.comparison === 'top' || valueFilter.comparison === 'bottom') {
                add(fld, topTypes[defined(basis, "Top 10's basis")], measure,
                    element('top10', [['top', flag(valueFilter.comparison === 'top', true)], ['percent', flag(basis === 'percent', false)], ['val', first]]));
            } else {
                add(fld, valueTypes[valueFilter.comparison], measure, comparison(valueFilter.comparison, first, operand2 === undefined ? undefined : roundTrip(operand2)));
            }
        }
    }
    return written;
}
