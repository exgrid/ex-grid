// The describe_data tool (ADR-0720): what a Data Handle holds, told to the AI without its rows, so that it chooses how
// to show data of any size for a cost that grows with the columns and never with the rows. C#'s BoardSpec.Describe
// answers in the same words.

import {
    BoardRefusedError, decimalCanonical, decimalCompare, decimalText, isJsonObject, jsonDoubleText, jsonMember, jsonStringText,
    JsonTextError, readJsonText, ticksText, type JsonValue, type Snapshot, type SnapshotColumn,
} from '@ex-grid/data';
import { members } from './json-members';
import { unreachable } from './must';

/** A tool a host hands its model: its name, what it does, and the JSON Schema of its input. */
export interface DescribeDataTool {
    /** The tool's name. */
    readonly name: string;
    /** What it does, for the model. */
    readonly description: string;
    /** The JSON Schema of its input. */
    readonly inputSchema: string;
}

/** What describe_data answers the AI: the counterpart of C#'s `DataDescriptionAnswer`. */
export interface DataDescriptionAnswer {
    /** Whether the handle was known. */
    readonly accepted: boolean;
    /** The description, JSON; or the refusal, one sentence naming the path and the reason. */
    readonly text: string;
}

/** The tool an AI calls to learn what a Data Handle holds before it draws it: the counterpart of C#'s
 * `BoardSpec.DescribeTool`. */
export const describeDataTool: DescribeDataTool = Object.freeze({
    name: 'describe_data',
    description: 'Says what a Data Handle holds without its rows: how many rows, and each column\'s name and type as a Board '
        + 'declares an input, with its Blanks and its least and greatest value, or for text its count of distinct values and '
        + 'the three most frequent. Its length grows with the columns, never with the rows: read it instead of the data.',
    inputSchema: String.raw`{
  "type": "object",
  "required": ["data"],
  "additionalProperties": false,
  "properties": { "data": { "type": "string", "description": "A Data Handle a capability returned." } }
}`,
});

/** The longest a text value is told in full; a longer one is cut there and ends in "...". */
const told = 40;

/** How many of a text column's most frequent values are told. */
const frequent = 3;

/**
 * Reads the tool's input, `{"data": "h-7f3a"}`, and answers with what that handle's Snapshot holds (see
 * {@link describeSnapshot}), or refuses with the path and the reason. The counterpart of C#'s `BoardSpec.Describe`.
 */
export function answerDescribeData(json: string, tables: (handle: string) => Snapshot | undefined): DataDescriptionAnswer {
    try {
        let root: JsonValue;
        try {
            root = readJsonText(json);
        } catch (error) {
            if (!(error instanceof JsonTextError)) throw error;
            throw new BoardRefusedError('', `The call is not JSON: ${error.message}`, { cause: error });
        }
        if (!isJsonObject(root)) throw new BoardRefusedError('', "The call is a JSON object of 'data'.");
        members(root, ['data'], '', 'The call');
        const handle = jsonMember(root, 'data');
        if (typeof handle !== 'string' || handle === '') throw new BoardRefusedError('data', "The call names a Data Handle, a string, in 'data'.");
        const table = tables(handle);
        if (table === undefined) throw new BoardRefusedError('data', `"${handle}" is not known: name a Data Handle a capability returned.`);
        return { accepted: true, text: describeSnapshot(table) };
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- ADR-0720: a call that names no known handle is the tool's answer, said to the AI; anything else is rethrown
        if (!(error instanceof BoardRefusedError)) throw error;
        return { accepted: false, text: error.path === '' ? error.message : `${error.path}: ${error.message}` };
    }
}

/**
 * What `snapshot` holds, without its rows (ADR-0720): `{"rows":3,"columns":[…]}`, each column its `name` and `type`
 * as a Board declares an input, then its `blanks` where it has any, and by its kind: a number's or a date's (with no time at midnight) `min` and
 * `max`, written as the data's JSON writes them; text's `distinct` count and its `top` three values with their counts,
 * the most frequent first, a tie in the order first met, each cut at forty characters; a boolean's `true` and `false`
 * counts. A double's NaN and infinities are counted as `nonFinite` and left out of its least and greatest. The
 * counterpart of C#'s `BoardSpec.Describe(Snapshot)`.
 */
export function describeSnapshot(snapshot: Snapshot): string {
    const columns = snapshot.columns.map(column => {
        const parts = [`"name":${jsonStringText(column.name)}`, `"type":${jsonStringText(column.kind)}`];
        let blanks = 0;
        for (let row = 0; row < snapshot.rowCount; row++) if (column.isBlank(row)) blanks++;
        if (blanks > 0) parts.push(`"blanks":${String(blanks)}`);
        parts.push(...profile(column, snapshot.rowCount));
        return `{${parts.join(',')}}`;
    });
    return `{"rows":${String(snapshot.rowCount)},"columns":[${columns.join(',')}]}`;
}

function profile(column: SnapshotColumn, rows: number): string[] {
    switch (column.kind) {
        case 'decimal': {
            const values = held(column, rows);
            return extremes(values, decimalCompare, value => decimalText(decimalCanonical(value)));
        }
        case 'integer': return extremes(held(column, rows), (a, b) => (a < b ? -1 : a > b ? 1 : 0), value => value.toString());
        case 'date': return extremes(held(column, rows), (a, b) => (a < b ? -1 : a > b ? 1 : 0), dayText);
        case 'double': {
            const values = held(column, rows);
            const finite = values.filter(value => Number.isFinite(value));
            const parts = extremes(finite, (a, b) => a - b, jsonDoubleText);
            if (finite.length < values.length) parts.push(`"nonFinite":${String(values.length - finite.length)}`);
            return parts;
        }
        case 'boolean': {
            const values = held(column, rows);
            const yes = values.filter(value => value).length;
            return [`"true":${String(yes)}`, `"false":${String(values.length - yes)}`];
        }
        case 'text': {
            const counts = new Map<string, number>();
            for (const value of held(column, rows)) {
                const seen = counts.get(value);
                counts.set(value, seen === undefined ? 1 : seen + 1);
            }
            const top = [...counts].map(([value, count], order) => ({ value, count, order }))
                .toSorted((a, b) => (b.count === a.count ? a.order - b.order : b.count - a.count))
                .slice(0, frequent)
                .map(({ value, count }) => `[${jsonStringText(value.length > told ? `${value.slice(0, told)}...` : value)},${String(count)}]`);
            return [`"distinct":${String(counts.size)}`, `"top":[${top.join(',')}]`];
        }
        default:
            return unreachable(column);
    }
}

function held<V>(column: { valueAt(row: number): V | null }, rows: number): V[] {
    const values: V[] = [];
    for (let row = 0; row < rows; row++) {
        const value = column.valueAt(row);
        if (value !== null) values.push(value);
    }
    return values;
}

/** A date as a Board's data writes it, its time left out at midnight: `2026-10-14`, or `2026-10-14T09:30:00`. */
function dayText(ticks: bigint): string {
    const text = ticksText(ticks);
    return text.endsWith('T00:00:00') ? text.slice(0, -'T00:00:00'.length) : text;
}

function extremes<V>(values: readonly V[], compare: (a: V, b: V) => number, text: (value: V) => string): string[] {
    let found: { readonly least: V; readonly most: V } | undefined;
    for (const value of values) {
        found = found === undefined
            ? { least: value, most: value }
            : { least: compare(value, found.least) < 0 ? value : found.least, most: compare(value, found.most) > 0 ? value : found.most };
    }
    if (found === undefined) return [];
    return [`"min":${jsonStringText(text(found.least))}`, `"max":${jsonStringText(text(found.most))}`];
}
