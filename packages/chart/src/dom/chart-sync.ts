// Charts read and narrowed together (ADR-0932). A Chart Sync is a thing the page makes and hands to each chart that belongs together, so two components'
// charts are never joined by a name they both chose (ADR-0018). What crosses is said in the terms of the axis it was made on, never in pixels, and each
// chart finds it on its own: a reading at its own nearest position, a range over the same positions. Nothing of it leaves the browser.
import { atMoment } from '../day-numbers';
import type { AxisValues, ChartAxis, ChartPeriod } from '../model';
import { isOfPieces, type ChartScene } from '../scene';
import { labelName } from '../values';
import { lastOfDay } from './range-text';

/** A position read on one chart of a Chart Sync, on that chart's axis. */
export interface SharedReading {
    readonly axis: ChartAxis;
    readonly position: number;
}

/** A range one chart of a Chart Sync was narrowed to, on that chart's axis; an end left out is the data's own. */
export interface SharedRange {
    readonly axis: ChartAxis;
    readonly from?: number;
    readonly to?: number;
    /** The period it is, which each counts from the latest end among them (ADR-0939), in place of the ends. */
    readonly period?: ChartPeriod;
}

/** A chart as its Chart Sync reaches it. */
export interface SyncedChart {
    /** Another chart whose axis holds `values` reads there now, or none does. */
    readonly follow: (values: AxisValues, reading: SharedReading | null) => void;
    /** Another chart was narrowed to there, or returned to the whole; `told` once its gesture is over, and until then only shown (ADR-0933). */
    readonly narrowWith: (range: SharedRange | null, told: boolean) => void;
    /** The range shown is told to its page now, where it has not been. */
    readonly settle: () => void;
    /** Where its data end, on an axis of dates; `null` on any other, and where it holds none. */
    readonly lastDate: () => number | null;
    /** The data of one of them may end elsewhere now: a period is counted again (ADR-0939). */
    readonly recount: () => void;
}

/** What a Chart Sync holds: its charts, and what is read on them, one reading for those whose axes hold the same values. */
export class SyncGroup {
    readonly #charts = new Set<SyncedChart>();
    readonly #readings = new Map<AxisValues, { readonly leader: SyncedChart; readonly reading: SharedReading }>();
    // The chart whose user is zooming or moving it, and has not been heard to stop (ADR-0933).
    #zoomed: SyncedChart | null = null;

    /** What is read on the charts whose axes hold `values`. */
    readingOf(values: AxisValues): SharedReading | null {
        const held = this.#readings.get(values);
        return held === undefined ? null : held.reading;
    }

    /** Takes a chart in, with which the data of the group may end later. */
    join(chart: SyncedChart): void {
        this.#charts.add(chart);
        this.recount(chart);
    }

    /** The latest day or moment any of its charts holds, from which a period is counted on each (ADR-0939). */
    get lastDate(): number | null {
        return [...this.#charts].reduce<number | null>((latest, chart) => {
            const last = chart.lastDate();
            return last === null || (latest !== null && last <= latest) ? latest : last;
        }, null);
    }

    /** The data of `chart` changed, or it came or went: the others count their periods again. */
    recount(chart: SyncedChart): void {
        for (const other of this.#charts) {
            if (other !== chart) {
                other.recount();
            }
        }
    }

    /** Takes a chart out; what it was reading is let go of, and where it was being zoomed the others stand where it left them, and say so. */
    leave(chart: SyncedChart): void {
        this.read(chart, null);
        this.#charts.delete(chart);
        this.end(chart);
        this.recount(chart);
    }

    /** `chart` reads there, and the others show it; or it reads nothing, which matters only where the reading was its own. */
    read(chart: SyncedChart, reading: SharedReading | null): void {
        for (const [values, { leader }] of this.#readings) {
            if (leader === chart && (reading === null || reading.axis.values !== values)) {
                this.#readings.delete(values);
                this.#tell(chart, values, null);
            }
        }
        if (reading === null) {
            return;
        }
        const { values } = reading.axis;
        const held = this.#readings.get(values);
        if (held === undefined || held.leader !== chart || held.reading.axis !== reading.axis || held.reading.position !== reading.position) {
            this.#readings.set(values, { leader: chart, reading });
            this.#tell(chart, values, reading);
        }
    }

    // One of those told may answer with a reading of its own, of a pointer that rests over it: the others have heard that by then, and hear this no more.
    #tell(chart: SyncedChart, values: AxisValues, reading: SharedReading | null): void {
        for (const other of this.#charts) {
            if (this.readingOf(values) !== reading) {
                return;
            }
            if (other !== chart) {
                other.follow(values, reading);
            }
        }
    }

    /** `chart` is about to be narrowed: a gesture on another is over with that, and is told before anything of this one is. */
    lead(chart: SyncedChart): void {
        const zoomed = this.#zoomed;
        if (zoomed !== null && zoomed !== chart) {
            this.#zoomed = null;
            zoomed.settle();
        }
    }

    /** The gesture on `chart` is over, with nothing of its own to tell: the others say where they stand, where that is not what they were told last. */
    end(chart: SyncedChart): void {
        if (this.#zoomed === chart) {
            this.#zoomed = null;
            for (const other of this.#charts) {
                if (other !== chart) {
                    other.settle();
                }
            }
        }
    }

    /** `chart` was narrowed there by its user, or returned to the whole, and the others with it: `told`, or only shown while the gesture lasts. */
    narrow(chart: SyncedChart, range: SharedRange | null, told: boolean): void {
        if (!this.#charts.has(chart)) {
            return;
        }
        this.#zoomed = told ? null : chart;
        for (const other of this.#charts) {
            if (other !== chart) {
                other.narrowWith(range, told);
            }
        }
    }
}

let groupIn: (sync: ChartSync) => SyncGroup;

/**
 * Charts read and narrowed together (ADR-0932): make one, and hand the same one to each chart that belongs together, as its `sync`. What is read on one, by
 * the pointer, a key or a tap, is shown on the others at the same position, and a range narrowed on one narrows the others.
 */
export class ChartSync {
    readonly #group = new SyncGroup();

    static {
        groupIn = sync => sync.#group;
    }
}

/** What a Chart Sync holds, which its page cannot reach. */
export const groupOf = (sync: ChartSync): SyncGroup => groupIn(sync);

/** Whether a chart is read along its axis, a position at a time, and not a mark, a cell or a slice at a time. */
export const isReadAlong = (scene: ChartScene): boolean => !scene.scatter && scene.round === null && scene.heatMap === null && !isOfPieces(scene);

/** Whether one of two Dates axes holds days and the other the moments in them, so that they meet by the day (ADR-0816). */
const meetByDay = (a: ChartAxis, b: ChartAxis): boolean => a.values === 'dates' && (a.clock === 'day') !== (b.clock === 'day');

const namesOf = (axis: ChartAxis): readonly string[] => axis.labels.map((_, i) => labelName(axis, i));

/**
 * The index in `scene.positions` that a reading elsewhere has here: the same name on an axis of names, and otherwise the nearest position; -1 where the
 * chart ends before it, or has no such name, or two. A day read among moments is that day's last, as a day's figure is what it ended on.
 */
export function indexRead({ axis: theirs, position }: SharedReading, axis: ChartAxis, { positions, logarithmicX }: ChartScene): number {
    if (axis.values === 'labels') {
        const name = labelName(theirs, position);
        const [here, there] = [namesOf(axis), namesOf(theirs)];
        const at = here.indexOf(name);
        return at < 0 || here.lastIndexOf(name) !== at || there.indexOf(name) !== there.lastIndexOf(name) ? -1 : positions.findIndex(([own]) => own === at);
    }
    const met = meetByDay(theirs, axis) ? Math.floor : logarithmicX ? Math.log : (x: number): number => x;
    const x = met(position);
    let [nearest, away, least, most] = [-1, Infinity, Infinity, -Infinity];
    for (const [index, [own]] of positions.entries()) {
        const at = met(own);
        // Halfway between two it is the later, as the pointer reads it.
        if (Math.abs(at - x) <= away) {
            [nearest, away] = [index, Math.abs(at - x)];
        }
        [least, most] = [Math.min(least, at), Math.max(most, at)];
    }
    return x < least || x > most ? -1 : nearest;
}

/** The range here that another chart's is, or `undefined` where this axis has none that would be the same. */
export function rangeHere({ axis: theirs, from, to }: SharedRange, axis: ChartAxis): { readonly from?: number; readonly to?: number } | undefined {
    if (theirs.values !== axis.values) {
        return undefined;
    }
    if (axis.values === 'labels') {
        const names = namesOf(theirs).filter((_, i) => (from === undefined || i >= from) && (to === undefined || i <= to));
        const here = namesOf(axis);
        const starts = here.flatMap((_, start) => (names.every((name, i) => here[start + i] === name) ? [start] : []));
        const [start] = starts;
        return names.length === 0 || start === undefined || starts.length > 1 ? undefined : { from: start, to: start + names.length - 1 };
    }
    if (!meetByDay(theirs, axis)) {
        return { ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }) };
    }
    // From days to moments, the last day is the whole of it; from moments to days, a day any moment of which is in it.
    const [first, last] = theirs.clock === 'day' ? [Math.ceil, (x: number): number => atMoment(Math.floor(x), lastOfDay[axis.clock])] : [Math.floor, Math.floor];
    return { ...(from === undefined ? {} : { from: first(from) }), ...(to === undefined ? {} : { to: last(to) }) };
}
