// A Level that holds its value between its points (ADR-0944): which point stands at a position, which over a stretch between two, and the stairs
// they make. The port of the C# engine's `Held`, held to it by the shared cases under tests/cases/chart/.
import type { ChartPoint, ChartSeries } from './model';
import { elementAt } from './must';

/** The point a series has its value from at `x`: its own there, or the one a held Level holds; `undefined` where it has none, beyond its first and last too. */
export function pointAt(s: ChartSeries, x: number): { readonly index: number; readonly point: ChartPoint } | undefined {
    const { points, held } = s;
    if (s.kind !== 'level') {
        const own = points.findIndex(p => p.x === x);
        return own < 0 ? undefined : { index: own, point: elementAt(points, own) };
    }
    const after = firstFrom(points, x);
    const index = points[after]?.x === x || held === 'preceding' ? after : after - 1;
    const point = points[index];
    return point === undefined || (point.x !== x && (held === undefined || after === 0 || after === points.length)) ? undefined : { index, point };
}

/** The points of a series from `from` to `to`, and with them what a held Level holds at either end of that stretch, where it has no point of its own. */
export function pointsWithin(s: ChartSeries, from: number, to: number): readonly ChartPoint[] {
    const own = s.points.filter(p => p.x >= from && p.x <= to);
    if (s.held === undefined) {
        return own;
    }
    const end = (x: number): readonly ChartPoint[] => {
        const found = pointAt(s, x);
        return found === undefined || found.point.x === x ? [] : [{ x, y: found.point.y }];
    };
    return [...end(from), ...own, ...(from === to ? [] : end(to))];
}

// The index of the first point at or after `x`: a Level's are in the axis' order.
function firstFrom(points: readonly ChartPoint[], x: number): number {
    let [lo, hi] = [0, points.length];
    while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        [lo, hi] = elementAt(points, mid).x < x ? [mid + 1, hi] : [lo, mid];
    }
    return lo;
}

/** The point whose value a held Level holds all the way from `a` to `b`, between which it has none; `undefined` where it has no value there. */
export function pointOver(s: ChartSeries, a: number, b: number): { readonly index: number; readonly point: ChartPoint } | undefined {
    const over = pointAt(s, s.held === 'preceding' ? b : a);
    // The value of the last point holds until nobody knows when, and of the first since then.
    return over === undefined || over.index === (s.held === 'preceding' ? 0 : s.points.length - 1) ? undefined : over;
}

/** One end of a tread, or the end of a riser: how far along the positions it is, and what holds there. */
export interface Stair<T> {
    readonly at: number;
    readonly held: T;
}

/**
 * The stairs over `count` positions, each run unbroken: `over(k)` holds from position `k` to the next, and `at(k)` is what stands at `k` itself, to which a
 * run that ends or begins there still rises. Either is `undefined` where nothing does.
 */
export function stairs<T>(count: number, over: (k: number) => T | undefined, at: (k: number) => T | undefined): readonly (readonly Stair<T>[])[] {
    const runs: Stair<T>[][] = [];
    let run: Stair<T>[] = [];
    const add = (k: number, held: T | undefined): void => {
        const last = run.at(-1);
        if (held !== undefined && !(last?.at === k && last.held === held)) {
            run.push(Object.freeze({ at: k, held }));
        }
    };
    for (let k = 0; k < count - 1; k++) {
        const tread = over(k);
        if (tread !== undefined) {
            if (run.length === 0) {
                add(k, at(k));
            }
            add(k, tread);
            add(k + 1, tread);
        }
        if (run.length > 0 && (tread === undefined || k === count - 2)) {
            const end = tread === undefined ? k : k + 1;
            add(end, at(end));
            runs.push(run);
            run = [];
        }
    }
    return runs;
}

/** The positions of `xs`, in order, that lie from `from` to `to`, and with them an end that cuts a stretch between two. */
export function cutTo(xs: readonly number[], from: number, to: number): readonly number[] {
    const [first, last] = [xs[0], xs.at(-1)];
    if (first === undefined || last === undefined) {
        return [];
    }
    const [lo, hi] = [Math.max(from, first), Math.min(to, last)];
    return lo > hi ? [] : [...new Set([lo, ...xs.filter(x => x > lo && x < hi), hi])];
}

// A point's value, and nothing where it has none.
const said = (found: ReturnType<typeof pointAt>): NonNullable<ChartPoint['y']> | undefined => (found === undefined || found.point.y === null ? undefined : found.point.y);

/** The stairs of a held Level from `from` to `to`, in its own values. */
export function stairsOf(s: ChartSeries, from: number, to: number): readonly (readonly ChartPoint[])[] {
    const xs = cutTo(s.points.map(p => p.x), from, to);
    return stairs(xs.length, k => said(pointOver(s, elementAt(xs, k), elementAt(xs, k + 1))), k => said(pointAt(s, elementAt(xs, k))))
        .map(run => run.map(({ at, held }) => ({ x: elementAt(xs, at), y: held })));
}

/** Why a series cannot hold its value as it says it does (ADR-0944), or `undefined`. */
export function heldRefusal(s: ChartSeries, axis: { readonly values: string }): string | undefined {
    if (s.held === undefined) {
        return undefined;
    }
    if (s.kind !== 'level') {
        return `'${s.name}' holds its value between its points, which only a Level does${s.kind === 'rateOverInterval' || s.kind === 'amountPerPeriod' ? ': the interval of its steps is said by step' : ''}.`;
    }
    if (axis.values === 'labels') {
        return `'${s.name}' holds its value between its points, and between two names there is nothing to hold it over.`;
    }
    if (s.sampler !== undefined) {
        return `'${s.name}' holds its value between its points, and is a function, which has a value everywhere.`;
    }
    if (s.interpolated || s.segments.length > 0) {
        return `'${s.name}' holds its value between its points, and is interpolated or has segments, whose curve is another value there.`;
    }
    return s.interval === undefined ? undefined : `'${s.name}' holds its value between its points, and has an interval, which is known at the points alone.`;
}
