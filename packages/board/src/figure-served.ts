// A Figure View's figure over a source held on a server (ADR-0762), by the Leaf Aggregates its Pivot Source answers any
// pivot with: a range the source does not execute, and a trend, are asked as fields of the question, and the leaves in the
// range, or of a month, are merged here. A total of leaves is what their records give, never a total of totals (ADR-0066),
// so the figure is the one the rows would have given. C#'s FigureServed.

import { decimalToNumber, ticksFromText, type Aggregation, type SnapshotKind } from '@ex-grid/data';
import { createPivotLayout, createPivotValueField, queryForLayout, type PivotAnswer, type PivotItemKey, type PivotQuery, type PivotSource } from '@ex-grid/pivot-engine';
import { BoardRange, compareValues, type BoardRangeEnd } from './board-range';
import { answered, periods, placeOf, trendPositions, type FigureAnswer, type TrendMeasured, type TrendPlace } from './figure';
import { rangeOf, type FigureMeasure, type FigureRange, type FigureTrend } from './figure-spec';
import { LinkCondition } from './link-condition';
import { defined } from './must';
import { grouped } from './words';

/** What a source is asked for a measure: what narrows its rows there, and the columns its leaves are grouped by here. */
export interface ServedQuestion {
    /** The input asked. */
    readonly data: string;
    /** The column summarised, and how. */
    readonly column: string;
    readonly aggregation: Aggregation;
    /** The lists of `where`, each handed to the source as a link's selection is. */
    readonly lists: readonly LinkCondition[];
    /** The ranges the source executes; empty where it executes none, whose columns are then in {@link ServedQuestion.by}. */
    readonly ranges: readonly BoardRange[];
    /** The columns the leaves are asked by. */
    readonly by: readonly string[];
}

/** Asks a source a question: the answer, and the question as the source was asked it. */
export type AskServed = (question: ServedQuestion) => Promise<ServedAnswer>;

/** A source's answer that is no refusal, and the question it answers. */
export interface ServedAnswer {
    readonly query: PivotQuery;
    readonly answer: PivotAnswer;
}

/** The question `measure` is asked by, along `along` for a trend, of a source that executes ranges or, `within` false,
 * one whose leaves are kept here. */
export function questionOf(measure: FigureMeasure, within: boolean, along?: string): ServedQuestion {
    const { data, column, aggregation, where } = measure;
    const ranges = where.filter(isRange);
    const by = [...(along === undefined ? [] : [along]), ...(within ? [] : ranges.map(range => range.column))];
    return Object.freeze({
        data, column, aggregation,
        lists: where.flatMap(condition => 'values' in condition ? [new LinkCondition([condition.column], condition.values.map(value => [value]))] : []),
        ranges: within ? ranges.map(rangeOf) : [],
        by: [...new Set(by)].toSorted((a, b) => a < b ? -1 : 1),
    });
}

/** Whether two questions are one: a figure, the one it is compared with and its trend often read the same leaves, and are
 * then answered together, of one version of the data. */
export function sameQuestion(a: ServedQuestion, b: ServedQuestion): boolean {
    return a.data === b.data && a.column === b.column && a.aggregation === b.aggregation
        && a.by.length === b.by.length && a.by.every((column, i) => column === b.by[i])
        && a.lists.length === b.lists.length && a.lists.every((list, i) => list.letsThroughAs(b.lists[i]))
        && a.ranges.length === b.ranges.length && a.ranges.every((range, i) => sameRange(range, b.ranges[i]));
}

function sameRange(a: BoardRange, b: BoardRange | undefined): boolean {
    return b !== undefined && a.column === b.column && sameEnd(a.from, b.from) && sameEnd(a.to, b.to) && sameEnd(a.before, b.before);
}

function sameEnd(a: BoardRangeEnd | undefined, b: BoardRangeEnd | undefined): boolean {
    return a === undefined || b === undefined ? a === b : compareValues(a, b) === 0;
}

/** What `source` answers `question`; one that refuses throws why. */
export async function askSource(source: PivotSource, question: ServedQuestion, signal: AbortSignal | undefined): Promise<ServedAnswer> {
    const { column, aggregation, by } = question;
    const query = queryForLayout(createPivotLayout({
        rows: by.map(field => ({ field })), values: [createPivotValueField({ field: column, aggregation })],
    }));
    const answer = await source.aggregate(query, signal);
    if (answer.refusal === undefined) {
        // An answer to another question is refused by name before any leaf of it is read.
        answer.merged(query, []);
        return { query, answer };
    }
    if (answer.refusal.kind !== 'tooManyLeaves' || by.length === 0) throw new Error(answer.refusal.message);
    const columns = by.map(name => `'${name}'`).join(' and ');
    const met = by.length === 1 ? `Column ${columns} has more than ${grouped(query.maxLeaves)} values` : `Columns ${columns} have more than ${grouped(query.maxLeaves)} pairs of values`;
    throw new Error(`${met} in the rows asked for, too many to read a range or a line from: use a column with fewer, such as the day of a time.`);
}

/** What `measure` says, asked of its source. */
export async function measureServed(ask: AskServed, measure: FigureMeasure, within: boolean): Promise<FigureAnswer> {
    const { query, answer } = await ask(questionOf(measure, within));
    const kept = within ? undefined : keptLeaves(answer, measure);
    const leaves: number[] = [];
    for (let leaf = 0; leaf < answer.leafCount; leaf++) if (kept === undefined || kept(leaf)) leaves.push(leaf);
    return totalOf(measure, query, answer, leaves);
}

/** What `measure` says at each place of `trend`, asked of its source; undefined past {@link trendPositions}. */
export async function trendServed(ask: AskServed, measure: FigureMeasure, trend: FigureTrend, within: boolean): Promise<TrendMeasured> {
    const { query, answer } = await ask(questionOf(measure, within, trend.by));
    const kept = within ? undefined : keptLeaves(answer, measure);
    const period = periods(trend.every);
    const by = itemsOf(answer, trend.by, trend.kind);
    const met = new Map<TrendPlace['key'], { readonly place: TrendPlace; readonly leaves: number[] }>();
    for (let leaf = 0; leaf < answer.leafCount; leaf++) {
        if (kept !== undefined && !kept(leaf)) continue;
        const value = by(leaf);
        const place = value === undefined ? undefined : placeOf(value, trend.kind, period);
        if (place === undefined) continue;
        const held = met.get(place.key);
        if (held !== undefined) {
            held.leaves.push(leaf);
        } else {
            if (met.size === trendPositions) return undefined;
            met.set(place.key, { place, leaves: [leaf] });
        }
    }
    return [...met.values()].map(({ place, leaves }) => ({ ...place, answer: totalOf(measure, query, answer, leaves) }));
}

function totalOf(measure: FigureMeasure, query: PivotQuery, answer: PivotAnswer, leaves: readonly number[]): FigureAnswer {
    const total = answer.merged(query, leaves);
    return answered(measure, total.read(0, measure.aggregation), total.recordCount);
}

function isRange(condition: FigureMeasure['where'][number]): condition is FigureRange {
    return !('values' in condition);
}

// Whether a leaf lies in every range `measure` keeps, its Items being values of the ranges' columns.
function keptLeaves(answer: PivotAnswer, measure: FigureMeasure): (leaf: number) => boolean {
    const ranges = measure.where.filter(isRange).map(condition => {
        const range = itemRange(rangeOf(condition), condition.kind);
        const value = itemsOf(answer, condition.column, condition.kind);
        return (leaf: number): boolean => {
            const item = value(leaf);
            return item !== undefined && range.keeps(item);
        };
    });
    return leaf => ranges.every(keeps => keeps(leaf));
}

// A pivot tells its numbers apart as doubles (ADR-0060), so a number's Item is compared with the double nearest an end.
function itemRange({ column, from, to, before }: BoardRange, kind: SnapshotKind): BoardRange {
    const end = (value: BoardRangeEnd | undefined): BoardRangeEnd | undefined =>
        typeof value === 'object' ? decimalToNumber(value) : typeof value === 'bigint' && kind !== 'date' ? Number(value) : value;
    return new BoardRange(column, { from: end(from), to: end(to), before: end(before) });
}

// The value a leaf's Item of `field` stands for: a date's ticks, or a number as the double a pivot tells it apart by;
// undefined for a Blank and for #NUM!, which lie in no range and stand at no place.
function itemsOf(answer: PivotAnswer, field: string, kind: SnapshotKind): (leaf: number) => bigint | number | undefined {
    const axis = defined(answer.rows.find(one => one.field === field), `the answer's field '${field}'`);
    const values = axis.items.map(item => valueOf(item, field, kind));
    return leaf => values[axis.itemAt(leaf)];
}

function valueOf(item: PivotItemKey, field: string, kind: SnapshotKind): bigint | number | undefined {
    if (item.kind === 'blank' || item.kind === 'error') return undefined;
    // A source may name a field for a column it groups otherwise, a month by its number: read as days, its leaves would be
    // the wrong ones and look right.
    if (item.kind !== (kind === 'date' ? 'date' : 'number')) {
        throw new Error(`The source answers field '${field}' with ${item.kind} Items, and the Board declares column '${field}' ${kind}.`);
    }
    const text = defined(item.value, 'the text of an Item');
    return kind === 'date' ? ticksFromText(text) : Number(text);
}
