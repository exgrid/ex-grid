// What an Amount's bars are read against (ADR-0909): what a target may hold, what the Notes say of it, and how much of it a value is. As
// ExChart.Engine's `Targets` does, step for step (tests/cases/chart/targets.json).
import { listed } from './distributions';
import type { ChartAxis, ChartSeries, ChartValue } from './model';
import { writeShare } from './shares';
import { toNumber, writePosition, writeValue } from './values';

/** How much of its place a bar with a target takes: the target's line runs across all of it. */
export const measureShare = 0.6;

/** Why a series cannot be read against its target, or `undefined` where it can, or has none (ADR-0909). */
export function targetRefusal(s: ChartSeries, axis: ChartAxis): string | undefined {
    const { target } = s;
    if (target === undefined) {
        return undefined;
    }
    if (target.name.trim() === '') {
        return `'${s.name}' has a target with no name: say what its values are, such as Limit or Budget.`;
    }
    if (s.kind !== 'amount') {
        return `'${s.name}' has a target, ${target.name}, which belongs to an Amount: a bar is read against it.`;
    }
    if (s.stack !== undefined) {
        return `'${s.name}' has a target, ${target.name}, and stands in the stack '${s.stack}', where a bar ends where the others put it: a target belongs to an Amount that stands alone.`;
    }
    if (axis.binWidth !== undefined) {
        return `'${s.name}' has a target, ${target.name}, and stands in bins, whose bars are counts: a target belongs to an Amount of a position.`;
    }
    const xs = new Set(s.points.map(p => p.x));
    const seen = new Set<number>();
    for (const { x } of target.values) {
        if (!xs.has(x)) {
            return `'${s.name}' has a ${target.name} at ${writePosition(axis, x)}, where it has no point: give it one, whose value may be missing.`;
        }
        if (seen.has(x)) {
            return `'${s.name}' has two values of ${target.name} at ${writePosition(axis, x)}.`;
        }
        seen.add(x);
    }
    return undefined;
}

/** What the lines across the bars of a panel are, once for all the series whose targets have one name, and how many bars have none; or, where there is no
 * room to draw them, that they are not (ADR-0909). */
export function targetNotes(members: readonly ChartSeries[], from: number, to: number, fits: boolean, down: boolean): string[] {
    const held = new Map<string, { readonly names: string[]; lacking: number }>();
    for (const s of members) {
        const { target } = s;
        const inRange = s.points.filter(p => p.x >= from && p.x <= to);
        const [first] = inRange;
        if (target === undefined || first === undefined) {
            continue;
        }
        const against = new Set(target.values.flatMap(t => (t.value === null ? [] : [t.x])));
        const lacking = inRange.filter(p => p.y !== null && !against.has(p.x)).length;
        const same = held.get(target.name);
        if (same === undefined) {
            held.set(target.name, { names: [s.name], lacking });
        } else {
            same.names.push(s.name);
            same.lacking += lacking;
        }
    }
    return [...held].map(([name, { names, lacking }]) => `${listed(names)}: ${fits
        ? `the line across a bar is its ${name}${lacking === 0 ? '' : `; ${lacking === 1 ? '1 bar has none' : `${String(lacking)} bars have none`}`}.`
        : `the bars are too narrow to draw ${name} across; narrow the range or ${down ? 'make the chart taller' : 'widen the chart'}.`}`);
}

/** What the tooltip says beside `value`, the value of `s` at `x`: how much of the target it is where both are above zero, and the target. */
export function againstTarget(s: ChartSeries, x: number, value: ChartValue | null): string | null {
    const { target } = s;
    if (target === undefined) {
        return null;
    }
    const at = target.values.find(t => t.x === x);
    if (at === undefined || at.value === null) {
        return `no ${target.name}`;
    }
    const said = `${target.name} ${writeValue(s, at.value)}`;
    return value !== null && toNumber(value) > 0 && toNumber(at.value) > 0 ? `${writeReached(toNumber(value) / toNumber(at.value))} of ${said}` : said;
}

/** A share that may pass the whole, never written as the whole where it is not (ADR-0909). */
export const writeReached = (share: number): string => (share > 1 && share < 1.0005 ? '>100%' : writeShare(share));
