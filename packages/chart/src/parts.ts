// Parts of a whole in a tree of names (ADR-0950): what such a chart refuses, the tree itself with what each branch comes to, and what is said of it. The port of
// the C# engine's `Parts`, held to it by the shared cases under tests/cases/chart/.
import { exactSum } from './bars';
import { firstBy } from './numbers';
import type { AxisBreak, ChartAxis, ChartPart, ChartSeries, ChartValue, EventMark, HeatMap, PartDrawing, ProfileDrawing, ReferenceLine, RoundShape } from './model';
import { defined, elementAt } from './must';
import { writeShare } from './shares';
import { invariantText, labelName, toNumber, writeValue } from './values';

/** What a chart has beside its series, any of which Parts refuse. */
export interface BesideParts {
    readonly referenceLines: readonly Pick<ReferenceLine, 'name'>[];
    readonly eventMarks: readonly Pick<EventMark, 'name'>[];
    readonly axisBreaks: readonly AxisBreak[];
    readonly round: RoundShape | undefined;
    readonly heatMap: HeatMap | undefined;
    readonly profiles: ProfileDrawing | undefined;
}

/** Why a chart cannot draw its Parts as asked, or `undefined`. */
export function partRefusal(drawing: PartDrawing | undefined, axis: ChartAxis, series: readonly ChartSeries[], beside: BesideParts): string | undefined {
    const [first] = series.filter(s => s.kind === 'part');
    if (first === undefined) {
        const misplaced = series.find(s => s.parts !== undefined);
        return misplaced !== undefined ? `'${misplaced.name}' has parts with their names in a tree, but is not a Part.`
            : drawing === undefined || series.length === 0 ? undefined : `The chart says how its Parts are drawn, and '${elementAt(series, 0).name}' is none.`;
    }
    const other = series.find(s => s.kind !== 'part');
    if (other !== undefined) {
        return `'${first.name}' is a Part of a whole, and '${other.name}' beside it is none: only parts of one whole are drawn together.`;
    }
    return axisRefusal(first, axis) ?? besideRefusal(first, beside) ?? firstOf(series, s => partsRefusal(s, first, axis));
}

function axisRefusal({ name }: ChartSeries, axis: ChartAxis): string | undefined {
    if (axis.values !== 'labels') {
        return `'${name}' is a Part, whose levels are the names of a labels axis, and this chart's positions are ${axis.values}.`;
    }
    if (axis.down) {
        return `'${name}' is a Part, which stands in a tree and along no axis: it has none that runs down.`;
    }
    if (axis.labels.length === 0) {
        return `'${name}' is a Part and the axis names no level: it takes one name for each, the first for what a series is.`;
    }
    const names = axis.labels.map((_, i) => labelName(axis, i));
    const blank = names.findIndex(n => n.trim() === '');
    if (blank >= 0) {
        return `Level ${String(blank + 1)} of '${name}' has no name, and nothing else says what its names are of.`;
    }
    const twice = names.find((n, i) => names.indexOf(n) !== i);
    if (twice !== undefined) {
        return `Two levels of '${name}' are named '${twice}', and nothing else tells them apart.`;
    }
    return axis.groups.length > 0 || axis.grouped ? 'The levels of a Part stand in no groups: they are the groups.'
        : axis.opens.length > 0 ? 'The levels of a Part do not open: each is drawn within the one before it.'
        : axis.navigator ? 'A Navigator narrows an axis, and Parts stand along none.'
        : axis.crosshair ? 'A Crosshair is read against an axis up and one across, and Parts have neither.' : undefined;
}

function besideRefusal({ name }: ChartSeries, { referenceLines, eventMarks, axisBreaks, round, heatMap, profiles }: BesideParts): string | undefined {
    if (round !== undefined || heatMap !== undefined || profiles !== undefined) {
        return `'${name}' is a Part, which is drawn as a treemap or a sunburst and not ${round !== undefined ? `as a ${round}` : heatMap !== undefined ? 'as a heat map' : 'as Profiles are'}.`;
    }
    const [line] = referenceLines;
    if (line !== undefined) {
        return `'${line.name}' stands at one value of an axis, and Parts are read by their area or their angle.`;
    }
    const [mark] = eventMarks;
    return mark !== undefined ? `'${mark.name}' happened somewhere along an axis, and Parts stand along none.`
        : axisBreaks.length > 0 ? 'An axis break leaves out a stretch of an axis, and Parts have none.' : undefined;
}

function partsRefusal(s: ChartSeries, first: ChartSeries, axis: ChartAxis): string | undefined {
    const { parts } = s;
    if (parts === undefined) {
        return `'${s.name}' is a Part, handed in as its parts, each with its names and its value, not as points.`;
    }
    if (s.panel !== first.panel) {
        return `Parts of one whole are read in one panel, and '${s.name}' is in another than '${first.name}'.`;
    }
    if (s.axis === 'right') {
        return `'${s.name}' is a Part, which is read by its area or its angle and on no right axis.`;
    }
    const taken = s.stack !== undefined ? 'stands in no Stack: its series are the parts of one whole' : s.held !== undefined || s.interpolated || s.segments.length > 0 ? 'has nothing between its parts to hold or to interpolate'
        : s.interval !== undefined || s.xInterval !== undefined ? 'has no Interval' : s.sampler !== undefined ? 'is parts and no function' : undefined;
    if (taken !== undefined) {
        return `'${s.name}' is a Part, which ${taken}.`;
    }
    const levels = axis.labels.length;
    const taller = parts.find(p => p.path.length > levels - 1);
    if (taller !== undefined) {
        return `'${pathOf(s, taller)}' has ${counted(taller.path.length + 1, 'name')} with its series', and the axis names ${counted(levels, 'level')}.`;
    }
    const blank = parts.findIndex(p => p.path.some(n => n.trim() === ''));
    if (blank >= 0) {
        return `Part ${String(blank + 1)} of '${s.name}' has a name that is blank, and nothing else says what it is.`;
    }
    const ends = new Set<string>();
    for (const p of parts) {
        const key = keyOf(p.path);
        if (ends.has(key)) {
            return `Two parts are named '${pathOf(s, p)}', and nothing else tells them apart: add them up, or name them by one level more.`;
        }
        ends.add(key);
    }
    const under = parts.find(p => p.path.some((_, i) => ends.has(keyOf(p.path.slice(0, i)))));
    return under === undefined ? undefined
        : `'${pathOf(s, under)}' stands under '${pathOf(s, defined(parts.find(p => p.path.length < under.path.length && keyOf(p.path) === keyOf(under.path.slice(0, p.path.length))), 'the part over it'))}', which has a value of its own: a branch comes to what its parts do.`;
}

// A path as a key no two different ones share.
const keyOf = (path: readonly string[]): string => JSON.stringify(path);

/** A part's names, its series' first, as the Trail writes the way into a chart (ADR-0937). */
export const writePath = (path: readonly string[]): string => path.join(' › ');

const pathOf = (s: ChartSeries, { path }: ChartPart): string => writePath([s.name, ...path]);

const counted = (count: number, what: string): string => `${String(count)} ${what}${count === 1 ? '' : 's'}`;

function firstOf<T>(items: readonly T[], refusal: (item: T) => string | undefined): string | undefined {
    for (const item of items) {
        const problem = refusal(item);
        if (problem !== undefined) {
            return problem;
        }
    }
    return undefined;
}

/** How a chart's Parts are drawn, its defaults said; `undefined` for a chart that has none. */
export function partDrawing(series: readonly ChartSeries[], { as = 'treemap', title = 'Value' }: PartDrawing = {}): Required<PartDrawing> | undefined {
    return series.every(s => s.kind !== 'part') ? undefined : Object.freeze({ as, title });
}

/** The parts of a series. */
export const partsOf = (s: ChartSeries): readonly ChartPart[] => defined(s.parts, `the parts of '${s.id}'`);

/** A branch of the tree, or a part at the end of one (ADR-0950). */
export interface PartNode {
    /** The series it is in. */
    readonly series: ChartSeries;
    /** Its names, its series' first. */
    readonly path: readonly string[];
    /** The place among its series' parts of the part it is, or `null` for a branch. */
    readonly point: number | null;
    /** The places of the parts in it, in the order they were handed in; its own for a part. */
    readonly points: readonly number[];
    /** What is in it, in the order it was handed in; nothing for a part. */
    readonly children: readonly PartNode[];
    /** How large it is drawn: what its parts come to without their sign. */
    readonly size: number;
    /** What it comes to, exactly; `null` where a part in it has no value. */
    readonly total: ChartValue | null;
    /** How many parts in it have no value. */
    readonly lacking: number;
}

/** The tree of a chart's Parts: a node for each series, in their order. */
export const treeOf = (series: readonly ChartSeries[]): readonly PartNode[] => Object.freeze(series.map(s => nodeOf(s, [s.name], partsOf(s).map((_, i) => i))));

function nodeOf(series: ChartSeries, path: readonly string[], points: readonly number[]): PartNode {
    const parts = partsOf(series);
    const own = points.length === 1 ? elementAt(points, 0) : undefined;
    if (own !== undefined && elementAt(parts, own).path.length === path.length - 1) {
        const { value } = elementAt(parts, own);
        return Object.freeze({
            series, path: Object.freeze([...path]), point: own, points: Object.freeze([own]), children: Object.freeze([]), size: value === null ? 0 : Math.abs(toNumber(value)), total: value, lacking: value === null ? 1 : 0,
        });
    }
    const names = new Map<string, number[]>();
    for (const i of points) {
        const name = elementAt(elementAt(parts, i).path, path.length - 1);
        const held = names.get(name);
        if (held === undefined) {
            names.set(name, [i]);
        } else {
            held.push(i);
        }
    }
    const children = [...names].map(([name, within]) => nodeOf(series, [...path, name], within));
    const values = points.flatMap(i => { const { value } = elementAt(parts, i); return value === null ? [] : [value]; });
    const lacking = points.length - values.length;
    return Object.freeze({
        series, path: Object.freeze([...path]), point: null, points: Object.freeze([...points]), children: Object.freeze(children),
        size: children.reduce((sum, c) => sum + c.size, 0), total: lacking > 0 ? null : exactSum(values), lacking,
    });
}

/** What the whole of a chart's Parts is. */
export interface PartWhole {
    /** How large it is drawn: every part's value without its sign. */
    readonly size: number;
    /** What it comes to, exactly; `null` where a part has no value. */
    readonly total: ChartValue | null;
    /** How many parts it has. */
    readonly count: number;
    /** How many of them have no value. */
    readonly lacking: number;
    /** Why nothing of it can be drawn, or `undefined`. */
    readonly undrawn: 'empty' | 'mixed' | undefined;
}

/** What all the Parts of a chart come to, those of the hidden series included. */
export function wholeOf(tree: readonly PartNode[], series: readonly ChartSeries[]): PartWhole {
    const values = series.flatMap(s => partsOf(s).flatMap(({ value }) => (value === null ? [] : [value])));
    const count = series.reduce((sum, s) => sum + partsOf(s).length, 0);
    const size = tree.reduce((sum, n) => sum + n.size, 0);
    const signs = [values.some(v => v > 0), values.some(v => v < 0)];
    return Object.freeze({
        size, total: values.length < count ? null : exactSum(values), count, lacking: count - values.length, undrawn: signs.every(Boolean) ? 'mixed' : size > 0 ? undefined : 'empty',
    });
}

/** Writes a value of the whole: as every series writes its own where they agree, and with every digit otherwise. */
export function writeWhole(series: readonly ChartSeries[], value: ChartValue): string {
    const [first] = series;
    return first !== undefined && series.every(s => s.formatCode === first.formatCode && s.format === first.format) ? writeValue(first, value) : invariantText(value);
}

/** The share of the whole a node is, written, or `null` where there is none to be a share of. */
export const partShare = (part: Pick<PartNode, 'size' | 'lacking'>, whole: Pick<PartNode, 'size' | 'lacking'>): string | null =>
    (part.lacking > 0 || whole.lacking > 0 || whole.size === 0 ? null : writeShare(part.size / whole.size));

/** What the Notes say of a tree before anything of it is laid out: why nothing is drawn, and the parts that cannot be. */
export function treeNotes({ undrawn, lacking, count }: PartWhole, visible: readonly ChartSeries[]): readonly string[] {
    const without = `${lacking === 1 ? '1 part has' : `${String(lacking)} parts have`} no value`;
    if (undrawn !== undefined) {
        return [
            undrawn === 'mixed' ? 'Nothing is drawn: values of both signs stand in the whole, and no area or angle says one. Size by a magnitude, and colour by the value.'
                : count === 0 ? 'There are no parts.' : lacking === count ? 'No part has a value.' : 'Every part that has a value is zero: there is nothing to draw.',
            ...(lacking === 0 || lacking === count ? [] : [`${without}.`]),
        ];
    }
    const zero = visible.reduce((sum, s) => sum + partsOf(s).filter(p => p.value !== null && toNumber(p.value) === 0).length, 0);
    return [
        ...(lacking === 0 ? [] : [`${without} and ${lacking === 1 ? 'is' : 'are'} not drawn: nothing ${lacking === 1 ? 'it is' : 'they are'} in has a total or a share.`]),
        ...(zero === 0 ? [] : [`${zero === 1 ? '1 part is' : `${String(zero)} parts are`} zero and ${zero === 1 ? 'has' : 'have'} nothing to draw.`]),
    ];
}

/** What the Notes say of the parts drawn that have no value to colour them by. */
export const uncolouredNotes = (visible: readonly ChartSeries[]): readonly string[] => visible.flatMap(s => {
    const { colourBy } = s;
    const missing = colourBy === undefined ? 0 : partsOf(s).filter((p, i) => elementAt(colourBy.values, i) === null && p.value !== null && toNumber(p.value) !== 0).length;
    return colourBy === undefined || missing === 0 ? [] : [`${s.name}: ${missing === 1 ? '1 part has' : `${String(missing)} parts have`} no ${colourBy.title}: outlined, and not coloured.`];
});

/** A chart of Parts as the summary says it: its levels, what it comes to, each branch of the first level, and the largest part. */
export function partsSaid(axis: ChartAxis, { title }: Required<PartDrawing>, all: readonly ChartSeries[], visible: readonly ChartSeries[]): readonly string[] {
    const tree = treeOf(all);
    const whole = wholeOf(tree, all);
    const levels = axis.labels.map((_, i) => labelName(axis, i)).join(', ');
    const said = [`${title} by ${levels}: ${counted(whole.count, 'part')}${whole.total === null || whole.undrawn !== undefined ? '' : `, ${writeWhole(all, whole.total)} in all`}.`];
    if (whole.undrawn !== undefined) {
        return said;
    }
    const shown = tree.filter(n => visible.includes(n.series));
    for (const n of shown) {
        const share = partShare(n, whole);
        said.push(`${n.series.name}: ${counted(n.points.length, 'part')}, ${n.total === null ? `${n.lacking === 1 ? 'one' : String(n.lacking)} without a value, so no total` : `${writeValue(n.series, n.total)}${share === null ? '' : `, ${share}`}`}.`);
    }
    const leaves = shown.flatMap(function own(n: PartNode): readonly PartNode[] { return n.point === null ? n.children.flatMap(own) : n.size > 0 ? [n] : []; });
    if (leaves.length > 1) {
        const largest = firstBy(leaves, n => n.size, (a, b) => a > b);
        const share = partShare(largest, whole);
        said.push(`The largest part is ${writePath(largest.path)}, ${largest.total === null ? 'without a value' : writeValue(largest.series, largest.total)}${share === null ? '' : `, ${share}`}.`);
    }
    return said;
}
