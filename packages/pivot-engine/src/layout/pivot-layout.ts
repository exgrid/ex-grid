// The Pivot Layout (ADR-0059): which Pivot Fields stand in which Areas, in what order, with each one's
// settings, and the report's form and totals. It is ExPivot's View State: it holds no value, it is
// serialisable (layout-json.ts), and the Consumer persists it. Frozen; every change is a new layout, which
// is also the change signal. The create functions fill every setting a caller leaves out with the C#
// engine's default, so a layout made here and one made in C# from the same choices are the same layout.

import { conditionalFormatsEqual, pivotConditionalFormat, type PivotConditionalFormat, type PivotConditionalFormatInput } from './conditional-format';
import { customAggregationsEqual, pivotCustomAggregation, type PivotCustomAggregation } from '../aggregates/expression';
import { pivotCalculatedFields, type PivotCalculatedField } from './calculated-field';
import { itemKeysEqual, pivotItemKey, type PivotItemKey } from '../items/item-key';
import {
    pivotDateComparisons, pivotDateOperands, pivotSlicers, pivotTakesBaseField, pivotTakesBaseItem, showValuesAsTitle, type PivotAggregation, type PivotArea, type PivotAxis, type PivotDateComparison, type PivotLabelComparison,
    type PivotReportForm, type PivotShowValuesAs, type PivotSlicer, type PivotSortDirection, type PivotTopBasis, type PivotValueComparison,
} from './pivot-enums';
import { pivotFieldGroups, type PivotFieldGroup, type PivotFieldGroupInput } from './field-group';

/** An Item order: by label, ascending or descending, or by a Value Field's value at each Item's total;
 * `(blank)` is last either way (ADR-0060). */
export interface PivotSort {
    /** Ascending or descending. */
    readonly direction: PivotSortDirection;
    /** The index in the layout's Values of the Value Field to order by; absent to order by label. */
    readonly byValue?: number;
}

/** A Label Filter (ADR-0641): the Items of a row or column field whose label, as the report shows it,
 * does not pass the comparison are hidden as Hidden Items are. */
export interface PivotLabelFilter {
    /** The comparison. */
    readonly comparison: PivotLabelComparison;
    /** The operand; the lower bound of a between. */
    readonly value: string;
    /** The upper bound of `between` and `notBetween`, which alone have one. */
    readonly value2?: string;
}

/** A Date Filter (ADR-0882): the Items of a field of dates whose day does not pass are hidden as Hidden Items are. A day
 * is written `yyyy-MM-dd`. */
export interface PivotDateFilter {
    /** How the day is read: against `value`, or in a period, which names no day. */
    readonly comparison: PivotDateComparison;
    /** The day compared with; the first of a between. */
    readonly value?: string;
    /** The last day of `between` and `notBetween`, which alone have one. */
    readonly value2?: string;
}

/** A Value Filter (ADR-0641): the Items of a row or column field whose figure for a Value Field, at the Item's total
 * across the other axis, fails the comparison, or falls outside Top 10's count, are hidden; under each parent apart. */
export interface PivotValueFilter {
    /** The Value Field read, by its index in the layout's Values. */
    readonly value: number;
    /** The comparison, or `top` and `bottom` for Top 10. */
    readonly comparison: PivotValueComparison;
    /** The operand; the lower bound of a between; Top 10's count, percentage or sum. */
    readonly operand: number;
    /** The upper bound of `between` and `notBetween`, which alone have one. */
    readonly operand2?: number;
    /** What Top 10's count counts; `top` and `bottom` alone have one. */
    readonly basis?: PivotTopBasis;
}

/** A Pivot Field standing in Filters, Rows or Columns, with its settings, which travel with it when it
 * moves between those Areas (ADR-0060/0061). */
export interface PivotFieldPlacement {
    /** The Pivot Field's name. */
    readonly field: string;
    /** The Item order. */
    readonly sort: PivotSort;
    /** The Items the user unticked: every record carrying one is left out of the report, totals included. */
    readonly hiddenItems: readonly PivotItemKey[];
    /** Whether an outer Item of this field has a subtotal (Excel's Automatic) or none. */
    readonly subtotals: boolean;
    /** The field-wide collapse state: true when every Item is collapsed but the toggled ones. */
    readonly collapsed: boolean;
    /** The Items whose collapse state is the opposite of `collapsed`. */
    readonly toggledItems: readonly PivotItemKey[];
    /** The field's Label Filter, or absent for none. A field carries one of its filters and its Hidden Items, or several
     * where the layout says `multipleFilters`, and a field in Filters carries no Label Filter: a layout that says
     * otherwise is refused when it is computed (ADR-0641, ADR-0882). */
    readonly labelFilter?: PivotLabelFilter;
    /** The field's Value Filter, or absent for none; carried as a Label Filter is (ADR-0641). */
    readonly valueFilter?: PivotValueFilter;
    /** The Date Filter of a field of dates, in Filters, Rows or Columns, or absent for none (ADR-0882). */
    readonly dateFilter?: PivotDateFilter;
    /** The field's slicer above the report, or absent for none (ADR-0881): it changes how the field's filter is shown and
     * set, and no figure. It goes where the field goes, and leaves the report with it. */
    readonly slicer?: PivotSlicer;
    /** Whether every Item of a row or column field is laid out under each of its parents, those no record of the report
     * carries with empty cells: Excel's "Show items with no data" (ADR-0885). A field with a Value Filter shows only Items
     * with a value to judge, whatever this says. Absent for the Items the records carry. */
    readonly showItemsWithNoData?: boolean;
}

/** The Item a Show Values As is calculated against (ADR-0780): the one before or after the cell's own, in the
 * order the report shows them, or an Item by its key. */
export type PivotBaseItem = 'previous' | 'next' | PivotItemKey;

/** A Pivot Field standing in Values (ADR-0060). */
export interface PivotValueField {
    /** The Pivot Field's name. */
    readonly field: string;
    /** How the records at a cell are summarised. */
    readonly aggregation: PivotAggregation;
    /** The Custom Aggregation it shows in place of `aggregation`, which is then not read (ADR-0888); absent for the
     * Aggregation. */
    readonly customAggregation?: PivotCustomAggregation;
    /** A caption of the Value Field's own (Excel's Custom Name), or absent for `<Aggregation> of <field>`; a Custom
     * Aggregation that reads no field but those it names is captioned with its name alone. */
    readonly caption?: string;
    /** How the aggregated values are shown. */
    readonly showValuesAs: PivotShowValuesAs;
    /** The Base Field, the row or column field the Show Values As is calculated in, for one that takes one
     * (ADR-0780): a running total in Month. Any other ignores it. */
    readonly baseField?: string;
    /** The Base Item, the Item of the Base Field a value is compared with, for a Show Values As that takes one
     * (ADR-0780). Any other ignores it. */
    readonly baseItem?: PivotBaseItem;
    /** A .NET format string the values are shown in under the report's locale, or absent for General,
     * at most eleven characters besides a minus sign, or `0.00%` for a percentage. */
    readonly numberFormat?: string;
    /** The looks its figures take by what they are, the first rule first: where several hold on a cell, each part of the look
     * comes from the first that sets it (ADR-0913). Absent for none. */
    readonly conditionalFormats?: readonly PivotConditionalFormat[];
}

/** Which Pivot Fields stand in which Areas, and the report's form and totals (ADR-0059). */
export interface PivotLayout {
    /** The report filter's fields, in order. */
    readonly filters: readonly PivotFieldPlacement[];
    /** The row fields, outermost first. */
    readonly rows: readonly PivotFieldPlacement[];
    /** The column fields, outermost first. */
    readonly columns: readonly PivotFieldPlacement[];
    /** The Value Fields, in order. */
    readonly values: readonly PivotValueField[];
    /** Where Σ Values stands when there are two or more Value Fields. */
    readonly valuesAxis: PivotAxis;
    /** How many fields of its axis stand before Σ Values (ADR-0782): 0 for outermost, and absent, or at least as many
     * as there are, for innermost. */
    readonly valuesPosition?: number;
    /** How the row labels are set out. */
    readonly form: PivotReportForm;
    /** Whether a subtotal is carried on its group row (Excel's default) or has a row of its own at the
     * bottom. The Tabular form always puts it at the bottom. */
    readonly subtotalsAtTop: boolean;
    /** Whether the `Grand Total` row is painted at the bottom: Excel's "grand totals for columns". */
    readonly grandTotalRow: boolean;
    /** Whether the `Grand Total` column is painted at the right: Excel's "grand totals for rows". */
    readonly grandTotalColumn: boolean;
    /** Whether every row of the Outline and Tabular forms repeats its outer Items' labels. */
    readonly repeatItemLabels: boolean;
    /** The Field Groups (ADR-0783): each a field in ranges of numbers or in a unit of dates, placed by its name, which is
     * the field's own or another. A field in Values is always the source's own. Absent for none. */
    readonly groups?: readonly PivotFieldGroup[];
    /** Whether a field may carry several filters at once, each on what the others leave: Excel's "Allow multiple filters per
     * field" (ADR-0882). Absent for one filter a field, as Excel starts. */
    readonly multipleFilters?: boolean;
    /** What a value cell with no value shows: Excel's "For empty cells show" (ADR-0885). Text, a `0` included, which no total
     * and no sort reads. Absent for an empty cell. */
    readonly emptyCells?: string;
    /** The calculated fields (ADR-0914): each a formula the user wrote over the sums of fields, placed in Values by its name.
     * Absent for none. */
    readonly calculatedFields?: readonly PivotCalculatedField[];
}

/** A placement's settings, each its default when left out: by label ascending, nothing hidden, subtotals
 * Automatic, expanded. */
export interface PivotFieldPlacementInput {
    /** The Pivot Field's name. */
    readonly field: string;
    /** The Item order. */
    readonly sort?: PivotSort;
    /** The Items unticked. */
    readonly hiddenItems?: readonly PivotItemKey[];
    /** Whether an outer Item has a subtotal. */
    readonly subtotals?: boolean;
    /** The field-wide collapse state. */
    readonly collapsed?: boolean;
    /** The Items whose collapse state is the opposite of `collapsed`. */
    readonly toggledItems?: readonly PivotItemKey[];
    /** The field's Label Filter. */
    readonly labelFilter?: PivotLabelFilter;
    /** The field's Value Filter. */
    readonly valueFilter?: PivotValueFilter;
    /** The field's Date Filter. */
    readonly dateFilter?: PivotDateFilter;
    /** The field's slicer; none when left out. */
    readonly slicer?: PivotSlicer;
    /** Whether every Item is laid out, those with no data too; only those with data when left out (ADR-0885). */
    readonly showItemsWithNoData?: boolean;
}

/** A Value Field's settings, each its default when left out: Sum, the default caption, no calculation,
 * General. */
export interface PivotValueFieldInput {
    /** The Pivot Field's name. */
    readonly field: string;
    /** How the records at a cell are summarised. */
    readonly aggregation?: PivotAggregation;
    /** The Custom Aggregation it shows in place of an Aggregation (ADR-0888). */
    readonly customAggregation?: PivotCustomAggregation;
    /** A caption of the Value Field's own. */
    readonly caption?: string;
    /** How the aggregated values are shown. */
    readonly showValuesAs?: PivotShowValuesAs;
    /** The row or column field the Show Values As is calculated in, for one that takes one. */
    readonly baseField?: string;
    /** The Item of the Base Field a value is compared with, for a Show Values As that takes one. */
    readonly baseItem?: PivotBaseItem;
    /** A .NET format string the values are shown in. */
    readonly numberFormat?: string;
    /** The looks its figures take by what they are, the first rule first (ADR-0913); none when left out. */
    readonly conditionalFormats?: readonly PivotConditionalFormatInput[];
}

/** A layout's settings, each its default when left out: no field anywhere, Σ Values in Columns, the
 * Compact form, subtotals at the top, both grand totals, labels not repeated. A placement or a Value Field
 * may be given by its field's name alone. */
export interface PivotLayoutInput {
    /** The report filter's fields. */
    readonly filters?: readonly (string | PivotFieldPlacementInput)[];
    /** The row fields, outermost first. */
    readonly rows?: readonly (string | PivotFieldPlacementInput)[];
    /** The column fields, outermost first. */
    readonly columns?: readonly (string | PivotFieldPlacementInput)[];
    /** The Value Fields. */
    readonly values?: readonly (string | PivotValueFieldInput)[];
    /** Where Σ Values stands. */
    readonly valuesAxis?: PivotAxis;
    /** How many fields of its axis stand before Σ Values; innermost when left out (ADR-0782). */
    readonly valuesPosition?: number;
    /** How the row labels are set out. */
    readonly form?: PivotReportForm;
    /** Whether a subtotal is carried on its group row. */
    readonly subtotalsAtTop?: boolean;
    /** Whether the `Grand Total` row is painted. */
    readonly grandTotalRow?: boolean;
    /** Whether the `Grand Total` column is painted. */
    readonly grandTotalColumn?: boolean;
    /** Whether the Outline and Tabular forms repeat outer labels. */
    readonly repeatItemLabels?: boolean;
    /** The Field Groups; none when left out (ADR-0783). */
    readonly groups?: readonly PivotFieldGroupInput[];
    /** Whether a field may carry several filters at once; one when left out (ADR-0882). */
    readonly multipleFilters?: boolean;
    /** What a value cell with no value shows; nothing when left out or empty (ADR-0885). */
    readonly emptyCells?: string;
    /** The calculated fields; none when left out (ADR-0914). */
    readonly calculatedFields?: readonly PivotCalculatedField[];
}

const ascending: PivotSort = Object.freeze({ direction: 'ascending' });

function fieldName(field: string): string {
    if (typeof field !== 'string' || field.length === 0) throw new TypeError('A placed field is named.');
    return field;
}

const sortDirections: readonly string[] = ['ascending', 'descending'];
const besideItems: readonly string[] = ['previous', 'next'];

/** A sort, checked and frozen. */
export function pivotSort(direction: PivotSortDirection = 'ascending', byValue?: number): PivotSort {
    if (!sortDirections.includes(direction)) throw new TypeError(`'${direction}' is not a sort direction.`);
    if (byValue === undefined) return direction === 'descending' ? Object.freeze({ direction }) : ascending;
    if (!Number.isInteger(byValue)) throw new TypeError(`A sort by value names a Value Field by its index, not ${byValue}.`);
    return Object.freeze({ direction, byValue });
}

/** Whether two sorts are one. */
export function sortsEqual(a: PivotSort, b: PivotSort): boolean {
    return a.direction === b.direction && a.byValue === b.byValue;
}

/** The Base Field a Value Field is calculated in, or `undefined` where its Show Values As takes none: one named beside
 * such a calculation says nothing, and stands for when another is chosen (ADR-0780). */
export function takenBaseField(value: PivotValueField): string | undefined {
    return pivotTakesBaseField(value.showValuesAs) ? value.baseField : undefined;
}

/** The Base Item a Value Field is calculated against, or `undefined` where its Show Values As takes none. */
export function takenBaseItem(value: PivotValueField): PivotBaseItem | undefined {
    return pivotTakesBaseItem(value.showValuesAs) ? value.baseItem : undefined;
}

/** What a Value Field's Show Values As takes and the Value Field does not name, said as the refusal, or `undefined`
 * where nothing is missing (ADR-0780). */
export function baseProblem(value: PivotValueField): string | undefined {
    const shown = `The Value Field of '${value.field}' is shown as ${showValuesAsTitle(value.showValuesAs)}`;
    if (pivotTakesBaseField(value.showValuesAs) && value.baseField === undefined) return `${shown}, which is calculated in a Base Field, and names none (ADR-0780).`;
    if (pivotTakesBaseItem(value.showValuesAs) && value.baseItem === undefined) return `${shown}, which is calculated against a Base Item, and names none (ADR-0780).`;
    return undefined;
}

/** Whether two Value Fields are one, member by member, as the C# engine's record equality says. */
export function valueFieldsEqual(a: PivotValueField, b: PivotValueField): boolean {
    return a.field === b.field && a.aggregation === b.aggregation && customAggregationsEqual(a.customAggregation, b.customAggregation) && a.caption === b.caption && a.showValuesAs === b.showValuesAs
        && a.numberFormat === b.numberFormat && a.baseField === b.baseField && baseItemsEqual(a.baseItem, b.baseItem)
        && conditionalFormatsEqual(a.conditionalFormats, b.conditionalFormats);
}

function baseItemsEqual(a: PivotBaseItem | undefined, b: PivotBaseItem | undefined): boolean {
    if (typeof a !== 'object' || typeof b !== 'object') return a === b;
    return itemKeysEqual(a, b);
}

/** A Base Item, checked and frozen. */
export function pivotBaseItem(item: PivotBaseItem): PivotBaseItem {
    if (typeof item === 'object') return pivotItemKey(item.kind, item.value);
    if (!besideItems.includes(item)) throw new TypeError(`'${item}' is not a Base Item: 'previous', 'next' or an Item's key.`);
    return item;
}

function keys(list: readonly PivotItemKey[] | undefined): readonly PivotItemKey[] {
    if (list === undefined) return Object.freeze([]);
    return Object.freeze(list.map(key => pivotItemKey(key.kind, key.value)));
}

/** A placement of the field, its settings checked and frozen. */
export function createPivotFieldPlacement(input: string | PivotFieldPlacementInput): PivotFieldPlacement {
    const { field, sort, hiddenItems, subtotals = true, collapsed = false, toggledItems, labelFilter, valueFilter, dateFilter, slicer, showItemsWithNoData }: PivotFieldPlacementInput =
        typeof input === 'string' ? { field: input } : input;
    const placement: { -readonly [K in keyof PivotFieldPlacement]: PivotFieldPlacement[K] } = {
        field: fieldName(field),
        sort: sort === undefined ? ascending : pivotSort(sort.direction, sort.byValue),
        hiddenItems: keys(hiddenItems),
        subtotals,
        collapsed,
        toggledItems: keys(toggledItems),
    };
    if (labelFilter !== undefined) placement.labelFilter = pivotLabelFilter(labelFilter.comparison, labelFilter.value, labelFilter.value2);
    if (valueFilter !== undefined) placement.valueFilter = pivotValueFilter(valueFilter);
    if (dateFilter !== undefined) placement.dateFilter = pivotDateFilter(dateFilter.comparison, dateFilter.value, dateFilter.value2);
    if (slicer !== undefined) {
        if (!pivotSlicers.includes(slicer)) throw new TypeError(`'${slicer as string}' is not a slicer: ${pivotSlicers.join(', ')} (ADR-0881).`);
        placement.slicer = slicer;
    }
    if (showItemsWithNoData === true) placement.showItemsWithNoData = true;
    return Object.freeze(placement);
}

/** A Label Filter, checked and frozen: `between` and `notBetween` have a second operand and no other
 * comparison has one. */
export function pivotLabelFilter(comparison: PivotLabelComparison, value: string, value2?: string): PivotLabelFilter {
    if (typeof value !== 'string') throw new TypeError("A Label Filter's operand is text.");
    const two = comparison === 'between' || comparison === 'notBetween';
    if (two && typeof value2 !== 'string') throw new TypeError(`A Label Filter that is ${comparison} has two operands.`);
    if (!two && value2 !== undefined) throw new TypeError(`A Label Filter that is ${comparison} has one operand.`);
    return Object.freeze(value2 === undefined ? { comparison, value } : { comparison, value, value2 });
}

// A day of the calendar, written `yyyy-MM-dd`: one that is not, 30 February among them, reads back as another.
function isDay(text: unknown): text is string {
    if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(text)) return false;
    const read = new Date(`${text}T00:00:00Z`);
    return !Number.isNaN(read.getTime()) && read.toISOString().startsWith(text) && !text.startsWith('0000');
}

/** A day, checked: what a Date Filter compares with, and what a report's `today` is (ADR-0882). */
export function pivotDay(text: string): string {
    if (!isDay(text)) throw new TypeError(`'${String(text)}' is not a day, which is written yyyy-MM-dd (ADR-0882).`);
    return text;
}

/** A Date Filter, checked and frozen: `between` and `notBetween` have two days, the other comparisons with a day one, and
 * a period none. */
export function pivotDateFilter(comparison: PivotDateComparison, value?: string, value2?: string): PivotDateFilter {
    if (!pivotDateComparisons.includes(comparison)) throw new TypeError(`'${comparison as string}' is not a Date Filter's comparison (ADR-0882).`);
    const operands = pivotDateOperands(comparison);
    if ((operands > 0) !== (value !== undefined) || (operands === 2) !== (value2 !== undefined)) {
        throw new TypeError(`A Date Filter that is ${comparison} names ${operands === 0 ? 'no day' : operands === 1 ? 'one day' : 'two days'}.`);
    }
    return Object.freeze({
        comparison,
        ...(value === undefined ? {} : { value: pivotDay(value) }),
        ...(value2 === undefined ? {} : { value2: pivotDay(value2) }),
    });
}

/** Whether two Date Filters are one; two absent ones are. */
export function dateFiltersEqual(a: PivotDateFilter | undefined, b: PivotDateFilter | undefined): boolean {
    if (a === undefined || b === undefined) return a === b;
    return a.comparison === b.comparison && a.value === b.value && a.value2 === b.value2;
}

/** How many of its Hidden Items, Label Filter, Date Filter and Value Filter a placement carries. */
export function filtersCarried(placement: PivotFieldPlacement): number {
    return [placement.hiddenItems.length > 0, placement.labelFilter !== undefined, placement.dateFilter !== undefined, placement.valueFilter !== undefined]
        .filter(Boolean).length;
}

/** Whether two Label Filters are one; two absent ones are. */
export function labelFiltersEqual(a: PivotLabelFilter | undefined, b: PivotLabelFilter | undefined): boolean {
    if (a === undefined || b === undefined) return a === b;
    return a.comparison === b.comparison && a.value === b.value && a.value2 === b.value2;
}

/**
 * A Value Filter, checked and frozen (ADR-0641): the Value Field by a place from 0; finite operands; `between` and
 * `notBetween` with a second operand; `top` and `bottom` with a basis, a whole count of Items from 1, a percentage
 * above 0 and at most 100, or a sum above 0; no other comparison with either.
 */
export function pivotValueFilter(input: PivotValueFilter): PivotValueFilter {
    const { value, comparison, operand, operand2, basis } = input;
    if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`A Value Filter names a Value Field by its place from 0, not ${value}.`);
    if (typeof operand !== 'number' || !Number.isFinite(operand)) throw new TypeError(`A Value Filter's operand is a finite number, not ${String(operand)}.`);
    const two = comparison === 'between' || comparison === 'notBetween';
    const top = comparison === 'top' || comparison === 'bottom';
    if (two && (typeof operand2 !== 'number' || !Number.isFinite(operand2))) throw new TypeError(`A Value Filter that is ${comparison} has two finite operands.`);
    if (!two && operand2 !== undefined) throw new TypeError(`A Value Filter that is ${comparison} has one operand.`);
    if (top !== (basis !== undefined)) throw new TypeError(top ? `A Top 10 filter says what it counts: items, percent or sum.` : `A Value Filter that is ${comparison} counts nothing.`);
    if (basis === 'items' && (!Number.isSafeInteger(operand) || operand < 1)) throw new RangeError(`Top 10 keeps a whole number of Items from 1, not ${operand}.`);
    if (basis === 'percent' && (operand <= 0 || operand > 100)) throw new RangeError(`Top 10 keeps a percentage above 0 and at most 100, not ${operand}.`);
    if (basis === 'sum' && operand <= 0) throw new RangeError(`Top 10 keeps Items up to a sum above 0, not ${operand}.`);
    const filter: { -readonly [K in keyof PivotValueFilter]: PivotValueFilter[K] } = { value, comparison, operand };
    if (operand2 !== undefined) filter.operand2 = operand2;
    if (basis !== undefined) filter.basis = basis;
    return Object.freeze(filter);
}

/** Whether two Value Filters are one; two absent ones are. */
export function valueFiltersEqual(a: PivotValueFilter | undefined, b: PivotValueFilter | undefined): boolean {
    if (a === undefined || b === undefined) return a === b;
    return a.value === b.value && a.comparison === b.comparison && a.operand === b.operand && a.operand2 === b.operand2 && a.basis === b.basis;
}

/** A Value Field of the field, its settings checked and frozen. */
export function createPivotValueField(input: string | PivotValueFieldInput): PivotValueField {
    const { field, aggregation = 'sum', customAggregation, showValuesAs = 'noCalculation', caption, numberFormat, baseField, baseItem, conditionalFormats = [] }: PivotValueFieldInput =
        typeof input === 'string' ? { field: input } : input;
    const value: { -readonly [K in keyof PivotValueField]: PivotValueField[K] } = { field: fieldName(field), aggregation, showValuesAs };
    if (customAggregation !== undefined) value.customAggregation = pivotCustomAggregation(customAggregation);
    if (caption !== undefined) value.caption = caption;
    if (numberFormat !== undefined) value.numberFormat = numberFormat;
    if (baseField !== undefined) value.baseField = fieldName(baseField);
    if (baseItem !== undefined) value.baseItem = pivotBaseItem(baseItem);
    if (!Array.isArray(conditionalFormats)) throw new TypeError(`The Conditional Formats of '${field}' are a list (ADR-0913).`);
    if (conditionalFormats.length > 0) value.conditionalFormats = Object.freeze(conditionalFormats.map(pivotConditionalFormat));
    return Object.freeze(value);
}

// What an empty cell shows is text on one line: a cell has no second one (ADR-0885).
function emptyCellsText(text: string): string {
    if (typeof text !== 'string') throw new TypeError('What an empty cell shows is text.');
    if (/[\r\n\t]/u.test(text)) throw new TypeError('What an empty cell shows is one line of text, without a tab (ADR-0885).');
    return text;
}

/** A layout, every setting left out taking its default, and every placement and Value Field made by
 * {@link createPivotFieldPlacement} and {@link createPivotValueField}. */
export function createPivotLayout({
    filters = [], rows = [], columns = [], values = [], valuesAxis = 'columns', valuesPosition, form = 'compact', subtotalsAtTop = true,
    grandTotalRow = true, grandTotalColumn = true, repeatItemLabels = false, groups = [], multipleFilters = false, emptyCells = '', calculatedFields = [],
}: PivotLayoutInput = {}): PivotLayout {
    return Object.freeze({
        filters: Object.freeze(filters.map(createPivotFieldPlacement)),
        rows: Object.freeze(rows.map(createPivotFieldPlacement)),
        columns: Object.freeze(columns.map(createPivotFieldPlacement)),
        values: Object.freeze(values.map(createPivotValueField)),
        valuesAxis,
        ...(valuesPosition === undefined ? {} : { valuesPosition }),
        form,
        subtotalsAtTop,
        grandTotalRow,
        grandTotalColumn,
        repeatItemLabels,
        ...(groups.length === 0 ? {} : { groups: pivotFieldGroups(groups) }),
        ...(multipleFilters ? { multipleFilters } : {}),
        ...(emptyCells === '' ? {} : { emptyCells: emptyCellsText(emptyCells) }),
        ...(calculatedFields.length === 0 ? {} : { calculatedFields: pivotCalculatedFields(calculatedFields) }),
    });
}

/** The layout with some of its settings changed, as C#'s `with` makes a new record. */
export function withLayout(layout: PivotLayout, changes: Partial<PivotLayout>): PivotLayout {
    return Object.freeze({ ...layout, ...changes });
}

/** The placement with some of its settings changed. */
export function withPlacement(placement: PivotFieldPlacement, changes: Partial<PivotFieldPlacement>): PivotFieldPlacement {
    return Object.freeze({ ...placement, ...changes });
}

/** No field anywhere: the report is empty and asks for fields. */
export const emptyPivotLayout: PivotLayout = createPivotLayout();

/** How many fields of `axis` stand before Σ Values, all of them where it is innermost; `undefined` where it does not
 * stand on that axis, or fewer than two Value Fields leave none to stand (ADR-0782). */
export function valuesPlace(layout: PivotLayout, axis: PivotAxis): number | undefined {
    if (layout.valuesAxis !== axis || layout.values.length < 2) return undefined;
    const fields = (axis === 'rows' ? layout.rows : layout.columns).length;
    return layout.valuesPosition === undefined ? fields : Math.min(layout.valuesPosition, fields);
}

/** Whether the layout places no field at all. */
export function isEmptyLayout(layout: PivotLayout): boolean {
    return layout.filters.length === 0 && layout.rows.length === 0 && layout.columns.length === 0 && layout.values.length === 0;
}

/** The placements of Filters, Rows or Columns. */
export function placementsIn(layout: PivotLayout, area: PivotArea): readonly PivotFieldPlacement[] {
    switch (area) {
        case 'filters': return layout.filters;
        case 'rows': return layout.rows;
        case 'columns': return layout.columns;
        case 'values': throw new TypeError('Values holds Value Fields; read the layout\'s values.');
        default: throw new RangeError(`Unknown PivotArea '${String(area satisfies never)}'.`);
    }
}

/** Where a field stands among Filters, Rows and Columns, or `undefined` when it stands in none of them. */
export function placementOf(layout: PivotLayout, field: string): { readonly area: PivotArea; readonly index: number } | undefined {
    for (const area of ['filters', 'columns', 'rows'] as const) {
        const index = placementsIn(layout, area).findIndex(placement => placement.field === field);
        if (index >= 0) return { area, index };
    }
    return undefined;
}

/** Whether the field stands anywhere, Values included: a ticked field. */
export function placesField(layout: PivotLayout, field: string): boolean {
    return placementOf(layout, field) !== undefined || layout.values.some(value => value.field === field);
}

/** Whether the placement's Item is collapsed. */
export function isItemCollapsed(placement: PivotFieldPlacement, item: PivotItemKey): boolean {
    return placement.collapsed !== placement.toggledItems.some(key => itemKeysEqual(key, item));
}
