// The chart of one of a Board's pivots (ADR-0895), read as ExBoard's BoardSpec reads it: a `chart` that names a pivot in
// place of a Chart Spec's axis and series.

import { BoardRefusedError, isJsonObject, jsonMember, jsonMemberNames, shapeColumn, type DataShape, type JsonObject, type JsonValue } from '@ex-grid/data';
import { aggregationTitle, type PivotAggregation, type PivotShowValuesAs } from '@ex-grid/pivot-engine';
import { sourceField, type BoardPivotView } from './board-spec';

/** How the chart of a Board's pivot is drawn (ADR-0895), every member as its default where the Board leaves it out. */
export interface BoardPivotChartSpec {
    /** The pivot view whose chart it is. */
    readonly pivot: string;
    /** What the figures are drawn as: an Amount, a bar from zero, or a Level, a line. */
    readonly kind: 'amount' | 'level';
    /** Whether the column Items of each value stand on top of one another. */
    readonly stack: boolean;
    /** Whether the bars lie across, their names beside them. */
    readonly down: boolean;
    /** What stands across: the names of the report's rows, or the values a single row field's Items stand for. */
    readonly across: 'names' | 'values';
}

const keys = ['pivot', 'kind', 'stack', 'down', 'across'];
/** The members only a Chart Spec has: beside `pivot` they would draw figures the report does not hold. */
const chartSpecKeys = ['version', 'title', 'axis', 'series', 'notes', 'surface'];

/** Whether a view's `chart` is the chart of a pivot, rather than a Chart Spec. */
export function namesPivot(spec: JsonValue): spec is JsonObject {
    return isJsonObject(spec) && jsonMember(spec, 'pivot') !== undefined;
}

/** Reads the `chart` standing at `path`, which names a pivot. */
export function readPivotChartSpec(spec: JsonObject, path: string): BoardPivotChartSpec {
    for (const name of jsonMemberNames(spec)) {
        if (chartSpecKeys.includes(name)) {
            throw new BoardRefusedError(`${path}.${name}`, `The chart of a pivot has no '${name}': its axis and series are the pivot's. Leave out '${name}', or leave out 'pivot' and write a Chart Spec.`);
        }
        if (!keys.includes(name)) throw new BoardRefusedError(`${path}.${name}`, `The chart of a pivot has no member '${name}'.`);
    }
    const pivot = jsonMember(spec, 'pivot');
    if (typeof pivot !== 'string' || pivot === '') throw new BoardRefusedError(`${path}.pivot`, "The chart of a pivot names the pivot's view, in 'pivot'.");
    return Object.freeze({
        pivot,
        kind: oneOf(spec, 'kind', ['amount', 'level'], path),
        stack: flag(spec, 'stack', path),
        down: flag(spec, 'down', path),
        across: oneOf(spec, 'across', ['names', 'values'], path),
    });
}

/** Refuses the chart `spec`, standing at `path`, where `pivot`, the view it names, is no pivot it can be the chart of. */
export function checkPivotChart(spec: BoardPivotChartSpec, path: string, pivot: BoardPivotView, input: DataShape): void {
    const { values, rows, columns } = pivot.layout;
    if (values.length === 0) throw new BoardRefusedError(`${path}.pivot`, `Pivot '${pivot.id}' has no values, so its chart would show nothing.`);
    if (spec.across === 'values') {
        const [row] = rows;
        if (row === undefined || rows.length > 1) {
            throw new BoardRefusedError(`${path}.across`, `Pivot '${pivot.id}' has ${rows.length === 0 ? 'no row field' : `${String(rows.length)} row fields`}, and only one can be placed by its values: leave out 'across'.`);
        }
        const group = pivot.layout.groups?.find(({ name }) => name === row.field);
        if (group !== undefined && !(group.kind === 'date' && group.days !== undefined)) {
            throw new BoardRefusedError(`${path}.across`, `Pivot '${pivot.id}' has groups of '${group.field}' in its rows, and only a run of days is placed by its value: leave out 'across'.`);
        }
        const kind = shapeColumn(input, sourceField(pivot.layout, row.field))?.kind;
        if (kind === 'text' || kind === 'boolean') {
            throw new BoardRefusedError(`${path}.across`, `Pivot '${pivot.id}' has '${row.field}' in its rows, a ${kind}, and only a date or a number is placed by its value: leave out 'across'.`);
        }
    }
    if (!spec.stack) return;
    if (spec.kind === 'level') throw new BoardRefusedError(`${path}.stack`, "Lines are not stacked: leave out 'stack', or draw the figures as an amount.");
    if (columns.length === 0) throw new BoardRefusedError(`${path}.stack`, `Pivot '${pivot.id}' has no columns to stack: place a field in its columns, or leave out 'stack'.`);
    const formula = values.find(({ field }) => pivot.layout.calculatedFields?.some(({ name }) => name === field) === true);
    if (formula !== undefined) {
        throw new BoardRefusedError(`${path}.stack`, `The calculated field '${formula.field}' need not add up across the pivot's columns, so it is not stacked: `
            + "leave out 'stack', or use a sum or a count.");
    }
    const custom = values.find(({ customAggregation }) => customAggregation !== undefined);
    if (custom?.customAggregation !== undefined) {
        throw new BoardRefusedError(`${path}.stack`, `The custom aggregation '${custom.customAggregation.name}' of '${custom.field}' does not add up across the pivot's columns, so it is not stacked: `
            + "leave out 'stack', or use a sum or a count.");
    }
    const apart = values.find(value => !additive.has(value.aggregation) || !additiveShown.has(value.showValuesAs));
    if (apart !== undefined) {
        const shown = additive.has(apart.aggregation) ? `, shown as '${apart.showValuesAs}',` : '';
        throw new BoardRefusedError(`${path}.stack`, `The ${aggregationTitle(apart.aggregation)} of '${apart.field}'${shown} does not add up across the pivot's columns, so it is not stacked: `
            + "leave out 'stack', or use a sum or a count.");
    }
}

// What adds up across a report's columns, as a Pivot Chart stacks it (ADR-0752, section 5).
const additive: ReadonlySet<PivotAggregation> = new Set(['sum', 'count', 'countNumbers']);
const additiveShown: ReadonlySet<PivotShowValuesAs> = new Set(['noCalculation', 'percentOfGrandTotal', 'percentOfRowTotal']);

function flag(spec: JsonObject, name: string, path: string): boolean {
    const value = jsonMember(spec, name);
    if (value === undefined) return false;
    if (typeof value !== 'boolean') throw new BoardRefusedError(`${path}.${name}`, `'${name}' is true or false.`);
    return value;
}

// The first of `allowed` is the default.
function oneOf<T extends string>(spec: JsonObject, name: string, allowed: readonly [T, T], path: string): T {
    const value = jsonMember(spec, name);
    if (value === undefined) return allowed[0];
    const found = allowed.find(one => one === value);
    if (found === undefined) throw new BoardRefusedError(`${path}.${name}`, `'${name}' is one of ${allowed.join(' and ')}.`);
    return found;
}
