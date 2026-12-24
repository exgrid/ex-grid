// A grid's `where` (ADR-0807): the rows it opens with, written as a figure's are and read as the grid's filter, which the user
// sees on the column and lifts. ExBoard's GridWhere in C#, in the same words.

import {
    BoardRefusedError, decimalText, isJsonArray, isJsonObject, jsonDoubleText, jsonMember, jsonMemberNames, jsonRawText, jsonStringText, readJsonText, ticksText,
    type DataShape, type JsonValue, type SnapshotKind,
} from '@ex-grid/data';
import { gridWhere, rangeOf, type FigureCondition } from './figure-spec';
import type { BoardValue } from './link-condition';

/** `spec`, a grid's standing at `path`, with its `where` written as the `filter` a grid's reader takes; as it is where it has none,
 * and where the reader refuses it for the input it names. */
export function whereAsFilter(spec: JsonValue, inputs: (name: string) => DataShape | undefined, path: string): JsonValue {
    if (!isJsonObject(spec) || jsonMember(spec, 'where') === undefined) return spec;
    const data = jsonMember(spec, 'data');
    const shape = typeof data === 'string' ? inputs(data) : undefined;
    if (typeof data !== 'string' || shape === undefined) return without(spec, []);
    if (jsonMember(spec, 'filter') !== undefined) {
        throw new BoardRefusedError(`${path}.where`, "A grid keeps rows by 'where' or by 'filter', and not by both.");
    }
    const columns = jsonMember(spec, 'columns');
    // A list that is no list, and a column that is no column, are the reader's to refuse.
    const shown = isJsonArray(columns) ? columns.map(column => (isJsonObject(column) ? jsonMember(column, 'column') : undefined)) : undefined;
    const conditions = gridWhere(spec, path, data, shape);
    const unseen = conditions.find(condition => shown?.includes(condition.column) === false);
    if (unseen !== undefined) {
        throw new BoardRefusedError(`${path}.where.${unseen.column}`,
            `The grid keeps rows by column '${unseen.column}', which it does not show: list it in 'columns', so that the user sees what the rows are kept by.`);
    }
    const kept = conditions.map(condition => `${jsonStringText(condition.column)}:{"combinator":"And","clauses":[${clauses(condition).join(',')}]}`);
    return without(spec, kept.length === 0 ? [] : [`"filter":{"columns":{${kept.join(',')}}}`]);
}

function without(spec: JsonValue, added: readonly string[]): JsonValue {
    if (!isJsonObject(spec)) return spec;
    const others = jsonMemberNames(spec).filter(name => name !== 'where').map(name => {
        const value = jsonMember(spec, name);
        return `${jsonStringText(name)}:${value === undefined ? 'null' : jsonRawText(value)}`;
    });
    return readJsonText(`{${[...others, ...added].join(',')}}`);
}

function clauses(condition: FigureCondition): readonly string[] {
    const { kind } = condition;
    if ('values' in condition) return [`{"operator":"In","values":[${condition.values.map(value => operand(value, kind)).join(',')}]}`];
    const { from, to, before } = rangeOf(condition);
    return [['GreaterThanOrEqual', from] as const, ['LessThanOrEqual', to] as const, ['LessThan', before] as const]
        .flatMap(([operator, end]) => (end === undefined ? [] : [`{"operator":"${operator}","value":${operand(end, kind)}}`]));
}

// A value as the View State's JSON writes an operand, its type beside it (ADR-0207).
function operand(value: BoardValue, kind: SnapshotKind): string {
    if (value === null) return 'null';
    switch (typeof value) {
        case 'string': return `{"type":"String","value":${jsonStringText(value)}}`;
        case 'boolean': return `{"type":"Boolean","value":"${value ? 'true' : 'false'}"}`;
        case 'number': return `{"type":"Double","value":"${Number.isFinite(value) ? jsonDoubleText(value) : Number.isNaN(value) ? 'NaN' : value > 0 ? 'Infinity' : '-Infinity'}"}`;
        case 'bigint': return kind === 'date' ? dateOperand(value) : `{"type":"Int64","value":"${value.toString()}"}`;
        case 'object': return `{"type":"Decimal","value":"${decimalText(value)}"}`;
        case 'function':
        case 'symbol':
        case 'undefined':
        default: throw new TypeError(`A ${typeof value} is no value a Snapshot holds.`);
    }
}

// A View State writes all seven digits of a second's fraction.
function dateOperand(ticks: bigint): string {
    const fraction = ticks % 10_000_000n;
    return `{"type":"DateTime","value":"${ticksText(ticks - fraction)}.${fraction.toString().padStart(7, '0')}","kind":"Unspecified"}`;
}
