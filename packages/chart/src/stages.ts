// Stages (ADR-0952): what such a chart refuses, what of a series got as far as each name of the axis with its share of the stage before and of the first, and
// what is said of them. The port of the C# engine's `Stages`, held to it by the shared cases under tests/cases/chart/.
import { listed } from './distributions';
import type { AxisBreak, ChartAxis, ChartSeries, ChartValue, EventMark, FlowDrawing, HeatMap, PartDrawing, ProfileDrawing, ReferenceLine, RoundShape, StageDrawing } from './model';
import { elementAt } from './must';
import { firstBy } from './numbers';
import { writeShare } from './shares';
import { labelName, toNumber, writeValue } from './values';

/** What a chart has beside its series, any of which Stages refuse. */
export interface BesideStages {
    readonly referenceLines: readonly Pick<ReferenceLine, 'name'>[];
    readonly eventMarks: readonly Pick<EventMark, 'name'>[];
    readonly axisBreaks: readonly AxisBreak[];
    readonly round: RoundShape | undefined;
    readonly heatMap: HeatMap | undefined;
    readonly profiles: ProfileDrawing | undefined;
    readonly parts: PartDrawing | undefined;
    readonly flows: FlowDrawing | undefined;
}

/** Why a chart cannot draw its Stages as asked, or `undefined`. */
export function stageRefusal(drawing: StageDrawing | undefined, axis: ChartAxis, series: readonly ChartSeries[], beside: BesideStages): string | undefined {
    const [first] = series.filter(s => s.kind === 'stage');
    if (first === undefined) {
        return drawing === undefined || series.length === 0 ? undefined : `The chart says how its Stages are drawn, and '${elementAt(series, 0).name}' is none.`;
    }
    const other = series.find(s => s.kind !== 'stage');
    if (other !== undefined) {
        return `'${first.name}' is a Stage, and '${other.name}' beside it is none: only what goes through the same stages is drawn together.`;
    }
    const unfit = axisRefusal(first, axis) ?? besideRefusal(first, beside);
    if (unfit !== undefined) {
        return unfit;
    }
    for (const s of series) {
        const problem = pointsRefusal(s, first, axis);
        if (problem !== undefined) {
            return problem;
        }
    }
    return undefined;
}

function axisRefusal({ name }: ChartSeries, axis: ChartAxis): string | undefined {
    if (axis.values !== 'labels') {
        return `'${name}' is a Stage, whose stages are the names of a labels axis, and this chart's positions are ${axis.values}.`;
    }
    const blank = axis.labels.findIndex(n => n.trim() === '');
    if (blank >= 0) {
        return `Stage ${String(blank + 1)} of the axis has no name, and nothing else says what it is.`;
    }
    return axis.groups.length > 0 || axis.grouped ? 'Stages come one after another, and stand in no groups.'
        : axis.opens.length > 0 ? 'Stages do not open: what is in one went on into the next.'
        : axis.navigator ? 'A Navigator narrows an axis, and Stages are read all together.'
        : axis.crosshair ? 'A Crosshair is read against an axis up and one across, and Stages have no axis of values.' : undefined;
}

function besideRefusal({ name }: ChartSeries, { referenceLines, eventMarks, axisBreaks, round, heatMap, profiles, parts, flows }: BesideStages): string | undefined {
    const drawnAs = round !== undefined ? `as a ${round}` : heatMap !== undefined ? 'as a heat map' : profiles !== undefined ? 'as Profiles are' : parts !== undefined ? 'as Parts are' : flows !== undefined ? 'as Flows are' : undefined;
    if (drawnAs !== undefined) {
        return `'${name}' is a Stage, which is drawn as a funnel or a pyramid and not ${drawnAs}.`;
    }
    const [line] = referenceLines;
    if (line !== undefined) {
        return `'${line.name}' stands at one value of an axis, and Stages have no axis of values.`;
    }
    const [mark] = eventMarks;
    return mark !== undefined ? `'${mark.name}' happened somewhere along an axis, and a chart of Stages has no place to mark it.`
        : axisBreaks.length > 0 ? 'An axis break leaves out a stretch of an axis, and a bar of a Stage is as wide as its value.' : undefined;
}

function pointsRefusal(s: ChartSeries, first: ChartSeries, axis: ChartAxis): string | undefined {
    if (s.panel !== first.panel) {
        return `Stages are read side by side in one panel, and '${s.name}' is in another than '${first.name}'.`;
    }
    if (s.axis === 'right') {
        return `'${s.name}' is a Stage, which is read by how wide it is and on no right axis.`;
    }
    const taken = s.stack !== undefined ? 'stands in no Stack: what is in one stage was in the one before' : s.held !== undefined || s.interpolated || s.segments.length > 0 ? 'has nothing between its stages to hold or to interpolate'
        : s.interval !== undefined || s.xInterval !== undefined ? 'has no Interval' : s.sampler !== undefined ? 'has a value at each stage and is no function'
        : s.fromZero === false ? 'is always as wide as its value, from nothing' : undefined;
    if (taken !== undefined) {
        return `'${s.name}' is a Stage, which ${taken}.`;
    }
    if (s.keys?.marker !== undefined) {
        return `'${s.name}' is a Stage, which is drawn as bars: a marker key has no marker to choose.`;
    }
    const seen = new Set<number>();
    for (const { x } of s.points) {
        if (!Number.isInteger(x) || x < 0 || x >= axis.labels.length) {
            return `'${s.name}' has a value at position ${String(x)}, and the axis names ${axis.labels.length === 1 ? '1 stage' : `${String(axis.labels.length)} stages`}, from 0.`;
        }
        if (seen.has(x)) {
            return `'${s.name}' has two values at ${labelName(axis, x)}, and only one can be what got that far: add them up, or make two series of them.`;
        }
        seen.add(x);
    }
    return undefined;
}

/** How a chart's Stages are drawn, its defaults said; `undefined` for a chart that has none. */
export function stageDrawing(series: readonly ChartSeries[], { as = 'funnel', title = 'Value' }: StageDrawing = {}): Required<StageDrawing> | undefined {
    return series.every(s => s.kind !== 'stage') ? undefined : Object.freeze({ as, title });
}

/** What of a series got as far as a stage (ADR-0952). */
export interface Reached {
    /** The stage, as its place among the axis' names. */
    readonly stage: number;
    /** The place of its point among the series', or `null` where the series has none there. */
    readonly point: number | null;
    /** Its value, or `null` where it has none that can be drawn: a missing one, or one below zero. */
    readonly value: ChartValue | null;
    /** Its share of the stage before, or `null` where one of the two has no value or that one is zero, and at the first. */
    readonly ofBefore: number | null;
    /** Its share of the first stage, by the same rule. */
    readonly ofFirst: number | null;
}

// There is no share where a value is missing, and none of zero.
function share(of: ChartValue | null, at: ChartValue | null): number | null {
    return of === null || at === null || toNumber(at) === 0 ? null : toNumber(of) / toNumber(at);
}

/** What of a series got as far as each stage of the axis, in the axis' order. */
export function reachedIn(axis: ChartAxis, s: ChartSeries): readonly Reached[] {
    const points = new Map(s.points.map((p, i) => [p.x, i] as const));
    const valueAt = (stage: number): ChartValue | null => {
        const point = points.get(stage);
        const y = point === undefined ? null : elementAt(s.points, point).y;
        return y === null || y < 0 ? null : y;
    };
    return Object.freeze(axis.labels.map((_, stage) => {
        const point = points.get(stage);
        const value = valueAt(stage);
        return Object.freeze({
            stage, point: point === undefined ? null : point, value,
            ofBefore: stage === 0 ? null : share(value, valueAt(stage - 1)), ofFirst: stage === 0 ? null : share(value, valueAt(0)),
        });
    }));
}

/** What the Notes say of the stages before any is laid out: those a series lacks, those below zero, and those larger than the one before. */
export function stageNotes(axis: ChartAxis, visible: readonly ChartSeries[]): readonly string[] {
    const names = (at: readonly number[]): string => listed(at.map(stage => labelName(axis, stage)));
    return visible.flatMap(s => {
        const run = reachedIn(axis, s);
        const below = s.points.filter(p => p.y !== null && p.y < 0).map(p => p.x).toSorted((a, b) => a - b);
        const lacking = run.filter(r => r.value === null && !below.includes(r.stage)).map(r => r.stage);
        const above = run.filter(r => r.ofBefore !== null && r.ofBefore > 1).map(r => r.stage);
        return [
            ...(lacking.length === 0 ? [] : [`${s.name} has no value at ${names(lacking)}: nothing is drawn there, and no share is known that needs it.`]),
            ...(below.length === 0 ? [] : [`${s.name} is below zero at ${names(below)}, which is no count of what got that far: nothing is drawn there.`]),
            ...(above.length === 0 ? [] : [`${s.name} has more at ${names(above)} than at the stage before.`]),
        ];
    });
}

/** Stages as the summary says them: how many, and for each series where it begins and ends and which stage let the least through. */
export function stagesSaid(axis: ChartAxis, { title }: Required<StageDrawing>, visible: readonly ChartSeries[]): readonly string[] {
    const count = axis.labels.length;
    if (count === 0) {
        return [`${title}: no stages.`];
    }
    const nameOf = (stage: number): string => labelName(axis, stage);
    return [
        `${title} at ${count === 1 ? `1 stage, ${nameOf(0)}` : `${String(count)} stages, ${nameOf(0)} to ${nameOf(count - 1)}`}.`,
        ...visible.map(s => {
            const run = reachedIn(axis, s);
            const [first, last] = [elementAt(run, 0), elementAt(run, count - 1)];
            const at = ({ value, stage }: Reached): string => `${value === null ? 'no value' : writeValue(s, value)} at ${nameOf(stage)}`;
            const shares = run.flatMap(({ stage, ofBefore }) => (ofBefore === null ? [] : [{ stage, share: ofBefore }]));
            const least = shares.length < 2 ? undefined : firstBy(shares, r => r.share, (a, b) => a < b);
            // What the values are is said already where it is the one series' own name.
            return `${visible.length === 1 && s.name === title ? '' : `${s.name}: `}${at(first)}${count === 1 ? '' : `, ${at(last)}${last.ofFirst === null ? '' : `, ${writeShare(last.ofFirst)} of it`}`}.`
                + (least === undefined ? '' : ` The least got through from ${nameOf(least.stage - 1)} to ${nameOf(least.stage)}, ${writeShare(least.share)}.`);
        }),
    ];
}
