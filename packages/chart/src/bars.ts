// An Amount's bars (ADR-0750): where each stands in the vertical axis' units, from zero or on top of the others
// of its Stack, the place each has beside the others at a position, a Change's among them (ADR-0751), and what a
// Stack adds up to. No pixel is read
// here; the scene places what this says. The port of the C# engine's `Bars`, held to it by the shared cases under
// tests/cases/chart/.
import { GridSummaryCells } from '@ex-grid/core';
import type { ChartAxis, ChartSeries, ChartValue, SeriesKind } from './model';
import { elementAt } from './must';
import { standingLevels } from './stacked-areas';
import { ChartRefusedError, toNumber, writePosition } from './values';

/** What a bar stands for: an Amount's value, or a step of a Change's walk (ADR-0751). */
export type BarRole = 'amount' | 'rise' | 'fall' | 'unchanged' | 'total';

/** Whether a series is drawn as bars: an Amount or a Change. */
export const isBars = (s: { readonly kind: SeriesKind }): boolean => s.kind === 'amount' || s.kind === 'change';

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
}

/** What a Stack holds at one position (ADR-0750). */
export interface StackAt {
    /** The position across. */
    readonly x: number;
    /** What its series add up to, or `null` where one of them has no value: a missing value is not a zero. */
    readonly total: ChartValue | null;
    /** The names of the series that have no value there. */
    readonly missing: readonly string[];
    /** Whether values of both signs stand there, so that no bar ends at the total. */
    readonly mixed: boolean;
}

interface Reached {
    up: number;
    down: number;
}

/** The Stacks among `members`, the series of one panel, in the order each is first named. */
export function stacksOf(members: readonly ChartSeries[]): readonly Stack[] {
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
export const stackOf = (visible: readonly ChartSeries[], s: ChartSeries): Stack | undefined =>
    (s.stack === undefined ? undefined : stacksOf(visible.filter(o => o.panel === s.panel)).find(stack => stack.name === s.stack));

/** Each Amount's bars by its identity, in its points' order: positive values up from zero and negative ones down
 * from it, each on what the earlier series of its Stack reached there. A missing value is no bar. */
export function barsOf(members: readonly ChartSeries[]): ReadonlyMap<string, readonly DrawnBar[]> {
    const stacks = new Map<string, Map<number, Reached>>();
    const bars = new Map<string, readonly DrawnBar[]>();
    for (const s of members) {
        if (s.kind !== 'amount') {
            continue;
        }
        let reached = s.stack === undefined ? new Map<number, Reached>() : stacks.get(s.stack);
        if (reached === undefined) {
            reached = new Map();
        }
        if (s.stack !== undefined) {
            stacks.set(s.stack, reached);
        }
        const own: DrawnBar[] = [];
        for (const [point, p] of s.points.entries()) {
            if (p.y === null) {
                continue;
            }
            let at = reached.get(p.x);
            if (at === undefined) {
                at = { up: 0, down: 0 };
                reached.set(p.x, at);
            }
            const v = toNumber(p.y);
            const base = v < 0 ? at.down : at.up;
            const end = base + v;
            if (v < 0) {
                at.down = end;
            } else {
                at.up = end;
            }
            own.push(Object.freeze({ x: p.x, base, end, point, role: 'amount' }));
        }
        bars.set(s.id, Object.freeze(own));
    }
    return bars;
}

/** The place each Amount and Change among `members` has at a position, by its identity, from 0, and how many places
 * there are (ADR-0750): one for each that stands alone, and one a Stack's series share, where the first of them stands. */
export function placesOf(members: readonly ChartSeries[]): { readonly places: ReadonlyMap<string, number>; readonly count: number } {
    const places = new Map<string, number>();
    const stacks = new Map<string, number>();
    let count = 0;
    for (const s of members) {
        if (!isBars(s)) {
            continue;
        }
        const shared = s.stack === undefined ? undefined : stacks.get(s.stack);
        if (shared !== undefined) {
            places.set(s.id, shared);
            continue;
        }
        if (s.stack !== undefined) {
            stacks.set(s.stack, count);
        }
        places.set(s.id, count);
        count++;
    }
    return { places, count };
}

/** What `stack` holds at `x`, or `undefined` where none of its series has a value. */
export function stackAt(stack: Stack, x: number): StackAt | undefined {
    const held = new Map<string, ChartValue>();
    for (const s of stack.members) {
        const y = s.points.find(p => p.x === x)?.y;
        if (y !== undefined && y !== null) {
            held.set(s.id, y);
        }
    }
    return held.size === 0 ? undefined : holding(stack, x, held);
}

/** What `stack` holds at each position where any of its series has a value, left to right. */
export function stackedAt(stack: Stack): readonly StackAt[] {
    const at = new Map<number, Map<string, ChartValue>>();
    for (const s of stack.members) {
        for (const p of s.points) {
            if (p.y === null) {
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
    if (s.kind !== 'amount') {
        return s.stack === undefined || s.kind === 'level' ? undefined
            : `'${s.name}' is in the stack '${s.stack}', but is not an Amount or a Level: a rate or a price added to another is no quantity.`;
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
        for (const stack of stacksOf(series.filter(s => s.panel === panel))) {
            const first = elementAt(stack.members, 0);
            for (const s of stack.members) {
                if (s.kind !== first.kind) {
                    const [amount, level] = s.kind === 'amount' ? [s, first] : [first, s];
                    throw new ChartRefusedError(`The stack '${stack.name}' has '${amount.name}', an Amount, and '${level.name}', a Level: bars and areas do not stand on one another.`);
                }
                if (s.axis !== first.axis) {
                    throw new ChartRefusedError(`The stack '${stack.name}' has '${first.name}' on the ${first.axis} axis and '${s.name}' on the ${s.axis}: one stack is read on one axis.`);
                }
                if (s.formatCode !== first.formatCode) {
                    throw new ChartRefusedError(`The stack '${stack.name}' writes '${first.name}' with ${codeName(first)} and '${s.name}' with ${codeName(s)}: series in different units do not add up.`);
                }
            }
            const ends = stack.kind === 'amount' ? [...barsOf(stack.members).values()].flat() : [...standingLevels(stack).series.values()].flatMap(s => s.points);
            if (ends.some(b => !Number.isFinite(b.end))) {
                throw new ChartRefusedError(`The stack '${stack.name}' adds up to more than a number holds.`);
            }
        }
    }
}

const codeName = (s: ChartSeries): string => (s.formatCode === undefined ? 'no format code' : `the format code "${s.formatCode}"`);
