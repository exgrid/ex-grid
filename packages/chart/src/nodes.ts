// Nodes that Edges join (ADR-0954): what such a chart refuses, who stands above whom, and what is said of them. The port of the C# engine's `Nodes`, held to it by
// the shared cases under tests/cases/chart/.
import type {
    AxisBreak, ChartAxis, ChartNode, ChartSeries, ChartValue, EventMark, FlowDrawing, HeatMap, NodeDrawing, PartDrawing, ProfileDrawing, ReferenceLine, RoundShape, StageDrawing,
} from './model';
import { untitled } from './flows';
import { defined, elementAt } from './must';
import { greatest } from './numbers';
import { toNumber, writeObject, writeValue } from './values';

/** What a chart has beside its series, any of which Nodes refuse. */
export interface BesideNodes {
    readonly referenceLines: readonly Pick<ReferenceLine, 'name'>[];
    readonly eventMarks: readonly Pick<EventMark, 'name'>[];
    readonly axisBreaks: readonly AxisBreak[];
    readonly round: RoundShape | undefined;
    readonly heatMap: HeatMap | undefined;
    readonly profiles: ProfileDrawing | undefined;
    readonly parts: PartDrawing | undefined;
    readonly flows: FlowDrawing | undefined;
    readonly stages: StageDrawing | undefined;
}

/** A Node, among all of a chart's. */
export interface NodeAt {
    readonly series: ChartSeries;
    /** Its place among its series' Nodes. */
    readonly point: number;
    readonly node: ChartNode;
}

/** An Edge by the places of the Nodes it joins among all of a chart's. */
export interface EdgeAt {
    readonly from: number;
    readonly to: number;
    /** What is written beside it, or `null`. */
    readonly text: string | null;
}

/** Who stands above whom. */
export interface NodeTree {
    /** For each Node the Edge that comes to it, by its place among the chart's, or `null` for one at the top. */
    readonly above: readonly (number | null)[];
    /** For each Node those directly under it, in the order of their Edges. */
    readonly under: readonly (readonly number[])[];
    /** For each Node its level, from 0 at the top. */
    readonly levels: readonly number[];
    /** Every Node, level by level. */
    readonly order: readonly number[];
}

/** The Nodes of a chart, those of the hidden series included, and what joins them. */
export interface NodeGraph {
    readonly nodes: readonly NodeAt[];
    readonly edges: readonly EdgeAt[];
}

/** The Nodes of a series. */
export const nodesOf = (s: ChartSeries): readonly ChartNode[] => defined(s.nodes, `the Nodes of '${s.id}'`);

/** What an Edge names a Node by: its Row Key, or its name where it has none. */
export const keyOf = ({ row, name }: ChartNode): unknown => (row === undefined || row === null ? name : row);

/** A Node's value, `null` where it has none. */
export const valueOf = ({ value }: ChartNode): ChartValue | null => (value === undefined ? null : value);

/** Why a chart cannot draw its Nodes as asked, or `undefined`. */
export function nodeRefusal(drawing: NodeDrawing | undefined, axis: ChartAxis, series: readonly ChartSeries[], beside: BesideNodes): string | undefined {
    const [first] = series.filter(s => s.kind === 'node');
    if (first === undefined) {
        const misplaced = series.find(s => s.nodes !== undefined);
        return misplaced !== undefined ? `'${misplaced.name}' has Nodes that Edges join, but is not of the kind Node.`
            : drawing === undefined || series.length === 0 ? undefined : `The chart says how its Nodes are drawn, and '${elementAt(series, 0).name}' has none.`;
    }
    const other = series.find(s => s.kind !== 'node');
    if (other !== undefined) {
        return `'${first.name}' is of Nodes, and '${other.name}' beside it is not: only what the same Edges join is drawn together.`;
    }
    return axisRefusal(first, axis) ?? besideRefusal(first, beside) ?? firstOf(series, s => seriesRefusal(s, first)) ?? keyRefusal(series) ?? edgesRefusal(series, drawing);
}

function axisRefusal({ name }: ChartSeries, axis: ChartAxis): string | undefined {
    return axis.values !== 'labels' || axis.labels.length > 0
        ? `'${name}' is of Nodes, which the chart places and which stand along no axis: theirs is a labels axis without a name, and this one ${axis.values === 'labels' ? `names ${axis.labels.length === 1 ? '1 position' : `${String(axis.labels.length)} positions`}` : `is of ${axis.values}`}.`
        : axis.navigator ? 'A Navigator narrows an axis, and Nodes stand along none.'
        : axis.crosshair ? 'A Crosshair is read against an axis up and one across, and Nodes have neither.' : undefined;
}

function besideRefusal({ name }: ChartSeries, { referenceLines, eventMarks, axisBreaks, round, heatMap, profiles, parts, flows, stages }: BesideNodes): string | undefined {
    const drawnAs = round !== undefined ? `as a ${round}` : heatMap !== undefined ? 'as a heat map' : profiles !== undefined ? 'as Profiles are' : parts !== undefined ? 'as Parts are'
        : flows !== undefined ? 'as Flows are' : stages !== undefined ? 'as Stages are' : undefined;
    if (drawnAs !== undefined) {
        return `'${name}' is of Nodes, which are drawn as a tree or a network and not ${drawnAs}.`;
    }
    const [line] = referenceLines;
    if (line !== undefined) {
        return `'${line.name}' stands at one value of an axis, and Nodes have no axis.`;
    }
    const [mark] = eventMarks;
    return mark !== undefined ? `'${mark.name}' happened somewhere along an axis, and Nodes stand along none.`
        : axisBreaks.length > 0 ? 'An axis break leaves out a stretch of an axis, and Nodes have none.' : undefined;
}

function seriesRefusal(s: ChartSeries, first: ChartSeries): string | undefined {
    const { nodes } = s;
    if (nodes === undefined) {
        return `'${s.name}' is of Nodes, handed in as its nodes, each with its name, not as points.`;
    }
    if (s.panel !== first.panel) {
        return `Nodes that Edges join are read in one panel, and '${s.name}' is in another than '${first.name}'.`;
    }
    if (s.axis === 'right') {
        return `'${s.name}' is of Nodes, which are read on no axis, and on no right one.`;
    }
    const taken = s.stack !== undefined ? 'stand in no Stack' : s.held !== undefined || s.interpolated || s.segments.length > 0 ? 'have nothing between them to hold or to interpolate'
        : s.interval !== undefined || s.xInterval !== undefined ? 'have no Interval' : s.sampler !== undefined ? 'are no function' : s.edges.length > 0 ? 'are joined by the chart\'s Edges, across its series, and not by a series\' own' : undefined;
    if (taken !== undefined) {
        return `'${s.name}' is of Nodes, which ${taken}.`;
    }
    if (s.keys?.marker !== undefined) {
        return `'${s.name}' is of Nodes, which are drawn as boxes or as dots: a marker key has no marker to choose.`;
    }
    const blank = nodes.findIndex(n => n.name.trim() === '');
    return blank < 0 ? undefined : `Node ${String(blank + 1)} of '${s.name}' has no name, and nothing else says what it is.`;
}

function keyRefusal(series: readonly ChartSeries[]): string | undefined {
    const keys = new Set<unknown>();
    for (const n of series.flatMap(nodesOf)) {
        const key = keyOf(n);
        if (keys.has(key)) {
            return n.row === undefined || n.row === null ? `Two Nodes are called '${n.name}' and have no Row Key, so an Edge could not say which it joins.`
                : `Two Nodes are keyed ${writeObject(key)}, so an Edge could not say which it joins.`;
        }
        keys.add(key);
    }
    return undefined;
}

function edgesRefusal(series: readonly ChartSeries[], { as = 'tree', edges = [], directed = false, across = null }: NodeDrawing = {}): string | undefined {
    const names = new Map(series.flatMap(nodesOf).map(n => [keyOf(n), n.name] as const));
    const ends = new Map<unknown, Set<unknown>>();
    const isTree = as === 'tree';
    for (const { from, to } of edges) {
        const [a, b] = [names.get(from), names.get(to)];
        if (a === undefined || b === undefined) {
            return `An Edge runs from ${writeObject(from)} to ${writeObject(to)}, and no Node is keyed ${writeObject(a === undefined ? from : to)}.`;
        }
        if (from === to) {
            return `An Edge joins '${a}' to itself.`;
        }
        if (ends.get(from)?.has(to) === true || (!isTree && !directed && ends.get(to)?.has(from) === true)) {
            return `Two Edges join '${a}' and '${b}'${isTree || directed ? ' the same way' : ''}, and one says it.`;
        }
        const own = ends.get(from);
        if (own === undefined) {
            ends.set(from, new Set([to]));
        } else {
            own.add(to);
        }
    }
    return !isTree ? (across === null ? undefined : 'Which way it runs is said of a tree, and these Nodes are drawn as a network.')
        : directed ? 'That its Edges have a direction is said of a network: a tree\'s run from the one above to the one under it.' : treeRefusal(series, edges, names);
}

// Why the Edges of a chart make no tree: a Node under two, or a way round.
function treeRefusal(series: readonly ChartSeries[], edges: Required<NodeDrawing>['edges'], names: ReadonlyMap<unknown, string>): string | undefined {
    const nameOf = (key: unknown): string => `'${defined(names.get(key), 'the name of a Node')}'`;
    const above = new Map<unknown, unknown>();
    for (const { from, to } of edges) {
        if (above.has(to)) {
            return `${nameOf(to)} is under ${nameOf(above.get(to))} and under ${nameOf(from)}: in a tree one at the most is above each, and a network draws both.`;
        }
        above.set(to, from);
    }
    // Every Node has one above at the most, so the way up from any either ends at the top or comes round.
    const done = new Set<unknown>();
    for (const start of series.flatMap(nodesOf).map(keyOf)) {
        const way: unknown[] = [];
        const seen = new Set<unknown>();
        for (let at = start; !done.has(at); at = above.get(at)) {
            if (seen.has(at)) {
                const round = [...way.slice(way.indexOf(at)), at].toReversed();
                return `The Edges run in a loop, ${round.map(nameOf).join(' → ')}, and nobody in it is at the top: a network draws such Edges.`;
            }
            seen.add(at);
            way.push(at);
            if (!above.has(at)) {
                break;
            }
        }
        way.forEach(at => { done.add(at); });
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

/** How a chart's Nodes are drawn, its defaults said; `undefined` for a chart that has none. */
export function nodeDrawing(series: readonly ChartSeries[], { as = 'tree', title = untitled, edges = [], directed = false, across = null }: NodeDrawing = {}): Required<NodeDrawing> | undefined {
    return series.every(s => s.kind !== 'node') ? undefined
        : Object.freeze({ as, title, edges: Object.freeze(edges.map(({ from, to, text }) => Object.freeze(text === undefined || text.trim() === '' ? { from, to } : { from, to, text }))), directed, across });
}

// A chart's own, found once: it is asked for at every reading, and the drawing is the chart's alone and never changes.
const graphs = new WeakMap<Required<NodeDrawing>, NodeGraph>();

/** The Nodes of a chart and the Edges between them, which it has been found not to refuse; `drawing` is the one the chart itself holds. */
export function graphOfNodes(series: readonly ChartSeries[], drawing: Required<NodeDrawing>): NodeGraph {
    const known = graphs.get(drawing);
    if (known !== undefined) {
        return known;
    }
    const nodes = series.flatMap(s => nodesOf(s).map((node, point): NodeAt => Object.freeze({ series: s, point, node })));
    const places = new Map(nodes.map(({ node }, i) => [keyOf(node), i] as const));
    const at = (key: unknown): number => defined(places.get(key), `the Node ${writeObject(key)}`);
    const graph = Object.freeze({
        nodes: Object.freeze(nodes), edges: Object.freeze(drawing.edges.map(({ from, to, text }): EdgeAt => Object.freeze({ from: at(from), to: at(to), text: text === undefined ? null : text }))),
    });
    graphs.set(drawing, graph);
    return graph;
}

/** Who stands above whom, of Edges that make a tree. */
export function treeOf({ nodes, edges }: NodeGraph): NodeTree {
    const above: (number | null)[] = nodes.map(() => null);
    const under = nodes.map((): number[] => []);
    edges.forEach(({ from, to }, i) => {
        above[to] = i;
        elementAt(under, from).push(to);
    });
    const levels = nodes.map(() => 0);
    const order = above.flatMap((edge, i) => (edge === null ? [i] : []));
    for (let i = 0; i < order.length; i++) {
        const at = elementAt(order, i);
        for (const own of elementAt(under, at)) {
            levels[own] = elementAt(levels, at) + 1;
            order.push(own);
        }
    }
    return Object.freeze({ above, under, levels, order });
}

/** How many stand under each Node, directly or further down. */
export function allUnder({ order, under }: NodeTree): readonly number[] {
    const counts = order.map(() => 0);
    for (const at of order.toReversed()) {
        counts[at] = elementAt(under, at).reduce((sum, own) => sum + 1 + elementAt(counts, own), 0);
    }
    return counts;
}

/** For each Node those an Edge joins it to, in the order of the Edges. */
export function joinedTo({ nodes, edges }: NodeGraph): readonly (readonly number[])[] {
    const to = nodes.map((): number[] => []);
    for (const e of edges) {
        elementAt(to, e.from).push(e.to);
        elementAt(to, e.to).push(e.from);
    }
    return to;
}

/** The Nodes that ways of Edges join to one another, piece by piece: each piece in the order it is reached from its first, and the pieces by their first. */
export function piecesOf(joined: readonly (readonly number[])[]): readonly (readonly number[])[] {
    const seen = new Set<number>();
    return joined.flatMap((_, start) => {
        if (seen.has(start)) {
            return [];
        }
        seen.add(start);
        const piece = [start];
        for (let i = 0; i < piece.length; i++) {
            for (const to of elementAt(joined, elementAt(piece, i))) {
                if (!seen.has(to)) {
                    seen.add(to);
                    piece.push(to);
                }
            }
        }
        return [piece];
    });
}

/** An Edge as a reader is told of it: `Alpha → Beta` where it has a direction, and `Alpha – Beta` where it has none. */
export const edgeName = ({ nodes }: NodeGraph, { from, to }: Pick<EdgeAt, 'from' | 'to'>, directed: boolean): string =>
    `${elementAt(nodes, from).node.name} ${directed ? '→' : '–'} ${elementAt(nodes, to).node.name}`;

/** A Node by its name with its second line after it, as a reader is told of it alone. */
export const nodeCalled = (node: ChartNode): string => (node.detail === undefined || !hasDetail(node) ? node.name : `${node.name}, ${node.detail}`);

/** Whether a Node has a second line. */
export const hasDetail = ({ detail }: ChartNode): boolean => detail !== undefined && detail.trim() !== '';

/** Whether any Node of a chart has a value. */
export const hasValues = (series: readonly ChartSeries[]): boolean => series.some(s => nodesOf(s).some(n => valueOf(n) !== null));

const counted = (count: number, what: string): string => `${String(count)} ${what}${count === 1 ? '' : 's'}`;

/** What the Notes say of the Nodes before any is placed: those without a value where others have one, and those whose value has no area. */
export function nodeNotes({ as }: Pick<Required<NodeDrawing>, 'as'>, series: readonly ChartSeries[], visible: readonly ChartSeries[]): readonly string[] {
    if (series.every(s => nodesOf(s).length === 0)) {
        return ['There are no nodes.'];
    }
    if (!hasValues(series)) {
        return [];
    }
    const shown = visible.flatMap(nodesOf);
    const lacking = shown.filter(n => valueOf(n) === null).length;
    const below = as === 'tree' ? 0 : shown.filter(n => toNumber(orZero(n)) < 0).length;
    return [
        ...(lacking === 0 ? [] : [`${counted(lacking, 'name')} ${lacking === 1 ? 'has' : 'have'} no value${as === 'tree' ? '' : `, drawn as ${lacking === 1 ? 'a ring' : 'rings'}`}.`]),
        ...(below === 0 ? [] : [`${counted(below, 'value')} ${below === 1 ? 'is' : 'are'} below zero and ${below === 1 ? 'has' : 'have'} no area, drawn as ${below === 1 ? 'a ring' : 'rings'}: point at ${below === 1 ? 'it' : 'one'} to read it.`]),
    ];
}

// A Node's value for a comparison that a missing one does not pass.
function orZero(n: ChartNode): ChartValue {
    const value = valueOf(n);
    return value === null ? 0 : value;
}

// How many names the summary says of those at the top of a tree, and of those most joined in a network.
const mostNamed = 8;
const mostJoined = 3;

// Where the greatest of `counts` stand, the greatest first, those of none left out.
const most = (counts: readonly number[]): readonly number[] => counts.map((_, i) => i).filter(i => elementAt(counts, i) > 0).toSorted((a, b) => elementAt(counts, b) - elementAt(counts, a));

/** The Nodes as the summary says them: how many, how a tree or a network of them is built, and which stands out, those of the hidden series counted and said to be hidden. */
export function nodesSaid(drawing: Required<NodeDrawing>, all: readonly ChartSeries[], visible: readonly ChartSeries[]): readonly string[] {
    const graph = graphOfNodes(all, drawing);
    const { nodes, edges } = graph;
    if (nodes.length === 0) {
        return [drawing.as === 'tree' ? 'A tree of no names.' : 'A network of no names.'];
    }
    const nameOf = (i: number): string => elementAt(nodes, i).node.name;
    const hidden = nodes.filter(({ series }) => !visible.includes(series)).length;
    const values = [...(hidden === 0 ? [] : [`${counted(hidden, 'name')} of them ${hidden === 1 ? 'is' : 'are'} hidden.`]), ...valuesSaid(drawing.title, visible)];
    if (drawing.as === 'tree') {
        const tree = treeOf(graph);
        const directly = tree.under.map(u => u.length);
        const [widest] = most(directly);
        const top = tree.order.filter(i => elementAt(tree.above, i) === null);
        return [
            `A tree of ${counted(nodes.length, 'name')} in ${counted(greatest(tree.levels) + 1, 'level')}.`,
            `At the top: ${top.slice(0, mostNamed).map(nameOf).join(', ')}${top.length > mostNamed ? ` and ${String(top.length - mostNamed)} more` : ''}.`,
            ...(widest === undefined ? [] : [`The most directly under one name: ${String(elementAt(directly, widest))}, under ${nameOf(widest)}.`]),
            ...values,
        ];
    }
    const joined = joinedTo(graph);
    const degrees = joined.map(j => j.length);
    const pieces = piecesOf(joined);
    const busiest = most(degrees);
    return [
        `A network of ${counted(nodes.length, 'name')} and ${counted(edges.length, 'edge')}${drawing.directed ? `, ${edges.length === 1 ? 'which has a direction' : 'each with a direction'}` : ''}${pieces.length === 1 ? '' : `, in ${String(pieces.length)} pieces that nothing joins`}.`,
        ...(busiest.length === 0 ? [] : [`The most joined: ${busiest.slice(0, mostJoined).map(i => `${nameOf(i)} ${String(elementAt(degrees, i))}`).join(', ')}.`]),
        ...values,
    ];
}

// The largest and the least of the Nodes' values, of the series shown.
function valuesSaid(title: string, visible: readonly ChartSeries[]): readonly string[] {
    const held = visible.flatMap(series => nodesOf(series).flatMap(node => { const value = valueOf(node); return value === null ? [] : [{ series, name: node.name, value }]; }));
    const [first] = held;
    if (first === undefined) {
        return [];
    }
    const said = ({ series, name, value }: typeof first): string => `${writeValue(series, value)}, ${name}`;
    const [high, low] = [held.reduce((a, b) => (toNumber(b.value) > toNumber(a.value) ? b : a)), held.reduce((a, b) => (toNumber(b.value) < toNumber(a.value) ? b : a))];
    return [`${title}: ${held.length === 1 ? said(first) : `maximum ${said(high)}; minimum ${said(low)}`}.`];
}
