// Where the Flows of a chord diagram run (ADR-0953): the names around a ring in the axis' own order, each with an arc as long as all that leaves it and comes to it,
// and each flow a ribbon as wide at both ends as its value. The port of the C# engine's `ChordLayout`, held to it by the shared cases under tests/cases/chart/.
import type { FlowRoom, FlowText, LaidFlows, PlacedFlow, PlacedFlowNode, PlacedFlows } from './flow-layout';
import { graphNotes, graphOf, isFlowing, type FlowAt, type FlowNode } from './flows';
import type { Box } from './metrics';
import { defined, elementAt } from './must';
import { greatest } from './numbers';
import { ribbonOf, type RingPlace, type RingStretch } from './ribbons';
import { toNumber } from './values';
import { wholeWords } from './wrapped-text';

/** How wide the ring is, in lines of text. */
const ringLines = 0.75;

/** The gap between two arcs, in turns, and the most of the ring all of them take. */
const gapTurns = 1 / 90;
const gapShare = 0.25;

/** How far a name stands from the ring, in lines of text, and how many lines it takes at most: four would reach it. */
const nameGap = 0.4;
const mostLines = 3;

/** How far to a side of the top or the bottom a name's arc is, as a share of the radius, for the name to stand over its middle and not beside it. */
const overShare = 0.1;

/** The most of the chart's width the names on each side take. */
const outsideShare = 0.25;

/** How far the ring gives way to the names: to no less than this share of the chart's smaller side, from its middle. */
const leastShare = 0.28;

/** The least the ring's inner edge is from its middle, in lines of text. */
const leastRadius = 2;

/** The arrow of a ribbon, in lines of text, and as a share of the radius at most. */
const headLines = 0.7;
const headShare = 0.25;

/** The least a ribbon drawn is wide on the ring, in CSS pixels. */
const leastSeen = 0.5;

/** One end of a flow on the arc of a name. */
interface End {
    readonly flow: FlowAt;
    readonly size: number;
    readonly leaves: boolean;
    /** How many arcs back the name at its other end stands. */
    readonly back: number;
    /** Its place among all the flows. */
    readonly order: number;
}

interface Arc {
    readonly node: FlowNode;
    readonly size: number;
    readonly ends: readonly End[];
    readonly stretch: RingStretch;
}

/** Lays Flows out as a chord diagram. */
export function layChord(room: FlowRoom): LaidFlows {
    const { axis, drawing: { as, title }, all, visible, box, metrics: { lineHeight: lh } } = room;
    const graph = graphOf(axis, all, as);
    const notes = [...graphNotes(graph, axis, visible)];
    const nothing: PlacedFlows = Object.freeze({ as, title, nodes: Object.freeze([]), flows: Object.freeze([]), heads: Object.freeze([]), centre: null });
    const arcs = arcsOf(graph.flows, graph.nodes);
    if (arcs.length === 0) {
        return { flows: nothing, notes: graph.flows.length === 0 ? notes : [...notes, 'No flow has a value above zero: there is nothing to draw.'] };
    }
    const centre: RingPlace = Object.freeze({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
    const names = arcs.map(({ node, stretch }) => ({ turn: (stretch.from + stretch.to) / 2, ...linesOf(elementAt(axis.labels, node.node), room) }));
    const outer = radiusFor(names, box, lh);
    const inner = outer - ringLines * lh;
    if (inner < leastRadius * lh) {
        return { flows: nothing, notes: [...notes, 'The ring does not fit; make the chart larger.'] };
    }
    const shown = new Set(visible);
    const perUnit = (elementAt(arcs, 0).stretch.to - elementAt(arcs, 0).stretch.from) / elementAt(arcs, 0).size;
    const isSeen = ({ flow, size }: End): boolean => shown.has(flow.series) && size * perUnit * 2 * Math.PI * inner >= leastSeen;
    const texts = namesBeside(arcs, names, centre, outer, box, lh);
    const nodes: PlacedFlowNode[] = [];
    const placeOf = new Map<number, number>();
    arcs.forEach(({ node, ends, stretch }, i) => {
        if (ends.some(isSeen)) {
            placeOf.set(node.node, nodes.length);
            nodes.push(Object.freeze({
                node: node.node, column: 0, comesIn: node.comesIn, goesOut: node.goesOut, box: null, arc: Object.freeze({ ...stretch, inner, outer }), texts: Object.freeze(elementAt(texts, i)),
            }));
        }
    });
    // Where each flow stands on the arcs of its two names, those of the hidden series too, whose places stay empty.
    const [leaves, arrives] = [new Map<number, RingStretch>(), new Map<number, RingStretch>()];
    for (const { ends, stretch } of arcs) {
        let at = 0;
        for (const end of ends) {
            const from = stretch.from + at * perUnit;
            at += end.size;
            (end.leaves ? leaves : arrives).set(end.order, { from, to: stretch.from + at * perUnit });
        }
    }
    const flows: PlacedFlow[] = [];
    let thin = 0;
    for (const end of arcs.flatMap(a => a.ends).filter(e => e.leaves && shown.has(e.flow.series))) {
        const { flow: { series, point, flow, from, to }, size, order } = end;
        const [own, other, out, into] = [placeOf.get(from), placeOf.get(to), leaves.get(order), arrives.get(order)];
        if (!isSeen(end) || own === undefined || other === undefined || out === undefined || into === undefined || flow.value === null) {
            thin += 1;
            continue;
        }
        flows.push(Object.freeze({
            seriesId: series.id, point, from: own, to: other, value: flow.value, height: size * perUnit * 2 * Math.PI * inner, stops: Object.freeze([]),
            ribbon: ribbonOf(inner, Math.min(headLines * lh, headShare * inner), out, into),
        }));
    }
    if (thin > 0) {
        notes.push(`${thin === 1 ? '1 flow is' : `${String(thin)} flows are`} too thin to see.`);
    }
    const unnamed = nodes.filter(n => n.texts.length === 0).length;
    if (unnamed > 0) {
        notes.push(`${unnamed === 1 ? '1 name has' : `${String(unnamed)} names have`} no room: point at ${unnamed === 1 ? 'its arc' : 'an arc'} to read it.`);
    }
    return { flows: Object.freeze({ as, title, nodes: Object.freeze(nodes), flows: Object.freeze(flows), heads: Object.freeze([]), centre }), notes };
}

// Which of two ends of flows stands first on an arc.
const alongArc = (a: End, b: End): number =>
    (a.back !== b.back ? a.back - b.back : a.leaves !== b.leaves ? Number(b.leaves) - Number(a.leaves) : a.leaves ? a.order - b.order : b.order - a.order);

// The names a flow of any size meets, clockwise from the top in the axis' order, each with the ends on its arc: those of the names just before it first and those of the
// ones just after it last, so that no two ribbons of one name cross; and of one pair of names what leaves before what arrives, the last to leave the first to arrive.
function arcsOf(flows: readonly FlowAt[], nodes: readonly FlowNode[]): readonly Arc[] {
    const drawn = flows.flatMap((flow, order) => (isFlowing(flow.flow) && flow.flow.value !== null ? [{ flow, order, size: toNumber(flow.flow.value) }] : []));
    const met = nodes.filter(n => drawn.some(({ flow }) => flow.from === n.node || flow.to === n.node));
    const placeOf = new Map(met.map((n, i) => [n.node, i]));
    const back = (from: number, to: number): number => {
        const [own, other] = [placeOf.get(from), placeOf.get(to)];
        // What a name keeps goes between what it exchanges with those before it and with those after it, which bend away from there to either side.
        return own === undefined || other === undefined || own === other ? met.length / 2 + 0.25 : (own - other + met.length) % met.length;
    };
    const ends = new Map(met.map((n): [number, End[]] => [n.node, []]));
    for (const { flow, order, size } of drawn) {
        const { from, to } = flow;
        defined(ends.get(from), 'the arc it leaves').push({ flow, order, size, leaves: true, back: back(from, to) });
        defined(ends.get(to), 'the arc it reaches').push({ flow, order, size, leaves: false, back: back(to, from) });
    }
    const gap = Math.min(gapTurns, gapShare / met.length);
    // Every flow is counted where it leaves and where it arrives.
    const total = 2 * drawn.reduce((sum, { size }) => sum + size, 0);
    let at = gap / 2;
    return met.map(node => {
        const own = defined(ends.get(node.node), 'the ends on an arc').toSorted(alongArc);
        const size = own.reduce((sum, e) => sum + e.size, 0);
        const from = at;
        const to = from + size / total * (1 - gap * met.length);
        at = to + gap;
        return { node, size, ends: own, stretch: { from, to } };
    });
}

interface NameLines {
    /** Its lines, or none where its words or their number do not fit. */
    readonly lines: readonly string[];
    readonly width: number;
}

function linesOf(name: string, { box, metrics: { textWidth } }: FlowRoom): NameLines {
    const lines = wholeWords(name, outsideShare * box.width, textWidth);
    return lines === null || lines.length > mostLines ? { lines: [], width: 0 } : { lines, width: greatest(lines.map(textWidth)) };
}

type NamedArc = NameLines & { readonly turn: number };

const wayOut = (turn: number): readonly [across: number, up: number] => [Math.sin(2 * Math.PI * turn), Math.cos(2 * Math.PI * turn)];

// How far the ring's outer edge may be from the middle for every name to stand beyond it in the chart.
function radiusFor(names: readonly NamedArc[], box: Box, lh: number): number {
    const [halfWidth, halfHeight] = [box.width / 2, box.height / 2];
    const whole = Math.min(halfWidth, halfHeight);
    const room = names.filter(n => n.lines.length > 0).flatMap(({ turn, lines, width }) => {
        const [x, y] = wayOut(turn);
        const [across, up] = [Math.abs(x), Math.abs(y)];
        const half = lines.length * lh / 2;
        // Beside the top and the bottom a name takes no width, and beside the sides no height.
        return [...(across > 1e-9 ? [(halfWidth - width) / across - nameGap * lh] : []), ...(up > 1e-9 ? [(halfHeight - half * (1 + up)) / up - nameGap * lh] : [])];
    });
    return Math.min(whole, Math.max(2 * leastShare * whole, Math.min(whole, ...room)));
}

// Each name level beside the middle of its arc, clear of the ring, in the chart whole and over no other: where two would meet, the longer arc's stands.
function namesBeside(arcs: readonly Arc[], names: readonly NamedArc[], centre: RingPlace, outer: number, box: Box, lh: number): readonly (readonly FlowText[])[] {
    const placed: Box[] = [];
    const texts = arcs.map((): readonly FlowText[] => []);
    for (const i of arcs.map((_, at) => at).toSorted((a, b) => elementAt(arcs, b).size - elementAt(arcs, a).size)) {
        const { turn, lines, width } = elementAt(names, i);
        const [across, up] = wayOut(turn);
        const height = lines.length * lh;
        const away = outer + nameGap * lh;
        // Its middle goes up with its place, so that near the top it stands on the ring and at the side beside it.
        const [x, y] = [centre.x + away * across, centre.y - (away + height / 2) * up];
        const anchor = Math.abs(across) < overShare ? 'middle' : across < 0 ? 'end' : 'start';
        const own: Box = { x: anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2, y: y - height / 2, width, height };
        const isInside = own.x >= box.x - 1e-6 && own.x + own.width <= box.x + box.width + 1e-6 && own.y >= box.y - 1e-6 && own.y + own.height <= box.y + box.height + 1e-6;
        if (lines.length === 0 || !isInside || placed.some(p => own.x < p.x + p.width && p.x < own.x + own.width && own.y < p.y + p.height - 1e-6 && p.y < own.y + own.height - 1e-6)) {
            continue;
        }
        placed.push(own);
        texts[i] = lines.map((text, line) => Object.freeze({ text, x, y: y + lh * (line - (lines.length - 1) / 2), anchor, isName: true } as const));
    }
    return texts;
}
