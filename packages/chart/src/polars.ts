// Names around a middle, their values read outward (ADR-0960): what such a chart refuses, how far out each value stands on the one scale of every spoke, and what is
// said of them. The port of the C# engine's `Polars`, held to it by the shared cases under tests/cases/chart/.
import { bareScale, type BareScale } from './bare-scale';
import { barsOf, stacksOf } from './bars';
import { listed } from './distributions';
import type { BesideGauge } from './gauges';
import type { ChartAxis, ChartSeries, ChartValue, PolarDrawing, ReferenceLine } from './model';
import { defined, elementAt } from './must';
import { firstBy } from './numbers';
import { sharedCode } from './tick-writing';
import type { PlacedPolar } from './polar-layout';
import { labelName, toNumber, writeValue } from './values';

/** What a polar chart draws: Levels as shapes, each around the middle, or Amounts as bars, each away from it. */
export type PolarShape = 'shapes' | 'bars';

/** Why a chart cannot stand around a middle as asked, or `undefined`. */
export function polarRefusal(drawing: PolarDrawing | undefined, axis: ChartAxis, series: readonly ChartSeries[], beside: BesideGauge): string | undefined {
    const [first] = series;
    if (drawing === undefined || first === undefined) {
        return undefined;
    }
    const other = series.find(s => s.kind !== first.kind);
    return firstOf(series, kindRefusal)
        ?? (other === undefined ? undefined : `A polar chart draws Levels as shapes or Amounts as bars, and this chart has both, in '${first.name}' and '${other.name}'.`)
        ?? firstOf(series, seriesRefusal) ?? axisRefusal(axis) ?? besideRefusal(beside) ?? drawingRefusal(first, drawing);
}

function firstOf(series: readonly ChartSeries[], why: (s: ChartSeries) => string | undefined): string | undefined {
    for (const s of series) {
        const own = why(s);
        if (own !== undefined) {
            return own;
        }
    }
    return undefined;
}

const kindRefusal = (s: ChartSeries): string | undefined => (s.kind === 'level' || s.kind === 'amount' ? undefined
    : `'${s.name}' is neither a Level nor an Amount, and a polar chart draws one value of either at each name.`);

function seriesRefusal(s: ChartSeries): string | undefined {
    if (s.panel !== '' || s.axis === 'right') {
        return `'${s.name}' is in a polar chart, which has ${s.panel === '' ? 'one scale and no right axis' : 'no panels'}.`;
    }
    const taken = s.stack !== undefined && s.kind === 'level' ? 'stacks Amounts and no Levels' : s.share ? 'stacks values and no shares' : s.backToBack ? 'has no two sides for bars to stand back to back on'
        : s.target !== undefined ? 'has no bar for a target: draw it as a Level beside the others, or as a Reference Line' : s.interval !== undefined ? 'has no Interval drawn' : s.forecasts.length > 0 ? 'has no Forecast Part'
        : s.pointLabels !== undefined ? 'has its values read on its rings, and no Point Labels' : s.colourBy !== undefined || s.sizeBy !== undefined ? 'takes the colour of a value from its series'
        : s.fromZero === false ? 'has its scale begin at zero, or where polar says in from'
        : s.held !== undefined || s.interpolated || s.segments.length > 0 ? 'has nothing between its names to hold or to interpolate' : undefined;
    return taken === undefined ? undefined : `'${s.name}' is in a polar chart, which ${taken}.`;
}

const axisRefusal = (axis: ChartAxis): string | undefined => (axis.values !== 'labels' ? `A polar chart has a spoke for each name of a labels axis, and this chart's positions are ${axis.values}.`
    : axis.groups.length > 0 || axis.grouped ? 'The names of a polar chart stand in no groups.'
    : axis.down ? 'The names of a polar chart go around, and run neither across nor down.'
    : axis.opens.length > 0 ? 'The names of a polar chart do not open.'
    : axis.navigator ? 'A Navigator narrows an axis, and a polar chart is read all around.'
    : axis.crosshair ? 'A Crosshair is read against an axis up and one across, and a polar chart has neither.' : undefined);

function besideRefusal({ referenceLines, eventMarks, axisBreaks, round, heatMap }: BesideGauge): string | undefined {
    if (round !== undefined || heatMap !== undefined) {
        return `A polar chart is one way to draw its series and ${round === undefined ? 'a heat map' : `a ${round}`} is another: ask for one of them.`;
    }
    const line = referenceLines.find(l => l.axis === 'positions');
    if (line !== undefined) {
        return `'${line.name}' stands at a position, and a polar chart draws a Reference Line of values alone, as a ring.`;
    }
    const [mark] = eventMarks;
    return mark !== undefined ? `'${mark.name}' happened somewhere along an axis, and a polar chart has no place to mark it.`
        : axisBreaks.length > 0 ? 'An axis break leaves out a stretch of an axis, and a value of a polar chart is as far out as it is large.' : undefined;
}

function drawingRefusal({ name, kind }: ChartSeries, { fill, from, to }: PolarDrawing): string | undefined {
    if ([from, to].some(end => end !== undefined && !Number.isFinite(end))) {
        return 'An end of a polar chart\'s scale is no number.';
    }
    if (kind === 'amount') {
        return from !== undefined ? `'${name}' is an Amount, whose bar is as long as its value and starts at zero: only a chart of Levels says where its scale begins.`
            : fill === true ? `'${name}' is an Amount, and its bars are filled as they are: fill is for the shapes of Levels.`
            : to !== undefined && to <= 0 ? `'${name}' is an Amount, whose scale holds zero: to is above it.` : undefined;
    }
    const begins = from === undefined ? 0 : from;
    return to === undefined || begins < to ? undefined
        : from === undefined ? 'A polar chart\'s scale begins at zero, and to is above it: for values below zero say from as well.' : 'A polar chart\'s scale ends where it begins, or before it: from is below to.';
}

/** What a polar chart draws of a series at a name. */
export interface PolarReading {
    /** The name, as its place on the axis. */
    readonly position: number;
    /** The place of its point among the series', or `null` where the series has none there. */
    readonly point: number | null;
    /** Its value, or `null` where it is missing. */
    readonly value: ChartValue | null;
    /** Where on the scale its bar begins, or the values under it in its Stack end; a Level's own value. `null` where it is missing. */
    readonly base: number | null;
    /** Where on the scale it stands. */
    readonly end: number | null;
}

/** What each series shown is at the names, by its identity. */
export type PolarReadings = ReadonlyMap<string, readonly PolarReading[]>;

/** What each of `visible`, the series shown, is at each name of the axis, in the axis' order. */
export function polarReadings(axis: ChartAxis, visible: readonly ChartSeries[], all: readonly ChartSeries[]): PolarReadings {
    const bars = barsOf(visible, stacksOf(visible, all));
    return new Map(visible.map(s => {
        const points = new Map(s.points.map((p, i) => [p.x, i] as const));
        const own = new Map(bars.get(s.id)?.map(b => [b.x, b] as const));
        return [s.id, Object.freeze(axis.labels.map((_, position): PolarReading => {
            const point = points.get(position);
            const value = point === undefined ? null : elementAt(s.points, point).y;
            const bar = own.get(position);
            const [base, end] = value === null ? [null, null] : bar === undefined ? [toNumber(value), toNumber(value)] : [bar.base, bar.end];
            return Object.freeze({ position, point: point === undefined ? null : point, value, base, end });
        }))] as const;
    }));
}

/** What `s` is at the names. */
export const readingsOf = (readings: PolarReadings, s: ChartSeries): readonly PolarReading[] => defined(readings.get(s.id), `what '${s.id}' is at the names`);

/** The one scale every spoke has (ADR-0960): it holds zero, unless the end asked for says otherwise, and is read in about `steps` steps. Its numbers are written as `all` the series are, hidden ones included. */
export const polarScale = (axis: ChartAxis, all: readonly ChartSeries[], readings: PolarReadings, { from, to }: PolarDrawing, lines: readonly ReferenceLine[], steps: number): BareScale => bareScale({
    values: axis.labels.flatMap((_, position) => [...readings.values()].flatMap(own => {
        const { end } = elementAt(own, position);
        return end === null ? [] : [{ at: end, name: labelName(axis, position) }];
    })),
    asked: { ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }) }, last: 0, code: sharedCode(all, '', 'left'), lines,
}, steps);

const textAt = (ticks: BareScale['ticks'], end: 'first' | 'last'): string => elementAt(ticks, end === 'first' ? 0 : ticks.length - 1).text;

/** What the Notes say of a polar chart: what its middle is where that is not zero, and the names a series has no value at. */
export function polarNotes(axis: ChartAxis, visible: readonly ChartSeries[], as: PolarShape, readings: PolarReadings, { from, ticks }: BareScale): readonly string[] {
    const count = axis.labels.length;
    return [
        ...(from === 0 ? [] : [as === 'shapes' ? `The middle is ${textAt(ticks, 'first')} and not zero.` : `The bars stand on the ring at zero, and the innermost ring is ${textAt(ticks, 'first')}.`]),
        ...(as === 'bars' || count > 2 ? [] : [count === 1 ? 'One name makes no shape: each value is a point on its spoke.' : 'Two names make no shape: a line joins the two values of each series.']),
        ...visible.flatMap(s => {
            const missing = readingsOf(readings, s).filter(r => r.value === null).map(r => labelName(axis, r.position));
            return missing.length === 0 ? [] : [`${s.name} has no value at ${listed(missing)}: ${as === 'bars' ? 'no bar stands there' : 'its line is open there'}.`];
        }),
    ];
}

/** The most names whose values are all said, where more are said by the highest and the lowest. */
const mostSaid = 8;

/** A polar chart as the summary says it: its form, its names and its scale, and what each of `visible`, the series shown, is at them. */
export function polarSaid(axis: ChartAxis, visible: readonly ChartSeries[], all: readonly ChartSeries[], { as, scale: [from, to], lines }: PlacedPolar): readonly string[] {
    const readings = polarReadings(axis, visible, all);
    const count = axis.labels.length;
    const names = `${count === 1 ? '1 name' : `${String(count)} names`}${count === 0 ? '' : `, clockwise from ${labelName(axis, 0)}`}`;
    return [
        as === 'bars' ? `Bars around a middle at ${names}, on a scale from ${from} to ${to}.` : `A radar chart of ${names}, on a scale from ${from} at the middle to ${to}.`,
        ...lines.map(l => `${l.says}.`),
        ...(count === 0 ? [] : visible.map(s => `${s.name}: ${valuesSaid(axis, s, readingsOf(readings, s))}.`)),
    ];
}

function valuesSaid(axis: ChartAxis, s: ChartSeries, readings: readonly PolarReading[]): string {
    const written = ({ position, value }: PolarReading): string => `${labelName(axis, position)} ${value === null ? 'no value' : writeValue(s, value)}`.trim();
    if (readings.length <= mostSaid) {
        return readings.map(written).join('; ');
    }
    const known = readings.flatMap(r => (r.value === null ? [] : [{ r, at: toNumber(r.value) }]));
    return known.length === 0 ? 'no value to read'
        : `highest ${written(firstBy(known, k => k.at, (a, b) => a > b).r)}; lowest ${written(firstBy(known, k => k.at, (a, b) => a < b).r)}${known.length === readings.length ? '' : `; no value at ${String(readings.length - known.length)}`}`;
}
