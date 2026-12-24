// A Span series (ADR-0908): what one may hold, which of its Spans can be drawn, and what the Notes say of its ends. As ExChart.Engine's `Spans`
// does, step for step (tests/cases/chart/spans.json).
import { exactSum } from './bars';
import { listed } from './distributions';
import type { ChartAxis, ChartSeries, ChartValue } from './model';
import { greatest, least } from './numbers';
import { toNumber, writePosition, writeValue } from './values';

/** A Span in the axis' units, whole or one end of a pair (ADR-0908). */
export interface DrawnSpan {
    /** The position across. */
    readonly x: number;
    /** Where it begins, or `null` where a pair lacks its first value. */
    readonly from: number | null;
    /** Where it ends, or `null` where a pair lacks its second. */
    readonly to: number | null;
    /** The index of the Span, and of the series' point it stands for. */
    readonly point: number;
}

/** The Spans of a series that are drawn, in the order given: a range that has both its ends, and a pair that has either. */
export function spansOf({ spans = [], ends }: ChartSeries): readonly DrawnSpan[] {
    return spans.flatMap(({ x, from, to }, point): DrawnSpan[] =>
        ((ends === undefined ? from === null || to === null : from === null && to === null) ? []
            : [Object.freeze({ x, from: from === null ? null : toNumber(from), to: to === null ? null : toNumber(to), point })]));
}

/** The values a Span has, one or two. */
export const heldEnds = ({ from, to }: DrawnSpan): readonly number[] => [from, to].filter(v => v !== null);

/** The lower and the higher of the values a Span has, which are one where it has one. */
export const reachOfSpan = (span: DrawnSpan): readonly [low: number, high: number] => [least(heldEnds(span)), greatest(heldEnds(span))];

/** How far it is from the one value to the other, exactly. */
export const differenceOf = (from: ChartValue, to: ChartValue): ChartValue => exactSum([to, typeof from === 'bigint' ? -from : -from + 0]);

/** Why a series cannot be drawn as Spans, or `undefined` where it can, or is none (ADR-0908). */
export function spanRefusal(s: ChartSeries, axis: ChartAxis): string | undefined {
    const { spans, ends } = s;
    if (s.kind !== 'span') {
        return spans === undefined && ends === undefined ? undefined : `'${s.name}' has Spans, but is not one of the kind Span.`;
    }
    if (spans === undefined || s.sampler !== undefined || s.points.length !== spans.length) {
        return `'${s.name}' is of the kind Span, handed in as its spans (from, to), not as points.`;
    }
    if (ends !== undefined && (ends.from.trim() === '' || ends.to.trim() === '')) {
        return `'${s.name}' names an end of its spans with nothing: say what each is ("2025" and "2026"), or name neither.`;
    }
    if (ends !== undefined && ends.from === ends.to) {
        return `'${s.name}' calls both ends of its spans ${ends.from}, and nobody could tell them apart.`;
    }
    if (s.segments.length > 0 || s.interpolated) {
        return `'${s.name}' is of the kind Span: it is not interpolated and has no segments.`;
    }
    if (s.keys?.marker !== undefined) {
        return `'${s.name}' is of the kind Span, whose ends are told apart by an open and a filled circle: a marker key has no marker to choose.`;
    }
    const seen = new Set<number>();
    for (const { x, from, to } of spans) {
        if (!Number.isFinite(x)) {
            return `'${s.name}' has a span at ${String(x)}, which is no position.`;
        }
        if (seen.has(x)) {
            return `'${s.name}' has two spans at ${writePosition(axis, x)}: give them positions or series of their own.`;
        }
        seen.add(x);
        if (ends === undefined && from !== null && to !== null && toNumber(from) > toNumber(to)) {
            return `'${s.name}' at ${writePosition(axis, x)} runs from ${writeValue(s, from)} down to ${writeValue(s, to)}: a span runs from the lower to the higher, and one that may go either way names its ends.`;
        }
    }
    return undefined;
}

/** Which circle is which end, once for all the series of a panel whose ends are the same (ADR-0908). */
export function spanNotes(members: readonly ChartSeries[], from: number, to: number): string[] {
    const held = new Map<string, string[]>();
    for (const s of members) {
        if (s.ends === undefined || !spansOf(s).some(b => b.x >= from && b.x <= to)) {
            continue;
        }
        const says = `the open circle is ${s.ends.from}, the filled one ${s.ends.to}.`;
        const same = held.get(says);
        if (same === undefined) {
            held.set(says, [s.name]);
        } else {
            same.push(s.name);
        }
    }
    return [...held].map(([says, of]) => `${listed(of)}: ${says}`);
}
