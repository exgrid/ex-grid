// The stretches a vertical axis leaves out (ADR-0945): why one is refused, where one the chart chooses lies, and where a value stands on what is left. The port of the
// C# engine's `AxisBreaks`, held to it by the shared cases under `tests/cases/`.
import type { AxisBreak, ChartSeries, HeatMap } from './model';
import { elementAt } from './must';
import { greatest, least, roundToDigits } from './numbers';
import type { nice } from './ticks';
import { toNumber } from './values';

/** A stretch of an axis that is left out, by the values it runs between. */
export interface LeftOut {
    /** The last value of the axis before it. */
    readonly from: number;
    /** The first value after it. */
    readonly to: number;
}

/** What of an axis a value's place on it depends on. */
export interface BrokenAxis {
    readonly min: number;
    readonly max: number;
    /** What it leaves out, the lowest first. */
    readonly leftOut: readonly LeftOut[];
    /** The pixels a break takes, where the plot has room for them. */
    readonly gap: number;
}

/** A break that is not drawn, and a value that stands inside it. */
export interface Unbroken extends LeftOut {
    readonly value: number;
}

/** What an axis that may be broken shows. */
export interface ScaleToBreak {
    readonly lo: number;
    readonly hi: number;
    /** Whether it runs from `lo` to `hi` and no further, as one a rectangle narrowed does. */
    readonly exact: boolean;
    /** Every value that stands on it, in any order. */
    readonly values: readonly number[];
    /** The labels at points on it, and how many pixels past its point each reaches. */
    readonly labels: readonly { readonly side: string; readonly height: number; readonly room: number }[];
    /** The plot's pixels along it. */
    readonly length: number;
    /** The pixels a break takes. */
    readonly gap: number;
    /** How many steps it is divided into, about. */
    readonly count: number;
    /** How a step is chosen. */
    readonly round: typeof nice;
}

/** An axis with its breaks, before it is placed. */
export interface BrokenScale {
    readonly lo: number;
    readonly hi: number;
    readonly step: number;
    readonly leftOut: readonly LeftOut[];
}

// A stretch no value stands in, between the values on either side of it. One the Consumer wrote ends where it was written.
interface Stretch {
    readonly below: number;
    readonly above: number;
    readonly written: boolean;
}

/** The most stretches the chart leaves out by itself. */
const mostChosen = 2;

/** Why a chart cannot leave out what `breaks` ask, or `undefined`. */
export function breaksRefusal(breaks: readonly AxisBreak[], series: readonly ChartSeries[], heat: HeatMap | undefined): string | undefined {
    if (breaks.length > 0 && heat !== undefined) {
        return 'An axis break leaves out a stretch of a vertical axis, and a heat map has none its values stand on.';
    }
    const seen = new Map<string, AxisBreak[]>();
    for (const b of breaks) {
        const { axis = 'left', panel = '', from, to } = b;
        const where = `the ${axis} axis${panel === '' ? '' : ` of the panel '${panel}'`}`;
        const own = series.filter(s => s.panel === panel && s.axis === axis);
        if (own.length === 0) {
            return `A break is asked for on ${where}, which no series reads on.`;
        }
        if (series.some(s => s.panel === panel && s.axis !== axis)) {
            return `A break is asked for on ${where}, and series read on the other axis beside it: the break runs across the plot, and they leave nothing out.`;
        }
        if (own.some(s => s.mirrored)) {
            return `A break is asked for on ${where}, whose bars stand back to back to be compared by their length: neither side leaves anything out.`;
        }
        if (own.some(s => s.share)) {
            return `A break is asked for on ${where}, which is one of shares: a whole with a piece left out is not one.`;
        }
        if ((from === undefined) !== (to === undefined)) {
            return `A break on ${where} has one end: it runs from a value to a value, or has neither and the chart leaves out the widest stretch nothing stands in.`;
        }
        if (from !== undefined && to !== undefined && !(Number.isFinite(toNumber(from)) && Number.isFinite(toNumber(to)) && toNumber(from) < toNumber(to))) {
            return `A break on ${where} ends before it starts, or where it does.`;
        }
        const key = `${axis}/${panel}`;
        const others = seen.get(key);
        if (others !== undefined && [b, ...others].some(o => o.from === undefined)) {
            return `Of the breaks on ${where}, one says no ends: the chart chooses them all, or none.`;
        }
        if (others?.some(o => overlaps(o, b)) === true) {
            return `Two breaks on ${where} overlap.`;
        }
        seen.set(key, others === undefined ? [b] : [...others, b]);
    }
    return undefined;
}

// Whether two breaks that both have ends share a part of the axis, or meet with nothing between them.
const overlaps = (a: AxisBreak, b: AxisBreak): boolean => a.from !== undefined && a.to !== undefined && b.from !== undefined && b.to !== undefined
    && toNumber(a.from) <= toNumber(b.to) && toNumber(b.from) <= toNumber(a.to);

/** The axis with the breaks asked for on it, or `null` where it is whole; and those that are not drawn because a value stands inside. */
export function broken(asked: readonly AxisBreak[], scale: ScaleToBreak): { readonly scale: BrokenScale | null; readonly unbroken: readonly Unbroken[] } {
    const unbroken: Unbroken[] = [];
    const written: Stretch[] = [];
    for (const { from, to } of asked) {
        if (from === undefined || to === undefined) {
            return { scale: chosen(scale), unbroken };
        }
        const [below, above] = [toNumber(from), toNumber(to)];
        const value = scale.values.find(v => v > below && v < above);
        if (value !== undefined) {
            unbroken.push(Object.freeze({ from: below, to: above, value }));
        } else if (scale.lo <= below && scale.hi >= above) {
            written.push({ below, above, written: true });
        }
    }
    return { scale: written.length === 0 ? null : fitted(scale, written.toSorted((a, b) => a.below - b.below)), unbroken };
}

// The widest stretch nothing stands in, and the widest of what is left with it, as many as each double the height of the rest: a value half way up keeps one alone
// from doing so, and two may still.
function chosen(scale: ScaleToBreak): BrokenScale | null {
    let taken: readonly Stretch[] = [];
    let best: BrokenScale | null = null;
    // The most that may be left with the next: half of what the best so far leaves, for each stretch more.
    let most = scale.hi - scale.lo;
    while (taken.length < mostChosen && scale.length >= 4 * scale.gap * (taken.length + 1)) {
        const next = widest(scale, taken);
        if (next === null) {
            break;
        }
        taken = [...taken, next].toSorted((a, b) => a.below - b.below);
        most /= 2;
        const made = fitted(scale, taken);
        const left = made === null ? Infinity : made.hi - made.lo - leftOutOf(made.leftOut);
        if (left <= most) {
            [best, most] = [made, left];
        }
    }
    return best;
}

// How many parts what is left of an axis is searched in. A stretch wider than one of them is found whole, and none narrower doubles the height of the rest.
const searched = 16;

// The widest stretch nothing stands in of what is left without those taken, in one pass over the values: the lowest and the highest of each sixteenth of it say what
// lies between two of them. `null` where none is wider than that.
function widest({ lo, hi, values }: ScaleToBreak, taken: readonly Stretch[]): Stretch | null {
    const kept = hi - lo - widthOf(taken);
    const without = (v: number): number => taken.reduce((left, { below, above }) => (v >= above ? left - (above - below) : left), v) - lo;
    const [lows, highs] = [Array.from({ length: searched }, () => Infinity), Array.from({ length: searched }, () => -Infinity)];
    const take = (v: number): void => {
        const part = Math.max(0, Math.min(searched - 1, Math.floor(without(v) / kept * searched)));
        lows[part] = Math.min(elementAt(lows, part), v);
        highs[part] = Math.max(elementAt(highs, part), v);
    };
    if (!(kept > 0)) {
        return null;
    }
    take(lo);
    take(hi);
    values.forEach(take);
    let [found, width]: [Stretch | null, number] = [null, kept / searched];
    let below = lo;
    lows.forEach((low, part) => {
        if (low === Infinity) {
            return;
        }
        const apart = without(low) - without(below);
        if (apart > width) {
            [found, width] = [{ below, above: low, written: false }, apart];
        }
        below = elementAt(highs, part);
    });
    return found;
}

const widthOf = (stretches: readonly Stretch[]): number => stretches.reduce((sum, { below, above }) => sum + (above - below), 0);

const leftOutOf = (leftOut: readonly LeftOut[]): number => leftOut.reduce((sum, { from, to }) => sum + (to - from), 0);

// The axis without `stretches`, on round steps of what is left, with half a step and room for the labels between a value and a break; `null` where nothing would
// be left out of it so.
function fitted({ lo, hi, exact, labels, length, gap, count, round }: ScaleToBreak, stretches: readonly Stretch[]): BrokenScale | null {
    let kept = hi - lo - widthOf(stretches);
    if (!(kept > 0)) {
        return null;
    }
    // The values that stand on each part of the axis, from its first to its last.
    const parts = Array.from({ length: stretches.length + 1 }, (_, i) =>
        [i === 0 ? lo : elementAt(stretches, i - 1).above, i === stretches.length ? hi : elementAt(stretches, i).below] as const);
    const room = length - gapOn(length, gap, stretches.length) * stretches.length;
    let made: BrokenScale | null = null;
    // Room for a label makes every pixel worth more, so it is asked for again; three times settles it.
    for (let i = 0; i < 3; i++) {
        const { step } = round(0, kept, count);
        if (step < greatest([Math.abs(lo), Math.abs(hi)]) * 1e-9) {
            return null;
        }
        const pixel = kept / room;
        const reaches = parts.map(([first, last], k) => {
            const own = labels.filter(l => l.height >= first && l.height <= last);
            return [
                least([k === 0 ? first : first - step / 2, ...own.filter(l => l.side === 'below').map(l => l.height - l.room * pixel)]),
                greatest([k === stretches.length ? last : last + step / 2, ...own.filter(l => l.side === 'above').map(l => l.height + l.room * pixel)]),
            ] as const;
        });
        const [foot, top] = [elementAt(reaches, 0)[0], elementAt(reaches, stretches.length)[1]];
        // Never past zero for a label's sake.
        const min = exact ? lo : down(lo >= 0 ? Math.max(0, foot) : foot, step);
        const max = exact ? hi : up(hi <= 0 ? Math.min(0, top) : top, step);
        const leftOut = stretches.map((s, k): LeftOut => Object.freeze(s.written ? { from: s.below, to: s.above }
            : { from: up(elementAt(reaches, k)[1], step), to: down(elementAt(reaches, k + 1)[0], step) }));
        if (leftOut.some(b => !(b.from < b.to))) {
            return null;
        }
        made = Object.freeze({ lo: min, hi: max, step, leftOut: Object.freeze(leftOut) });
        kept = max - min - leftOutOf(leftOut);
    }
    return made;
}

// The multiple of `step` at or below `value`, and the one at or above it.
const down = (value: number, step: number): number => roundToDigits(Math.floor(value / step + 1e-9) * step, 12) + 0;
const up = (value: number, step: number): number => roundToDigits(Math.ceil(value / step - 1e-9) * step, 12) + 0;

/** The pixels each of `breaks` breaks takes of an axis `length` long: half of it between them at the most. */
export const gapOn = (length: number, gap: number, breaks: number): number => (breaks === 0 ? 0 : Math.min(gap, length / 2 / breaks));

/** What one pixel of an axis `length` long is worth, on either side of its breaks. */
export function worthOf({ min, max, leftOut, gap }: BrokenAxis, length: number): number {
    return (max - min - leftOutOf(leftOut)) / (length - gapOn(length, gap, leftOut.length) * leftOut.length);
}

/** Whether `value` stands inside a break, where the axis shows none. */
export const isLeftOut = ({ leftOut }: Pick<BrokenAxis, 'leftOut'>, value: number): boolean => leftOut.some(b => value > b.from && value < b.to);

/** How many pixels from its foot `value` stands on an axis `length` long; one inside a break stands inside its gap. */
export function alongOf(axis: BrokenAxis, value: number, length: number): number {
    const { min, leftOut, gap } = axis;
    const [each, worth] = [gapOn(length, gap, leftOut.length), worthOf(axis, length)];
    let [without, gaps] = [0, 0];
    for (const { from, to } of leftOut) {
        if (value > from) {
            const share = value >= to ? 1 : (value - from) / (to - from);
            without += share * (to - from);
            gaps += share * each;
        }
    }
    return (value - min - without) / worth + gaps;
}

/** The value `along` pixels from the foot of an axis `length` long. */
export function valueAlong(axis: BrokenAxis, along: number, length: number): number {
    const { min, leftOut, gap } = axis;
    const [each, worth] = [gapOn(length, gap, leftOut.length), worthOf(axis, length)];
    let [value, pixel] = [min, 0];
    for (const { from, to } of leftOut) {
        const start = pixel + (from - value) / worth;
        if (along <= start) {
            break;
        }
        if (along < start + each) {
            return from + (along - start) / each * (to - from);
        }
        [value, pixel] = [to, start + each];
    }
    return value + (along - pixel) * worth;
}
