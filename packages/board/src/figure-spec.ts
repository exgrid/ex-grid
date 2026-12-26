// A Board's Figure View read (ADR-0760): one Aggregation of one column over the rows its `where` keeps, or that divided
// by another, the figures it is compared with, and the line of its history. C#'s FigureSpec, which refuses the same specs
// in the same words.

import { FormatCode } from '@ex-grid/core';
import {
    aggregations, BoardInput, BoardRefusedError, decimalText, isJsonArray, isJsonObject, jsonDoubleText, jsonMember, jsonMemberNames,
    jsonRawText, jsonStringText, shapeColumn, ticksFromText, type Aggregation, type DataShape, type JsonObject, type JsonValue, type SnapshotKind,
} from '@ex-grid/data';
import { aggregationTitle } from '@ex-grid/pivot-engine';
import { BoardRange, type BoardRangeEnd } from './board-range';
import { dayText } from './describe-data';
import type { ShapedTone } from './grid-view-spec';
import { members } from './json-members';
import type { BoardValue } from './link-condition';
import { defined, elementAt } from './must';
import { quoted } from './words';

/** What a Figure View's spec says (ADR-0760). */
export interface FigureSpecReading extends FigurePart {
    /** The Excel format code its figure, those it is compared with and their differences are written in. */
    readonly format: string;
    /** How the figure is toned by its sign, or undefined for no tone. */
    readonly tone: ShapedTone | undefined;
    /** What it is compared with, in the spec's order; empty for nothing. */
    readonly compare: readonly FigureComparison[];
    /** The line of its history, or undefined. */
    readonly trend: FigureTrend | undefined;
}

/** An Aggregation of a column over the rows of an input it keeps. */
export interface FigureMeasure {
    /** The input it reads. */
    readonly data: string;
    /** The column it summarises. */
    readonly column: string;
    /** How. */
    readonly aggregation: Aggregation;
    /** The rows it is over: those every condition keeps, and all of them given none. */
    readonly where: readonly FigureCondition[];
}

/** A figure, whole: what a part of the spec leaves out is the figure's own. */
export interface FigurePart extends FigureMeasure {
    /** What it is divided by, or undefined. */
    readonly per: FigureMeasure | undefined;
}

/** A figure another is compared with. */
export interface FigureComparison extends FigurePart {
    /** What it is, as shown beside it. */
    readonly label: string;
    /** How the difference is toned by its sign, or undefined for no tone. */
    readonly tone: DifferenceTone | undefined;
}

/** How a difference is toned: by its sign, a fall alone, or `reversed`, a rise as a loss and a fall as a gain. */
export type DifferenceTone = ShapedTone | 'reversed';

/** The line of a figure's history: the figure for each value of a column. */
export interface FigureTrend extends FigurePart {
    /** The column it is drawn along. */
    readonly by: string;
    /** That column's kind, as its input declares it. */
    readonly kind: SnapshotKind;
    /** The period a date's positions stand for; undefined for another kind. */
    readonly every: TrendPeriod | undefined;
}

/** What a trend takes a date by. */
export type TrendPeriod = 'day' | 'month' | 'quarter' | 'year';

/** What a figure keeps of one column: the rows holding one of a list of values, or a value in a range. */
export type FigureCondition =
    | {
        /** The column. */
        readonly column: string;
        /** The column's kind, as its input declares it. */
        readonly kind: SnapshotKind;
        /** The values kept, `null` a Blank, each as the column's kind holds it. */
        readonly values: readonly BoardValue[];
    }
    | FigureRange;

/** A range of a column's values kept, both its ends included. */
export interface FigureRange {
    /** The column. */
    readonly column: string;
    /** The column's kind, as its input declares it. */
    readonly kind: SnapshotKind;
    /** The least value kept, or undefined for no least. */
    readonly from: FigureBound | undefined;
    /** The greatest value kept, or undefined for no greatest; a date written without a time keeps its whole day. */
    readonly to: FigureBound | undefined;
}

/** An end of a range, kept itself. */
export interface FigureBound {
    /** The value, as the column's kind holds it. */
    readonly value: BoardRangeEnd;
    /** Whether it is a date written without a time, which stands for its whole day. */
    readonly day: boolean;
}

const figureKeys = ['data', 'column', 'aggregation', 'per', 'format', 'where', 'tone', 'compare', 'trend'];
const perKeys = ['data', 'column', 'aggregation', 'where'];
const compareKeys = ['label', 'data', 'column', 'aggregation', 'per', 'where', 'tone'];
const trendKeys = ['by', 'every', 'where'];
const rangeKeys = ['from', 'to'];
const periods: readonly TrendPeriod[] = ['day', 'month', 'quarter', 'year'];

/** The format of a whole number, where the spec gives none. */
const wholeFormat = '#,##0';

type Shapes = (name: string) => DataShape | undefined;

/** Reads a Figure View's spec standing at `path` in a Board (`views[0].figure`), refusing by path what it cannot show. */
export function readFigureSpec(spec: JsonValue, path: string, shapes: Shapes): FigureSpecReading {
    if (!isJsonObject(spec)) throw new BoardRefusedError(path, "A figure's spec is an object.");
    members(spec, figureKeys, path, "A figure's spec");
    const data = jsonMember(spec, 'data');
    if (typeof data !== 'string' || data === '') throw new BoardRefusedError(`${path}.data`, "A figure names the input it reads in 'data'.");
    const shape = inputOf(data, `${path}.data`, shapes);
    const column = jsonMember(spec, 'column');
    if (typeof column !== 'string' || column === '') throw new BoardRefusedError(`${path}.column`, "A figure names the column it summarises in 'column'.");
    const aggregation = aggregationOf(spec, path);
    const measure = checked({ data, column, aggregation: aggregation === undefined ? 'sum' : aggregation, where: whereOf(spec, path, data, shape, undefined).kept }, shapes, path);
    const divisor = perOf(spec, path, measure, shapes);
    const figure: FigurePart = Object.freeze({ ...measure, per: divisor === undefined ? undefined : under(divisor, measure) });
    const compare = comparesOf(spec, path, figure, divisor, shapes);
    const trend = trendOf(spec, path, figure, divisor, shapes);

    // The places are the composer's to choose wherever a figure may have some (ADR-0342).
    const format = jsonMember(spec, 'format');
    if (format === undefined) {
        const places = [figure, ...compare].find(one => !isWhole(one, shapes));
        if (places !== undefined) {
            throw new BoardRefusedError(`${path}.format`, `${figureName(places)} needs a format, such as "#,##0", "0.0%" or "#,##0.00": its places are chosen for `
                + 'what it says, never guessed from the type (ADR-0342).');
        }
    } else {
        if (typeof format !== 'string') throw new BoardRefusedError(`${path}.format`, "A figure's format is an Excel format code, as text.");
        const reading = FormatCode.tryParse(format);
        if ('reason' in reading) throw new BoardRefusedError(`${path}.format`, `The format code "${format}" ${reading.reason}.`);
        if (reading.format.isDate) throw new BoardRefusedError(`${path}.format`, `A figure is a number, and "${format}" formats dates.`);
    }
    const tone = jsonMember(spec, 'tone');
    if (tone !== undefined && tone !== 'sign' && tone !== 'negative') {
        throw new BoardRefusedError(`${path}.tone`, 'A tone is "sign", a gain and a loss each toned, or "negative", a loss alone.');
    }
    return Object.freeze({ ...figure, format: format === undefined ? wholeFormat : format, tone, compare, trend });
}

/** The inputs a figure and its parts read, in the order first named. */
export function figureInputs(figure: FigureSpecReading): readonly string[] {
    return [...new Set([figure, ...figure.compare].flatMap(part => [part.data, ...(part.per === undefined ? [] : [part.per.data])]))];
}

/** What a figure is, in words: `Sum of pnl`, or `Sum of profit / Sum of revenue`. */
export function figureName(figure: FigurePart): string {
    return figure.per === undefined ? measureName(figure) : `${measureName(figure)} / ${measureName(figure.per)}`;
}

/** What a measure is, in words: `Sum of pnl`. */
export function measureName(measure: FigureMeasure): string {
    return `${aggregationTitle(measure.aggregation)} of ${measure.column}`;
}

/** How many of a list's values are said before the rest are counted. */
const listed = 5;

/** What a figure's conditions keep, in words: `desk: Rates, FX; day: 2026-10-01 to 2026-12-31`; empty for none. */
export function whereText(where: readonly FigureCondition[]): string {
    return where.map(condition => {
        if ('values' in condition) {
            const shown = condition.values.slice(0, listed).map(value => valueText(value, condition.kind));
            const more = condition.values.length - shown.length;
            return `${condition.column}: ${shown.join(', ')}${more === 0 ? '' : ` and ${String(more)} more`}`;
        }
        const { column, kind, from, to } = condition;
        if (from === undefined) return `${column}: up to ${valueText(defined(to, 'the end of a range').value, kind)}`;
        if (to === undefined) return `${column}: from ${valueText(from.value, kind)}`;
        const [first, last] = [valueText(from.value, kind), valueText(to.value, kind)];
        return first === last ? `${column}: ${first}` : `${column}: ${first} to ${last}`;
    }).join('; ');
}

function valueText(value: BoardValue, kind: SnapshotKind): string {
    if (value === null) return '(blank)';
    switch (typeof value) {
        case 'string': return value;
        case 'boolean': return value ? 'true' : 'false';
        case 'number': return jsonDoubleText(value);
        case 'object': return decimalText(value);
        case 'bigint': return kind === 'date' ? dayText(value) : value.toString();
        case 'undefined': case 'function': case 'symbol': default: throw new Error(`Internal: ${typeof value} is no value a Snapshot holds.`);
    }
}

/** What a trend is drawn along, in words: `day by month`, or `lots`. */
export function trendAxis({ by, every }: Pick<FigureTrend, 'by' | 'every'>): string {
    return every === undefined ? by : `${by} by ${every}`;
}

/** What a figure keeps, in words, and what the one it is divided by keeps where that differs: `desk: Rates / every row`. */
export function keptText(figure: FigurePart): string {
    const kept = whereText(figure.where);
    const below = figure.per === undefined ? kept : whereText(figure.per.where);
    if (below === kept) return kept;
    return `${orEvery(kept)} / ${orEvery(below)}`;
}

function orEvery(kept: string): string {
    return kept === '' ? 'every row' : kept;
}

function inputOf(name: string, path: string, shapes: Shapes): DataShape {
    const shape = shapes(name);
    if (shape === undefined) throw new BoardRefusedError(path, `The figure reads input '${name}', which the Board does not declare.`);
    return shape;
}

function aggregationOf(spec: JsonObject, path: string): Aggregation | undefined {
    const value = jsonMember(spec, 'aggregation');
    if (value === undefined) return undefined;
    const read = aggregations.find(one => one === value);
    if (read === undefined) throw new BoardRefusedError(`${path}.aggregation`, `An aggregation is one of ${aggregations.join(', ')}.`);
    return read;
}

// A measure whose column its input declares, and whose Aggregation the column's kind has: text, a date and a Boolean are
// counted and are never a number (ADR-0060), so a sum of one would be a 0 nobody meant.
function checked(measure: FigureMeasure, shapes: Shapes, path: string): FigureMeasure {
    const { data, column, aggregation } = measure;
    const declared = shapeColumn(defined(shapes(data), `input '${data}'`), column);
    if (declared === undefined) throw new BoardRefusedError(`${path}.column`, `The figure summarises column '${column}', which input '${data}' does not declare.`);
    if (!isNumber(declared.kind) && aggregation !== 'count') {
        throw new BoardRefusedError(`${path}.aggregation`, `Column '${column}' is ${declared.kind}, and only its 'count' is a figure.`);
    }
    const { computed } = declared;
    if (aggregation === 'sum' && computed?.isRatio === true) {
        throw new BoardRefusedError(`${path}.aggregation`,
            `The figure sums '${column}', which divides by ${quoted(computed.dividesBy)}, and a sum of ratios is no figure; divide the sums instead, with 'per'.`);
    }
    return Object.freeze(measure);
}

function isNumber(kind: SnapshotKind): boolean {
    return kind === 'decimal' || kind === 'integer' || kind === 'double';
}

function isWhole(figure: FigurePart, shapes: Shapes): boolean {
    const { data, column, aggregation, per } = figure;
    if (per !== undefined) return false;
    if (aggregation === 'count' || aggregation === 'countNumbers') return true;
    const kind = defined(shapeColumn(defined(shapes(data), `input '${data}'`), column), `column '${column}'`).kind;
    return kind === 'integer' && ['sum', 'max', 'min', 'product'].includes(aggregation);
}

/** What a part of the spec says of itself; what it leaves out is another measure's. */
interface Difference {
    readonly data: string | undefined;
    readonly column: string | undefined;
    readonly aggregation: Aggregation | undefined;
    readonly where: Where;
}

interface Where {
    readonly kept: readonly FigureCondition[];
    /** The columns whose condition it lifts, written `null`. */
    readonly lifted: readonly string[];
}

/** The measure `difference` is beside `measure`. Over the same input the measure's conditions stand but on the columns it
 * names; over another, whose columns are its own, none does (ADR-0760, section 4). */
function under(difference: Difference, measure: FigureMeasure): FigureMeasure {
    const { data = measure.data, column = measure.column, aggregation = measure.aggregation, where } = difference;
    const stands = (condition: FigureCondition) => !where.lifted.includes(condition.column) && !where.kept.some(one => one.column === condition.column);
    return Object.freeze({
        data, column, aggregation,
        where: Object.freeze([...(data === measure.data ? measure.where.filter(stands) : []), ...where.kept]),
    });
}

function differenceOf(spec: JsonObject, path: string, noun: string, measure: FigureMeasure, shapes: Shapes): Difference {
    const data = jsonMember(spec, 'data');
    if (data !== undefined && (typeof data !== 'string' || data === '')) throw new BoardRefusedError(`${path}.data`, `${noun} over another input names it in 'data'.`);
    const input = data === undefined ? measure.data : data;
    const shape = inputOf(input, `${path}.data`, shapes);
    const column = jsonMember(spec, 'column');
    if (column !== undefined && (typeof column !== 'string' || column === '')) {
        throw new BoardRefusedError(`${path}.column`, `${noun} of another column names it in 'column'.`);
    }
    const difference: Difference = { data, column, aggregation: aggregationOf(spec, path), where: whereOf(spec, path, input, shape, input === measure.data ? measure.where : []) };
    checked(under(difference, measure), shapes, path);
    return difference;
}

function differs({ data, column, aggregation, where }: Difference, measure: FigureMeasure): boolean {
    return (data !== undefined && data !== measure.data) || column !== undefined || aggregation !== undefined || where.kept.length > 0 || where.lifted.length > 0;
}

function perOf(spec: JsonObject, at: string, measure: FigureMeasure, shapes: Shapes): Difference | undefined {
    const per = jsonMember(spec, 'per');
    if (per === undefined) return undefined;
    const path = `${at}.per`;
    const noun = "A figure's 'per'";
    if (!isJsonObject(per)) throw new BoardRefusedError(path, `${noun}, what it is divided by, is an object.`);
    members(per, perKeys, path, noun);
    const difference = differenceOf(per, path, noun, measure, shapes);
    if (!differs(difference, measure)) {
        throw new BoardRefusedError(path, `${noun} says what differs from the figure: its 'column', 'aggregation', 'where' or 'data'.`);
    }
    return difference;
}

function comparesOf(spec: JsonObject, at: string, figure: FigurePart, divisor: Difference | undefined, shapes: Shapes): readonly FigureComparison[] {
    const compare = jsonMember(spec, 'compare');
    if (compare === undefined) return Object.freeze([]);
    const path = `${at}.compare`;
    if (!isJsonArray(compare)) return Object.freeze([compareOf(compare, path, figure, divisor, shapes)]);
    if (compare.length === 0) throw new BoardRefusedError(path, 'The list of comparisons is empty.');
    return Object.freeze(compare.map((one, i) => compareOf(one, `${path}[${i}]`, figure, divisor, shapes)));
}

function compareOf(compare: JsonValue, path: string, figure: FigurePart, divisor: Difference | undefined, shapes: Shapes): FigureComparison {
    const noun = 'A comparison';
    if (!isJsonObject(compare)) throw new BoardRefusedError(path, `${noun} is an object, or a list of them.`);
    members(compare, compareKeys, path, noun);
    const label = jsonMember(compare, 'label');
    if (typeof label !== 'string' || label === '') throw new BoardRefusedError(`${path}.label`, "A comparison says what it is with, such as Budget, in 'label'.");
    const difference = differenceOf(compare, path, noun, figure, shapes);
    const measure = under(difference, figure);
    const own = perOf(compare, path, measure, shapes);
    if (own === undefined && !differs(difference, figure)) {
        throw new BoardRefusedError(path, `${noun} says what differs from the figure: its 'column', 'aggregation', 'per', 'where' or 'data'.`);
    }
    // The same figure over other rows is divided as the figure is; one of another column or input is a figure of its own.
    const per = own !== undefined ? own : difference.column === undefined && measure.data === figure.data ? divisor : undefined;
    const tone = jsonMember(compare, 'tone');
    if (tone !== undefined && tone !== 'sign' && tone !== 'negative' && tone !== 'reversed') {
        throw new BoardRefusedError(`${path}.tone`, 'A comparison\'s tone is "sign", a rise and a fall each toned, "negative", a fall alone, or "reversed", a rise as a loss and a fall as a gain.');
    }
    return Object.freeze({ ...measure, per: per === undefined ? undefined : under(per, measure), label, tone });
}

function trendOf(spec: JsonObject, at: string, figure: FigurePart, divisor: Difference | undefined, shapes: Shapes): FigureTrend | undefined {
    const trend = jsonMember(spec, 'trend');
    if (trend === undefined) return undefined;
    const path = `${at}.trend`;
    if (!isJsonObject(trend)) throw new BoardRefusedError(path, "A figure's trend is an object.");
    members(trend, trendKeys, path, "A figure's trend");
    const by = jsonMember(trend, 'by');
    if (typeof by !== 'string' || by === '') throw new BoardRefusedError(`${path}.by`, "A trend names the column it is drawn along in 'by'.");
    const shape = inputOf(figure.data, at, shapes);
    const { data } = figure;
    const measure = under({ data: undefined, column: undefined, aggregation: undefined, where: whereOf(trend, path, data, shape, figure.where) }, figure);
    const per = divisor === undefined ? undefined : under(divisor, measure);
    const kinds = [data, ...(per === undefined ? [] : [per.data])].map(input => {
        const declared = shapeColumn(inputOf(input, at, shapes), by);
        if (declared === undefined) throw new BoardRefusedError(`${path}.by`, `The trend is drawn along column '${by}', which input '${input}' does not declare.`);
        return declared.kind;
    });
    const kind = elementAt(kinds, 0);
    if (kinds.some(one => one !== kind)) throw new BoardRefusedError(`${path}.by`, `The trend is drawn along column '${by}', which the figure's inputs declare as ${kinds.join(' and ')}.`);
    return Object.freeze({ ...measure, per, by, kind, every: everyOf(trend, path, by, kind) });
}

/** What `trend`, standing at `path`, takes the column `by` it runs along by: a date's period, the day unless written, and
 * undefined for a number or a text. */
export function everyOf(trend: JsonObject, path: string, by: string, kind: SnapshotKind): TrendPeriod | undefined {
    if (kind === 'boolean') throw new BoardRefusedError(`${path}.by`, `Column '${by}' is boolean, and a trend is drawn along a date, a number or text.`);
    const written = jsonMember(trend, 'every');
    const every = periods.find(one => one === written);
    if (written !== undefined && every === undefined) throw new BoardRefusedError(`${path}.every`, `A trend's 'every' is one of ${periods.join(', ')}.`);
    if (every !== undefined && kind !== 'date') throw new BoardRefusedError(`${path}.every`, `Column '${by}' is ${kind}, and 'every' groups dates.`);
    return every === undefined && kind === 'date' ? 'day' : every;
}

const nowhere: Where = Object.freeze({ kept: Object.freeze([]), lifted: Object.freeze([]) });

// The conditions `where` writes, and the columns whose condition among `lifts` it lifts, written `null`; the figure's own
// has none to lift, `lifts` undefined.
function whereOf(spec: JsonObject, at: string, data: string, shape: DataShape, lifts: readonly FigureCondition[] | undefined,
    of: 'figure' | 'grid' | 'look' = 'figure'): Where {
    const member = of === 'look' ? 'when' : 'where';
    const where = jsonMember(spec, member);
    if (where === undefined) return nowhere;
    const path = `${at}.${member}`;
    if (!isJsonObject(where)) throw new BoardRefusedError(path, `A ${of}'s '${member}' is an object of columns, each with the values or the range it keeps.`);
    const lifted: string[] = [];
    const kept = jsonMemberNames(where).flatMap((name): readonly FigureCondition[] => {
        const declared = shapeColumn(shape, name);
        if (declared === undefined) throw new BoardRefusedError(`${path}.${name}`, `The ${of} keeps rows by column '${name}', which input '${data}' does not declare.`);
        const { kind } = declared;
        const written = defined(jsonMember(where, name), `the condition on '${name}'`);
        if (written === null && lifts !== undefined) {
            if (!lifts.some(condition => condition.column === name)) {
                throw new BoardRefusedError(`${path}.${name}`, `A null lifts the figure's condition on a column, and it has none on '${name}'.`);
            }
            lifted.push(name);
            return [];
        }
        if (isJsonArray(written)) {
            if (kind === 'date') {
                throw new BoardRefusedError(`${path}.${name}`, `Column '${name}' is a date and is kept by a range, {"from": …, "to": …}, both ends included; one day is from it to it.`);
            }
            if (written.length === 0) throw new BoardRefusedError(`${path}.${name}`, `The list of values kept of column '${name}' is empty, so no row would be.`);
            const values = written.map((value, i) => value === null ? null : valueOf(value, name, kind, `${path}.${name}[${i}]`));
            return [Object.freeze({ column: name, kind, values: Object.freeze(values) })];
        }
        if (!isJsonObject(written)) {
            throw new BoardRefusedError(`${path}.${name}`, `What is kept of column '${name}' is a list of values${isNumber(kind) || kind === 'date' ? ', or a range, {"from": …, "to": …}' : ''}.`);
        }
        if (!isNumber(kind) && kind !== 'date') throw new BoardRefusedError(`${path}.${name}`, `Column '${name}' is ${kind} and is kept by a list of values; a number or a date takes a range.`);
        members(written, rangeKeys, `${path}.${name}`, `The range of column '${name}'`);
        const [from, to] = [endOf(written, 'from', name, kind, path), endOf(written, 'to', name, kind, path)];
        if (from === undefined && to === undefined) throw new BoardRefusedError(`${path}.${name}`, `The range of column '${name}' has a 'from', a 'to' or both.`);
        const range: FigureRange = Object.freeze({ column: name, kind, from, to });
        if (from !== undefined && to !== undefined && !rangeOf(range).keeps(from.value)) {
            throw new BoardRefusedError(`${path}.${name}`, `No value lies from ${valueText(from.value, kind)} to ${valueText(to.value, kind)}.`);
        }
        return [range];
    });
    return Object.freeze({ kept: Object.freeze(kept), lifted: Object.freeze(lifted) });
}

/** What a grid's `where` keeps (ADR-0807), read as a figure's is; empty where it writes none. */
export function gridWhere(spec: JsonObject, at: string, data: string, shape: DataShape): readonly FigureCondition[] {
    return whereOf(spec, at, data, shape, undefined, 'grid').kept;
}

/** What a look's `when` holds on (ADR-0896), read as a grid's `where` is; empty where it writes none. */
export function highlightWhere(spec: JsonObject, at: string, data: string, shape: DataShape): readonly FigureCondition[] {
    return whereOf(spec, at, data, shape, undefined, 'look').kept;
}

function endOf(range: JsonObject, end: 'from' | 'to', column: string, kind: SnapshotKind, path: string): FigureBound | undefined {
    const written = jsonMember(range, end);
    if (written === undefined) return undefined;
    const at = `${path}.${column}.${end}`;
    if (written === null) throw new BoardRefusedError(at, `The range of column '${column}' leaves out '${end}' where it has none; it is not null.`);
    const value = valueOf(written, column, kind, at);
    if (typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && !Number.isFinite(value))) {
        throw new BoardRefusedError(at, `The range of column '${column}' ends at a number or a date.`);
    }
    return Object.freeze({ value, day: kind === 'date' && typeof written === 'string' && written.length === 'yyyy-MM-dd'.length });
}

/** The ticks of a day, 100 ns each. */
const dayTicks = 864_000_000_000n;

/** The ticks of the last day a date can be. */
const lastDay = ticksFromText('9999-12-31');

/** The range a condition keeps: a date its end writes without a time keeps its whole day, up to the next one's midnight. */
export function rangeOf({ column, from, to }: FigureRange): BoardRange {
    const wholeDay = to?.day === true && typeof to.value === 'bigint' ? to.value : undefined;
    const end = to === undefined ? {} : wholeDay === undefined ? { to: to.value }
        : wholeDay < lastDay ? { before: wholeDay + dayTicks } : { to: wholeDay + dayTicks - 1n };
    return new BoardRange(column, { from: from?.value, ...end });
}

// A value written for a column, read by its declared kind as data written in JSON is (ADR-0341): through the reader of
// that data, so that a figure and a table never read one spelling two ways.
function valueOf(value: JsonValue, column: string, kind: SnapshotKind, path: string): Exclude<BoardValue, null> {
    const input = new BoardInput('where', [{ name: column, kind }]);
    let read: BoardValue;
    try {
        read = elementAt(input.fromJson(`[{${jsonStringText(column)}:${jsonRawText(value)}}]`).columns, 0).valueAt(0);
    } catch (error) {
        if (!(error instanceof BoardRefusedError)) throw error;
        const said = `Input 'where', row 1, column '${column}': `;
        if (!error.message.startsWith(said)) throw error;
        throw new BoardRefusedError(path, `Column '${column}': ${error.message.slice(said.length)}`, { cause: error });
    }
    if (read === null) throw new Error(`Internal: a value written for column '${column}' was read as a Blank.`);
    return read;
}
