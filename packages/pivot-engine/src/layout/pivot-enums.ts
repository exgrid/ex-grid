// The closed sets of names a Pivot Layout and a report are written in (ADR-0059/0060/0061), spelt as
// the layout's JSON spells them (PivotLayoutJson, version 1), so a layout read from JSON is the layout.

import { aggregations, type Aggregation } from '@ex-grid/data';

/** The type a Consumer declares for a Pivot Field (ADR-0060). It decides the defaults only: where a
 * ticked field goes, which Aggregation a new Value Field takes. Each Item's kind comes from the data. */
export type PivotFieldType = 'text' | 'number' | 'date' | 'boolean';

/** The four places a Pivot Field stands, in Excel's words (ADR-0061). */
export type PivotArea = 'filters' | 'columns' | 'rows' | 'values';

/** Where Σ Values stands, when there are two or more Value Fields: innermost in Columns, Excel's default,
 * or in Rows (ADR-0060). */
export type PivotAxis = 'columns' | 'rows';

/** How a Value Field summarises the records at a cell: Excel's "Summarize Values By" (ADR-0060), the Aggregations
 * `@ex-grid/data` defines for ExGrid's Selection Summary too (DA-18), and two a pivot alone reads, Distinct Count and
 * Median (ADR-0880). */
export type PivotAggregation = Aggregation | 'distinctCount' | 'median';

/** Every Aggregation, in the C# engine's order. */
export const pivotAggregations: readonly PivotAggregation[] = Object.freeze([...aggregations, 'distinctCount', 'median']);

/** How a Value Field's values are shown after aggregation: Excel's fifteen (ADR-0060, ADR-0780). */
export type PivotShowValuesAs = 'noCalculation' | 'percentOfGrandTotal' | 'percentOfColumnTotal' | 'percentOfRowTotal'
    | 'percentOf' | 'percentOfParentRowTotal' | 'percentOfParentColumnTotal' | 'percentOfParentTotal' | 'differenceFrom'
    | 'percentDifferenceFrom' | 'runningTotalIn' | 'percentRunningTotalIn' | 'rankSmallestToLargest' | 'rankLargestToSmallest' | 'index';

/** Every Show Values As, in Excel's order, which is the C# engine's: what Value Field Settings… offers. */
export const pivotShowValuesAsList: readonly PivotShowValuesAs[] = Object.freeze(['noCalculation', 'percentOfGrandTotal',
    'percentOfColumnTotal', 'percentOfRowTotal', 'percentOf', 'percentOfParentRowTotal', 'percentOfParentColumnTotal', 'percentOfParentTotal',
    'differenceFrom', 'percentDifferenceFrom', 'runningTotalIn', 'percentRunningTotalIn', 'rankSmallestToLargest', 'rankLargestToSmallest',
    'index']);

const inBaseField: ReadonlySet<PivotShowValuesAs> = new Set(['percentOf', 'percentOfParentTotal', 'differenceFrom', 'percentDifferenceFrom',
    'runningTotalIn', 'percentRunningTotalIn', 'rankSmallestToLargest', 'rankLargestToSmallest']);
const againstBaseItem: ReadonlySet<PivotShowValuesAs> = new Set(['percentOf', 'differenceFrom', 'percentDifferenceFrom']);
const percentages: ReadonlySet<PivotShowValuesAs> = new Set(['percentOfGrandTotal', 'percentOfColumnTotal', 'percentOfRowTotal', 'percentOf',
    'percentOfParentRowTotal', 'percentOfParentColumnTotal', 'percentOfParentTotal', 'percentDifferenceFrom', 'percentRunningTotalIn']);

/** Whether a Show Values As is calculated in a Base Field, which its Value Field then names (ADR-0780). */
export function pivotTakesBaseField(showValuesAs: PivotShowValuesAs): boolean {
    return inBaseField.has(showValuesAs);
}

/** Whether a Show Values As is calculated against a Base Item, which its Value Field then names (ADR-0780). */
export function pivotTakesBaseItem(showValuesAs: PivotShowValuesAs): boolean {
    return againstBaseItem.has(showValuesAs);
}

/** Whether a Show Values As shows a percentage, in `0.00%` where its Value Field has no number format of its own
 * (ADR-0060, ADR-0780). */
export function isPivotPercentage(showValuesAs: PivotShowValuesAs): boolean {
    return percentages.has(showValuesAs);
}

/** The C# engine's name of a Show Values As, as its messages write it: `DifferenceFrom`, `Index`. */
export function showValuesAsTitle(showValuesAs: PivotShowValuesAs): string {
    return showValuesAs.charAt(0).toUpperCase() + showValuesAs.slice(1);
}

/** How a Label Filter compares an Item's label with its operand: Excel's fourteen (ADR-0641). */
export type PivotLabelComparison = 'equals' | 'doesNotEqual' | 'beginsWith' | 'doesNotBeginWith' | 'endsWith' | 'doesNotEndWith'
    | 'contains' | 'doesNotContain' | 'greaterThan' | 'greaterThanOrEqual' | 'lessThan' | 'lessThanOrEqual' | 'between' | 'notBetween';

/** Every Label Filter comparison, in the C# engine's order: what Label Filters… offers. */
export const pivotLabelComparisons: readonly PivotLabelComparison[] = Object.freeze(['equals', 'doesNotEqual', 'beginsWith',
    'doesNotBeginWith', 'endsWith', 'doesNotEndWith', 'contains', 'doesNotContain', 'greaterThan', 'greaterThanOrEqual', 'lessThan',
    'lessThanOrEqual', 'between', 'notBetween']);

/** How a Date Filter reads an Item's day (ADR-0882): against a day or two, in a period told from today, or in one quarter
 * or month of any year. Excel's Date Filters. */
export type PivotDateComparison = 'equals' | 'doesNotEqual' | 'before' | 'beforeOrEqual' | 'after' | 'afterOrEqual' | 'between' | 'notBetween'
    | 'tomorrow' | 'today' | 'yesterday' | 'nextWeek' | 'thisWeek' | 'lastWeek' | 'nextMonth' | 'thisMonth' | 'lastMonth'
    | 'nextQuarter' | 'thisQuarter' | 'lastQuarter' | 'nextYear' | 'thisYear' | 'lastYear' | 'yearToDate'
    | 'quarter1' | 'quarter2' | 'quarter3' | 'quarter4'
    | 'january' | 'february' | 'march' | 'april' | 'may' | 'june' | 'july' | 'august' | 'september' | 'october' | 'november' | 'december';

/** Every Date Filter comparison, in the C# engine's order: what Date Filters… offers. */
export const pivotDateComparisons: readonly PivotDateComparison[] = Object.freeze(['equals', 'doesNotEqual', 'before', 'beforeOrEqual', 'after',
    'afterOrEqual', 'between', 'notBetween', 'tomorrow', 'today', 'yesterday', 'nextWeek', 'thisWeek', 'lastWeek', 'nextMonth', 'thisMonth', 'lastMonth',
    'nextQuarter', 'thisQuarter', 'lastQuarter', 'nextYear', 'thisYear', 'lastYear', 'yearToDate', 'quarter1', 'quarter2', 'quarter3', 'quarter4',
    'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']);

/** How many days a Date Filter that compares so names: two for a between, one for any other comparison with a day, none
 * for a period. */
export function pivotDateOperands(comparison: PivotDateComparison): 0 | 1 | 2 {
    if (comparison === 'between' || comparison === 'notBetween') return 2;
    return pivotDateComparisons.indexOf(comparison) < pivotDateComparisons.indexOf('between') ? 1 : 0;
}

/** How a Value Filter compares a Value Field's figure at an Item with its operands, or which end Top 10 keeps:
 * Excel's eight comparisons and its Top 10's top and bottom (ADR-0641). */
export type PivotValueComparison = 'equals' | 'doesNotEqual' | 'greaterThan' | 'greaterThanOrEqual' | 'lessThan' | 'lessThanOrEqual'
    | 'between' | 'notBetween' | 'top' | 'bottom';

/** Every Value Filter comparison, in the C# engine's order: what Value Filters… offers, Top 10's two last. */
export const pivotValueComparisons: readonly PivotValueComparison[] = Object.freeze(['equals', 'doesNotEqual', 'greaterThan',
    'greaterThanOrEqual', 'lessThan', 'lessThanOrEqual', 'between', 'notBetween', 'top', 'bottom']);

/** What Top 10's count counts: Items, a percentage of the total, or a sum to reach (ADR-0641). */
export type PivotTopBasis = 'items' | 'percent' | 'sum';

/** The kinds of slicer a placed field has: `buttons`, one for each Item (ADR-0881), or, for a field of dates, a timeline of
 * its `years`, `quarters`, `months` or `days` (ADR-0883). */
export type PivotSlicer = 'buttons' | PivotTimeLevel;

/** The time a timeline's tile stands for (ADR-0883). */
export type PivotTimeLevel = 'years' | 'quarters' | 'months' | 'days';

/** The levels of a timeline, the longest first. */
export const pivotTimeLevels: readonly PivotTimeLevel[] = Object.freeze(['years', 'quarters', 'months', 'days']);

/** The kinds of slicer. */
export const pivotSlicers: readonly PivotSlicer[] = Object.freeze(['buttons', ...pivotTimeLevels]);

/** Whether a slicer is a timeline (ADR-0883). */
export function isPivotTimeline(slicer: PivotSlicer | undefined): slicer is PivotTimeLevel {
    return slicer !== undefined && slicer !== 'buttons';
}

/** Every Top 10 basis, in the C# engine's order. */
export const pivotTopBases: readonly PivotTopBasis[] = Object.freeze(['items', 'percent', 'sum']);

/** How a report sets out its row labels: Excel's "Report Layout" (ADR-0060). */
export type PivotReportForm = 'compact' | 'outline' | 'tabular';

/** Ascending or descending, for an Item order; `(blank)` is last either way (ADR-0060). */
export type PivotSortDirection = 'ascending' | 'descending';

/** The kind of an Item, which comes from its value (ADR-0060). {@link pivotItemKinds} is the ascending
 * order across kinds. */
export type PivotItemKind = 'number' | 'date' | 'text' | 'boolean' | 'error' | 'blank';

/** Every Item kind, in the ascending order across kinds: numbers, dates, text, Booleans, `#NUM!`, then
 * `(blank)`. */
export const pivotItemKinds: readonly PivotItemKind[] = Object.freeze(['number', 'date', 'text', 'boolean', 'error', 'blank']);

/** A part of a Date column a Pivot Field can be declared as: its year, quarter or month (ADR-0060). */
export type PivotDatePart = 'year' | 'quarter' | 'month';

/** What a row of a report stands for (ADR-0059/0060): an Item of the innermost field, a group row, a
 * subtotal, or the grand total; or a Pending Row, kept for a sibling outside a Sibling Window and never shown
 * (ADR-0370 section 3). */
export type PivotRowRole = 'item' | 'group' | 'subtotal' | 'grandTotal' | 'pending';

/** What a value column of a report stands for (ADR-0060). */
export type PivotColumnRole = 'item' | 'subtotal' | 'grandTotal';

/** The C# engine's name of an Aggregation, as its messages write it: `Sum`, `CountNumbers`, `StdDevp`. */
export function aggregationTitle(aggregation: PivotAggregation): string {
    return aggregation.charAt(0).toUpperCase() + aggregation.slice(1);
}

/** The C# engine's name of an Item kind, as a key's text and its messages write it: `Text`, `Number`. */
export function itemKindTitle(kind: PivotItemKind): string {
    return kind.charAt(0).toUpperCase() + kind.slice(1);
}

/** The order of an Item kind among the kinds, ascending. */
export function itemKindOrder(kind: PivotItemKind): number {
    return pivotItemKinds.indexOf(kind);
}
