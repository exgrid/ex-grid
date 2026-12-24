// A Figure View's figure, computed and written (ADR-0760): over a Snapshot by the family's one accumulator, over a
// source held on a server by its Pivot Source, and in words the Board draws and the tool answers. C#'s Figure.

import { FormatCode } from '@ex-grid/core';
import {
    aggregatePartsOf, AggregateAccumulator, decimalAdd, decimalCanonical, decimalOfWhole, decimalText, decimalToNumber, decimalZero, jsonDoubleText, ticksFromText,
    ticksText, type AggregateResult, type Snapshot, type SnapshotDecimal, type SnapshotKind,
} from '@ex-grid/data';
import {
    rangeOf, type DifferenceTone, type FigureComparison, type FigureCondition, type FigureMeasure, type FigurePart, type FigureSpecReading,
    type FigureTrend, type TrendPeriod,
} from './figure-spec';
import { LinkCondition, narrowedPositions } from './link-condition';
import { defined, elementAt } from './must';
import { grouped } from './words';

/** A figure as computed: the Aggregation's answer, or two divided, and how many rows it is over. */
export interface FigureAnswer {
    /** The answer. */
    readonly result: AggregateResult;
    /** How many rows it is over. */
    readonly rows: number;
}

/** A Figure View's figure as it is shown: its text, and those of what stands under it (ADR-0760). */
export interface FigureShown extends FigureText {
    /** What it is compared with, in the spec's order; empty for nothing. */
    readonly compared: readonly FigureCompared[];
    /** The line of its history, or undefined where the spec draws none. */
    readonly trend: FigureTrendShown | undefined;
}

/** A figure written, and how. */
export interface FigureText {
    /** The figure, through its format; `No rows` or `No value` where there is none, and an error's text. */
    readonly text: string;
    /** Whether the text is a number. */
    readonly isNumber: boolean;
    /** Its tone, or undefined for none. */
    readonly tone: 'positive' | 'negative' | undefined;
    /** How many rows it is over, those the figure below it, where it is divided by one, does not count. */
    readonly rowCount: number;
}

/** A figure another is compared with, as shown. */
export interface FigureCompared {
    /** What it is, as the spec labels it. */
    readonly label: string;
    /** The figure it is compared with, written as the figure is. */
    readonly text: string;
    /** How many rows it is over, as {@link FigureText.rowCount} counts the figure's. */
    readonly rowCount: number;
    /** The difference with its sign, and its share of the compared figure where that is above zero,
     * `-265,500 (-17.7%)`; undefined where either figure is no number. */
    readonly difference: string | undefined;
    /** The difference's tone, or undefined for none. */
    readonly tone: 'positive' | 'negative' | undefined;
}

/** The line of a figure's history, as shown. */
export interface FigureTrendShown {
    /** The figure at each position, in order; empty where no row stands at one, or too many do. */
    readonly points: readonly FigureTrendPoint[];
    /** What is written under the line: its first and last position, its least and greatest value, or why none is drawn. */
    readonly scale: string;
}

/** The figure at one position of its history. */
export interface FigureTrendPoint {
    /** The position, as written: `2026-10`. */
    readonly at: string;
    /** Where it stands across: a date's day from day one, a number itself, a text's place in the order first met. */
    readonly position: number;
    /** The figure there, or undefined where there is none, which breaks the line. */
    readonly value: number | undefined;
    /** The figure as written. */
    readonly text: string;
}

/** The most positions a trend is drawn at: past them it is a chart's to draw, or `every`'s to group. */
export const trendPositions = 2_000;

type Value = ReturnType<ReturnType<Snapshot['column']>['valueAt']>;

/** Hands `take` the position of each row of `snapshot` that `narrowing` and `measure`'s own conditions keep, until it
 * answers false. */
function eachKept(snapshot: Snapshot, measure: FigureMeasure, narrowing: readonly LinkCondition[], take: (row: number) => boolean): boolean {
    const kept = measure.where.map(condition => ({ column: snapshot.column(condition.column), keeps: keeper(condition) }));
    const visit = (row: number): boolean => !kept.every(({ column, keeps }) => keeps(column.valueAt(row))) || take(row);
    if (narrowing.length > 0) {
        for (const row of narrowedPositions(snapshot, narrowing)) if (!visit(row)) return false;
        return true;
    }
    for (let row = 0; row < snapshot.rowCount; row++) if (!visit(row)) return false;
    return true;
}

/** One measure's values folded in as rows are met. */
class Folded {
    readonly #measure: FigureMeasure;
    readonly #sum: AggregateAccumulator;
    #rows = 0;

    constructor(measure: FigureMeasure) {
        this.#measure = measure;
        this.#sum = new AggregateAccumulator(aggregatePartsOf(measure.aggregation));
    }

    add(value: Value, kind: SnapshotKind): void {
        this.#rows++;
        if (value === null) return;
        if (typeof value === 'object') this.#sum.addExact(value);
        else if (typeof value === 'number') this.#sum.addDouble(value);
        // A date is a whole number of ticks and never a number (ADR-0060).
        else if (typeof value === 'bigint' && kind === 'integer') this.#sum.addExact(decimalOfWhole(value));
        else this.#sum.addOther();
    }

    get answer(): FigureAnswer {
        return answered(this.#measure, this.#sum.read(this.#measure.aggregation), this.#rows);
    }
}

function measureOver(snapshot: Snapshot, measure: FigureMeasure, narrowing: readonly LinkCondition[]): FigureAnswer {
    const column = snapshot.column(measure.column);
    const folded = new Folded(measure);
    eachKept(snapshot, measure, narrowing, row => { folded.add(column.valueAt(row), column.kind); return true; });
    return folded.answer;
}

/** The figure `part` says over the rows `narrowing` and its own conditions keep, each input's rows as `data` holds them. */
export function figureOver(data: (input: string) => Snapshot, part: FigurePart, narrowing: readonly LinkCondition[]): FigureAnswer {
    const above = measureOver(data(part.data), part, narrowing);
    return part.per === undefined ? above : divided(above, measureOver(data(part.per.data), part.per, narrowing));
}

/** Two figures divided once each is aggregated (ADR-0760, section 3), over the rows of the one above. */
export function divided(above: FigureAnswer, below: FigureAnswer): FigureAnswer {
    const { rows } = above;
    const [a, b] = [above.result, below.result];
    if (a.kind !== 'number') return above;
    if (b.kind !== 'number') return Object.freeze({ result: b, rows });
    const share = a.number / b.number;
    const result: AggregateResult = b.number === 0 ? { kind: 'error', error: 'divideByZero' }
        : Number.isFinite(share) ? { kind: 'number', number: share, exact: undefined } : { kind: 'error', error: 'notANumber' };
    return Object.freeze({ result, rows });
}

/** The figure at each position of its history, or undefined past {@link trendPositions}. */
export type TrendAnswer = readonly { readonly at: string; readonly position: number; readonly answer: FigureAnswer }[] | undefined;

/** Where a value stands along a trend: what tells it from another, how it is written, and where across. */
export interface TrendPlace {
    readonly key: string | number | bigint;
    readonly at: string;
    readonly position: number;
}

/** A measure at each place of a trend that has rows, in the order met; undefined past {@link trendPositions}. */
export type TrendMeasured = readonly (TrendPlace & { readonly answer: FigureAnswer })[] | undefined;

/** The figure `trend` says for each value of the column it is drawn along, over the rows kept: a date's by its period, a
 * number's in order, a text's in the order the data first shows it, and a Blank's nowhere. */
export function trendOver(data: (input: string) => Snapshot, trend: FigureTrend, narrowing: readonly LinkCondition[]): TrendAnswer {
    return trendOf(trend, trendMeasured(data(trend.data), trend, trend, narrowing),
        trend.per === undefined ? undefined : trendMeasured(data(trend.per.data), trend.per, trend, narrowing));
}

/** The figure at each place `above` has, divided there by `below`'s where the trend's figure is. */
export function trendOf(trend: FigureTrend, above: TrendMeasured, below: TrendMeasured): TrendAnswer {
    const { per, kind } = trend;
    if (above === undefined || (per !== undefined && below === undefined)) return undefined;
    const met = kind === 'text' ? above : above.toSorted((a, b) => a.position - b.position);
    const under = new Map(below?.map(one => [one.key, one.answer]));
    return Object.freeze(met.map(({ key, at, position, answer }, i) => Object.freeze({
        at, position: kind === 'text' ? i : position,
        answer: per === undefined ? answer : divided(answer, under.get(key) ?? new Folded(per).answer),
    })));
}

/** `measure` at each place of `trend` that a row of `snapshot` kept stands at. */
export function trendMeasured(snapshot: Snapshot, measure: FigureMeasure, trend: FigureTrend, narrowing: readonly LinkCondition[]): TrendMeasured {
    const [column, by] = [snapshot.column(measure.column), snapshot.column(trend.by)];
    const met = new Map<TrendPlace['key'], { readonly place: TrendPlace; readonly folded: Folded }>();
    const period = periods(trend.every);
    const whole = eachKept(snapshot, measure, narrowing, row => {
        const place = placeOf(by.valueAt(row), by.kind, period);
        if (place === undefined) return true;
        let fold = met.get(place.key);
        if (fold === undefined) {
            if (met.size === trendPositions) return false;
            fold = { place, folded: new Folded(measure) };
            met.set(place.key, fold);
        }
        fold.folded.add(column.valueAt(row), column.kind);
        return true;
    });
    return whole ? [...met.values()].map(({ place, folded }) => ({ ...place, answer: folded.answer })) : undefined;
}

/** Where `value`, of a column of `kind`, stands along a trend, a date by its `period`; undefined where it stands nowhere. */
export function placeOf(value: Value, kind: SnapshotKind, period: (ticks: bigint) => TrendPlace): TrendPlace | undefined {
    if (value === null) return undefined;
    switch (typeof value) {
        case 'string': return { key: value, at: value, position: 0 };
        // A decimal and an integer stand by the double nearest them, as a pivot tells its numbers apart (ADR-0060), so that
        // a figure and the one it is divided by meet at one place wherever each is held.
        case 'number': return Number.isFinite(value) ? { key: value, at: jsonDoubleText(value), position: value } : undefined;
        case 'bigint': return kind === 'date' ? period(value) : { key: Number(value), at: value.toString(), position: Number(value) };
        case 'object': return { key: decimalToNumber(value), at: decimalText(decimalCanonical(value)), position: decimalToNumber(value) };
        case 'boolean': case 'undefined': case 'function': case 'symbol': default: throw new Error(`Internal: a trend is drawn along a ${typeof value}.`);
    }
}

/** The ticks of a day, 100 ns each. */
const dayTicks = 864_000_000_000n;

/** The period a date lies in: its first day, and how it is written. A day met before is not read again. */
export function periods(every: TrendPeriod | undefined): (ticks: bigint) => TrendPlace {
    const met = new Map<bigint, TrendPlace>();
    return ticks => {
        const day = ticks / dayTicks;
        const seen = met.get(day);
        if (seen !== undefined) return seen;
        const made = periodOf(ticks, defined(every, 'the period of a trend along a date'));
        met.set(day, made);
        return made;
    };
}

function periodOf(ticks: bigint, every: TrendPeriod): TrendPlace {
    const date = ticksText(ticks).slice(0, 'yyyy-MM-dd'.length);
    const [year, month] = [date.slice(0, 4), date.slice(5, 7)];
    const quarter = Math.ceil(Number(month) / 3);
    const [first, at] = every === 'day' ? [date, date]
        : every === 'month' ? [`${year}-${month}-01`, `${year}-${month}`]
            : every === 'quarter' ? [`${year}-${String(quarter * 3 - 2).padStart(2, '0')}-01`, `${year} Q${String(quarter)}`]
                : [`${year}-01-01`, year];
    const day = ticksFromText(first) / dayTicks;
    return { key: day, at, position: Number(day) };
}

// A count of nothing is 0, a true count, where a pivot leaves its cell empty (ADR-0760, section 7).
function counted(measure: FigureMeasure, result: AggregateResult): AggregateResult {
    if (result.kind !== 'empty' || (measure.aggregation !== 'count' && measure.aggregation !== 'countNumbers')) return result;
    return { kind: 'number', number: 0, exact: decimalZero };
}

/** What `measure` is over `rows` rows whose Aggregation answered `result`. */
export function answered(measure: FigureMeasure, result: AggregateResult, rows: number): FigureAnswer {
    return Object.freeze({ result: counted(measure, result), rows });
}

function keeper(condition: FigureCondition): (value: Value) => boolean {
    if ('values' in condition) {
        const list = new LinkCondition([condition.column], condition.values.map(value => [value]));
        return value => list.matches([value]);
    }
    const range = rangeOf(condition);
    return value => range.keeps(value);
}

/** What a Figure View was answered: its figure, each it is compared with, and its history. */
export interface FigureAnswers {
    readonly figure: FigureAnswer;
    readonly compared: readonly FigureAnswer[];
    /** Undefined where the spec draws none; why its source did not answer it, where it did not. */
    readonly trend: { readonly points: TrendAnswer } | { readonly failure: string } | undefined;
}

/** The figure as shown, written through the spec's format in `locale`. */
export function figureShown(spec: FigureSpecReading, { figure, compared, trend }: FigureAnswers, locale: string): FigureShown {
    return Object.freeze({
        text: textOf(figure, spec.format, locale), isNumber: figure.result.kind === 'number', tone: toneOf(figure.result, spec.tone), rowCount: figure.rows,
        compared: Object.freeze(spec.compare.map((compare, i) => against(spec.format, compare, figure.result, elementAt(compared, i), locale))),
        trend: trend === undefined ? undefined
            : 'failure' in trend ? Object.freeze({ points: Object.freeze([]), scale: trend.failure }) : trendShown(spec, trend.points, locale),
    });
}

function against(format: string, compare: FigureComparison, value: AggregateResult, compared: FigureAnswer, locale: string): FigureCompared {
    const said = { label: compare.label, text: textOf(compared, format, locale), rowCount: compared.rows };
    const other = compared.result;
    if (value.kind !== 'number' || other.kind !== 'number') return Object.freeze({ ...said, difference: undefined, tone: undefined });
    const difference = differenceOf(value, other);
    const inPoints = isPercent(format);
    let text = signed(difference, format, locale);
    if (inPoints) text = text.replace(/\s*%/u, ' pt');
    // The share of a figure at or below zero would say growth for a loss that deepened (ADR-0760, section 5).
    else if (other.number > 0) text += ` (${signed({ kind: 'number', number: difference.number / other.number, exact: undefined }, '0.0%', locale)})`;
    return Object.freeze({ ...said, difference: text, tone: toneOf(difference, compare.tone) });
}

function trendShown(spec: FigureSpecReading, answer: TrendAnswer, locale: string): FigureTrendShown {
    if (answer === undefined) {
        const { by, kind } = defined(spec.trend, 'the trend');
        const instead = kind === 'date' ? "group them with 'every'" : 'a chart draws them';
        return Object.freeze({ points: Object.freeze([]), scale: `Column '${by}' has more than ${grouped(trendPositions)} values, too many for a small line: ${instead}.` });
    }
    const points = answer.map(({ at, position, answer: { result, rows } }) =>
        Object.freeze({ at, position, value: result.kind === 'number' ? result.number : undefined, text: textOf({ result, rows }, spec.format, locale) }));
    return Object.freeze({ points: Object.freeze(points), scale: scaleOf(points) });
}

function scaleOf(points: readonly FigureTrendPoint[]): string {
    const [first] = points;
    const last = points.at(-1);
    if (first === undefined || last === undefined) return 'No rows';
    if (points.length === 1) return `${first.at}: ${first.text}`;
    const ends = extremesOf(points);
    return `${first.at} to ${last.at}, ${ends === undefined ? 'no value' : `least ${ends.least.text}, greatest ${ends.greatest.text}`}`;
}

/** The first points of the least and of the greatest value, or undefined where none has one. */
export function extremesOf(points: readonly FigureTrendPoint[]): { readonly least: FigureTrendPoint; readonly greatest: FigureTrendPoint } | undefined {
    let ends: { least: FigureTrendPoint & { value: number }; greatest: FigureTrendPoint & { value: number } } | undefined;
    for (const { value, ...point } of points) {
        if (value === undefined) continue;
        const met = { ...point, value };
        if (ends === undefined) ends = { least: met, greatest: met };
        else if (value < ends.least.value) ends = { ...ends, least: met };
        else if (value > ends.greatest.value) ends = { ...ends, greatest: met };
    }
    return ends;
}

type NumberResult = Extract<AggregateResult, { readonly kind: 'number' }>;

// Exact figures are subtracted exactly; a difference no decimal holds, and one of a double, in Excel's double.
function differenceOf(a: NumberResult, b: NumberResult): NumberResult {
    const exact = a.exact === undefined || b.exact === undefined ? undefined : decimalAdd(a.exact, { mantissa: -b.exact.mantissa, scale: b.exact.scale });
    return exact === undefined ? { kind: 'number', number: a.number - b.number, exact: undefined } : { kind: 'number', number: decimalToNumber(exact), exact };
}

// A figure with its sign: a rise's is written before it, a fall's is the format's own. One the format rounds to zero has
// none, as a fall's has none.
function signed(value: NumberResult, format: string, locale: string): string {
    const text = written(value, format, locale);
    if (value.number <= 0 || text.startsWith('+') || text === written({ number: 0, exact: decimalZero }, format, locale)) return text;
    return `+${text}`;
}

/** A figure's text: through `format`, or what there is none for. */
export function textOf({ result, rows }: FigureAnswer, format: string, locale: string): string {
    switch (result.kind) {
        case 'empty': return rows === 0 ? 'No rows' : 'No value';
        case 'error': return result.error === 'divideByZero' ? '#DIV/0!' : '#NUM!';
        case 'number': return written(result, format, locale);
        default: throw new Error(`Internal: ${String(result satisfies never)} is no answer.`);
    }
}

function written(value: { readonly number: number; readonly exact: SnapshotDecimal | undefined }, format: string, locale: string): string {
    const reading = FormatCode.tryParse(format);
    if ('reason' in reading) throw new Error(`Internal: the format code "${format}" was read and ${reading.reason}.`);
    return reading.format.format(value.exact === undefined ? value.number : value.exact, locale);
}

/** Whether a format code shows a percent: a `%` neither quoted nor escaped. */
export function isPercent(format: string): boolean {
    return format.replace(/"[^"]*"|\\./gu, '').includes('%');
}

function toneOf(result: AggregateResult, tone: DifferenceTone | undefined): 'positive' | 'negative' | undefined {
    if (tone === undefined || result.kind !== 'number' || result.number === 0) return undefined;
    const fell = result.number < 0;
    if (tone === 'reversed') return fell ? 'positive' : 'negative';
    return fell ? 'negative' : tone === 'sign' ? 'positive' : undefined;
}

// The widest each kind of character is drawn, in ems at the figure's weight, over the faces recorded in tests/GlyphWidths
// (macOS's and Windows' system faces, Roboto, Liberation Sans, DejaVu Sans), Inter, and the monospace faces, whose comma is
// as wide as a digit. Charged short, a figure breaks its last digit onto a second line with room left to shrink in.
const drawnEms: readonly (readonly [RegExp, number])[] = [
    [/^[0-9$£¥]$/u, 0.7],
    [/^[ \u00a0\u202f,.\-()/:;'!|\u2019]$/u, 0.62],
    [/^[a-ln-vx-z]$/u, 0.74],
    [/^[A-LN-VX-Z&+=<>~#\u20ac]$/u, 0.95],
    // A character of Chinese, Japanese or Korean is a square of its size.
    [/^[\u2e80-\u{3ffff}]$/u, 1.05],
    [/^[%MWmw@\u2212\u2026]$/u, 1.12],
];
// The widest letter of any alphabet recorded, which a character no kind names is charged: it shrinks the figure and never breaks it.
const widestEms = 1.33;

/** How wide `text` is at most, in ems of its font: what a figure's size is divided by so that it fits its view with
 * nothing measured (ADR-0760, section 8). */
export function emsOf(text: string): number {
    let ems = 0;
    for (const letter of text) {
        const kind = drawnEms.find(([characters]) => characters.test(letter));
        ems += kind === undefined ? widestEms : kind[1];
    }
    return ems;
}
