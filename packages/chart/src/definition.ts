// What a chart is of, in the data's own terms (ADR-0251). A definition that cannot be drawn honestly is
// refused when it is made, with the sentence that says why (spine rule 1).
import { amountRefusal, checkStacks, standsBeside } from './bars';
import { breaksRefusal } from './axis-breaks';
import { backToBack, backToBackRefusal } from './back-to-back';
import { binRefusal } from './bins';
import { clockOf, dateOf, dayOfWeek, finerClock, momentOf } from './day-numbers';
import { distributionRefusal, isWhole } from './distributions';
import { edgeRefusal } from './edges';
import { eventRefusal } from './event-marks';
import { forecastRefusal } from './forecast';
import { heldRefusal } from './held';
import { roundTrip } from './invariant-text';
import type {
    AppearanceKeys, AxisBreak, AxisClock, AxisScale, ChartAxis, ChartAxisOptions, ChartFlow, ChartNode, ChartPart, ChartPoint, ChartProfile, ChartSeries, ChartSeriesOptions, ChartSpan, ChartUpdate, ChartValue, Distribution, EventMark, FlowDrawing, GaugeDrawing, HeatMap, MapDrawing, NodeDrawing, PartDrawing, PointLabels, PolarDrawing, PriceBoxes, ProfileDrawing, ReferenceLine, RoundShape, SeriesInterval, SeriesTarget, StageDrawing, TaskDrawing,
} from './model';
import { elementAt, unreachable } from './must';
import { boxesRefusal } from './price-boxes';
import { pointLabelsRefusal, stackLabelsRefusal } from './point-labels';
import { pointScaleRefusal } from './point-scales';
import { isPeriodChoice, periodsAreWritten } from './periods';
import { disagreement, hasOpen, wholeBar } from './price-ranges';
import { meanOfSeries, medianOfSeries, referenceRefusal } from './reference-lines';
import { gaugeDrawing, gaugeRefusal, type GaugeAsked } from './gauges';
import { heldMap, mapRefusal, type HeldMap } from './maps';
import { polarRefusal } from './polars';
import { heatRefusal } from './heat-map';
import { flowDrawing, flowRefusal } from './flows';
import { nodeDrawing, nodeRefusal, valueOf } from './nodes';
import { partDrawing, partRefusal, writePath } from './parts';
import { profileDrawing, profileRefusal } from './profiles';
import { roundRefusal } from './round';
import { doneOf, heldPositions, heldTasks, taskRefusal, type HeldTasks } from './tasks';
import { stageDrawing, stageRefusal } from './stages';
import { partsWritten, writesDate } from './ticks';
import { spanRefusal } from './spans';
import { targetRefusal } from './targets';
import { stackedLevelRefusal } from './stacked-areas';
import { ownUpdate, updatedSeries } from './updates';
import { ChartRefusedError, isDatePosition, readCode, toNumber, writeCodePosition, writeObject, writePosition, writeValue } from './values';
import { changeRefusal } from './walks';

const kinds = new Set(['level', 'rateOverInterval', 'amountPerPeriod', 'observation', 'priceRange', 'amount', 'change', 'distribution', 'span', 'profile', 'part', 'flow', 'stage', 'node', 'task']);

/** The horizontal axis with its defaults applied. */
export function chartAxis(options: ChartAxisOptions): ChartAxis {
    const { values, title = '', labels = [], groups = [], grouped = false, named = [], daysPerYear = 365.25, packed = false, down = false, opens = [], periods = [], navigator = false, crosshair = false } = options;
    const effectiveScale = options.scale === undefined ? (values === 'labels' ? 'categories' : 'proportional') : options.scale;
    return Object.freeze({
        values, title,
        ...(options.scale === undefined ? {} : { scale: options.scale }),
        labels: Object.freeze([...labels]),
        groups: Object.freeze(groups.map(names => Object.freeze([...names]))),
        grouped,
        named: Object.freeze(named.map(n => Object.freeze([n[0], n[1]] as const))),
        daysPerYear, packed, down,
        opens: Object.freeze([...opens]),
        periods: Object.freeze([...periods]),
        navigator,
        crosshair,
        ...(options.binWidth === undefined ? {} : { binWidth: options.binWidth }),
        ...(options.format === undefined ? {} : { format: options.format }),
        ...(options.formatCode === undefined ? {} : { formatCode: options.formatCode }),
        effectiveScale,
        clock: 'day', saysInFull: false,
    });
}

/** The Clock of the series' positions (ADR-0816), or `undefined` where they have none, as a chart checked before its rows are read. */
export function clockOfSeries(series: readonly Pick<ChartSeries, 'points' | 'sampler' | 'tasks'>[]): AxisClock | undefined {
    let clock: AxisClock | undefined;
    const take = (x: number): void => {
        if (isDatePosition(x)) {
            const own = Number.isInteger(x) ? 'day' : clockOf(x);
            clock = clock === undefined ? own : finerClock(clock, own);
        }
    };
    for (const { points, sampler, tasks } of series) {
        heldPositions(tasks === undefined ? { points } : { points, tasks }).forEach(take);
        if (sampler !== undefined) {
            take(sampler.from);
            take(sampler.to);
        }
    }
    return clock;
}

// A Dates axis with the Clock of the chart's positions, and whether its code tells them apart (ADR-0816).
function timed(axis: ChartAxis, series: readonly ChartSeries[]): ChartAxis {
    if (axis.values !== 'dates') {
        return axis;
    }
    const { formatCode } = axis;
    // oxlint-disable-next-line ex-grid/no-stand-in-default -- ADR-0816: a chart with no position is one of days, which has nothing to say yet
    const clock = clockOfSeries(series) ?? 'day';
    const saysInFull = formatCode !== undefined && !tellsApart(formatCode, new Set(series.flatMap(s => heldPositions(s).filter(isDatePosition))));
    return Object.freeze({ ...axis, clock, saysInFull });
}

// Whether a code writes no two of the positions alike, found from which parts of a moment it writes, so that a long series is not written out.
function tellsApart(code: string, positions: ReadonlySet<number>): boolean {
    const reading = readCode(code);
    if (typeof reading === 'string') {
        return true;
    }
    const parts = partsWritten(x => writeCodePosition(reading, 'dates', x));
    const written = new Set<number>();
    for (const x of positions) {
        const { day, ms } = momentOf(x);
        const date = dateOf(day);
        let key = parts.has('year') ? date.year : 0;
        key = key * 12 + (parts.has('month') ? date.month - 1 : 0);
        key = key * 31 + (parts.has('day') ? date.day - 1 : parts.has('weekday') ? dayOfWeek(day) : 0);
        key = key * 24 + (parts.has('hour') ? Math.floor(ms / 3_600_000) : 0);
        key = key * 60 + (parts.has('minute') ? Math.floor(ms / 60_000) % 60 : 0);
        key = key * 60 + (parts.has('second') ? Math.floor(ms / 1000) % 60 : 0);
        written.add(key * 1000 + (parts.has('millisecond') ? ms % 1000 : 0));
    }
    return written.size === positions.size;
}

// A value as the C# engine's `ChartValue.Of` takes it: finite, or a whole number held exactly. What it is
// is named only when it is refused, so a long series is not written out point by point to check it.
export function checkedValue(value: unknown, what: () => string): ChartValue | null {
    if (value === null || typeof value === 'bigint') {
        return value;
    }
    if (typeof value !== 'number') {
        throw new TypeError(`${what()} is ${typeof value}; a chart value is a number or a bigint, and a missing value is null.`);
    }
    if (!Number.isFinite(value)) {
        throw new RangeError(`${what()} is ${String(value)}. A chart value is finite; a missing value is a gap, handed in as null.`);
    }
    return value;
}

function checkedBoxes({ size, as }: PriceBoxes, where: string): PriceBoxes {
    const checked = checkedValue(size, () => `${where}'s box`);
    if (checked === null || !(['bricks', 'columns'] as readonly unknown[]).includes(as)) {
        throw new TypeError(`${where} is drawn in boxes of a size, as 'bricks' or as 'columns', and says ${writeObject({ size, as })}.`);
    }
    return Object.freeze({ size: checked, as });
}

/** One series with its defaults applied, its values checked. */
export function chartSeries(options: ChartSeriesOptions): ChartSeries {
    const {
        step = 'preceding', axis = 'left', panel = '', share = false, mirrored = false, interpolated = false, segments = [], forecasts = [], details = [], edges = [], thinned = [],
    } = options;
    const where = `'${options.name}'`;
    const bars = options.bars === undefined ? [] : options.bars.map(b => Object.freeze({
        x: b.x,
        open: checkedValue(b.open, () => `${where}'s open`),
        high: checkedValue(b.high, () => `${where}'s high`),
        low: checkedValue(b.low, () => `${where}'s low`),
        close: checkedValue(b.close, () => `${where}'s close`),
        volume: b.volume === undefined ? null : checkedValue(b.volume, () => `${where}'s volume`),
    }));
    const open = hasOpen(bars);
    const given = options.points === undefined ? [] : options.points;
    // A Price Range's points are its bars' closes, as C#'s Bars sets them. A series handed back as options, as
    // C#'s `with` copies one, carries `bars: []` beside its own points, which stand.
    const distribution = options.distribution === undefined ? undefined : checkedDistribution(options.distribution, where);
    const spans = options.spans === undefined ? undefined : checkedSpans(options.spans, where);
    const profiles = options.profiles === undefined ? undefined : checkedProfiles(options.profiles, where);
    const parts = options.parts === undefined ? undefined : checkedParts(options.parts, where);
    const flows = options.flows === undefined ? undefined : checkedFlows(options.flows, where);
    const nodes = options.nodes === undefined ? undefined : checkedNodes(options.nodes, where);
    const tasks = options.tasks === undefined ? undefined : Object.freeze(options.tasks.map(t => Object.freeze({ ...t })));
    // A Distribution's are its boxes' medians (ADR-0907), a Span series' where each ends (ADR-0908), a Profile series' one a row, at no height (ADR-0949), and a
    // Part's, a Flow's and a Node's one each, with its value (ADR-0950, ADR-0951, ADR-0954). So is a task's, with the share of it that is done (ADR-0962).
    const points: readonly ChartPoint[] = tasks !== undefined ? tasks.map((t, x) => Object.freeze({ x, y: doneOf(t), name: t.name, ...(t.row === undefined ? {} : { row: t.row }) }))
        : nodes !== undefined ? nodes.map((n, x) => Object.freeze({ x, y: valueOf(n), name: n.name, ...(n.row === undefined ? {} : { row: n.row }) }))
        : flows !== undefined ? flows.map(({ from, to, value, row }, x) => Object.freeze({ x, y: value, name: `${from} → ${to}`, ...(row === undefined ? {} : { row }) }))
        : parts !== undefined ? parts.map(({ path, value, row }, x) => Object.freeze({ x, y: value, name: writePath([options.name, ...path]), ...(row === undefined ? {} : { row }) }))
        : profiles !== undefined ? profiles.map(({ name, row }, x) => Object.freeze({ x, y: null, ...(name === undefined ? {} : { name }), ...(row === undefined ? {} : { row }) }))
        : distribution !== undefined ? distribution.boxes.map(b => Object.freeze({ x: b.x, y: isWhole(b) ? b.median : null }))
        : spans !== undefined ? spans.map(b => Object.freeze({ x: b.x, y: options.ends === undefined && b.from === null ? null : b.to }))
        : options.bars === undefined || options.bars.length === 0
            ? given.map(p => Object.freeze({ ...p, y: checkedValue(p.y, () => `${where}'s value at ${roundTrip(p.x)}`) }))
            : bars.map(b => Object.freeze({ x: b.x, y: wholeBar(b, open) ? b.close : null }));
    const keys = options.keys;
    const effectiveKeys: AppearanceKeys = Object.freeze(keys === undefined ? { colour: options.id } : { ...keys });
    const kind = options.kind;
    const reachesZero = kind === 'amountPerPeriod' || kind === 'amount'
        || (kind === 'observation' || kind === 'priceRange' || kind === 'distribution' || kind === 'span' || kind === 'profile' || kind === 'part' || kind === 'flow' || kind === 'node' || kind === 'task' ? options.fromZero === true : options.fromZero !== false);
    const scaled = (values: readonly (ChartValue | null)[], title: string): readonly (ChartValue | null)[] =>
        Object.freeze(values.map(v => checkedValue(v, () => `${where}'s ${title}`)));
    // The Consumer's function answers at the boundary as a point does: a value it cannot be is refused where
    // it is asked, never drawn as NaN (CONVENTIONS.md, "Check at the boundary").
    const sampler = options.sampler;
    const checkedSampler = sampler === undefined ? undefined : Object.freeze({
        from: sampler.from,
        to: sampler.to,
        valueAt: (x: number) => checkedValue(sampler.valueAt(x), () => `${where}'s value at ${roundTrip(x)}`),
    });
    return Object.freeze({
        id: options.id,
        name: options.name,
        kind,
        step,
        axis,
        panel,
        ...(options.held === undefined ? {} : { held: options.held }),
        ...(options.stack === undefined ? {} : { stack: options.stack }),
        ...(keys === undefined ? {} : { keys: effectiveKeys }),
        ...(options.fromZero === undefined ? {} : { fromZero: options.fromZero }),
        share,
        mirrored,
        backToBack: mirrored,
        interpolated,
        // What the definition checked is copied and frozen, so a Consumer's later change to what it handed
        // in cannot reach past the checks (CONVENTIONS.md, "Immutable base plus a thin diff").
        segments: Object.freeze(segments.map(g => Object.freeze({ ...g }))),
        forecasts: Object.freeze(forecasts.map(f => Object.freeze({ from: f.from, to: f.to === undefined ? Infinity : f.to, meaning: f.meaning }))),
        ...(options.pointLabels === undefined ? {} : { pointLabels: labelled(options.pointLabels) }),
        points: Object.freeze(points),
        ...(options.colourBy === undefined ? {} : { colourBy: Object.freeze({ ...options.colourBy, values: scaled(options.colourBy.values, options.colourBy.title) }) }),
        ...(options.sizeBy === undefined ? {} : { sizeBy: Object.freeze({ ...options.sizeBy, values: scaled(options.sizeBy.values, options.sizeBy.title) }) }),
        details: Object.freeze(details.map(d => Object.freeze({ ...d, values: Object.freeze([...d.values]) }))),
        edges: Object.freeze(edges.map(e => Object.freeze({ ...e }))),
        bars: Object.freeze(bars),
        ...(options.mergeTo === undefined ? {} : { mergeTo: options.mergeTo }),
        ...(options.inBoxes === undefined ? {} : { inBoxes: checkedBoxes(options.inBoxes, where) }),
        ...(distribution === undefined ? {} : { distribution }),
        ...(spans === undefined ? {} : { spans }),
        ...(options.ends === undefined ? {} : { ends: Object.freeze({ ...options.ends }) }),
        ...(profiles === undefined ? {} : { profiles }),
        ...(parts === undefined ? {} : { parts }),
        ...(flows === undefined ? {} : { flows }),
        ...(nodes === undefined ? {} : { nodes }),
        ...(tasks === undefined ? {} : { tasks }),
        ...(options.target === undefined ? {} : { target: checkedTarget(options.target, where) }),
        ...(options.interval === undefined ? {} : { interval: checkedInterval(options.interval, where) }),
        ...(options.xInterval === undefined ? {} : { xInterval: checkedInterval(options.xInterval, where) }),
        thinned: Object.freeze(thinned.map(t => Object.freeze({ ...t }))),
        ...(checkedSampler === undefined ? {} : { sampler: checkedSampler }),
        ...(options.format === undefined ? {} : { format: options.format }),
        ...(options.formatCode === undefined ? {} : { formatCode: options.formatCode }),
        effectiveKeys,
        reachesZero,
    });
}

function labelled(labels: PointLabels): Required<PointLabels> {
    const { at, text = ['value'] } = labels;
    return Object.freeze({ at: Object.freeze([...at]), text: Object.freeze([...text]) });
}

// A Reference Line with its defaults applied, its values checked (ADR-0814).
function referenceLine(line: ReferenceLine): ReferenceLine {
    const { axis = 'left', reach = true } = line;
    const end = (value: ChartValue | undefined): ChartValue | undefined => {
        const checked = value === undefined ? undefined : checkedValue(value, () => `'${line.name}'`);
        if (checked === null) {
            throw new TypeError(`'${line.name}' stands at null; a line stands at a value, and a band's end that is not there is left out.`);
        }
        return checked;
    };
    const [at, from, to] = [end(line.at), end(line.from), end(line.to)];
    const panel = line.panel === undefined && axis !== 'positions' ? '' : line.panel;
    return Object.freeze({
        name: line.name, axis, reach,
        ...(at === undefined ? {} : { at }), ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }),
        ...(panel === undefined ? {} : { panel }),
        ...(line.tone === undefined ? {} : { tone: line.tone }), ...(line.method === undefined ? {} : { method: line.method }),
    });
}

/** A Reference Line with its defaults applied, refused where a chart of `series` cannot draw it (ADR-0814). */
export function checkedReferenceLine(line: ReferenceLine, series: readonly ChartSeries[]): ReferenceLine {
    const whole = referenceLine(line);
    const refusal = referenceRefusal(whole, series);
    if (refusal !== undefined) {
        throw new ChartRefusedError(refusal);
    }
    return whole;
}

/** An Event Mark frozen, refused where a chart of `series` on `axis` cannot draw it (ADR-0815). */
export function checkedEventMark(mark: EventMark, axis: ChartAxis, series: readonly ChartSeries[]): EventMark {
    const refusal = eventRefusal(mark, axis, series);
    if (refusal !== undefined) {
        throw new ChartRefusedError(refusal);
    }
    return Object.freeze({
        at: mark.at, name: mark.name,
        // A text of nothing says nothing.
        ...(mark.text === undefined || mark.text.trim() === '' ? {} : { text: mark.text }),
        ...(mark.series === undefined ? {} : { series: mark.series }), ...(mark.tone === undefined ? {} : { tone: mark.tone }),
    });
}

/**
 * The line at the mean of every value a Level, an Amount or an Observation holds, which says in the Notes that it is (ADR-0814). It does not
 * move as the viewer narrows the chart. A series whose values stand for intervals, a candle's, a function and a thinned one are refused.
 */
export function meanLine(series: ChartSeriesOptions, name = 'Average'): ReferenceLine {
    return meanOfSeries(chartSeries(series), name);
}

/** The line at the median of every value a Level, an Amount or an Observation holds, as {@link meanLine} is at their mean. */
export function medianLine(series: ChartSeriesOptions, name = 'Median'): ReferenceLine {
    return medianOfSeries(chartSeries(series), name);
}

function checkedSpans(spans: readonly ChartSpan[], where: string): readonly ChartSpan[] {
    return Object.freeze(spans.map(({ x, from, to }) => Object.freeze({
        x, from: checkedValue(from, () => `${where}'s span at ${roundTrip(x)}`), to: checkedValue(to, () => `${where}'s span at ${roundTrip(x)}`),
    })));
}

function checkedProfiles(profiles: readonly ChartProfile[], where: string): readonly ChartProfile[] {
    return Object.freeze(profiles.map((p, i) => Object.freeze({
        ...p, values: Object.freeze(p.values.map(v => checkedValue(v, () => `${where}'s value in ${p.name === undefined ? `row ${String(i + 1)}` : p.name}`))),
    })));
}

function checkedFlows(flows: readonly ChartFlow[], where: string): readonly ChartFlow[] {
    return Object.freeze(flows.map((f, i) => Object.freeze({ ...f, value: checkedValue(f.value, () => `${where}'s value in flow ${String(i + 1)}`) })));
}

function checkedNodes(nodes: readonly ChartNode[], where: string): readonly ChartNode[] {
    return Object.freeze(nodes.map((n, i) => Object.freeze({ ...n, value: checkedValue(valueOf(n), () => `${where}'s value in node ${String(i + 1)}`) })));
}

function checkedParts(parts: readonly ChartPart[], where: string): readonly ChartPart[] {
    return Object.freeze(parts.map((p, i) => Object.freeze({ ...p, path: Object.freeze([...p.path]), value: checkedValue(p.value, () => `${where}'s value in part ${String(i + 1)}`) })));
}

function checkedTarget({ name, values }: SeriesTarget, where: string): SeriesTarget {
    return Object.freeze({ name, values: Object.freeze(values.map(({ x, value }) => Object.freeze({ x, value: checkedValue(value, () => `${where}'s ${name} at ${roundTrip(x)}`) }))) });
}

function checkedDistribution(distribution: Distribution, where: string): Distribution {
    const figure = (value: ChartValue | null, what: string): ChartValue | null => checkedValue(value, () => `${where}'s ${what}`);
    const held = (value: ChartValue, what: string, among: string): ChartValue => {
        const checked = figure(value, what);
        if (checked === null) {
            throw new TypeError(`${where} has a missing value ${among}; one that is missing is left out.`);
        }
        return checked;
    };
    return Object.freeze({
        ...distribution,
        boxes: Object.freeze(distribution.boxes.map(({ x, low, lowerQuartile, median, upperQuartile, high, mean = null, beyond = [], count = null, outline = [], values = [] }) => Object.freeze({
            x, low: figure(low, 'low'), lowerQuartile: figure(lowerQuartile, 'lower quartile'), median: figure(median, 'median'), upperQuartile: figure(upperQuartile, 'upper quartile'),
            high: figure(high, 'high'), mean: figure(mean, 'mean'), count,
            beyond: Object.freeze(beyond.map(v => held(v, 'value beyond the whiskers', 'beyond its whiskers'))),
            outline: Object.freeze(outline.map(({ value, density }) => Object.freeze({ value: held(value, 'outline', 'in an outline'), density }))),
            values: Object.freeze(values.map(v => held(v, 'value', 'among those of a box'))),
        }))),
    });
}

function checkedInterval(interval: SeriesInterval, where: string): SeriesInterval {
    return Object.freeze({
        ...interval,
        bounds: Object.freeze(interval.bounds.map(b => Object.freeze({
            x: b.x,
            lower: checkedValue(b.lower, () => `${where}'s lower bound`),
            upper: checkedValue(b.upper, () => `${where}'s upper bound`),
        }))),
    });
}

/** What a chart is of: its horizontal axis, its series, and the Consumer's Notes (ADR-0251, ADR-0257). */
export interface ChartDefinitionOptions {
    /** The horizontal axis. */
    readonly axis: ChartAxisOptions;
    /** The series, in the order the legend lists them. */
    readonly series: readonly ChartSeriesOptions[];
    /** The Consumer's Notes: plain lines shown under the chart (ADR-0257). */
    readonly notes?: readonly string[];
    /** The lines its values are read against: a limit, a target, a quarter (ADR-0814); none by default. */
    readonly referenceLines?: readonly ReferenceLine[];
    /** The stretches its vertical axes leave out (ADR-0945); none by default. */
    readonly axisBreaks?: readonly AxisBreak[];
    /** What happened along the axis, named in a strip above the plots (ADR-0815); none by default. */
    readonly eventMarks?: readonly EventMark[];
    /** What each Stack comes to, written past its end (ADR-0817); its `series` is the Stack's name. None by default. */
    readonly stackLabels?: PointLabels;
    /**
     * How high a panel stands against the others, by its name (ADR-0941): one that is not said stands at 1, and one at 0.5 half as high; the panel of
     * the series that name none is `''`. A Price Range's volumes stand 0.35 as high as its panel, or as `<its name> volume` says. On an axis whose positions run down, the panels lie side by side and are all as wide.
     */
    readonly panelHeights?: Readonly<Record<string, number>>;
    /**
     * How its vertical axes place their values (ADR-0964): `logarithmic`, or `proportional` by default. The scale the chart is handed beside it wins, so
     * a page can offer both; values such an axis cannot place keep the axes of their panel proportional, and a Note says whose.
     */
    readonly yScale?: AxisScale;
    /**
     * How the vertical axes of a panel place their values, by its name, where that is not the chart's own way (ADR-0964): `{ 'RSI 14': 'proportional' }`
     * beneath prices on a logarithmic axis. A panel declared proportional stays so where the reader switches the chart to a logarithmic scale.
     */
    readonly panelScales?: Readonly<Record<string, AxisScale>>;
    /** Whether its Stack of shares is drawn round, a circle at each name of its labels axis (ADR-0902); as bars or areas by default. */
    readonly round?: RoundShape;
    /** That its series are rows and their values cells, read by colour (ADR-0906); by height by default. */
    readonly heatMap?: HeatMap;
    /** How its Profiles are drawn, and what is said of their columns (ADR-0949); as lines by default. */
    readonly profiles?: ProfileDrawing;
    /** How its Parts are drawn, and what their values are (ADR-0950); as a treemap by default. */
    readonly parts?: PartDrawing;
    /** What the values of its Flows are (ADR-0951). */
    readonly flows?: FlowDrawing;
    /** How its Stages are drawn, and what their values are (ADR-0952); as a funnel by default. */
    readonly stages?: StageDrawing;
    /** How its Nodes are drawn, and the Edges that join them (ADR-0954); as a tree by default. */
    readonly nodes?: NodeDrawing;
    /** What its tasks wait for (ADR-0962). */
    readonly tasks?: TaskDrawing;
    /** That its one series is read on dials, an arc as long as each value or as its share of its target (ADR-0959); as bars or marks by default. */
    readonly gauge?: GaugeDrawing;
    /** That its names stand around a middle and its values are read outward (ADR-0960): Levels as the shapes of a radar chart, Amounts as bars. */
    readonly polar?: PolarDrawing;
    /** That its names stand on a map (ADR-0961): a Level as the colour of its region, an Amount as a disc whose area is its value. */
    readonly map?: MapDrawing;
    /**
     * Appearance Keys that take their looks before those of its own series, in this order (ADR-0936): those of the whole this
     * chart draws a part of, so that what is left of it looks as it did there. None by default.
     */
    readonly firstKeys?: readonly AppearanceKeys[];
    /**
     * The chart of everything there is, where this one holds a part of it, as one read through a Chart Source for a range does (ADR-0344): what its Navigator
     * draws, and how far its axis reaches (ADR-0934). None by default: this chart holds all there is.
     */
    readonly whole?: ChartDefinition;
}

/**
 * What a chart is of, in the data's own terms (ADR-0251): its horizontal axis, its series and the
 * Consumer's Notes. A definition that cannot be drawn honestly is refused when it is made, with a
 * `ChartRefusedError` whose sentence says why.
 */
export class ChartDefinition {
    readonly #axis: ChartAxis;
    readonly #series: readonly ChartSeries[];
    readonly #notes: readonly string[];
    readonly #referenceLines: readonly ReferenceLine[];
    readonly #axisBreaks: readonly AxisBreak[];
    readonly #eventMarks: readonly EventMark[];
    readonly #stackLabels: Required<PointLabels> | undefined;
    readonly #panelHeights: Readonly<Record<string, number>>;
    readonly #yScale: AxisScale | undefined;
    readonly #panelScales: Readonly<Record<string, AxisScale>>;
    readonly #round: RoundShape | undefined;
    readonly #heatMap: HeatMap | undefined;
    readonly #profiles: Required<ProfileDrawing> | undefined;
    readonly #parts: Required<PartDrawing> | undefined;
    readonly #flows: Required<FlowDrawing> | undefined;
    readonly #stages: Required<StageDrawing> | undefined;
    readonly #nodes: Required<NodeDrawing> | undefined;
    readonly #tasks: HeldTasks | undefined;
    readonly #gauge: GaugeAsked | undefined;
    readonly #polar: PolarDrawing | undefined;
    readonly #map: HeldMap | undefined;
    readonly #firstKeys: readonly AppearanceKeys[];
    readonly #whole: ChartDefinition | undefined;
    // What an update says it was made from, which keeps none of what this chart holds (ADR-0938), and how this one came of others, if it did.
    readonly #identity: object = {};
    #descent: Descent | undefined;

    /** A chart of the given series on the given axis; refused when it cannot be drawn as asked. */
    constructor(options: ChartDefinitionOptions) {
        const { notes = [], referenceLines = [], axisBreaks = [], eventMarks = [], firstKeys = [] } = options;
        const axis = chartAxis(options.axis);
        this.#series = backToBack(options.series.map(chartSeries));
        this.#axis = timed(axis, this.#series);
        this.#notes = Object.freeze([...notes]);
        validate(this.#axis, this.#series);
        const profileProblem = profileRefusal(options.profiles, this.#axis, this.#series, { referenceLines, eventMarks, axisBreaks, round: options.round, heatMap: options.heatMap });
        if (profileProblem !== undefined) {
            throw new ChartRefusedError(profileProblem);
        }
        this.#profiles = profileDrawing(this.#axis, this.#series, options.profiles);
        const partProblem = partRefusal(options.parts, this.#axis, this.#series, { referenceLines, eventMarks, axisBreaks, round: options.round, heatMap: options.heatMap, profiles: options.profiles });
        if (partProblem !== undefined) {
            throw new ChartRefusedError(partProblem);
        }
        this.#parts = partDrawing(this.#series, options.parts);
        const flowProblem = flowRefusal(options.flows, this.#axis, this.#series, { referenceLines, eventMarks, axisBreaks, round: options.round, heatMap: options.heatMap, profiles: options.profiles, parts: options.parts });
        if (flowProblem !== undefined) {
            throw new ChartRefusedError(flowProblem);
        }
        this.#flows = flowDrawing(this.#series, options.flows);
        const stageProblem = stageRefusal(options.stages, this.#axis, this.#series, { referenceLines, eventMarks, axisBreaks, round: options.round, heatMap: options.heatMap, profiles: options.profiles, parts: options.parts, flows: options.flows });
        if (stageProblem !== undefined) {
            throw new ChartRefusedError(stageProblem);
        }
        this.#stages = stageDrawing(this.#series, options.stages);
        const nodeProblem = nodeRefusal(options.nodes, this.#axis, this.#series, {
            referenceLines, eventMarks, axisBreaks, round: options.round, heatMap: options.heatMap, profiles: options.profiles, parts: options.parts, flows: options.flows, stages: options.stages,
        });
        if (nodeProblem !== undefined) {
            throw new ChartRefusedError(nodeProblem);
        }
        this.#nodes = nodeDrawing(this.#series, options.nodes);
        const beside = { referenceLines, eventMarks, axisBreaks, round: options.round, heatMap: options.heatMap };
        const taskProblem = taskRefusal(options.tasks, this.#axis, this.#series, beside);
        if (taskProblem !== undefined) {
            throw new ChartRefusedError(taskProblem);
        }
        this.#tasks = heldTasks(this.#series, options.tasks);
        const gaugeProblem = gaugeRefusal(options.gauge, this.#axis, this.#series, beside);
        if (gaugeProblem !== undefined) {
            throw new ChartRefusedError(gaugeProblem);
        }
        this.#gauge = gaugeDrawing(this.#series, options.gauge);
        const polarProblem = options.gauge !== undefined && options.polar !== undefined ? 'A gauge is one way to draw a series and a polar chart is another: ask for one of them.'
            : polarRefusal(options.polar, this.#axis, this.#series, beside);
        if (polarProblem !== undefined) {
            throw new ChartRefusedError(polarProblem);
        }
        const mapProblem = options.map !== undefined && (options.gauge !== undefined || options.polar !== undefined)
            ? `A map is one way to draw a chart and a ${options.gauge === undefined ? 'polar chart' : 'gauge'} is another: ask for one of them.` : mapRefusal(options.map, this.#axis, this.#series, beside);
        if (mapProblem !== undefined) {
            throw new ChartRefusedError(mapProblem);
        }
        this.#map = options.map === undefined || this.#series.length === 0 ? undefined : heldMap(options.map);
        this.#polar = options.polar === undefined || this.#series.length === 0 ? undefined : Object.freeze({ ...options.polar });
        validatePacked(this.#axis, this.#series);
        const inBoxes = boxesRefusal(this.#axis, this.#series);
        if (inBoxes !== undefined) {
            throw new ChartRefusedError(inBoxes);
        }
        const sidesProblem = backToBackRefusal(this.#series);
        if (sidesProblem !== undefined) {
            throw new ChartRefusedError(sidesProblem);
        }
        checkStacks(this.#series);
        this.#referenceLines = Object.freeze(referenceLines.map(l => checkedReferenceLine(l, this.#series)));
        this.#eventMarks = Object.freeze(eventMarks.map(m => checkedEventMark(m, this.#axis, this.#series)));
        const stackProblem = options.stackLabels === undefined ? undefined : stackLabelsRefusal(options.stackLabels, this.#series);
        if (stackProblem !== undefined) {
            throw new ChartRefusedError(stackProblem);
        }
        this.#stackLabels = options.stackLabels === undefined ? undefined : labelled(options.stackLabels);
        this.#panelHeights = Object.freeze({ ...options.panelHeights });
        checkPanelHeights(this.#panelHeights, this.#series);
        if (options.yScale === 'categories') {
            throw new ChartRefusedError('The vertical axes place values, which are no categories: their scale is proportional or logarithmic.');
        }
        this.#yScale = options.yScale;
        this.#panelScales = Object.freeze({ ...options.panelScales });
        checkPanelScales(this.#panelScales, this.#series);
        const roundProblem = options.round === undefined ? undefined : roundRefusal(options.round, this.#axis, this.#series, this.#referenceLines, this.#eventMarks);
        if (roundProblem !== undefined) {
            throw new ChartRefusedError(roundProblem);
        }
        this.#round = options.round;
        const heat = options.heatMap;
        const heatProblem = heat === undefined ? undefined
            : heatRefusal(heat, this.#axis, this.#series, this.#referenceLines, this.#eventMarks, options.round);
        if (heatProblem !== undefined) {
            throw new ChartRefusedError(heatProblem);
        }
        this.#heatMap = heat === undefined ? undefined : Object.freeze({ ...heat });
        this.#axisBreaks = Object.freeze(axisBreaks.map(({ axis: side = 'left', panel = '', ...ends }) => Object.freeze({ axis: side, panel, ...ends })));
        const breakProblem = breaksRefusal(this.#axisBreaks, this.#series, heat);
        if (breakProblem !== undefined) {
            throw new ChartRefusedError(breakProblem);
        }
        this.#firstKeys = Object.freeze(firstKeys.map(k => Object.freeze({ ...k })));
        const axisProblem = navigatorRefusal(this.#axis, options.round) ?? wholeRefusal(this.#axis, options.whole) ?? crosshairRefusal(this.#axis.crosshair, options.round, heat) ?? groupedRefusal(this.#axis, options.round);
        if (axisProblem !== undefined) {
            throw new ChartRefusedError(axisProblem);
        }
        this.#whole = options.whole;
    }

    /** The horizontal axis. */
    get axis(): ChartAxis {
        return this.#axis;
    }

    /** The series, in the order the legend lists them. */
    get series(): readonly ChartSeries[] {
        return this.#series;
    }

    /** The Consumer's Notes. */
    get notes(): readonly string[] {
        return this.#notes;
    }

    /** The lines its values are read against, each with the axis it stands on and, on a value axis, its panel (ADR-0814). */
    get referenceLines(): readonly ReferenceLine[] {
        return this.#referenceLines;
    }

    /** What happened along the axis, in the order given (ADR-0815). */
    get eventMarks(): readonly EventMark[] {
        return this.#eventMarks;
    }

    /** The labels of its Stacks' totals, if it asks for them (ADR-0817). */
    get stackLabels(): Required<PointLabels> | undefined {
        return this.#stackLabels;
    }

    /** The stretches its vertical axes leave out, each with its axis and its panel (ADR-0945). */
    get axisBreaks(): readonly AxisBreak[] {
        return this.#axisBreaks;
    }

    /** How high its panels stand against one another, by name; one that is not here stands at 1 (ADR-0941). */
    get panelHeights(): Readonly<Record<string, number>> {
        return this.#panelHeights;
    }

    /** The scale its vertical axes are declared on, or `undefined` for a proportional one (ADR-0964). */
    get yScale(): AxisScale | undefined {
        return this.#yScale;
    }

    /** How the vertical axes of the panels that do not go the chart's own way place their values, by the panels' names (ADR-0964). */
    get panelScales(): Readonly<Record<string, AxisScale>> {
        return this.#panelScales;
    }

    /** The circle its Stack of shares is drawn as, or `undefined` for bars or areas (ADR-0902). */
    get round(): RoundShape | undefined {
        return this.#round;
    }

    /** How its series are read by colour, or `undefined` for a chart read by height (ADR-0906). */
    get heatMap(): HeatMap | undefined {
        return this.#heatMap;
    }

    /** How its Profiles are drawn, with what is said of each column (ADR-0949); `undefined` for a chart that has none. */
    get profiles(): Required<ProfileDrawing> | undefined {
        return this.#profiles;
    }

    /** How its Parts are drawn, and what their values are (ADR-0950); `undefined` for a chart that has none. */
    get parts(): Required<PartDrawing> | undefined {
        return this.#parts;
    }

    /** What the values of its Flows are (ADR-0951); `undefined` for a chart that has none. */
    get flows(): Required<FlowDrawing> | undefined {
        return this.#flows;
    }

    /** How its Stages are drawn, and what their values are (ADR-0952); `undefined` for a chart that has none. */
    get stages(): Required<StageDrawing> | undefined {
        return this.#stages;
    }

    /** How its Nodes are drawn, and the Edges that join them (ADR-0954); `undefined` for a chart that has none. */
    get nodes(): Required<NodeDrawing> | undefined {
        return this.#nodes;
    }

    /** What its tasks wait for (ADR-0962); `undefined` for a chart that has none. */
    get tasks(): HeldTasks | undefined {
        return this.#tasks;
    }

    /** How its series is read on dials (ADR-0959); `undefined` for a chart that is not. */
    get gauge(): GaugeAsked | undefined {
        return this.#gauge;
    }

    /** How its names stand around a middle (ADR-0960); `undefined` for a chart along an axis, or drawn otherwise. */
    get polar(): PolarDrawing | undefined {
        return this.#polar;
    }

    /** How its names stand on a map (ADR-0961); `undefined` for a chart along an axis, or drawn otherwise. */
    get map(): HeldMap | undefined {
        return this.#map;
    }

    /** The Appearance Keys that take their looks before those of its own series (ADR-0936). */
    get firstKeys(): readonly AppearanceKeys[] {
        return this.#firstKeys;
    }

    /** The chart of everything there is, of which this one holds a part (ADR-0934); `undefined` where it holds all. */
    get whole(): ChartDefinition | undefined {
        return this.#whole;
    }

    /**
     * This chart with what came since (ADR-0938): the points and rows of `update` in their places, and none before its `from`. A chart that draws
     * this one and is handed the answer marks what changed, and carries on with what the user is doing to it. Refused where the update names a series the
     * chart does not have, or brings what one cannot take.
     */
    updated(update: ChartUpdate): ChartDefinition {
        if (this.#whole !== undefined) {
            throw new ChartRefusedError('The chart holds a part of a whole, which its Chart Source is asked for again: an update goes to a chart handed everything.');
        }
        const own = ownUpdate(update);
        const { referenceLines, eventMarks, notes } = own;
        const next = new ChartDefinition({
            ...this.#options, series: updatedSeries(this.#series, this.#axis.values === 'labels', own),
            ...(referenceLines === undefined ? {} : { referenceLines }), ...(eventMarks === undefined ? {} : { eventMarks }), ...(notes === undefined ? {} : { notes }),
        });
        next.#descent = descended(this.#identity, own, this.#descent);
        return next;
    }

    /** @internal The updates that made this chart from `before`, in order; `undefined` where it was not made so, or by more of them than are remembered. */
    updatesSince(before: ChartDefinition): readonly ChartUpdate[] | undefined {
        const updates: ChartUpdate[] = [];
        for (let step = this.#descent; step !== undefined; step = step.earlier) {
            updates.push(step.update);
            if (step.from === before.#identity) {
                return updates.toReversed();
            }
        }
        return undefined;
    }

    /** @internal This chart with other series in place of its own: what it is on its way to another (ADR-0963). */
    withSeries(series: readonly ChartSeriesOptions[]): ChartDefinition {
        return new ChartDefinition({ ...this.#options, series });
    }

    /** @internal This chart with `whole` as everything there is. */
    withWhole(whole: ChartDefinition): ChartDefinition {
        return new ChartDefinition({ ...this.#options, whole });
    }

    /** @internal This chart with looks taken by `firstKeys` before its own series', and the whole it is a part of with it. */
    withFirstKeys(firstKeys: readonly AppearanceKeys[]): ChartDefinition {
        return new ChartDefinition({ ...this.#options, firstKeys, ...(this.#whole === undefined ? {} : { whole: this.#whole.withFirstKeys(firstKeys) }) });
    }

    // What this chart was made of, as options.
    get #options(): ChartDefinitionOptions {
        return {
            axis: this.#axis, series: this.#series, notes: this.#notes, referenceLines: this.#referenceLines, axisBreaks: this.#axisBreaks, eventMarks: this.#eventMarks, firstKeys: this.#firstKeys, panelHeights: this.#panelHeights,
            ...(this.#stackLabels === undefined ? {} : { stackLabels: this.#stackLabels }),
            panelScales: this.#panelScales, ...(this.#yScale === undefined ? {} : { yScale: this.#yScale }),
            ...(this.#round === undefined ? {} : { round: this.#round }),
            ...(this.#heatMap === undefined ? {} : { heatMap: this.#heatMap }),
            ...(this.#profiles === undefined ? {} : { profiles: this.#profiles }),
            ...(this.#parts === undefined ? {} : { parts: this.#parts }),
            ...(this.#flows === undefined ? {} : { flows: this.#flows }),
            ...(this.#stages === undefined ? {} : { stages: this.#stages }),
            ...(this.#nodes === undefined ? {} : { nodes: this.#nodes }),
            ...(this.#tasks === undefined ? {} : { tasks: this.#tasks }),
            ...(this.#gauge === undefined ? {} : { gauge: this.#gauge }),
            ...(this.#polar === undefined ? {} : { polar: this.#polar }),
            ...(this.#map === undefined ? {} : { map: this.#map }),
            ...(this.#whole === undefined ? {} : { whole: this.#whole }),
        };
    }
}

/** What the panel below a Price Range's holds its volumes under (ADR-0300). */
export function volumePanelOf(series: ChartSeries): string {
    return `${series.name} volume`;
}

function checkPanelHeights(heights: Readonly<Record<string, number>>, series: readonly ChartSeries[]): void {
    for (const [name, height] of Object.entries(heights)) {
        if (!(Number.isFinite(height) && height > 0)) {
            throw new ChartRefusedError(`The panel '${name}' cannot stand ${String(height)} high: a height is a number above 0, and 1 is a panel's own.`);
        }
        if (series.every(s => s.panel !== name && !(s.kind === 'priceRange' && volumePanelOf(s) === name))) {
            throw new ChartRefusedError(`The height of the panel '${name}' is said, and no series is drawn in it.`);
        }
    }
}

function checkPanelScales(scales: Readonly<Record<string, AxisScale>>, series: readonly ChartSeries[]): void {
    for (const [name, scale] of Object.entries(scales)) {
        if (scale === 'categories') {
            throw new ChartRefusedError(`The panel '${name}' places values, which are no categories: its scale is proportional or logarithmic.`);
        }
        const drawn = series.some(s => s.panel === name);
        if (!drawn && scale === 'logarithmic' && series.some(s => s.kind === 'priceRange' && volumePanelOf(s) === name)) {
            throw new ChartRefusedError(`The panel '${name}' holds volumes, which are drawn from zero: a logarithmic axis has none.`);
        }
        if (!drawn && series.every(s => s.kind !== 'priceRange' || volumePanelOf(s) !== name)) {
            throw new ChartRefusedError(`The scale of the panel '${name}' is said, and no series is drawn in it.`);
        }
    }
}

// The update that made a chart, what it was made from, and how that came to be in its turn.
interface Descent {
    readonly from: object;
    readonly update: ChartUpdate;
    readonly count: number;
    earlier: Descent | undefined;
}

// How many updates back a chart is known to come of another: a page that lets more pass before it draws one has it drawn as a new chart.
const remembered = 256;

function descended(from: object, update: ChartUpdate, earlier: Descent | undefined): Descent {
    const step: Descent = { from, update, count: earlier === undefined ? 1 : earlier.count + 1, earlier };
    // A stream has no end, and what came of it must not grow without one: every so often the oldest are forgotten together.
    if (step.count < 2 * remembered) {
        return step;
    }
    let last = step;
    for (let i = 1; i < remembered && last.earlier !== undefined; i++) {
        last = last.earlier;
    }
    last.earlier = undefined;
    return { ...step, count: remembered };
}

/** The packed axis's slots: each row of a Price Range with a value (ADR-0301). */
export function packedSessions(series: readonly ChartSeries[]): number[] {
    const sessions = new Set<number>();
    for (const s of series) {
        if (s.kind === 'priceRange') {
            const open = hasOpen(s.bars);
            for (const b of s.bars) {
                if (wholeBar(b, open)) {
                    sessions.add(b.x);
                }
            }
        }
    }
    return [...sessions];
}

function validatePacked(axis: ChartAxis, series: readonly ChartSeries[]): void {
    if (!axis.packed) {
        return;
    }
    if (axis.values !== 'dates') {
        throw new ChartRefusedError('Only a Dates axis packs its sessions.');
    }
    const candles = new Set(packedSessions(series));
    // Prices that have not moved a box yet draw none, and are no mistake (ADR-0943).
    if (candles.size === 0 && series.every(s => s.inBoxes === undefined)) {
        throw new ChartRefusedError('A packed axis takes its sessions from a Price Range, and the chart has none.');
    }
    for (const s of series.filter(o => o.kind !== 'priceRange')) {
        if (s.sampler !== undefined) {
            throw new ChartRefusedError(`'${s.name}' is a function, which has no values between the packed sessions.`);
        }
        const off = s.points.find(p => !candles.has(p.x));
        if (off !== undefined) {
            throw new ChartRefusedError(`'${s.name}' has a point at ${writePosition(axis, off.x)}, where no candle stands: a packed axis has nowhere true to put it.`);
        }
    }
}

function edgeWithoutInterval(s: ChartSeries): ChartPoint | undefined {
    if (s.points.length === 0) {
        return undefined;
    }
    const edge = s.step === 'preceding' ? elementAt(s.points, 0) : elementAt(s.points, s.points.length - 1);
    return edge.y === null ? undefined : edge;
}

/**
 * Refuses an axis' code it cannot write with, naming it (ADR-0420), as C#'s `ChartCodes.CheckAxis`. `clock` is that of the positions, or
 * `undefined` where they are not known yet: a code of the time alone is taken where they have times, their days standing under them (ADR-0816).
 */
export function checkAxisCode(axis: Pick<ChartAxisOptions, 'values' | 'format' | 'formatCode'>, clock: AxisClock | undefined): void {
    const code = axis.formatCode;
    if (code === undefined) {
        return;
    }
    const reading = readCode(code);
    if (typeof reading === 'string') {
        throw new ChartRefusedError(`The axis' format code "${code}" ${reading}.`);
    }
    if (axis.format !== undefined) {
        throw new ChartRefusedError(`The axis has both a Format and the format code "${code}": it would write one position two ways.`);
    }
    if (axis.values === 'labels') {
        throw new ChartRefusedError(`The axis places labels, which it writes as they are: the format code "${code}" has nothing to write.`);
    }
    if (axis.values === 'dates' && !reading.isDate) {
        throw new ChartRefusedError(`The axis' format code "${code}" writes numbers, and the axis places dates.`);
    }
    if (axis.values === 'dates') {
        const parts = partsWritten(x => writeCodePosition(reading, axis.values, x));
        if (parts.size === 0 || (clock === 'day' && !writesDate(parts))) {
            throw new ChartRefusedError(`The axis' format code "${code}" writes no day, month or year, and the axis places dates.`);
        }
    }
    if (axis.values === 'numbers' && reading.isDate) {
        throw new ChartRefusedError(`The axis' format code "${code}" writes dates, and the axis places numbers.`);
    }
}

// Refuses groups that do not say where each label stands (ADR-0755).
function checkGroups(axis: ChartAxis): void {
    const { length } = axis.groups;
    if (length === 0) {
        return;
    }
    if (axis.values !== 'labels') {
        throw new ChartRefusedError(`The axis places ${axis.values}, which stand in no groups: only a labels axis takes them.`);
    }
    if (length !== axis.labels.length) {
        throw new ChartRefusedError(`The axis has ${counted(axis.labels.length, 'label')} and groups for ${String(length)}: each label needs the names of its own groups, an empty list where it stands in none.`);
    }
}

// Refuses positions said to open that a click could not name (ADR-0937).
function checkOpens(axis: ChartAxis): void {
    if (axis.opens.length === 0) {
        return;
    }
    if (axis.values !== 'labels') {
        throw new ChartRefusedError(`The axis places ${axis.values}, and only a label opens into what is under it: a period is gone into by narrowing the range.`);
    }
    const outside = axis.opens.find(at => !Number.isInteger(at) || at < 0 || at >= axis.labels.length);
    if (outside !== undefined) {
        throw new ChartRefusedError(`The axis has ${counted(axis.labels.length, 'label')} and says position ${String(outside)} opens: each is a label's place among them, from 0.`);
    }
}

/** Why the axis takes no Navigator (ADR-0934), or `undefined` where it does or asks for none. */
export function navigatorRefusal({ navigator, down }: Pick<ChartAxis, 'navigator' | 'down'>, round: RoundShape | undefined): string | undefined {
    return !navigator ? undefined : down ? 'A Navigator lies under the plots, and these positions run down their side.'
        : round !== undefined ? 'A Navigator narrows an axis, and circles have none.' : undefined;
}

/** Why the ticks of the axis stand in no groups of dates (ADR-0946), or `undefined` where they do or are not asked to. */
export function groupedRefusal({ grouped, down, values }: Pick<ChartAxis, 'grouped' | 'down' | 'values'>, round: RoundShape | undefined): string | undefined {
    return !grouped ? undefined
        : values === 'labels' ? 'Grouped ticks stand in the years and months of their dates, and the axis places labels: its groups are named by the labels\' own.'
        : values === 'numbers' ? 'Grouped ticks stand in the years and months of their dates, and the axis places numbers.'
        : down ? 'Grouped ticks have their years and months under them, and these positions run down the side: each date is written in full there.'
        : round !== undefined ? 'Grouped ticks stand along an axis, and circles have none.' : undefined;
}

/** Why the axis takes no Crosshair (ADR-0818), or `undefined` where it does or asks for none. */
export function crosshairRefusal(crosshair: boolean, round: RoundShape | undefined, heat: HeatMap | undefined): string | undefined {
    return !crosshair ? undefined : round !== undefined ? 'A Crosshair is read against axes, and circles have none.'
        : heat !== undefined ? 'A Crosshair is read against an axis of values, and the values of a heat map are colours.' : undefined;
}

// Why `whole` is not everything there is of a chart on this axis (ADR-0934), or `undefined` where it is.
function wholeRefusal({ values }: ChartAxis, whole: ChartDefinition | undefined): string | undefined {
    return whole === undefined ? undefined : whole.axis.values !== values ? `The axis places ${values}, and that of the whole it is a part of ${whole.axis.values}.`
        : whole.whole !== undefined ? 'The whole a chart is a part of is a part of another itself: hand in the one that holds everything.' : undefined;
}

// Refuses buttons for a stretch of time where there is none to count, and one no button could be told by (ADR-0939).
function checkPeriods({ values, periods }: ChartAxis): void {
    // Read as texts: what a page wrote in JavaScript, or a server sent, may be anything.
    const written: readonly string[] = periods;
    const wrong = written.find(period => !isPeriodChoice(period));
    if (wrong !== undefined) {
        throw new ChartRefusedError(`The axis offers the period '${wrong}', which is none: one is written ${periodsAreWritten}, or 'all'.`);
    }
    if (periods.length > 0 && values !== 'dates') {
        throw new ChartRefusedError(`The axis places ${values}, and a period is counted back over dates: only a dates axis offers any.`);
    }
    const twice = periods.find((period, i) => periods.indexOf(period) !== i);
    if (twice !== undefined) {
        throw new ChartRefusedError(`The axis offers the period '${twice}' twice.`);
    }
}

const counted = (count: number, what: string): string => `${String(count)} ${what}${count === 1 ? '' : 's'}`;

/** Refuses a series' code it cannot write with, naming the series (ADR-0420), as C#'s `ChartCodes.CheckSeries`. */
export function checkSeriesCode(s: Pick<ChartSeriesOptions, 'name' | 'format' | 'formatCode'>): void {
    const code = s.formatCode;
    if (code === undefined) {
        return;
    }
    const reading = readCode(code);
    if (typeof reading === 'string') {
        throw new ChartRefusedError(`'${s.name}''s format code "${code}" ${reading}.`);
    }
    if (s.format !== undefined) {
        throw new ChartRefusedError(`'${s.name}' has both a Format and the format code "${code}": it would write one value two ways.`);
    }
    if (reading.isDate) {
        throw new ChartRefusedError(`'${s.name}''s format code "${code}" writes dates, and its values are numbers.`);
    }
}

// Why a down axis does not take the series, or undefined where it does (ADR-0753).
function notLying(s: ChartSeries): string | undefined {
    if (s.sampler !== undefined) {
        return 'is a function, which is sampled across the plot';
    }
    switch (s.kind) {
        case 'amount':
        case 'change':
        case 'distribution':
        case 'level':
        case 'span':
        case 'stage':
            return undefined;
        case 'rateOverInterval':
            return 'is a Rate over an interval, whose steps run across';
        case 'amountPerPeriod':
            return 'is an Amount per period, whose steps run across';
        case 'priceRange':
            return 'is a Price Range, whose candles run across';
        case 'observation':
            return 'is an Observation, which is turned by swapping its two columns';
        case 'profile':
            return 'is a Profile, whose scales stand side by side';
        case 'part':
            return 'is a Part, which stands along no axis';
        case 'flow':
            return 'is a Flow, which runs between names and along no axis';
        case 'node':
            return 'is of Nodes, which stand along no axis';
        case 'task':
            return 'is of tasks, whose rows are down the page and which run across it';
        default:
            return unreachable(s.kind);
    }
}

function validate(axis: ChartAxis, series: readonly ChartSeries[]): void {
    const ids = new Set<string>();
    const logarithmic = axis.effectiveScale === 'logarithmic';
    if (logarithmic && axis.values !== 'numbers') {
        throw new ChartRefusedError('Only a number axis can be logarithmic.');
    }
    checkAxisCode(axis, clockOfSeries(series));
    checkGroups(axis);
    checkOpens(axis);
    checkPeriods(axis);
    const binned = binRefusal(axis, series);
    if (binned !== undefined) {
        throw new ChartRefusedError(binned);
    }
    for (const s of series) {
        if (ids.has(s.id)) {
            throw new ChartRefusedError(`Two series are named '${s.id}'; each series needs an identity of its own.`);
        }
        checkSeriesCode(s);
        ids.add(s.id);
        if (!kinds.has(s.kind)) {
            throw new ChartRefusedError(`'${s.name}' declares no Series Kind: say whether it is a Level, a Rate over an interval, an Amount per period, an Amount, a Change, a Distribution or a Span.`);
        }
        if (s.kind === 'amountPerPeriod' && s.fromZero === false) {
            throw new ChartRefusedError(`'${s.name}' is an Amount per period, which is always drawn from zero.`);
        }
        if (s.kind === 'amountPerPeriod' && axis.values === 'labels') {
            throw new ChartRefusedError(`'${s.name}' is an Amount per period, but categories have no length to draw it per year over.`);
        }
        if (s.sampler !== undefined && s.points.length > 0) {
            throw new ChartRefusedError(`'${s.name}' is handed in both as points and as a function; give one.`);
        }
        if (s.sampler !== undefined && axis.effectiveScale === 'categories') {
            throw new ChartRefusedError(`'${s.name}' is a function, which has no values between categories to sample.`);
        }
        if (s.sampler !== undefined && s.kind !== 'level') {
            throw new ChartRefusedError(`'${s.name}' is a function, which is drawn as a Level; ${s.kind === 'amount' ? 'an Amount' : s.kind === 'change' ? 'a Change' : s.kind === 'distribution' ? 'a Distribution' : s.kind === 'span' ? 'a Span' : 'a step'} is handed in as its ${s.kind === 'distribution' ? 'boxes' : s.kind === 'span' ? 'two values' : 'points'}.`);
        }
        const edge = s.kind === 'amountPerPeriod' ? edgeWithoutInterval(s) : undefined;
        if (edge !== undefined) {
            throw new ChartRefusedError(`'${s.name}' has an amount at ${roundTrip(edge.x)} with no interval to draw it per year over: an Amount per period's ${s.step === 'preceding' ? 'first' : 'last'} point only bounds the interval next to it, and holds no amount.`);
        }
        if (s.sampler !== undefined && !(s.sampler.from < s.sampler.to)) {
            throw new ChartRefusedError(`'${s.name}' is sampled over an empty range.`);
        }
        if (s.kind === 'observation' && axis.effectiveScale === 'categories') {
            throw new ChartRefusedError(`'${s.name}' is an Observation, which needs a value axis across: numbers or dates, not categories.`);
        }
        if (s.kind === 'observation' && s.sampler !== undefined) {
            throw new ChartRefusedError(`'${s.name}' is an Observation, which is handed in as its points, not as a function.`);
        }
        const unplaced = logarithmic ? heldPositions(s).find(x => !(x > 0)) : undefined;
        if (unplaced !== undefined) {
            throw new ChartRefusedError(`'${s.name}' has a point at ${roundTrip(unplaced)}, which a logarithmic axis cannot place: every position must be above zero.`);
        }
        if (logarithmic && s.sampler !== undefined && !(s.sampler.from > 0)) {
            throw new ChartRefusedError(`'${s.name}' is sampled from ${roundTrip(s.sampler.from)}, which a logarithmic axis cannot place: every position must be above zero.`);
        }
        const across = axis.down ? notLying(s) : undefined;
        if (across !== undefined) {
            throw new ChartRefusedError(`'${s.name}' ${across}: a down axis takes Amounts, Changes, Distributions, Spans and Levels.`);
        }
        const unfit = amountRefusal(s, axis) ?? changeRefusal(s, axis) ?? heldRefusal(s, axis) ?? stackedLevelRefusal(s) ?? distributionRefusal(s, axis) ?? spanRefusal(s, axis) ?? targetRefusal(s, axis);
        if (unfit !== undefined) {
            throw new ChartRefusedError(unfit);
        }
        // An Observation's points are neither ordered nor unique in x (ADR-0290), and nothing joins an Amount's (ADR-0750); a
        // Change's walk takes them in the axis' order (ADR-0751).
        for (let i = 1; i < s.points.length && s.kind !== 'observation' && s.kind !== 'profile' && s.kind !== 'stage' && !standsBeside(s); i++) {
            const [before, x] = [elementAt(s.points, i - 1).x, elementAt(s.points, i).x];
            if (before === x) {
                throw new ChartRefusedError(`'${s.name}' has two points at position ${roundTrip(x)}, and a series holds one value a position.`);
            }
            if (!(before < x)) {
                throw new ChartRefusedError(`'${s.name}' has its points out of order at position ${roundTrip(x)}; a line joins only neighbours, so the order must be the data's.`);
            }
        }
        if (s.kind === 'priceRange') {
            if (axis.values !== 'dates') {
                throw new ChartRefusedError(`'${s.name}' is a Price Range, which stands on a Dates axis: its candles merge into weeks and months.`);
            }
            if (s.sampler !== undefined || s.points.length !== s.bars.length) {
                throw new ChartRefusedError(`'${s.name}' is a Price Range, handed in as its rows (open, high, low, close), not as points.`);
            }
            for (const b of s.bars) {
                const refusal = disagreement(s, axis, b);
                if (refusal !== undefined) {
                    throw new ChartRefusedError(refusal);
                }
            }
        } else if (s.bars.length > 0) {
            throw new ChartRefusedError(`'${s.name}' has rows of open, high, low and close, but is not a Price Range.`);
        }
        const scaleRefusal = pointScaleRefusal(s);
        if (scaleRefusal !== undefined) {
            throw new ChartRefusedError(scaleRefusal);
        }
        for (const detail of s.details) {
            if (s.kind !== 'observation') {
                throw new ChartRefusedError(`'${s.name}' says ${detail.title} in its tooltip, which belongs to marks drawn one a row: an observation.`);
            }
            if (detail.values.length !== s.points.length) {
                throw new ChartRefusedError(`'${s.name}' has ${String(s.points.length)} points and ${String(detail.values.length)} values of ${detail.title}: its tooltip says one a point.`);
            }
        }
        const edgeProblem = edgeRefusal(s);
        if (edgeProblem !== undefined) {
            throw new ChartRefusedError(edgeProblem);
        }
        if (s.mergeTo !== undefined && s.kind !== 'priceRange') {
            throw new ChartRefusedError(`'${s.name}' fixes a candle period, but is not a Price Range.`);
        }
        if (s.interval !== undefined) {
            if ((s.kind !== 'level' && s.kind !== 'observation') || s.sampler !== undefined) {
                throw new ChartRefusedError(`'${s.name}' has an Interval, which belongs to a Level's or an Observation's points.`);
            }
            validateInterval(axis, s, s.interval, '');
        }
        if (s.xInterval !== undefined) {
            if (s.kind !== 'observation') {
                throw new ChartRefusedError(`'${s.name}' has a horizontal Interval, which belongs to an Observation's points.`);
            }
            validateInterval(axis, s, s.xInterval, 'horizontal ');
        }
        for (const g of s.segments) {
            if (!(g.from < g.to)) {
                throw new ChartRefusedError(`'${s.name}' has an empty segment, '${g.method}'.`);
            }
        }
        const labelProblem = pointLabelsRefusal(s);
        if (labelProblem !== undefined) {
            throw new ChartRefusedError(labelProblem);
        }
        const forecastProblem = forecastRefusal(s, x => writePosition(axis, x));
        if (forecastProblem !== undefined) {
            throw new ChartRefusedError(forecastProblem);
        }
    }
}

// A Level's bounds are found by position; an Observation's are one a row, in the points' order
// (ADR-0303, ADR-0304).
function validateInterval(axis: ChartAxis, s: ChartSeries, iv: SeriesInterval, which: string): void {
    if (iv.meaning.trim() === '') {
        throw new ChartRefusedError(`'${s.name}' has a ${which}Interval that does not say what it means: name it ("95% CI", "±1σ", "Bid–Ask").`);
    }
    const write = (v: ChartValue): string => (which.length > 0 ? writePosition(axis, toNumber(v)) : writeValue(s, v));
    if (s.kind === 'observation') {
        if (iv.style === 'band') {
            throw new ChartRefusedError(`'${s.name}' draws its ${which}Interval as a band, which joins neighbours: an Observation's points have none, so it takes whiskers.`);
        }
        if (iv.bounds.length !== s.points.length) {
            throw new ChartRefusedError(`'${s.name}' has ${String(s.points.length)} points and ${String(iv.bounds.length)} ${which}bounds: an Observation's bounds are one a row, in its points' order.`);
        }
        for (let i = 0; i < s.points.length; i++) {
            const b = elementAt(iv.bounds, i);
            const p = elementAt(s.points, i);
            const at = p.name === undefined ? `row ${String(i + 1)}` : p.name;
            if (b.x !== p.x && !(Number.isNaN(b.x) && Number.isNaN(p.x))) {
                throw new ChartRefusedError(`'${s.name}' at ${at}: the ${which}bound stands at ${writePosition(axis, b.x)}, but its point at ${writePosition(axis, p.x)}.`);
            }
            if (b.lower !== null && b.upper !== null && toNumber(b.lower) > toNumber(b.upper)) {
                throw new ChartRefusedError(`'${s.name}' at ${at}: the lower bound ${write(b.lower)} of its ${iv.meaning} is above the upper ${write(b.upper)}.`);
            }
        }
        return;
    }
    const xs = new Set(s.points.map(p => p.x));
    const seen = new Set<number>();
    for (const b of iv.bounds) {
        if (!xs.has(b.x)) {
            throw new ChartRefusedError(`'${s.name}' has an interval at ${writePosition(axis, b.x)}, where it has no point.`);
        }
        if (seen.has(b.x)) {
            throw new ChartRefusedError(`'${s.name}' has two intervals at ${writePosition(axis, b.x)}.`);
        }
        seen.add(b.x);
        if (b.lower !== null && b.upper !== null && toNumber(b.lower) > toNumber(b.upper)) {
            throw new ChartRefusedError(`'${s.name}' at ${writePosition(axis, b.x)}: the lower bound ${writeValue(s, b.lower)} of its ${iv.meaning} is above the upper ${writeValue(s, b.upper)}.`);
        }
    }
}

