// How far a chart is zoomed and where its window stands (ADR-0933). An axis is taken in the terms it is drawn evenly in: a name's place among the names, a
// number, the logarithm of one. A window is a stretch of that, moved and stretched freely, and the range is cut from it with its ends on positions, so that a
// line is drawn to both edges and a bar is whole. The window is kept beside the range, or ten small steps would each be rounded away.
import { edgesOf } from './bin-edges';
import { atMilliseconds, millisecondsOf } from './day-numbers';
import type { ChartDefinition } from './definition';
import type { ChartView } from './metrics';
import type { ChartAxis } from './model';
import { defined, elementAt } from './must';
import { lowerBound } from './numbers';
import { placesTaken, Slots } from './price-boxes';
import { axisOf, standsAlongNone, type ChartScene, type VerticalAxis } from './scene';

/** A stretch of an axis: a window, in the terms the axis is drawn evenly in, or a range, in its own values. */
export interface Stretch {
    readonly from: number;
    readonly to: number;
}

// A place an end may stand at: what the range says there, and the room it takes, which is none for a position of a line.
interface Stop {
    readonly values: Stretch;
    readonly room: Stretch;
}

/** What an axis can be zoomed along. */
interface ZoomAxisOptions {
    /** Everything there is on it, in its own values. */
    readonly ends: Stretch;
    /** Where the ends of a range stand, in order; none where they stand anywhere. */
    readonly stops: readonly Stop[];
    /** Whether a stop takes room, as a name, a bin and a column do: a range then holds one or more, and two of a line's positions otherwise. */
    readonly cells: boolean;
    /** Whether there is more on it than the stops, which are those of the range last asked for alone (ADR-0344). */
    readonly partial: boolean;
    /** A value in the terms the axis is drawn evenly in; itself by default. */
    readonly even?: (value: number) => number;
    /** The value an end that stands on no stop says, of a window `width` wide in those terms. */
    readonly written: (at: number, width: number) => number;
    /** The least a window without stops may be, in those terms. */
    readonly narrowest: number;
}

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));

const itself = (value: number): number => value;

const widthOf = ({ from, to }: Stretch): number => to - from;

/** One axis a chart is zoomed and moved along. */
export class ZoomAxis {
    /** Everything there is on it, in the terms it is drawn evenly in. */
    readonly whole: Stretch;
    readonly #options: ZoomAxisOptions;
    readonly #even: (value: number) => number;
    // The stops' own ends, each in order.
    readonly #lows: readonly number[];
    readonly #highs: readonly number[];
    readonly #narrowest: number;

    constructor(options: ZoomAxisOptions) {
        const { ends, stops, cells, even = itself, narrowest } = options;
        this.#options = options;
        this.#even = even;
        this.#lows = stops.map(s => s.room.from);
        this.#highs = stops.map(s => s.room.to);
        const [first, last] = [this.#lows[0], this.#highs.at(-1)];
        this.whole = cells && first !== undefined && last !== undefined ? { from: first, to: last } : { from: even(ends.from), to: even(ends.to) };
        // Of a line, the two positions nearest each other; of cells, the smallest.
        const steps = cells ? stops.map(s => widthOf(s.room)) : this.#lows.slice(1).map((low, i) => low - elementAt(this.#lows, i));
        this.#narrowest = Math.min(steps.length === 0 ? narrowest : steps.reduce((a, b) => Math.min(a, b)), widthOf(this.whole));
    }

    /** Whether what stands on it takes room, as a name, a bin and a column do, so that the first and the last fill the plot to its edges. */
    get isOfCells(): boolean {
        return this.#options.cells;
    }

    /** Everything there is on it as a range, where the chart holds less of it than that; `null` where what it holds is all. */
    get beyond(): Stretch | null {
        const { partial, ends } = this.#options;
        return partial ? ends : null;
    }

    /** Whether there is anything to zoom: more than one name, or more than two positions. */
    get isZoomable(): boolean {
        const { stops, cells } = this.#options;
        return widthOf(this.whole) > 0 && (stops.length === 0 || stops.length > (cells ? 1 : 2) || this.#options.partial);
    }

    /**
     * Whether a window on this axis is a window on `other`, which came after it: both are drawn evenly in the same terms, and of names and columns, which are
     * counted, the last is still there and those on both stand where they stood. So more may have come after them, and the first may have gone (ADR-0938).
     */
    isLike(other: ZoomAxis): boolean {
        const [own, theirs] = [this.#options, other.#options];
        if (own.cells !== theirs.cells || this.#even !== other.#even) {
            return false;
        }
        const last = own.stops.at(-1);
        if (!own.cells || last === undefined) {
            return !own.cells || theirs.stops.length === 0;
        }
        const theirsAt = new Map(theirs.stops.map(s => [s.values.from, s]));
        const slack = widthOf(this.whole) * 1e-9;
        return theirsAt.has(last.values.from) && own.stops.every(({ values, room }) => {
            const at = theirsAt.get(values.from);
            return at === undefined || (at.values.to === values.to && Math.abs(at.room.from - room.from) <= slack && Math.abs(at.room.to - room.to) <= slack);
        });
    }

    /** `window`, which stood on the axis `before` this one, on this: an end that is `open`, which the data ends, stays as far from where the data now ends. */
    goneOn(before: ZoomAxis, window: Stretch, open: { readonly from: boolean; readonly to: boolean }): Stretch {
        return {
            from: open.from ? this.whole.from + window.from - before.whole.from : window.from,
            to: open.to ? this.whole.to + window.to - before.whole.to : window.to,
        };
    }

    /** The window a range shows, an end left out being the data's own. */
    windowOf(from: number | undefined, to: number | undefined): Stretch {
        const { whole } = this;
        const { stops, cells } = this.#options;
        if (cells) {
            // A bin's edges are its neighbours' too, so it is in where its middle is.
            const held = stops.filter(({ values }) => (from === undefined || (values.from + values.to) / 2 >= from) && (to === undefined || (values.from + values.to) / 2 <= to));
            const [first, last] = [held[0], held.at(-1)];
            return first === undefined || last === undefined ? whole : { from: first.room.from, to: last.room.to };
        }
        const [low, high] = [from === undefined ? whole.from : this.#even(from), to === undefined ? whole.to : this.#even(to)];
        const missing = Math.max(0, this.#narrowest - (high - low));
        return { from: low - missing / 2, to: high + missing / 2 };
    }

    /** The window `width` wide in which `at` stands `share` of the way along, kept within what there is. */
    placed(at: number, share: number, width: number): Stretch {
        const { whole } = this;
        const own = clamp(width, this.#narrowest, widthOf(whole));
        const from = clamp(at - share * own, whole.from, whole.to - own);
        return { from, to: from + own };
    }

    /** The room everything between two of the axis' own values takes, which is all of it where what stands on it takes room itself. */
    spanOf(from: number, to: number): Stretch {
        return this.#options.cells ? this.whole : { from: this.#even(from), to: this.#even(to) };
    }

    /** What stands `share` of the way along `window`. */
    at(window: Stretch, share: number): number {
        return window.from + share * widthOf(window);
    }

    /** `window` stretched to `factor` of its width about the place `share` of the way along it. */
    zoomed(window: Stretch, share: number, factor: number): Stretch {
        return this.placed(this.at(window, share), share, widthOf(window) * factor);
    }

    /** `window` moved along by `by` of its own width. */
    moved(window: Stretch, by: number): Stretch {
        // As many names as are shown, or a window two and a half names wide would show two and three by turns.
        const width = this.#options.cells ? widthOf(this.#cut(window).room) : widthOf(window);
        return this.placed(window.from + by * width, 0, width);
    }

    /** The range `window` shows, in the axis' own values, or `null` for everything there is. */
    rangeOf(window: Stretch): Stretch | null {
        return this.#cut(window).values;
    }

    /** `window`, or, of one narrower than a line's two positions are apart, the room between them, which is what is shown: it widens from there at once. */
    settled(window: Stretch): Stretch {
        const { room, isLeast } = this.#cut(window);
        return isLeast && widthOf(room) > widthOf(window) ? room : window;
    }

    /** The room that what `window` shows takes, its ends on positions: where a Navigator draws its frame (ADR-0934). */
    shown(window: Stretch): Stretch {
        return this.#cut(window).room;
    }

    /** What the ends of `window` say in the axis' own values, those of everything there is where it leaves nothing out. */
    valuesOf(window: Stretch): Stretch {
        const { values } = this.#cut(window);
        const { stops, cells, ends } = this.#options;
        const [first, last] = [stops[0], stops.at(-1)];
        return values ?? (cells && first !== undefined && last !== undefined ? { from: first.values.from, to: last.values.to } : ends);
    }

    /** `window` with its `end` brought to `at`, no nearer to the other than the least a window may be. */
    stretched({ from, to }: Stretch, end: keyof Stretch, at: number): Stretch {
        const { whole } = this;
        return end === 'from' ? { from: clamp(at, whole.from, Math.max(whole.from, to - this.#narrowest)), to }
            : { from, to: clamp(at, Math.min(whole.to, from + this.#narrowest), whole.to) };
    }

    /** How many steps an end takes from one end of the axis to the other: its positions, or a hundred where they are not to be counted. */
    get steps(): number {
        const { stops, partial } = this.#options;
        return partial || stops.length === 0 ? 100 : stops.length;
    }

    /** What `window` shows with its `end` moved by `by` positions, or hundredths of the whole where none stand, up to where it meets the other. */
    stepped(window: Stretch, end: keyof Stretch, by: number): Stretch {
        const shown = this.shown(window);
        const [own, others] = end === 'from' ? [this.#lows, this.#highs] : [this.#highs, this.#lows];
        const at = shown[end];
        const next = nearest(own, at) + by;
        const [first, last] = [own[0], own.at(-1)];
        const isCounted = first !== undefined && last !== undefined && (!this.#options.partial || (at >= first && at <= last && next >= 0 && next < own.length));
        if (!isCounted) {
            return this.stretched(shown, end, at + by * widthOf(this.whole) / 100);
        }
        const other = nearest(others, shown[end === 'from' ? 'to' : 'from']);
        const apart = this.#options.cells ? 0 : 1;
        return end === 'from' ? { from: elementAt(own, clamp(next, 0, Math.max(0, other - apart))), to: shown.to }
            : { from: shown.from, to: elementAt(own, clamp(next, Math.min(own.length - 1, other + apart), own.length - 1)) };
    }

    // What a window shows: its range, the room that takes, and whether that is the two positions a line is not narrowed past.
    #cut(window: Stretch): { readonly values: Stretch | null; readonly room: Stretch; readonly isLeast: boolean } {
        const { whole } = this;
        const { stops, cells, partial, ends, written } = this.#options;
        const slack = widthOf(whole) * 1e-9;
        if (widthOf(window) >= widthOf(whole) - slack) {
            return { values: null, room: whole, isLeast: false };
        }
        const [low, high] = [this.#lows[0], this.#highs.at(-1)];
        const free = (at: number): number => clamp(written(at, widthOf(window)), ends.from, ends.to);
        // An end at the end of what there is, is that end, as it is.
        if (low === undefined || high === undefined) {
            return { values: { from: window.from <= whole.from + slack ? ends.from : free(window.from), to: window.to >= whole.to - slack ? ends.to : free(window.to) }, room: window, isLeast: false };
        }
        let [a, b] = [nearest(this.#lows, window.from), nearest(this.#highs, window.to)];
        const last = stops.length - 1;
        if (!cells && a === b && last > 0) {
            // Two positions of a line, those on either side of the window's middle.
            const before = a === last || (a > 0 && this.at(window, 0.5) < elementAt(this.#lows, a));
            [a, b] = before ? [a - 1, a] : [a, a + 1];
        }
        const [first, second] = [elementAt(stops, a), elementAt(stops, Math.max(a, b))];
        // Past the positions of a chart that holds those of its range alone, an end stands where the window's does.
        const [beforeAll, afterAll] = [partial && window.from < low, partial && window.to > high];
        if (!partial && a === 0 && b === last) {
            return { values: null, room: whole, isLeast: false };
        }
        return {
            values: { from: beforeAll ? free(window.from) : first.values.from, to: afterAll ? free(window.to) : second.values.to },
            room: { from: beforeAll ? window.from : first.room.from, to: afterAll ? window.to : second.room.to },
            isLeast: !cells && b - a === 1,
        };
    }
}

// The index in `list`, which is in order, of what stands nearest to `at`; of two as near, the later.
function nearest(list: readonly number[], at: number): number {
    const after = lowerBound(list, at);
    if (after === 0 || after === list.length) {
        return after === 0 ? 0 : after - 1;
    }
    return elementAt(list, after) - at <= at - elementAt(list, after - 1) ? after : after - 1;
}

/** What a chart is zoomed along: its positions' axis, and the axis up where it is a scatter in one panel, which its drag narrows too (ADR-0290). */
export interface ZoomAxes {
    readonly along: ZoomAxis;
    readonly up: ZoomAxis | null;
}

/** A chart's window on each axis it is zoomed along. */
export interface ZoomWindow {
    readonly along: Stretch;
    readonly up: Stretch | null;
}

const clockUnits: Readonly<Record<ChartAxis['clock'], number>> = { day: 86_400_000, minute: 60_000, second: 1000, millisecond: 1 };

// How small a part of the whole a window without positions to stand on may be.
const finest = 1e-4;

// `value` to a thousandth of `width` or finer, by way of its decimal text, so that what is raised is the number as it is read. Never "-0".
function toThousandth(value: number, width: number): number {
    const places = 3 - Math.floor(Math.log10(width));
    return (places > 0 ? Number(value.toFixed(Math.min(places, 100))) : Math.round(value / 10 ** -places) * 10 ** -places) + 0;
}

// How an end that stands on no position is said, and the least a window may then be.
function freely(ends: Stretch, logarithmic: boolean, clock: ChartAxis['clock'] | null): Required<Pick<ZoomAxisOptions, 'even' | 'written' | 'narrowest'>> {
    if (logarithmic) {
        // A thousandth of itself: a width there does not mean the same at both ends.
        return { even: Math.log, written: at => toThousandth(Math.exp(at), Math.exp(at)), narrowest: Math.log(ends.to / ends.from) * finest };
    }
    const unit = clock === null ? null : clockUnits[clock];
    return {
        even: itself, written: unit === null ? toThousandth : at => atMilliseconds(Math.round(millisecondsOf(at) / unit) * unit),
        narrowest: Math.max(widthOf(ends) * finest, unit === null ? 0 : 2 * unit / clockUnits.day),
    };
}

const byNumber = (a: number, b: number): number => a - b;

/**
 * What a chart is zoomed along, from its scene laid out whole, or `null` where there is nothing to zoom: circles have no axis, columns are read together, and Parts, Flows, Nodes and dials stand along none, and Stages are read together. `seen` is how far the chart
 * was seen to reach before it was narrowed, which a definition read again for the range alone does not say (ADR-0344).
 */
export function zoomAxesOf(definition: ChartDefinition, view: ChartView, whole: ChartScene, seen: Stretch | null): ZoomAxes | null {
    if (whole.round !== null || whole.profiles !== null || standsAlongNone(whole) || whole.panels.length === 0) {
        return null;
    }
    const axis = axisOf(definition, view);
    const along = alongOf(definition, axis, whole, seen);
    const [panel] = whole.panels;
    const left = whole.scatter && whole.panels.length === 1 && panel !== undefined ? panel.left : null;
    const up = left === null || !(left.max > left.min) ? null : new ZoomAxis({ ends: { from: left.min, to: left.max }, stops: [], cells: false, partial: false, ...freely({ from: left.min, to: left.max }, left.logarithmic, null) });
    return along.isZoomable ? { along, up } : null;
}

function alongOf({ series }: ChartDefinition, axis: ChartAxis, whole: ChartScene, seen: Stretch | null): ZoomAxis {
    const own = { from: whole.xFrom, to: whole.xTo };
    const partial = seen !== null && (seen.from < own.from || seen.to > own.to);
    const ends = partial ? { from: Math.min(seen.from, own.from), to: Math.max(seen.to, own.to) } : own;
    const clock = axis.values === 'dates' ? axis.clock : null;
    if (whole.scatter || series.some(s => s.sampler !== undefined)) {
        return new ZoomAxis({ ends, stops: [], cells: false, partial: false, ...freely(ends, whole.logarithmicX, clock) });
    }
    const cells = (stops: readonly Stop[]): ZoomAxis => new ZoomAxis({ ends, stops, cells: true, partial: false, narrowest: 0, written: itself });
    if (axis.effectiveScale === 'categories') {
        // Every name there is, a value under it or not.
        const names = axis.values === 'labels' ? axis.labels.map((_, i) => i) : axis.named.map(([x]) => x).toSorted(byNumber);
        const slots = new Slots(names, axis.packed ? placesTaken(series) : () => 1);
        return cells(names.map(x => {
            const [from, to] = defined(slots.roomOf(x), `the place of ${String(x)}`);
            return { values: { from: x, to: x }, room: { from, to } };
        }));
    }
    const { binWidth } = axis;
    if (binWidth !== undefined) {
        return cells(whole.positions.map(([x]) => x).toSorted(byNumber).map(x => {
            const [from, to] = edgesOf(x, binWidth);
            return { values: { from, to }, room: { from, to } };
        }));
    }
    if (whole.heatMap !== null) {
        // The columns' own positions, which the whole map may draw several of in one pixel (ADR-0906).
        const at = [...new Set(series.flatMap(s => s.points.map(p => p.x)))].toSorted(byNumber);
        const half = at.slice(1).reduce((least, x, i) => Math.min(least, (x - elementAt(at, i)) / 2), Infinity);
        const room = Number.isFinite(half) ? half : 0.5;
        return cells(at.map(x => ({ values: { from: x, to: x }, room: { from: x - room, to: x + room } })));
    }
    const { even, written, narrowest } = freely(ends, whole.logarithmicX, clock);
    // Tasks begin and end anywhere, and a range of days is whole days (ADR-0962).
    if (whole.tasks !== null) {
        return clock === 'day' ? cells(Array.from({ length: Math.floor(ends.to - ends.from) + 1 }, (_, i) => ends.from + i).map(x => ({ values: { from: x, to: x }, room: { from: x - 0.5, to: x + 0.5 } })))
            : new ZoomAxis({ ends, stops: [], cells: false, partial: false, even, written, narrowest });
    }
    const stops = whole.positions.map(([x]) => x).toSorted(byNumber).map(x => ({ values: { from: x, to: x }, room: { from: even(x), to: even(x) } }));
    return new ZoomAxis({ ends, stops, cells: false, partial, even, written, narrowest });
}

/** A range as a chart is narrowed to it, in its axes' own values; an end left out is the data's own. */
interface Narrowed {
    readonly from?: number;
    readonly to?: number;
    readonly yFrom?: number;
    readonly yTo?: number;
}

/** The window `range` shows in `scene`. An axis up that nobody narrowed shows what fits the positions shown, and is stretched from there. */
export function windowIn({ along, up }: ZoomAxes, range: Narrowed | null, scene: ChartScene): ZoomWindow {
    if (range === null) {
        return { along: along.whole, up: up === null ? null : up.whole };
    }
    const left = scene.panels[0]?.left;
    return {
        along: along.windowOf(range.from, range.to),
        up: up === null ? null : up.windowOf(range.yFrom ?? left?.min, range.yTo ?? left?.max),
    };
}

/**
 * The window a gesture came to and `range` was cut from, on the axes there are now: finer than the range says, so that small steps add up while the data goes
 * on arriving under them (ADR-0938).
 */
export function windowOn({ along, up }: ZoomAxes, came: { readonly axes: ZoomAxes; readonly window: ZoomWindow }, range: Narrowed | null): ZoomWindow {
    const { axes: before, window } = came;
    const isOpen = (end: keyof Narrowed): boolean => range === null || range[end] === undefined;
    return {
        along: along.goneOn(before.along, window.along, { from: isOpen('from'), to: isOpen('to') }),
        up: up === null || before.up === null || window.up === null ? null : up.goneOn(before.up, window.up, { from: isOpen('yFrom'), to: isOpen('yTo') }),
    };
}

/** The range `window` shows, or `null` for everything there is; what `held` narrows of an axis up that is not zoomed stays. */
export function rangeIn({ along, up }: ZoomAxes, window: ZoomWindow, held: Narrowed | null): Narrowed | null {
    const across = along.rangeOf(window.along);
    const upward = up === null || window.up === null ? null : up.rangeOf(window.up);
    const { yFrom, yTo }: Narrowed = up !== null ? (upward === null ? {} : { yFrom: upward.from, yTo: upward.to }) : held === null ? {} : held;
    const range = { ...(across === null ? {} : across), ...(yFrom === undefined ? {} : { yFrom }), ...(yTo === undefined ? {} : { yTo }) };
    return Object.keys(range).length === 0 ? null : range;
}

/** How far along each axis a chart is zoomed on a pixel stands, from 0 at its first end to 1 at its last. */
export interface ZoomShares {
    readonly along: number;
    readonly up: number;
}

/** How far along the axes of `scene` the pixel `x` across it and `y` down it stands; one beyond the plot is taken to its edge. */
export function sharesAt({ along, up }: ZoomAxes, scene: ChartScene, { x, y }: { readonly x: number; readonly y: number }): ZoomShares {
    const { plot, left } = elementAt(scene.panels, 0);
    const inset = along.isOfCells ? 0 : scene.xInset;
    const [start, length] = scene.down ? [plot.y, plot.height] : [plot.x, plot.width];
    const share = shareOf((scene.down ? y : x) - start - inset, length - 2 * inset);
    return { along: scene.rises ? 1 - share : share, up: up === null || left === null ? 0.5 : shareUp(left, plot, x, y) };
}

const shareOf = (part: number, length: number): number => (length <= 0 ? 0.5 : clamp(part / length, 0, 1));

const shareUp = ({ lies }: VerticalAxis, plot: ChartScene['panels'][number]['plot'], x: number, y: number): number =>
    (lies ? shareOf(x - plot.x, plot.width) : shareOf(plot.y + plot.height - y, plot.height));

/** How long the axis of the positions is drawn, in pixels, and which way it runs: 1 with the pixels, -1 against them. */
export function runOf({ along }: ZoomAxes, scene: ChartScene): { readonly length: number; readonly way: 1 | -1 } {
    const { plot } = elementAt(scene.panels, 0);
    return { length: Math.max(1, (scene.down ? plot.height : plot.width) - (along.isOfCells ? 0 : 2 * scene.xInset)), way: scene.rises ? -1 : 1 };
}
