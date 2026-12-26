// What came for a chart since it was made (ADR-0938): the points and rows of a Chart Update put in their places, and which points of a chart differ from
// those of the one it was updated from. The first is the port of the C# engine's `Updates`, held to it by the shared cases under tests/cases/chart/.
import type { ChartPoint, ChartSeries, ChartSeriesOptions, ChartUpdate, ChartValue, IntervalBound, PriceBar } from './model';
import { elementAt } from './must';
import { roundTrip } from './invariant-text';
import { ChartRefusedError } from './values';

const nothing: Readonly<Record<string, never>> = {};

/** The series of a chart after `update`, or a refusal by name of what cannot be put into them. */
export function updatedSeries(series: readonly ChartSeries[], isOfLabels: boolean, update: ChartUpdate): readonly ChartSeriesOptions[] {
    const { points = nothing, bars = nothing, from } = update;
    if (from !== undefined && !Number.isFinite(from)) {
        throw new ChartRefusedError(`The update lets go of what stands before ${roundTrip(from)}, which is no position.`);
    }
    if (from !== undefined && isOfLabels) {
        throw new ChartRefusedError('The axis places labels, whose positions are their places among them: an update lets go of none.');
    }
    const unknown = [...Object.keys(points), ...Object.keys(bars)].find(id => !series.some(s => s.id === id));
    if (unknown !== undefined) {
        throw new ChartRefusedError(`The update is for the series '${unknown}', which the chart does not have.`);
    }
    return series.map(s => {
        // An identity such as 'constructor' names a series here, never what every object has.
        const [ownPoints, ownBars] = [Object.hasOwn(points, s.id) ? points[s.id] : undefined, Object.hasOwn(bars, s.id) ? bars[s.id] : undefined];
        const refusal = ownPoints === undefined && ownBars === undefined ? undefined : updateRefusal(s, ownPoints, ownBars);
        if (refusal !== undefined) {
            throw new ChartRefusedError(refusal);
        }
        return letGo(ownBars !== undefined ? { ...s, bars: merged(s.bars, ownBars) }
            : ownPoints === undefined ? s
            : { ...s, points: s.kind === 'observation' ? [...s.points, ...ownPoints] : merged(s.points, ownPoints) }, from);
    });
}

function updateRefusal(s: ChartSeries, points: readonly ChartPoint[] | undefined, bars: readonly PriceBar[] | undefined): string | undefined {
    if (s.kind === 'priceRange' ? points !== undefined : bars !== undefined) {
        return s.kind === 'priceRange' ? `'${s.name}' is a Price Range, which is sent its rows (open, high, low, close), not points.`
            : `'${s.name}' is sent rows of open, high, low and close, but is not a Price Range.`;
    }
    if (s.kind === 'distribution' || s.kind === 'span' || s.kind === 'profile' || s.kind === 'part' || s.kind === 'flow' || s.kind === 'node' || s.kind === 'task') {
        return `'${s.name}' is ${s.kind === 'node' ? 'of Nodes' : s.kind === 'task' ? 'of tasks' : `a ${s.kind === 'span' ? 'Span series' : s.kind === 'profile' ? 'Profile series' : s.kind === 'part' ? 'Part' : s.kind === 'flow' ? 'Flow' : 'Distribution'}`}, and an update brings points and prices: hand in a new definition.`;
    }
    if (s.sampler !== undefined) {
        return `'${s.name}' is a function, which has no points to add to.`;
    }
    if (s.thinned.length > 0) {
        return `'${s.name}' holds the points its Chart Source kept, which is asked again for what is new: an update goes to a chart handed every point.`;
    }
    if (s.interval !== undefined || s.xInterval !== undefined || s.colourBy !== undefined || s.sizeBy !== undefined || s.details.length > 0) {
        return `'${s.name}' says more of each point than its value (${[
            ...(s.interval === undefined && s.xInterval === undefined ? [] : ['an Interval']), ...(s.colourBy === undefined ? [] : ['a colour']), ...(s.sizeBy === undefined ? [] : ['a size']),
            ...(s.details.length === 0 ? [] : ['details']),
        ].join(', ')}), which an update does not bring: hand in a new definition.`;
    }
    const own = points ?? bars ?? []; // oxlint-disable-line ex-grid/no-stand-in-default -- one of the two is given, and nothing is sent where neither is
    const nowhere = own.find(p => !Number.isFinite(p.x) && s.kind !== 'observation');
    return nowhere === undefined ? undefined : `'${s.name}' is sent a value at ${roundTrip(nowhere.x)}, which is no position.`;
}

// `sent` in the places of those `held` at their positions, the last of two at one, and the others where the order of the positions puts them.
function merged<T extends { readonly x: number }>(held: readonly T[], sent: readonly T[]): readonly T[] {
    const own = new Map(sent.map(p => [p.x, p]));
    const all = held.map(p => {
        const other = own.get(p.x);
        own.delete(p.x);
        return other === undefined ? p : other;
    });
    all.push(...own.values());
    return all.toSorted((a, b) => a.x - b.x);
}

// A series without what it holds before `from`, whatever it says of each point with it.
function letGo(s: ChartSeriesOptions & Pick<ChartSeries, 'kind' | 'points' | 'details' | 'bars'>, from: number | undefined): ChartSeriesOptions {
    if (from === undefined) {
        return s;
    }
    // A row of an Observation without its first value has no position to be before (ADR-0290).
    const stays = ({ x }: { readonly x: number }): boolean => !(x < from);
    const own = s.points.map(stays);
    if (own.every(Boolean)) {
        return s;
    }
    const kept = <T>(values: readonly T[]): readonly T[] => values.filter((_, i) => own[i] === true);
    const bounds = (all: readonly IntervalBound[]): readonly IntervalBound[] => (s.kind === 'observation' ? kept(all) : all.filter(stays));
    const points = kept(s.points);
    const [first] = points;
    return {
        ...s,
        // What the first amount per period was earned over began at a point let go of, so it only bounds the next (ADR-0253).
        points: s.kind === 'amountPerPeriod' && s.step !== 'following' && first !== undefined ? [{ ...first, y: null }, ...points.slice(1)] : points,
        ...(s.colourBy === undefined ? {} : { colourBy: { ...s.colourBy, values: kept(s.colourBy.values) } }),
        ...(s.sizeBy === undefined ? {} : { sizeBy: { ...s.sizeBy, values: kept(s.sizeBy.values) } }),
        details: s.details.map(d => ({ ...d, values: kept(d.values) })),
        bars: s.bars.filter(stays),
        ...(s.distribution === undefined ? {} : { distribution: { ...s.distribution, boxes: s.distribution.boxes.filter(stays) } }),
        ...(s.spans === undefined ? {} : { spans: s.spans.filter(stays) }),
        ...(s.target === undefined ? {} : { target: { ...s.target, values: s.target.values.filter(stays) } }),
        ...(s.interval === undefined ? {} : { interval: { ...s.interval, bounds: bounds(s.interval.bounds) } }),
        ...(s.xInterval === undefined ? {} : { xInterval: { ...s.xInterval, bounds: bounds(s.xInterval.bounds) } }),
    };
}

const apart = <T extends object>(lists: Readonly<Record<string, readonly T[]>>): Readonly<Record<string, readonly T[]>> =>
    Object.freeze(Object.fromEntries(Object.entries(lists).map(([id, own]) => [id, Object.freeze(own.map(p => Object.freeze({ ...p })))])));

/** An update as it was given, held apart from what the Consumer does with its lists afterwards. */
export function ownUpdate({ points, bars, from, referenceLines, eventMarks, notes }: ChartUpdate): ChartUpdate {
    return Object.freeze({
        ...(points === undefined ? {} : { points: apart(points) }), ...(bars === undefined ? {} : { bars: apart(bars) }), ...(from === undefined ? {} : { from }),
        ...(referenceLines === undefined ? {} : { referenceLines: Object.freeze([...referenceLines]) }), ...(eventMarks === undefined ? {} : { eventMarks: Object.freeze([...eventMarks]) }),
        ...(notes === undefined ? {} : { notes: Object.freeze([...notes]) }),
    });
}

/** What stood where an updated point stands: its value, or `null` for a gap; `undefined` where there was no point. */
export type PointBefore = ChartValue | null | undefined;

/** The points of a chart that differ from what it was updated from, by series: each point's index, with what stood in its place. */
export type UpdatedPoints = ReadonlyMap<string, ReadonlyMap<number, PointBefore>>;

/** None, of a chart no update has reached. */
export const noneUpdated: UpdatedPoints = new Map();

/** The points of `after` that `updates`, which made it from `before`, brought or changed; one sent again as it was is neither. */
export function updatedPoints(before: readonly ChartSeries[], after: readonly ChartSeries[], updates: readonly ChartUpdate[]): UpdatedPoints {
    return new Map(after.flatMap((s, at): readonly (readonly [string, ReadonlyMap<number, PointBefore>])[] => {
        const was = elementAt(before, at);
        const own = s.kind === 'observation' ? addedTo(s, updates) : changedOf(was, s, updates);
        return own.size === 0 ? [] : [[s.id, own]];
    }));
}

// An Observation's are added at its end, and what is let go of afterwards leaves their order as it was.
function addedTo({ id, points }: ChartSeries, updates: readonly ChartUpdate[]): ReadonlyMap<number, PointBefore> {
    let added: readonly ChartPoint[] = [];
    for (const { points: sent = nothing, from } of updates) {
        added = [...added, ...(sentTo(sent, id))].filter(p => from === undefined || !(p.x < from));
    }
    return new Map(added.map((_, i) => [points.length - added.length + i, undefined]));
}

function changedOf(was: ChartSeries, s: ChartSeries, updates: readonly ChartUpdate[]): ReadonlyMap<number, PointBefore> {
    const sent = new Set(updates.flatMap(u => [...sentTo(u.points ?? nothing, s.id), ...sentTo(u.bars ?? nothing, s.id)].map(p => p.x)));
    if (sent.size === 0) {
        return new Map();
    }
    const stood = new Map(was.points.flatMap((p, i) => (sent.has(p.x) ? [[p.x, i] as const] : [])));
    return new Map(s.points.flatMap((p, i): readonly (readonly [number, PointBefore])[] => {
        if (!sent.has(p.x)) {
            return [];
        }
        const before = stood.get(p.x);
        return before === undefined ? (p.y === null && p.part === undefined ? [] : [[i, undefined]])
            : isSame(was, before, s, i) ? [] : [[i, elementAt(was.points, before).y]];
    }));
}

const sentTo = <T>(lists: Readonly<Record<string, readonly T[]>>, id: string): readonly T[] => {
    const own = Object.hasOwn(lists, id) ? lists[id] : undefined;
    return own === undefined ? [] : own;
};

// Whether a point says what the one before it in its place said.
function isSame(was: ChartSeries, before: number, s: ChartSeries, at: number): boolean {
    const [a, b] = [elementAt(was.points, before), elementAt(s.points, at)];
    const [from, to] = [was.bars[before], s.bars[at]];
    return a.y === b.y && a.name === b.name && a.part === b.part && (from === undefined || to === undefined
        || (from.open === to.open && from.high === to.high && from.low === to.low && from.close === to.close && from.volume === to.volume));
}
