// The other forms a price may be drawn in (ADR-0943), as ExChart.Engine's `PriceForm` is: averaged candles, bricks, and columns of X and O, each
// made by one named method from the rows of a series and handed back as a series, with a note of how. The chart makes none on its own: a Consumer
// calls this, explicitly, or a Chart Spec asks for one by its kind. Held to the C# engine's by the shared cases in tests/cases/chart/price-forms.json.
import { chartSeries } from './definition';
import { placesCode } from './indicators';
import { grouped } from './invariant-text';
import type { ChartSeries, ChartSeriesOptions, ChartValue, PriceBar } from './model';
import { elementAt } from './must';
import { greatest, least } from './numbers';
import { Boxes } from './price-boxes';
import { candlesOf, hasOpen, periodName, wholeBar } from './price-ranges';
import { placesOf, withPlaces } from './tick-writing';
import { invariantText, toNumber } from './values';

/** How a price is drawn in another form (ADR-0943). */
export type PriceFormRule =
    /** Candles averaged with the ones before them. */
    | { readonly kind: 'heikinAshi' }
    /** A brick for each whole `box` the closes move; a round number chosen from the data where `box` is left out. */
    | { readonly kind: 'renko'; readonly box?: ChartValue }
    /**
     * A column of X for a rise and one of O for a fall, a mark for each whole `box`, and a new column where the price turns by `reversal` of them, 3 by
     * default. It reads the highs and the lows of a Price Range, or the closes.
     */
    | { readonly kind: 'pointAndFigure'; readonly box?: ChartValue; readonly reversal?: number; readonly read?: 'highLow' | 'close' };

/** What a {@link PriceFormRule} draws. */
export type PriceFormKind = PriceFormRule['kind'];

/** A price in another form (ADR-0943): what a chart of it takes. */
export interface PriceForm {
    /** What it is called, as its series is: `Index (Renko 500)`. */
    readonly name: string;
    /** Its series, to stand in the place of the one it is of; bricks and columns on an axis that is `packed`. */
    readonly series: ChartSeriesOptions;
    /** How it was made, in one line of the chart's Notes. */
    readonly note: string;
}

/** Every kind, in the order a refusal lists them. */
export const priceFormKinds: readonly PriceFormKind[] = Object.freeze(['heikinAshi', 'renko', 'pointAndFigure']);

// No chart is read with more, and each is a mark.
const mostBoxes = 10_000;

// A turn of one box puts an X and an O in one column, which is another chart.
const [leastTurn, mostTurn] = [2, 20];

// A row of what a form is made from; one that lacks a figure has none.
interface Row {
    readonly x: number;
    readonly open: ChartValue | null;
    readonly high: ChartValue;
    readonly low: ChartValue;
    readonly close: ChartValue;
    readonly volume: ChartValue | null;
}

/** `of`, a Price Range or, for bricks and for columns read from closes, a Level or an Amount, in the form `rule` asks for. */
export function priceFormOf(of: ChartSeriesOptions | ChartSeries, rule: PriceFormRule): PriceForm {
    const form = priceFormOrRefusal(chartSeries(of), rule);
    if (typeof form === 'string') {
        throw new TypeError(form);
    }
    return form;
}

/** `of` in the form `rule` asks for, or why it cannot be drawn so. */
export function priceFormOrRefusal(of: ChartSeries, rule: PriceFormRule): PriceForm | string {
    const refusal = priceFormRefusal(of, rule);
    if (refusal !== undefined) {
        return refusal;
    }
    const rows = rowsOf(of);
    return rule.kind === 'heikinAshi' ? averaged(of, rows) : inBoxes(of, rows.filter(r => r !== null), rows.length, rule);
}

// Why `of` cannot be drawn in the form `rule` asks for, before a row of it is read.
function priceFormRefusal(of: ChartSeries, rule: PriceFormRule): string | undefined {
    if (!priceFormKinds.includes(rule.kind)) {
        return `'${rule.kind}' is no form of a price; it is one of ${priceFormKinds.join(', ')}.`;
    }
    if (of.kind !== 'priceRange' && of.kind !== 'level' && of.kind !== 'amount') {
        return `'${of.name}' is a series with no prices to draw in another form: it is of a Price Range, a Level or an Amount.`;
    }
    if (of.inBoxes !== undefined) {
        return `'${of.name}' is drawn in boxes already, and its rows are no longer prices at their dates.`;
    }
    if (of.stack !== undefined) {
        return `'${of.name}' stands in the stack '${of.stack}', where its own values are not drawn from zero: take it out of the stack.`;
    }
    if (of.sampler !== undefined || of.thinned.length > 0) {
        return `'${of.name}' does not hold its values whole, and a form is made from every one: hand it in as rows.`;
    }
    // What is said at one of its rows would be left out, since a form has rows of its own.
    const beside = of.interval !== undefined ? 'an interval' : of.forecasts.length > 0 ? 'a forecast' : of.segments.length > 0 ? 'a named part' : of.details.length > 0 ? 'columns for its tooltip' : undefined;
    if (beside !== undefined) {
        return `'${of.name}' has ${beside}, and another form of its price has no row to say it at: leave it out.`;
    }
    if (rule.kind === 'heikinAshi') {
        return of.kind === 'priceRange' && (of.bars.length === 0 || hasOpen(of.bars)) ? undefined
            : `'heikinAshi' averages opens, highs, lows and closes, and '${of.name}' has ${of.kind === 'priceRange' ? 'no opens' : 'one value at a position'}.`;
    }
    if (rule.kind === 'pointAndFigure') {
        const { reversal = 3, read } = rule;
        if (!(Number.isInteger(reversal) && reversal >= leastTurn && reversal <= mostTurn)) {
            return `${String(reversal)} is no turn of 'pointAndFigure': it is a whole number of boxes from ${String(leastTurn)} to ${String(mostTurn)}.`;
        }
        if (read === 'highLow' && of.kind !== 'priceRange') {
            return `'pointAndFigure' reads the highs and the lows of a Price Range, and '${of.name}' has one value at a position: read its closes.`;
        }
    }
    return rule.box !== undefined && !(toNumber(rule.box) > 0 && Number.isFinite(toNumber(rule.box))) ? `${invariantText(rule.box)} is no box of '${rule.kind}': it is a number above 0.` : undefined;
}

// What a form is made from, in order: the rows of the data, or the candles a Price Range is merged to, each at its last row.
function rowsOf(of: ChartSeries): readonly (Row | null)[] {
    if (of.kind !== 'priceRange') {
        return of.points.toSorted((a, b) => a.x - b.x).map(({ x, y }) => (y === null ? null : { x, open: null, high: y, low: y, close: y, volume: null }));
    }
    if (of.mergeTo !== undefined && of.mergeTo !== 'row') {
        return candlesOf(of, -Infinity, Infinity, of.mergeTo).map(c => ({ x: c.to, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume }));
    }
    const open = hasOpen(of.bars);
    return of.bars.map(b => {
        const { x, high, low, close, volume = null } = b;
        return high === null || low === null || close === null || !wholeBar(b, open) ? null : { x, open: b.open, high, low, close, volume };
    });
}

// What stands in the place of `of`, looked at as it is.
function formed(of: ChartSeries, key: string, form: string, bars: readonly PriceBar[], more: Partial<ChartSeriesOptions>): ChartSeriesOptions {
    return {
        id: `${of.id}/${key}`, name: `${of.name} (${form})`, kind: 'priceRange', bars, panel: of.panel, axis: of.axis, keys: of.effectiveKeys,
        fromZero: of.kind === 'priceRange' && of.reachesZero, ...(of.pointLabels === undefined ? {} : { pointLabels: of.pointLabels }), ...more,
    };
}

const lacking = (count: number, then: string): string => (count === 0 ? '' : ` ${grouped(count)} ${count === 1 ? 'row lacks' : 'rows lack'} a figure, and ${then}.`);

const readFrom = (of: ChartSeries, what: string): string => (of.mergeTo === undefined || of.mergeTo === 'row' ? what : `${periodName(of.mergeTo).toLowerCase()} ${what}`);

function averaged(of: ChartSeries, rows: readonly (Row | null)[]): PriceForm {
    let before: readonly [open: number, close: number] | undefined;
    const bars = rows.map((row, i): PriceBar => {
        if (row?.open === null || row === null) {
            before = undefined;
            const x = elementAt(of.bars, i).x;
            return { x, open: null, high: null, low: null, close: null };
        }
        const [o, h, l, c] = [toNumber(row.open), toNumber(row.high), toNumber(row.low), toNumber(row.close)];
        const close = (o + h + l + c) / 4;
        const open = before === undefined ? (o + c) / 2 : (before[0] + before[1]) / 2;
        before = [open, close];
        return { x: row.x, open, high: Math.max(h, open, close), low: Math.min(l, open, close), close, volume: row.volume };
    });
    const series = formed(of, 'heikin-ashi', 'Heikin-Ashi', bars, of.format !== undefined ? { format: of.format } : { formatCode: of.formatCode === undefined ? placesCode(of) : of.formatCode });
    return {
        name: series.name, series,
        note: `${series.name}: each close is the mean of the open, high, low and close of its ${readFrom(of, 'row')}, and each open the middle of the body before it, so neither is a price that was traded.${
            lacking(rows.filter(r => r === null).length, 'it begins again after one')}`,
    };
}

// A run of boxes in multiples of the box: from where to where.
interface Run {
    readonly x: number;
    readonly from: number;
    to: number;
}

function inBoxes(of: ChartSeries, rows: readonly Row[], all: number, rule: Exclude<PriceFormRule, { readonly kind: 'heikinAshi' }>): PriceForm | string {
    const box = rule.box === undefined ? chosenBox(rows) : rule.box;
    if (box === undefined) {
        return `'${of.name}' does not move, so no box can be chosen from it: name one.`;
    }
    const boxes = new Boxes(box);
    const size = invariantText(box);
    const { form, key, runs, count, says, as, none } = rule.kind === 'renko' ? bricksOf(of, rows, boxes, size) : columnsOf(of, rows, boxes, size, rule);
    if (count > mostBoxes) {
        return `A box of ${size} makes more than ${grouped(mostBoxes)} ${rule.kind === 'renko' ? 'bricks' : 'marks'} of '${of.name}', which no chart is read with: take a larger one.`;
    }
    const at = (run: number): ChartValue => boxes.at(run);
    const bars = runs.map(({ x, from, to }): PriceBar => ({ x, open: at(from), high: at(Math.max(from, to)), low: at(Math.min(from, to)), close: at(to) }));
    // An edge of a box is written with the decimals the box has, whatever the prices' own code leaves out.
    const code = of.formatCode === undefined ? placesCode(of) : of.formatCode;
    const volumes = rows.some(r => r.volume !== null);
    const series = formed(of, key, form, bars, { inBoxes: { size: box, as }, ...(of.format !== undefined ? { format: of.format } : { formatCode: withPlaces(code, { places: placesOf(toNumber(box)), power: 0 }) }) });
    return {
        name: series.name, series,
        note: `${series.name}: ${says}.${runs.length === 0 ? ` ${none}.` : ''}${
            rule.box === undefined ? ` The box of ${size} was chosen from the data, near a row's usual range or a fortieth of the whole; name one to keep it as the data grows.` : ''}${
            volumes ? ' Its volumes are not drawn, since a box is no stretch of time.' : ''}${
            lacking(all - rows.length, 'it is passed over')}`,
    };
}

interface Drawn {
    readonly key: string;
    readonly form: string;
    readonly as: 'bricks' | 'columns';
    readonly runs: readonly Run[];
    /** How many bricks or marks they are, counted no further than past the most a chart is read with. */
    readonly count: number;
    readonly says: string;
    readonly none: string;
}

function bricksOf(of: ChartSeries, rows: readonly Row[], boxes: Boxes, size: string): Drawn {
    const runs: Run[] = [];
    const [first] = rows;
    // The last brick's top and foot, which are one while there is none.
    let [top, foot, count] = first === undefined ? [0, 0, 0] : [boxes.nearest(first.close), boxes.nearest(first.close), 0];
    for (const { x, close } of rows) {
        const [below, above] = [boxes.below(close), boxes.above(close)];
        if (below > top) {
            runs.push({ x, from: top, to: below });
            count += below - top;
            [top, foot] = [below, below - 1];
        } else if (above < foot) {
            runs.push({ x, from: foot, to: above });
            count += foot - above;
            [top, foot] = [above + 1, above];
        }
        if (count > mostBoxes) {
            break;
        }
    }
    const closes = readFrom(of, of.kind === 'priceRange' ? 'closes' : 'values');
    return {
        key: 'renko', form: `Renko ${size}`, as: 'bricks', runs, count, none: `No ${closes} have moved so far yet`,
        says: `a brick is a move of the ${closes} from one multiple of ${size} to the next, and a turn takes a whole brick past the last brick's other end`,
    };
}

function columnsOf(of: ChartSeries, rows: readonly Row[], boxes: Boxes, size: string,
    { reversal = 3, read = of.kind === 'priceRange' ? 'highLow' : 'close' }: Extract<PriceFormRule, { readonly kind: 'pointAndFigure' }>): Drawn {
    const runs: Run[] = [];
    let [top, foot, count] = [-Infinity, Infinity, 0];
    const begin = (x: number, from: number, to: number): void => {
        runs.push({ x, from, to });
        count += Math.abs(to - from) + 1;
    };
    for (const { x, high, low, close } of rows) {
        const [reached, fell] = read === 'close' ? [boxes.below(close), boxes.above(close)] : [boxes.below(high), boxes.above(low)];
        const run = runs[runs.length - 1];
        if (run === undefined) {
            // The first column begins once the price has moved by a turn, the way it moved last.
            const [rises, falls] = [reached - Math.min(foot, fell) >= reversal, Math.max(top, reached) - fell >= reversal];
            [top, foot] = [Math.max(top, reached), Math.min(foot, fell)];
            if (rises && (!falls || 2 * toNumber(close) >= toNumber(high) + toNumber(low))) {
                begin(x, foot + 1, reached);
            } else if (falls) {
                begin(x, top - 1, fell);
            }
        } else if (run.to > run.from ? reached > run.to : fell < run.to) {
            const to = run.to > run.from ? reached : fell;
            count += Math.abs(to - run.to);
            run.to = to;
        } else if (run.to > run.from && fell <= run.to - reversal) {
            begin(x, run.to - 1, fell);
        } else if (run.to < run.from && reached >= run.to + reversal) {
            begin(x, run.to + 1, reached);
        }
        if (count > mostBoxes) {
            break;
        }
    }
    const values = readFrom(of, read === 'highLow' ? 'highs and lows' : of.kind === 'priceRange' ? 'closes' : 'values');
    return {
        key: 'point-and-figure', form: `Point and Figure ${size} × ${String(reversal)}`, as: 'columns', runs, count, none: 'The price has not moved by a turn yet',
        says: `an X is a rise to the next multiple of ${size} and an O a fall to it, read from ${values}, and a new column takes a turn of ${String(reversal)} boxes`,
    };
}

// The round number nearest the larger of a row's mean true range and a fortieth of the whole range, which keeps ten years to a chart's width;
// `undefined` where they do not move.
function chosenBox(rows: readonly Row[]): ChartValue | undefined {
    const ranges = rows.map(({ high, low }, i) => {
        const [h, l, before] = [toNumber(high), toNumber(low), rows[i - 1]];
        return before === undefined ? h - l : Math.max(h, toNumber(before.close)) - Math.min(l, toNumber(before.close));
    });
    const whole = rows.length === 0 ? 0 : greatest(rows.map(r => toNumber(r.high))) - least(rows.map(r => toNumber(r.low)));
    const wanted = rows.length === 0 ? 0 : Math.max(ranges.reduce((sum, r) => sum + r, 0) / rows.length, whole / 40);
    if (!(wanted > 0)) {
        return undefined;
    }
    const power = Math.floor(Math.log10(wanted));
    const round = [-1, 0, 1].flatMap(e => [1, 2, 5].map(m => Number(`${String(m)}E${String(power + e)}`)));
    return round.reduce((near, r) => (Math.abs(r - wanted) <= Math.abs(near - wanted) ? r : near));
}
