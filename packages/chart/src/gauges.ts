// A series read on dials (ADR-0959): what such a chart refuses, what each name's arc is as long as, the one scale they all are read on, and what is said of
// them. The port of the C# engine's `Gauges`, held to it by the shared cases under tests/cases/chart/.
import { listed } from './distributions';
import type { AxisBreak, ChartAxis, ChartSeries, ChartValue, EventMark, GaugeDrawing, HeatMap, ReferenceLine, RoundShape } from './model';
import { elementAt } from './must';
import { firstBy, greatest, least, roundToDigits } from './numbers';
import { endsOf, referenceNotes, sayReference, writeReference } from './reference-lines';
import { againstTarget, writeReached } from './targets';
import { digitsOfStep, digitsOfTick, writeTick } from './tick-writing';
import { nice } from './ticks';
import { labelName, toNumber, writeValue } from './values';

/** What a chart has beside its series that dials refuse. */
export interface BesideGauge {
    readonly referenceLines: readonly Pick<ReferenceLine, 'name' | 'axis'>[];
    readonly eventMarks: readonly Pick<EventMark, 'name'>[];
    readonly axisBreaks: readonly AxisBreak[];
    readonly round: RoundShape | undefined;
    readonly heatMap: HeatMap | undefined;
}

/** How dials are drawn, the form said. */
export type GaugeAsked = GaugeDrawing & Required<Pick<GaugeDrawing, 'as'>>;

/** Why a chart cannot be read on dials as asked, or `undefined`. */
export function gaugeRefusal(drawing: GaugeDrawing | undefined, axis: ChartAxis, series: readonly ChartSeries[], beside: BesideGauge): string | undefined {
    const [first, second] = series;
    if (drawing === undefined || first === undefined) {
        return undefined;
    }
    if (second !== undefined) {
        return `A gauge reads one series, and this chart has '${first.name}' and '${second.name}': draw each in a chart of its own, or both as bars.`;
    }
    return seriesRefusal(first) ?? axisRefusal(axis) ?? besideRefusal(beside) ?? endsRefusal(first, drawing);
}

function seriesRefusal(s: ChartSeries): string | undefined {
    if (s.kind !== 'amount' && s.kind !== 'level') {
        return `'${s.name}' is neither an Amount nor a Level, and a gauge reads one value of either at each name.`;
    }
    if (s.panel !== '' || s.axis === 'right') {
        return `'${s.name}' is read on a gauge, which has no ${s.panel === '' ? 'right axis' : 'panels'}.`;
    }
    const taken = s.stack !== undefined ? 'stands in no Stack' : s.interval !== undefined ? 'has no Interval drawn' : s.forecasts.length > 0 ? 'has no Forecast Part'
        : s.pointLabels !== undefined ? 'has its value written in it wherever it fits, and no Point Labels' : s.colourBy !== undefined || s.sizeBy !== undefined ? 'takes its colour from its series and its length from its value'
        : s.kind === 'amount' && s.fromZero === false ? 'has its arcs begin at zero'
        : s.held !== undefined || s.interpolated || s.segments.length > 0 ? 'has nothing between its names to hold or to interpolate' : undefined;
    return taken !== undefined ? `'${s.name}' is read on a gauge, which ${taken}.`
        : s.keys?.marker !== undefined ? `'${s.name}' is read on a gauge, which draws no marker for a marker key to choose.` : undefined;
}

const axisRefusal = (axis: ChartAxis): string | undefined => (axis.values !== 'labels' ? `A gauge reads a value for each name of a labels axis, and this chart's positions are ${axis.values}.`
    : axis.groups.length > 0 || axis.grouped ? 'The names of a gauge stand in no groups.'
    : axis.down ? 'A gauge has no axis to run down.'
    : axis.opens.length > 0 ? 'The names of a gauge do not open.'
    : axis.navigator ? 'A Navigator narrows an axis, and a gauge is read all together.'
    : axis.crosshair ? 'A Crosshair is read against an axis up and one across, and a gauge has neither.' : undefined);

function besideRefusal({ referenceLines, eventMarks, axisBreaks, round, heatMap }: BesideGauge): string | undefined {
    if (round !== undefined || heatMap !== undefined) {
        return `A gauge is one way to draw a series and ${round === undefined ? 'a heat map' : `a ${round}`} is another: ask for one of them.`;
    }
    const line = referenceLines.find(l => l.axis === 'positions');
    if (line !== undefined) {
        return `'${line.name}' stands at a position, and a gauge has a scale of values alone.`;
    }
    const [mark] = eventMarks;
    return mark !== undefined ? `'${mark.name}' happened somewhere along an axis, and a gauge has no place to mark it.`
        : axisBreaks.length > 0 ? 'An axis break leaves out a stretch of an axis, and the arc of a gauge is as long as its value.' : undefined;
}

function endsRefusal({ name, kind, target }: ChartSeries, { from, to }: GaugeDrawing): string | undefined {
    if ([from, to].some(end => end !== undefined && !Number.isFinite(end))) {
        return 'An end of a gauge\'s scale is no number.';
    }
    if (kind === 'level') {
        return from === undefined || to === undefined ? `'${name}' is a Level, whose scale need not hold zero: say where the gauge's begins and ends, in from and to.`
            : from < to ? undefined : 'A gauge\'s scale ends where it begins, or before it: from is below to.';
    }
    if (from !== undefined) {
        return `'${name}' is an Amount, whose arc is as long as its value and starts at zero: only a Level's gauge says where its scale begins.`;
    }
    return to === undefined ? undefined
        : target !== undefined && to < 1 ? `'${name}' is read as its share of ${target.name}, and its scale holds 100%: to is 1 or more, as 1.2 is 120%.`
        : to > 0 ? undefined : `'${name}' is an Amount, whose scale begins at zero: to is above it.`;
}

/** How a chart's dials are drawn, its default said; `undefined` for a chart that has none. */
export function gaugeDrawing(series: readonly ChartSeries[], drawing: GaugeDrawing | undefined): GaugeAsked | undefined {
    if (drawing === undefined || series.length === 0) {
        return undefined;
    }
    const { as = 'dials', ...ends } = drawing;
    return Object.freeze({ as, ...ends });
}

/** What a gauge reads at a name (ADR-0959). */
export interface GaugeReading {
    /** The name, as its place on the axis. */
    readonly position: number;
    /** The place of its point among the series', or `null` where the series has none there. */
    readonly point: number | null;
    /** Its value, or `null` where it is missing. */
    readonly value: ChartValue | null;
    /** What it is read against, or `null` where it has no target. */
    readonly target: ChartValue | null;
    /** What it is of its target; `null` where the series has none, and where there is no share. */
    readonly share: number | null;
    /** Where it stands on the scale: its share where the series has a target, or its value; `null` where it stands nowhere. */
    readonly at: number | null;
}

/** What a series is at each name of its axis, in the axis' order. */
export function gaugeReadings(axis: ChartAxis, s: ChartSeries): readonly GaugeReading[] {
    const points = new Map(s.points.map((p, i) => [p.x, i] as const));
    const targets = new Map(s.target?.values.map(t => [t.x, t.value] as const));
    return Object.freeze(axis.labels.map((_, position) => {
        const found = points.get(position);
        const point = found === undefined ? null : found;
        const value = point === null ? null : elementAt(s.points, point).y;
        const against = targets.get(position);
        const target = against === undefined ? null : against;
        const share = value === null || target === null || !(toNumber(target) > 0) || toNumber(value) < 0 ? null : toNumber(value) / toNumber(target);
        return Object.freeze({ position, point, value, target, share, at: s.target !== undefined ? share : value === null ? null : toNumber(value) });
    }));
}

/** A place on a gauge's scale that says its value. */
export interface GaugeTick {
    readonly value: number;
    readonly text: string;
}

/** A Reference Line as a gauge draws it: at one value, or from one to another as far as the scale goes. */
export interface GaugeLine {
    readonly line: ReferenceLine;
    readonly says: string;
    readonly from: number;
    readonly to: number;
}

/** The one scale a gauge's dials are read on (ADR-0959). */
export interface GaugeScale {
    readonly from: number;
    readonly to: number;
    /** Its two ends and the round numbers between them, in order. */
    readonly ticks: readonly GaugeTick[];
    /** The Reference Lines on it. */
    readonly lines: readonly GaugeLine[];
    /** What the Notes say of it. */
    readonly notes: readonly string[];
}

/** The scale `readings` are read on: the ends asked for, and a round number past either where something lies beyond it. */
export function gaugeScale(axis: ChartAxis, s: ChartSeries, drawing: GaugeDrawing, readings: readonly GaugeReading[], lines: readonly ReferenceLine[]): GaugeScale {
    const code = s.target === undefined ? s.formatCode : '0%';
    const held = [
        ...readings.flatMap(({ at, position }) => (at === null ? [] : [{ at, name: labelName(axis, position) }])),
        ...lines.filter(l => l.reach !== false).flatMap(line => { const { from, to } = endsOf(line); return [from, to].flatMap(at => (at === undefined ? [] : [{ at, name: line.name }])); }),
    ];
    const [first, last] = [drawing.from === undefined ? 0 : drawing.from, drawing.to !== undefined ? drawing.to : s.target === undefined ? 0 : 1];
    const [lowest, highest] = [least([first, ...held.map(h => h.at)]), greatest([last, ...held.map(h => h.at)])];
    const round = lowest === highest ? { min: 0, max: 1 } : nice(lowest, highest);
    const [from, to] = [lowest < first ? round.min : first, highest > last || last === first ? round.max : last];
    const { step } = nice(from, to);
    const digits = digitsOfStep(step, from, to);
    const between: number[] = [];
    for (let i = Math.ceil(from / step + 0.499); i * step < to - step * 0.499; i++) {
        // Never "-0".
        between.push(roundToDigits(i * step, 12) + 0);
    }
    // An end that was asked for need stand on no step, and is written whole all the same.
    const isStep = (value: number): boolean => Math.abs(value / step - Math.round(value / step)) < 1e-9;
    const written = (value: number): GaugeTick => Object.freeze({ value, text: writeTick(value, isStep(value) ? digits : { ...digits, places: Math.max(digits.places, digitsOfTick(value).places) }, code) });
    const inner = between.map(value => Object.freeze({ value, text: writeTick(value, digits, code) }));
    const ends = [written(from), written(to)] as const;
    const placed = lines.map((line): GaugeLine => {
        const { from: a, to: b } = endsOf(line);
        const says = sayReference(line, v => writeReference(line, v, to - from, code));
        return Object.freeze({ line, says, from: a === undefined ? from : a, to: b === undefined ? to : b });
    });
    const isSeen = ({ from: a, to: b }: GaugeLine): boolean => b >= from && a <= to;
    const beyond = (end: GaugeTick, asked: number | undefined, past: (at: number) => boolean, way: string): readonly string[] => {
        const names = [...new Set(held.filter(h => past(h.at)).map(h => h.name))];
        return asked === undefined || names.length === 0 ? [] : [`The scale ${way} ${end.text}, past the ${written(asked).text} asked for, to hold ${listed(names)}.`];
    };
    return Object.freeze({
        from, to, ticks: Object.freeze([ends[0], ...inner, ends[1]]),
        lines: Object.freeze(placed.filter(isSeen).map(l => Object.freeze({ ...l, from: Math.max(l.from, from), to: Math.min(l.to, to) }))),
        notes: Object.freeze([
            ...beyond(ends[0], drawing.from, at => at < first, 'begins at'), ...beyond(ends[1], drawing.to, at => at > last, 'goes on to'),
            ...placed.filter(isSeen).map(l => `${l.says}.`),
            ...referenceNotes(placed.filter(l => !isSeen(l)).map(l => l.says), [], lines),
        ]),
    });
}

/** What the Notes say of what a gauge reads: what its arcs are of, and the names that have none, with why. */
export function gaugeNotes(axis: ChartAxis, s: ChartSeries, { as }: GaugeAsked, readings: readonly GaugeReading[]): readonly string[] {
    const names = (which: (r: GaugeReading) => boolean): string => listed(readings.filter(which).map(r => labelName(axis, r.position)));
    const missing = names(r => r.value === null);
    const { target } = s;
    const has = (r: GaugeReading): boolean => target !== undefined && r.value !== null;
    const without = names(r => has(r) && r.target === null);
    const noWhole = names(r => has(r) && r.target !== null && !(toNumber(r.target) > 0));
    const below = names(r => has(r) && r.target !== null && toNumber(r.target) > 0 && r.share === null);
    const what = target === undefined ? '' : target.name;
    return [
        ...(target === undefined || readings.every(r => r.share === null) ? [] : [`${s.name}: ${as === 'dials' ? 'an arc' : 'a ring'} is as long as its share of ${what}, and the line across it is 100%.`]),
        ...(missing === '' ? [] : [`${s.name} has no value at ${missing}: nothing is drawn there.`]),
        ...(without === '' ? [] : [`${s.name} has no ${what} at ${without}: no share is known, and nothing is drawn there.`]),
        ...(noWhole === '' ? [] : [`${what} is zero or below at ${noWhole}: nothing is a share of it, and nothing is drawn there.`]),
        ...(below === '' ? [] : [`${s.name} is below zero at ${below}, which is no share of ${what}: nothing is drawn there.`]),
    ];
}

/** The most names whose values are all said, where more are said by the highest and the lowest. */
const mostSaid = 8;

/** A gauge as the summary says it: its form and its scale, and what stands on each of its dials. */
export function gaugeSaid(axis: ChartAxis, s: ChartSeries, drawing: GaugeAsked, lines: readonly ReferenceLine[]): readonly string[] {
    const readings = gaugeReadings(axis, s);
    const { ticks, lines: drawn } = gaugeScale(axis, s, drawing, readings, lines);
    const count = readings.length;
    const [from, to] = [elementAt(ticks, 0).text, elementAt(ticks, ticks.length - 1).text];
    const form = drawing.as === 'rings' ? `A dial of ${count === 1 ? '1 ring' : `${String(count)} rings`}` : count === 1 ? 'A dial' : `${String(count)} dials`;
    const written = ({ position, value }: GaugeReading): string => {
        const name = labelName(axis, position);
        const against = againstTarget(s, position, value);
        return `${name.trim() === '' || (count === 1 && name === s.name) ? '' : `${name} `}${value === null ? 'no value' : writeValue(s, value)}${against === null ? '' : `, ${against}`}`;
    };
    const known = readings.flatMap(r => (r.at === null ? [] : [{ r, at: r.at }]));
    const said = count <= mostSaid ? readings.map(written).join('; ')
        : known.length === 0 ? 'no value to read'
        : `highest ${written(firstBy(known, k => k.at, (a, b) => a > b).r)}; lowest ${written(firstBy(known, k => k.at, (a, b) => a < b).r)}${known.length === count ? '' : `; nothing to read at ${String(count - known.length)}`}`;
    return [
        `${form}, on a scale from ${from} to ${to}${s.target === undefined ? '' : ` of ${s.target.name}`}.`,
        ...drawn.map(l => `${l.says}.`),
        ...(count === 0 ? [] : [`${s.name}: ${said}.`]),
    ];
}

/** What stands in the middle of a dial: one text large, and small under it the parts of another. */
export interface GaugeWords {
    readonly large: string;
    readonly small: readonly string[];
    /** What is said by itself where that has no room: that there is no value, or no share, so that a value never stands where shares do; `null` for `large`. */
    readonly lack: 'no value' | 'no share' | null;
}

/** What stands large in a dial and small under it: a share and what it is of, or a value, and what it lacks. */
export function gaugeWords(s: ChartSeries, { value, target, share }: GaugeReading): GaugeWords {
    if (value === null) {
        return { large: 'no value', small: [], lack: 'no value' };
    }
    const own = writeValue(s, value);
    if (s.target === undefined) {
        return { large: own, small: [], lack: null };
    }
    const of = target === null ? `no ${s.target.name}` : `of ${writeValue(s, target)}`;
    return share === null ? { large: own, small: [of], lack: 'no share' } : { large: writeReached(share), small: [own, of], lack: null };
}
