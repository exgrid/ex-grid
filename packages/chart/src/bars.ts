// An Amount's bars (ADR-0750): where each stands in the vertical axis' units, from zero or on top of the others
// of its Stack, the place each has beside the others at a position, a Change's among them (ADR-0751), and what a
// Stack adds up to. No pixel is read
// here; the scene places what this says. The port of the C# engine's `Bars`, held to it by the shared cases under
// tests/cases/chart/.
import { GridSummaryCells } from '@ex-grid/core';
import type { ChartAxis, ChartSeries, ChartValue, SeriesKind } from './model';
import { reachOfValue } from './back-to-back';
import { pointAt } from './held';
import { elementAt } from './must';
import { Shares } from './shares';
import { standingLevels } from './stacked-areas';
import { ChartRefusedError, toNumber, writePosition } from './values';

/** What a bar stands for: an Amount's value, or a step of a Change's walk (ADR-0751). */
export type BarRole = 'amount' | 'rise' | 'fall' | 'unchanged' | 'total';

/** Whether a series is drawn as bars: an Amount or a Change. */
export const isBars = (s: { readonly kind: SeriesKind }): boolean => s.kind === 'amount' || s.kind === 'change';

/** Whether a series takes a place beside the others at a position (ADR-0750): as bars, as a Distribution's boxes (ADR-0907), or as Spans (ADR-0908). */
export const standsBeside = (s: { readonly kind: SeriesKind }): boolean => isBars(s) || s.kind === 'distribution' || s.kind === 'span';

/** An Amount's bar in the axes' units (ADR-0750), from zero or from the values under it in its Stack, or a step of a
 * Change's walk (ADR-0751). */
export interface DrawnBar {
    /** The position across. */
    readonly x: number;
    /** The height it starts at: zero, or where its Stack has reached. */
    readonly base: number;
    /** The height it ends at. */
    readonly end: number;
    /** The index of the series' point it stands for. */
    readonly point: number;
    /** What it stands for. */
    readonly role: BarRole;
}

/** The Amounts, or the Levels (ADR-0900), of one panel that name one Stack, in the definition's order (ADR-0750). */
export interface Stack {
    /** The Stack's name. */
    readonly name: string;
    /** What its series are, as its first is: a Stack of both is refused. */
    readonly kind: 'amount' | 'level';
    /** Its series. */
    readonly members: readonly ChartSeries[];
    /** What its shares are of, where it is drawn in them (ADR-0901); absent where it is drawn in its values. */
    readonly shares?: Shares;
}

/** What a Stack holds at one position (ADR-0750). */
export interface StackAt {
    /** The position across. */
    readonly x: number;
    /** What its series add up to, or `null` where one of them has no value, or back to back no bar (ADR-0955): a missing value is not a zero. */
    readonly total: ChartValue | null;
    /** The names of the series that have none there. */
    readonly missing: readonly string[];
    /** Whether values of both signs stand there, so that no bar ends at the total. */
    readonly mixed: boolean;
}

interface Reached {
    up: number;
    down: number;
}

/** The Stacks among `members`, the series of one panel, in the order each is first named. `all` is every series the definition has, which a share is of. */
export const stacksOf = (members: readonly ChartSeries[], all: readonly ChartSeries[]): readonly Stack[] => stacksIn(members).map(stack => {
    const { share, panel } = elementAt(stack.members, 0);
    return share ? Object.freeze({ ...stack, shares: new Shares({ ...stack, members: all.filter(s => s.panel === panel && s.stack === stack.name) }) }) : stack;
});

// The Stacks among `members`, in their values.
function stacksIn(members: readonly ChartSeries[]): readonly Stack[] {
    const stacks = new Map<string, { readonly kind: Stack['kind']; readonly held: ChartSeries[] }>();
    for (const s of members) {
        if ((s.kind !== 'amount' && s.kind !== 'level') || s.stack === undefined) {
            continue;
        }
        const stack = stacks.get(s.stack);
        if (stack === undefined) {
            stacks.set(s.stack, { kind: s.kind, held: [s] });
        } else {
            stack.held.push(s);
        }
    }
    return Object.freeze([...stacks].map(([name, { kind, held }]) => Object.freeze({ name, kind, members: Object.freeze(held) })));
}

/** The Stack `s` stands in among `visible`, or `undefined` where it stands in none. */
export const stackOf = (visible: readonly ChartSeries[], s: ChartSeries, all: readonly ChartSeries[]): Stack | undefined =>
    (s.stack === undefined ? undefined : stacksOf(visible.filter(o => o.panel === s.panel && o.stack === s.stack), all)[0]);

/** Each Amount's bars by its identity, in its points' order: positive values up from zero and negative ones down
 * from it, each on what the earlier series of its Stack, one of `stacks`, reached there. A missing value is no bar, and a mirrored
 * Amount's bars run down (ADR-0955). */
export function barsOf(members: readonly ChartSeries[], stacks: readonly Stack[]): ReadonlyMap<string, readonly DrawnBar[]> {
    const reachedIn = new Map<string, Map<number, Reached>>();
    const bars = new Map<string, readonly DrawnBar[]>();
    for (const s of members) {
        if (s.kind !== 'amount') {
            continue;
        }
        const wholes = s.stack === undefined ? undefined : stacks.find(k => k.name === s.stack)?.shares?.wholes;
        let reached = s.stack === undefined ? new Map<number, Reached>() : reachedIn.get(s.stack);
        if (reached === undefined) {
            reached = new Map();
        }
        if (s.stack !== undefined) {
            reachedIn.set(s.stack, reached);
        }
        const own: DrawnBar[] = [];
        for (const [point, p] of s.points.entries()) {
            const v = p.y === null ? undefined : reachOfValue(s, toNumber(p.y));
            if (v === undefined) {
                continue;
            }
            let at = reached.get(p.x);
            if (at === undefined) {
                at = { up: 0, down: 0 };
                reached.set(p.x, at);
            }
            const down = s.mirrored || v < 0;
            const under = down ? at.down : at.up;
            const over = under + v;
            if (down) {
                at.down = over;
            } else {
                at.up = over;
            }
            const whole = wholes === undefined ? 1 : wholes.get(p.x);
            // A Stack of shares has none where its whole is not known (ADR-0901). Never "-0".
            if (whole !== undefined) {
                own.push(Object.freeze({ x: p.x, base: under / whole + 0, end: over / whole + 0, point, role: 'amount' }));
            }
        }
        bars.set(s.id, Object.freeze(own));
    }
    return bars;
}

/** The place each Amount, Change, Distribution and Span among `members` has at a position, by its identity, from 0, and how many places
 * there are (ADR-0750): one for each that stands alone, and one a Stack's series share, where the first of them stands. Back to back, each
 * side has its own, the first of one facing the first of the other (ADR-0955). */
export function placesOf(members: readonly ChartSeries[]): { readonly places: ReadonlyMap<string, number>; readonly count: number } {
    const places = new Map<string, number>();
    const stacks = new Map<string, number>();
    let [plain, mirrored] = [0, 0];
    for (const s of members) {
        if (!standsBeside(s)) {
            continue;
        }
        const shared = s.stack === undefined ? undefined : stacks.get(s.stack);
        if (shared !== undefined) {
            places.set(s.id, shared);
            continue;
        }
        const place = s.mirrored ? mirrored++ : plain++;
        if (s.stack !== undefined) {
            stacks.set(s.stack, place);
        }
        places.set(s.id, place);
    }
    return { places, count: Math.max(plain, mirrored) };
}

/** Whether the Levels of a Stack hold their values between their points, which all of them do or none (ADR-0944). */
export const isHeld = (stack: Stack): boolean => stack.members.some(s => s.held !== undefined);

/** Every position any series of a Stack has a point at, in order. */
export const positionsOf = (stack: Stack): readonly number[] => [...new Set(stack.members.flatMap(s => s.points.map(p => p.x)))].toSorted((a, b) => a - b);

/** What `stack` holds at `x`, or `undefined` where none of its series has a value. */
export function stackAt(stack: Stack, x: number): StackAt | undefined {
    const held = new Map<string, ChartValue>();
    for (const s of stack.members) {
        const y = pointAt(s, x)?.point.y;
        if (y !== undefined && y !== null && adds(s, y)) {
            held.set(s.id, y);
        }
    }
    return held.size === 0 ? undefined : holding(stack, x, held);
}

/** What `stack` holds at each position where any of its series has a value, left to right. */
export function stackedAt(stack: Stack): readonly StackAt[] {
    if (isHeld(stack)) {
        return positionsOf(stack).flatMap(x => {
            const at = stackAt(stack, x);
            return at === undefined ? [] : [at];
        });
    }
    const at = new Map<number, Map<string, ChartValue>>();
    for (const s of stack.members) {
        for (const p of s.points) {
            if (p.y === null || !adds(s, p.y)) {
                continue;
            }
            const held = at.get(p.x);
            if (held === undefined) {
                at.set(p.x, new Map([[s.id, p.y]]));
            } else {
                held.set(s.id, p.y);
            }
        }
    }
    return [...at].toSorted(([a], [b]) => a - b).map(([x, held]) => holding(stack, x, held));
}

/** What a series of `stack` lacks where the Stack has no total: a value, or back to back a bar, which a value below zero has none of either (ADR-0955). */
export const lackOf = ({ members }: Stack): 'bar' | 'value' => (members.some(s => s.backToBack) ? 'bar' : 'value');

// Whether a value is a part of its Stack: one below zero is none where bars stand back to back, and leaves the Stack without a total (ADR-0955).
const adds = (s: ChartSeries, value: ChartValue): boolean => reachOfValue(s, toNumber(value)) !== undefined;

function holding(stack: Stack, x: number, held: ReadonlyMap<string, ChartValue>): StackAt {
    const values = [...held.values()];
    const missing = stack.members.filter(s => !held.has(s.id)).map(s => s.name);
    return Object.freeze({
        x,
        total: missing.length > 0 ? null : exactSum(values),
        missing: Object.freeze(missing),
        mixed: values.some(v => toNumber(v) > 0) && values.some(v => toNumber(v) < 0),
    });
}

/** A sum added to one value at a time, as a Selection Summary adds up the cells that hold them (ADR-0130): exactly, 0.1
 * and 0.2 being 0.3, and in Excel's double only where no decimal holds them. */
export class ExactTotal {
    readonly #cells = new GridSummaryCells();
    #none = true;

    /** Adds a value. */
    add(value: ChartValue): void {
        this.#cells.add(value);
        this.#none = false;
    }

    /** What the values added come to; zero where there are none. */
    get value(): ChartValue {
        if (this.#none) {
            return 0;
        }
        const answer = this.#cells.answer(['sum']);
        const sum = answer.kind === 'answered' ? answer.figures.sum : undefined;
        if (sum?.kind !== 'number') {
            throw new Error('Internal: the values of a chart have no sum, which the definition refuses.');
        }
        // A whole number past what a double holds exactly keeps its digits.
        return sum.exact?.scale === 0 && !Number.isSafeInteger(sum.number) ? sum.exact.mantissa : sum.number;
    }
}

/** The exact sum of `values`. */
export function exactSum(values: readonly ChartValue[]): ChartValue {
    const total = new ExactTotal();
    for (const v of values) {
        total.add(v);
    }
    return total.value;
}

/** The narrowest gap between two neighbours of `xs`, or `undefined` for fewer than two different ones. */
export function narrowestGap(xs: Iterable<number>): number | undefined {
    const sorted = [...new Set(xs)].toSorted((a, b) => a - b);
    let gap: number | undefined;
    for (let i = 1; i < sorted.length; i++) {
        const next = elementAt(sorted, i) - elementAt(sorted, i - 1);
        gap = gap === undefined ? next : Math.min(gap, next);
    }
    return gap;
}

/** Why an Amount cannot be drawn as bars, or `undefined` when it can (ADR-0750). */
export function amountRefusal(s: ChartSeries, axis: ChartAxis): string | undefined {
    if (s.stack !== undefined && s.stack.trim() === '') {
        return `'${s.name}' is in a stack with no name; the stack's name is what its total is called.`;
    }
    if (s.share && s.stack === undefined) {
        return `'${s.name}' is drawn as a share, but names no stack: a share is of what its stack comes to.`;
    }
    if (s.kind !== 'amount') {
        return s.stack === undefined || s.kind === 'level' ? undefined
            : `'${s.name}' is in the stack '${s.stack}', but is not an Amount or a Level: a ${s.kind === 'distribution' ? 'box' : s.kind === 'span' ? 'span' : 'rate or a price'} added to another is no quantity.`;
    }
    if (s.fromZero === false) {
        return `'${s.name}' is an Amount, which is always drawn from zero.`;
    }
    if (s.segments.length > 0 || s.interpolated) {
        return `'${s.name}' is an Amount, which is drawn as bars: it is not interpolated and has no segments.`;
    }
    if (s.keys?.marker !== undefined) {
        return `'${s.name}' is an Amount, which is drawn as bars: a marker key has no marker to choose.`;
    }
    const seen = new Set<number>();
    for (const p of s.points) {
        if (!Number.isFinite(p.x)) {
            return `'${s.name}' has an amount at ${String(p.x)}, which is no position.`;
        }
        if (seen.has(p.x)) {
            return `'${s.name}' has two amounts at ${writePosition(axis, p.x)}: add them up, or give them positions of their own.`;
        }
        seen.add(p.x);
    }
    return undefined;
}

/** Refuses a Stack whose series cannot be added up (ADR-0750). */
export function checkStacks(series: readonly ChartSeries[]): void {
    for (const panel of new Set(series.map(s => s.panel))) {
        const members = series.filter(s => s.panel === panel);
        for (const stack of stacksIn(members)) {
            const first = elementAt(stack.members, 0);
            for (const s of stack.members) {
                if (s.kind !== first.kind) {
                    const [amount, level] = s.kind === 'amount' ? [s, first] : [first, s];
                    throw new ChartRefusedError(`The stack '${stack.name}' has '${amount.name}', an Amount, and '${level.name}', a Level: bars and areas do not stand on one another.`);
                }
                if (s.axis !== first.axis) {
                    throw new ChartRefusedError(`The stack '${stack.name}' has '${first.name}' on the ${first.axis} axis and '${s.name}' on the ${s.axis}: one stack is read on one axis.`);
                }
                if (s.mirrored !== first.mirrored) {
                    const [mirrored, plain] = s.mirrored ? [s, first] : [first, s];
                    throw new ChartRefusedError(`The stack '${stack.name}' has '${mirrored.name}', which is mirrored, and '${plain.name}', which is not: a stack runs one way.`);
                }
                if (s.share !== first.share) {
                    const [share, value] = s.share ? [s, first] : [first, s];
                    throw new ChartRefusedError(`The stack '${stack.name}' draws '${share.name}' as a share and '${value.name}' as its value: one stack is read in one of the two.`);
                }
                if (s.held !== first.held) {
                    const [held, other] = s.held === undefined ? [first, s] : [s, first];
                    throw new ChartRefusedError(`The stack '${stack.name}' has '${held.name}', which holds its value ${held.held === 'following' ? 'until its next point' : 'since the point before'}, and '${other.name}', which ${other.held === undefined ? 'does not' : 'holds it the other way'}: between two points they do not add up.`);
                }
                if (s.formatCode !== first.formatCode) {
                    throw new ChartRefusedError(`The stack '${stack.name}' writes '${first.name}' with ${codeName(first)} and '${s.name}' with ${codeName(s)}: series in different units do not add up.`);
                }
            }
            const ends = stack.kind === 'amount' ? [...barsOf(stack.members, [stack]).values()].flat() : [...standingLevels(stack).series.values()].flatMap(s => s.points);
            if (ends.some(b => !Number.isFinite(b.end))) {
                throw new ChartRefusedError(`The stack '${stack.name}' adds up to more than a number holds.`);
            }
        }
        for (const side of ['left', 'right'] as const) {
            const read = members.filter(s => s.axis === side);
            const share = read.find(s => s.share);
            const other = read.find(s => !s.share);
            if (share !== undefined && other !== undefined) {
                throw new ChartRefusedError(`'${other.name}' is on the ${side} axis, which '${share.name}' reads in shares of '${String(share.stack)}': put it on the other axis, or in a panel of its own.`);
            }
        }
    }
}

const codeName = (s: ChartSeries): string => (s.formatCode === undefined ? 'no format code' : `the format code "${s.formatCode}"`);
