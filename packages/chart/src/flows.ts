// Flows between Nodes (ADR-0951): what such a chart refuses, which column each Node stands in, what comes into it and goes out of it, and what is said of them.
// The port of the C# engine's `Flows`, held to it by the shared cases under tests/cases/chart/.
import { exactSum } from './bars';
import type { AxisBreak, ChartAxis, ChartFlow, ChartSeries, ChartValue, EventMark, FlowDrawing, FlowShape, HeatMap, PartDrawing, ProfileDrawing, ReferenceLine, RoundShape } from './model';
import { defined, elementAt } from './must';
import { firstBy, greatest } from './numbers';
import { writeWhole } from './parts';
import { labelName, toNumber, writeValue } from './values';

/** What a chart has beside its series, any of which Flows refuse. */
export interface BesideFlows {
    readonly referenceLines: readonly Pick<ReferenceLine, 'name'>[];
    readonly eventMarks: readonly Pick<EventMark, 'name'>[];
    readonly axisBreaks: readonly AxisBreak[];
    readonly round: RoundShape | undefined;
    readonly heatMap: HeatMap | undefined;
    readonly profiles: ProfileDrawing | undefined;
    readonly parts: PartDrawing | undefined;
}

/** Why a chart cannot draw its Flows as asked, or `undefined`. */
export function flowRefusal(drawing: FlowDrawing | undefined, axis: ChartAxis, series: readonly ChartSeries[], beside: BesideFlows): string | undefined {
    const [first] = series.filter(s => s.kind === 'flow');
    if (first === undefined) {
        const misplaced = series.find(s => s.flows !== undefined);
        return misplaced !== undefined ? `'${misplaced.name}' has flows from one name to another, but is not a Flow.`
            : drawing === undefined || series.length === 0 ? undefined : `The chart says what its Flows are, and '${elementAt(series, 0).name}' is none.`;
    }
    const other = series.find(s => s.kind !== 'flow');
    if (other !== undefined) {
        return `'${first.name}' is a Flow, and '${other.name}' beside it is none: only flows between the same names are drawn together.`;
    }
    const isChord = drawing?.as === 'chord';
    return axisRefusal(first, axis, isChord) ?? besideRefusal(first, beside) ?? firstOf(series, s => flowsRefusal(s, first, axis)) ?? (isChord ? undefined : columnsRefusal(axis, series) ?? returnRefusal(axis, series));
}

function axisRefusal({ name }: ChartSeries, axis: ChartAxis, isChord: boolean): string | undefined {
    if (axis.values !== 'labels') {
        return `'${name}' is a Flow, which runs between the names of a labels axis, and this chart's positions are ${axis.values}.`;
    }
    if (axis.down) {
        return `'${name}' is a Flow, whose names stand along no axis: it has none that runs down.`;
    }
    const blank = axis.labels.findIndex(n => n.trim() === '');
    if (blank >= 0) {
        return `Name ${String(blank + 1)} of the axis is blank, and nothing else says where a flow comes from or goes.`;
    }
    const names = axis.labels.map((_, i) => labelName(axis, i));
    const twice = names.find((n, i) => names.indexOf(n) !== i);
    if (twice !== undefined) {
        return `Two names of the axis are '${twice}', and no flow says which it means.`;
    }
    if (isChord && axis.groups.length > 0) {
        return 'The names of a chord diagram stand around one ring, and in no groups.';
    }
    const deep = axis.groups.findIndex(g => g.length !== 1);
    if (deep >= 0) {
        return `The groups of a chart of Flows are its columns, and '${elementAt(axis.labels, deep)}' stands in ${elementAt(axis.groups, deep).length === 0 ? 'none' : 'more than one'}.`;
    }
    return axis.opens.length > 0 ? 'The names of a chart of Flows do not open.'
        : axis.navigator ? 'A Navigator narrows an axis, and Flows stand along none.'
        : axis.crosshair ? 'A Crosshair is read against an axis up and one across, and Flows have neither.' : undefined;
}

function besideRefusal({ name }: ChartSeries, { referenceLines, eventMarks, axisBreaks, round, heatMap, profiles, parts }: BesideFlows): string | undefined {
    const drawnAs = round !== undefined ? `as a ${round}` : heatMap !== undefined ? 'as a heat map' : profiles !== undefined ? 'as Profiles are' : parts !== undefined ? 'as Parts are' : undefined;
    if (drawnAs !== undefined) {
        return `'${name}' is a Flow, which is drawn as a band from one name to another and not ${drawnAs}.`;
    }
    const [line] = referenceLines;
    if (line !== undefined) {
        return `'${line.name}' stands at one value of an axis, and Flows are read by how wide they are.`;
    }
    const [mark] = eventMarks;
    return mark !== undefined ? `'${mark.name}' happened somewhere along an axis, and Flows stand along none.`
        : axisBreaks.length > 0 ? 'An axis break leaves out a stretch of an axis, and Flows have none.' : undefined;
}

function flowsRefusal(s: ChartSeries, first: ChartSeries, axis: ChartAxis): string | undefined {
    const { flows } = s;
    if (flows === undefined) {
        return `'${s.name}' is a Flow, handed in as its flows, each with the names it runs between and its value, not as points.`;
    }
    if (s.panel !== first.panel) {
        return `Flows between the same names are read in one panel, and '${s.name}' is in another than '${first.name}'.`;
    }
    if (s.axis === 'right') {
        return `'${s.name}' is a Flow, which is read by how wide it is and on no right axis.`;
    }
    const taken = s.stack !== undefined ? 'stands in no Stack' : s.held !== undefined || s.interpolated || s.segments.length > 0 ? 'has nothing between its flows to hold or to interpolate'
        : s.interval !== undefined || s.xInterval !== undefined ? 'has no Interval' : s.sampler !== undefined ? 'is flows and no function' : undefined;
    if (taken !== undefined) {
        return `'${s.name}' is a Flow, which ${taken}.`;
    }
    const nodes = new NodeNames(axis);
    return firstOf(flows.map((flow, i) => ({ flow, i })), ({ flow: { from, to }, i }) => {
        const wrong = [from, to].find(name => nodes.find(name) === undefined);
        if (wrong === undefined) {
            return undefined;
        }
        const [one] = nodes.among(wrong);
        return `Flow ${String(i + 1)} of '${s.name}' ${wrong === from ? 'comes from' : 'goes to'} '${wrong}', ${one === undefined ? 'which the axis does not name' : `a name in several columns: say which, as in '${labelName(axis, one)}'`}.`;
    });
}

// Every flow of a chart, by the Nodes it runs between.
const hopsOf = (axis: ChartAxis, series: readonly ChartSeries[]): readonly (FlowEnds & { readonly s: ChartSeries; readonly i: number })[] => series.flatMap(s => endsOf(axis, s).map((ends, i) => ({ s, i, ...ends })));

// Why the flows of a chart whose groups are its columns cannot all run on from one to a later one.
function columnsRefusal(axis: ChartAxis, series: readonly ChartSeries[]): string | undefined {
    if (axis.groups.length === 0) {
        return undefined;
    }
    const columns = columnNames(axis);
    const at = (node: number): number => columns.indexOf(elementAt(elementAt(axis.groups, node), 0));
    const back = hopsOf(axis, series).find(({ from, to }) => from !== to && at(to) <= at(from));
    return back === undefined ? undefined
        : `'${back.s.name}' flows from '${labelName(axis, back.from)}' to '${labelName(axis, back.to)}', ${at(back.to) === at(back.from) ? 'in the same column' : 'back to an earlier column'}: the groups are the columns, in their order, and a flow goes on to a later one.`;
}

// Why the flows of a chart cannot be drawn as a Sankey diagram: one comes back to the name it leaves, at once or in a loop. A chord diagram draws them (ADR-0953).
function returnRefusal(axis: ChartAxis, series: readonly ChartSeries[]): string | undefined {
    const hops = hopsOf(axis, series);
    const own = hops.find(({ from, to }) => from === to);
    if (own !== undefined) {
        return `Flow ${String(own.i + 1)} of '${own.s.name}' runs from '${elementAt(flowsOf(own.s), own.i).from}' to itself, and a flow between columns goes on to another: a chord diagram draws such flows.`;
    }
    const loop = loopIn(axis.labels.length, hops);
    return loop === undefined ? undefined : `The flows run in a loop, ${loop.map(node => labelName(axis, node)).join(' → ')}, and so have no first column and no last: a chord diagram draws such flows.`;
}

// The first way round found, its first Node said again at its end.
function loopIn(count: number, hops: readonly FlowEnds[]): readonly number[] | undefined {
    const after = Array.from({ length: count }, (): number[] => []);
    for (const { from, to } of hops) {
        elementAt(after, from).push(to);
    }
    const done = new Set<number>();
    for (let start = 0; start < count; start++) {
        // The way taken from `start`, each with how many of its flows were followed: no recursion, which a long chain would exhaust.
        const way: { readonly node: number; next: number }[] = done.has(start) ? [] : [{ node: start, next: 0 }];
        while (way.length > 0) {
            const at = elementAt(way, way.length - 1);
            const to = elementAt(after, at.node)[at.next];
            if (to === undefined) {
                done.add(at.node);
                way.pop();
                continue;
            }
            at.next += 1;
            const seen = way.findIndex(w => w.node === to);
            if (seen >= 0) {
                return [...way.slice(seen).map(w => w.node), to];
            }
            if (!done.has(to)) {
                way.push({ node: to, next: 0 });
            }
        }
    }
    return undefined;
}

function firstOf<T>(items: readonly T[], refusal: (item: T) => string | undefined): string | undefined {
    for (const item of items) {
        const problem = refusal(item);
        if (problem !== undefined) {
            return problem;
        }
    }
    return undefined;
}

/** The Nodes of an axis by their names: alone where no other has the same, and with the column otherwise. */
class NodeNames {
    readonly #full = new Map<string, number>();
    readonly #alone = new Map<string, number[]>();

    constructor(axis: ChartAxis) {
        axis.labels.forEach((label, i) => {
            this.#full.set(labelName(axis, i), i);
            const held = this.#alone.get(label);
            if (held === undefined) {
                this.#alone.set(label, [i]);
            } else {
                held.push(i);
            }
        });
    }

    /** The Nodes whose name alone this is. */
    among(name: string): readonly number[] {
        const own = this.#alone.get(name);
        return own === undefined ? [] : own;
    }

    /** The one Node this names, or `undefined` for none and for several. */
    find(name: string): number | undefined {
        const full = this.#full.get(name);
        const own = this.among(name);
        return full !== undefined ? full : own.length === 1 ? own[0] : undefined;
    }
}

/** The Nodes a flow runs between, as places in the axis' names. */
export interface FlowEnds {
    readonly from: number;
    readonly to: number;
}

/** The Nodes each flow of a series runs between. */
export function endsOf(axis: ChartAxis, s: ChartSeries): readonly FlowEnds[] {
    const nodes = new NodeNames(axis);
    const node = (name: string): number => defined(nodes.find(name), `the Node '${name}'`);
    return flowsOf(s).map(({ from, to }) => ({ from: node(from), to: node(to) }));
}

/** The flows of a series. */
export const flowsOf = (s: ChartSeries): readonly ChartFlow[] => defined(s.flows, `the flows of '${s.id}'`);

/** The columns the axis' groups name, in their order; none where it has no groups. */
export const columnNames = (axis: ChartAxis): readonly string[] => [...new Set(axis.groups.map(g => elementAt(g, 0)))];

/** What a flow's value is called where nothing says. */
export const untitled = 'Value';

/** What a chart's Flows are, whatever the definition leaves out filled in (ADR-0951); `undefined` for a chart that has none. */
export function flowDrawing(series: readonly ChartSeries[], { as = 'sankey', title = untitled }: FlowDrawing = {}): Required<FlowDrawing> | undefined {
    return series.every(s => s.kind !== 'flow') ? undefined : Object.freeze({ as, title });
}

/** Whether a flow is drawn: it has a value, and that is more than nothing. */
export const isFlowing = ({ value }: ChartFlow): boolean => value !== null && toNumber(value) > 0;

/** Whether nothing says how large a flow is that way: it has no value, or one below zero. */
export const isLacking = ({ value }: ChartFlow): boolean => value === null || toNumber(value) < 0;

/** A flow, among all of a chart's. */
export interface FlowAt extends FlowEnds {
    readonly series: ChartSeries;
    /** Its place among its series' flows. */
    readonly point: number;
    readonly flow: ChartFlow;
}

/** One side of a Node: what comes in, or what goes out. */
export interface FlowSide {
    /** What it comes to, exactly; `null` where a flow there has no value or one below zero, and for a side with no flow. */
    readonly total: ChartValue | null;
    /** How many flows it has. */
    readonly count: number;
    /** How many of them have no value, or one below zero. */
    readonly lacking: number;
}

/** A Node with what meets it (ADR-0951). */
export interface FlowNode {
    /** Its place among the axis' names. */
    readonly node: number;
    /** The column it stands in, from 0; 0 in a chord diagram, which has none. */
    readonly column: number;
    readonly comesIn: FlowSide;
    readonly goesOut: FlowSide;
}

/** The Flows of a chart as a graph, those of the hidden series included. */
export interface FlowGraph {
    /** Every flow, series by series. */
    readonly flows: readonly FlowAt[];
    /** The Nodes a flow meets, in the axis' order. */
    readonly nodes: readonly FlowNode[];
    /** How many columns there are; none in a chord diagram. */
    readonly columns: number;
    /** The form it is drawn in. */
    readonly as: FlowShape;
}

/** The graph of a chart's Flows, which it has been found not to refuse. */
export function graphOf(axis: ChartAxis, series: readonly ChartSeries[], as: FlowShape): FlowGraph {
    const flows = series.flatMap(s => {
        const ends = endsOf(axis, s);
        return flowsOf(s).map((flow, point) => Object.freeze({ series: s, point, flow, ...elementAt(ends, point) }));
    });
    const met = Array.from(axis.labels, () => ({ into: [] as FlowAt[], out: [] as FlowAt[] }));
    for (const f of flows) {
        elementAt(met, f.to).into.push(f);
        elementAt(met, f.from).out.push(f);
    }
    const named = columnNames(axis);
    const isChord = as === 'chord';
    const columns = isChord ? met.map(() => 0) : named.length > 0 ? axis.groups.map(g => named.indexOf(elementAt(g, 0))) : stepsTo(met);
    const nodes = met.flatMap(({ into, out }, node) => (into.length + out.length === 0 ? [] : [Object.freeze({ node, column: elementAt(columns, node), comesIn: sideOf(into), goesOut: sideOf(out) })]));
    return Object.freeze({ flows: Object.freeze(flows), nodes: Object.freeze(nodes), columns: isChord ? 0 : named.length > 0 ? named.length : greatest([0, ...nodes.map(n => n.column + 1)]), as });
}

// How many steps lead to each Node by the longest way: a Node is reached once every one that flows into it is.
function stepsTo(met: readonly { readonly into: readonly FlowAt[]; readonly out: readonly FlowAt[] }[]): readonly number[] {
    const steps = met.map(() => 0);
    const waits = met.map(m => m.into.length);
    const ready = waits.flatMap((n, node) => (n === 0 ? [node] : []));
    for (let i = 0; i < ready.length; i++) {
        const node = elementAt(ready, i);
        for (const { to } of elementAt(met, node).out) {
            steps[to] = Math.max(elementAt(steps, to), elementAt(steps, node) + 1);
            waits[to] = elementAt(waits, to) - 1;
            if (waits[to] === 0) {
                ready.push(to);
            }
        }
    }
    return steps;
}

function sideOf(flows: readonly FlowAt[]): FlowSide {
    const lacking = flows.filter(f => isLacking(f.flow)).length;
    return Object.freeze({
        count: flows.length, lacking,
        total: lacking > 0 || flows.length === 0 ? null : exactSum(flows.flatMap(({ flow: { value } }) => (value === null ? [] : [value]))),
    });
}

/** What a Node comes to: the one side it has, or both where they are alike; `null` where they differ, and where one has no total. */
export function nodeTotal({ comesIn, goesOut }: Pick<FlowNode, 'comesIn' | 'goesOut'>): ChartValue | null {
    return comesIn.count === 0 ? goesOut.total : goesOut.count === 0 ? comesIn.total : isUneven({ comesIn, goesOut }) || goesOut.total === null ? null : comesIn.total;
}

/** Whether what comes into a Node and what goes out of it are both known and differ. */
export const isUneven = ({ comesIn, goesOut }: Pick<FlowNode, 'comesIn' | 'goesOut'>): boolean =>
    comesIn.total !== null && goesOut.total !== null && toNumber(comesIn.total) !== toNumber(goesOut.total);

const counted = (count: number, what: string): string => `${String(count)} ${what}${count === 1 ? '' : 's'}`;

/** What the Notes say of the Flows before any is laid out: those that cannot be drawn, names none meets, and Nodes whose two sides differ. */
export function graphNotes({ flows, nodes, as }: FlowGraph, axis: ChartAxis, visible: readonly ChartSeries[]): readonly string[] {
    if (flows.length === 0) {
        return ['There are no flows.'];
    }
    const shown = flows.filter(f => visible.includes(f.series));
    const missing = shown.filter(f => f.flow.value === null).length;
    const below = shown.filter(f => f.flow.value !== null && toNumber(f.flow.value) < 0).length;
    const zero = shown.filter(f => f.flow.value !== null && toNumber(f.flow.value) === 0).length;
    // That the two differ is what a chord diagram is about (ADR-0953).
    const uneven = as === 'chord' ? 0 : nodes.filter(isUneven).length;
    const unmet = axis.labels.length - nodes.length;
    const undrawn = (count: number, what: string, why: string): readonly string[] =>
        (count === 0 ? [] : [`${counted(count, 'flow')} ${what} and ${count === 1 ? 'is' : 'are'} not drawn: ${why}.`]);
    return [
        ...undrawn(missing, missing === 1 ? 'has no value' : 'have no value', `a name ${missing === 1 ? 'it meets' : 'they meet'} has no total`),
        ...undrawn(below, below === 1 ? 'is below zero' : 'are below zero', `hand ${below === 1 ? 'it' : 'them'} in the other way round`),
        ...(zero === 0 ? [] : [`${counted(zero, 'flow')} ${zero === 1 ? 'is zero and has' : 'are zero and have'} no width.`]),
        ...(uneven === 0 ? [] : [`What comes in and what goes out differ at ${counted(uneven, 'name')}: point at ${uneven === 1 ? 'it' : 'one'} to read both.`]),
        ...(unmet === 0 ? [] : [`${counted(unmet, 'name')} of the axis ${unmet === 1 ? 'meets no flow and is' : 'meet no flow and are'} not drawn.`]),
    ];
}

// How many ends the summary names.
const mostEnds = 8;

/**
 * A chart of Flows as the summary says it: how many run between how many names, what enters at the beginning and arrives at each end, or in a chord diagram what goes out
 * of each name and comes in, and the largest flow.
 */
export function flowsSaid(axis: ChartAxis, { as, title }: Required<FlowDrawing>, all: readonly ChartSeries[], visible: readonly ChartSeries[]): readonly string[] {
    const graph = graphOf(axis, all, as);
    const { flows, nodes } = graph;
    if (flows.length === 0) {
        return [`${title}: no flows.`];
    }
    const between = `${title}: ${counted(flows.length, 'flow')} between ${counted(nodes.length, 'name')}`;
    const said = as === 'chord' ? [`${between}.`, waysSaid(axis, graph, all)] : [`${between}, in ${counted(graph.columns, 'column')}${columnNames(axis).length === 0 ? '' : `: ${columnNames(axis).join(', ')}`}.`, ...endsSaid(axis, graph, all)];
    const drawn = flows.filter(f => visible.includes(f.series) && isFlowing(f.flow));
    if (drawn.length > 1) {
        const largest = firstBy(drawn, f => toNumber(present(f.flow)), (a, b) => a > b);
        said.push(`The largest flow is ${wayOf(axis, largest)}, ${writeValue(largest.series, present(largest.flow))}.`);
    }
    return said;
}

const sumOf = ({ total }: FlowSide, all: readonly ChartSeries[]): string => (total === null ? 'without a total' : writeWhole(all, total));

// The largest Nodes, each said its way, and how many more there are.
function largestSaid(nodes: readonly FlowNode[], size: (n: FlowNode) => number, say: (n: FlowNode) => string): string {
    const more = nodes.length - mostEnds;
    return `${nodes.toSorted((a, b) => size(b) - size(a)).slice(0, mostEnds).map(say).join(', ')}${more > 0 ? `, and ${String(more)} more` : ''}.`;
}

// Where the flows begin and where they end, with what enters and what arrives there.
function endsSaid(axis: ChartAxis, { nodes }: FlowGraph, all: readonly ChartSeries[]): readonly string[] {
    const ends = (which: string, at: readonly FlowNode[], side: (n: FlowNode) => FlowSide): readonly string[] =>
        (at.length === 0 ? [] : [`${which} ${largestSaid(at, n => sizeOf(side(n)), n => `${nodeName(axis, n.node)} ${sumOf(side(n), all)}`)}`]);
    return [...ends('It begins at', nodes.filter(n => n.comesIn.count === 0), n => n.goesOut), ...ends('It ends at', nodes.filter(n => n.goesOut.count === 0), n => n.comesIn)];
}

// How long a name's arc is, in the values' own units.
const bothOf = ({ comesIn, goesOut }: FlowNode): number => [comesIn, goesOut].reduce((sum, { total }) => sum + (total === null ? 0 : toNumber(total)), 0);

// What goes out of each name and what comes in, the longest arc of the ring first (ADR-0953).
function waysSaid(axis: ChartAxis, { nodes }: FlowGraph, all: readonly ChartSeries[]): string {
    const way = (side: FlowSide): string => (side.count === 0 ? 'nothing' : sumOf(side, all));
    return largestSaid(nodes, bothOf, n => `${nodeName(axis, n.node)} ${way(n.goesOut)} out and ${way(n.comesIn)} in`);
}

// How large a side is to be named before another: one without a total comes last.
const sizeOf = ({ total }: FlowSide): number => (total === null ? -1 : toNumber(total));

function present({ value }: ChartFlow): ChartValue {
    if (value === null) {
        throw new RangeError('A flow that is drawn has a value.');
    }
    return value;
}

/** A Node as a reader is told of it: by its name, with its column's before it where another column has the same one. */
export const nodeName = (axis: ChartAxis, node: number): string => {
    const name = elementAt(axis.labels, node);
    return axis.labels.indexOf(name) === axis.labels.lastIndexOf(name) ? name : labelName(axis, node);
};

/** Where a flow runs from and to, as a reader is told: `Revenue → Gross profit`. */
export const wayOf = (axis: ChartAxis, { from, to }: FlowEnds): string => `${nodeName(axis, from)} → ${nodeName(axis, to)}`;
