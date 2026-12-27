// Where the Flows of a chart run (ADR-0951): the Nodes in their columns, in an order that keeps the bands from crossing, and each band as high as its value from
// one end to the other. The port of the C# engine's `FlowLayout`, held to it by the shared cases under tests/cases/chart/.
import { columnNames, graphNotes, graphOf, isFlowing, nodeTotal, type FlowAt, type FlowGraph, type FlowNode } from './flows';
import type { Box, ChartMetricsResolved } from './metrics';
import type { ChartAxis, ChartSeries, FlowDrawing } from './model';
import { elementAt } from './must';
import { greatest, least } from './numbers';
import { writeWhole } from './parts';
import type { FlowText, PlacedFlow, PlacedFlowNode, PlacedFlows } from './placed-flows';
import { toNumber } from './values';
import { wholeWords } from './wrapped-text';

/** How wide a Node is, in lines of text. */
const nodeLines = 0.75;

/** The gap between two that stand in one column, in lines of text, and the most of the height all of a column's gaps take. */
const gapLines = 1.5;
const gapShare = 0.5;

/** The most of the chart's width the names outside the first column and the last take, each. */
const outsideShare = 0.25;

/** The least two columns stand apart, in lines of text. */
const leastApart = 2;

/** How often every column is drawn toward what it is joined to, and how much less each time. */
const passes = 24;
const cooling = 0.97;

/** The least a band drawn is high, in CSS pixels: a thinner one is said to be too thin to see. */
const leastSeen = 0.5;

/** What Flows are laid out from. */
export interface FlowRoom {
    readonly axis: ChartAxis;
    readonly drawing: Required<FlowDrawing>;
    /** Every series, which the places are of. */
    readonly all: readonly ChartSeries[];
    /** Those drawn. */
    readonly visible: readonly ChartSeries[];
    readonly box: Box;
    readonly metrics: ChartMetricsResolved;
}

/** Flows laid out, with what the Notes say of them. */
export interface LaidFlows {
    readonly flows: PlacedFlows;
    readonly notes: readonly string[];
}

// What stands in a column and takes room there: a Node, or a bundle of flows on its way past it.
interface Slot {
    readonly node: FlowNode | null;
    readonly column: number;
    readonly size: number;
    height: number;
    y: number;
    readonly before: Hop[];
    readonly after: Hop[];
}

// The flows from one Node to another, for the stretch between two columns next to each other.
interface Hop {
    readonly from: Slot;
    readonly to: Slot;
    readonly size: number;
    /** How far under the top of `from` it leaves, and under that of `to` it arrives, in the values' own units. */
    leaves: number;
    arrives: number;
}

// The flows from one Node to another, which run side by side all the way.
interface Bundle {
    readonly flows: FlowAt[];
    size: number;
    readonly hops: Hop[];
}

const sizeOf = ({ flow: { value } }: FlowAt): number => (value === null ? 0 : Math.max(0, toNumber(value)));

/** Lays Flows out as a Sankey diagram. */
export function laySankey(room: FlowRoom): LaidFlows {
    const { axis, drawing: { as, title }, all, visible, box, metrics: { lineHeight: lh, textWidth } } = room;
    const graph = graphOf(axis, all, as);
    const notes = [...graphNotes(graph, axis, visible)];
    const nothing: PlacedFlows = Object.freeze({ as, title, nodes: Object.freeze([]), flows: Object.freeze([]), heads: Object.freeze([]), centre: null });
    const { columns, bundles } = slotsOf(graph);
    if (bundles.length === 0) {
        return { flows: nothing, notes: graph.flows.length === 0 ? notes : [...notes, 'No flow has a value above zero: there is nothing to draw.'] };
    }
    const names = columnNames(axis);
    const head = names.length === 0 ? 0 : lh * 1.25;
    const most = greatest(columns.map(c => c.length));
    const gap = Math.min(gapLines * lh, most < 2 ? Infinity : gapShare * box.height / (most - 1));
    const height = box.height - head - gap;
    const width = nodeLines * lh;
    const pad = lh / 3;
    // The names of the first column and the last stand outside, in as much room as the widest takes.
    const outside = (column: readonly Slot[]): number => Math.min(outsideShare * box.width, greatest([0, ...column.flatMap(({ node }) => (node === null ? [] : [elementAt(axis.labels, node.node), written(node, all)].map(t => textWidth(t))))]));
    const [ownLeft, ownRight] = [outside(elementAt(columns, 0)), outside(elementAt(columns, columns.length - 1))];
    const [left, right] = [ownLeft + pad, ownRight + pad];
    const apart = (box.width - left - right - width) / (columns.length - 1);
    if (apart - width < leastApart * lh || height < lh) {
        return { flows: nothing, notes: [...notes, `The ${String(columns.length)} columns do not fit; make the chart larger.`] };
    }
    const scale = least(columns.map(c => { const sum = c.reduce((s, slot) => s + slot.size, 0); return sum === 0 ? Infinity : (height - gap * (c.length - 1)) / sum; }));
    settle(columns, scale, gap, height);

    const top = box.y + head + gap / 2;
    const xOf = (column: number): number => box.x + left + column * apart;
    const shown = new Set(visible);
    const roomBeside = (column: number): number => (column === 0 ? ownLeft : column === columns.length - 1 ? ownRight : apart - width - 2 * pad);
    const nodes: PlacedFlowNode[] = [];
    const placeOf = new Map<number, number>();
    let unnamed = 0;
    for (const slot of columns.flat()) {
        const { node, column, height: high, y } = slot;
        if (node === null || !graph.flows.some(f => (f.from === node.node || f.to === node.node) && shown.has(f.series) && sizeOf(f) * scale >= leastSeen)) {
            continue;
        }
        const own: Box = Object.freeze({ x: xOf(column), y: top + y, width, height: high });
        const texts = textsBeside(elementAt(axis.labels, node.node), written(node, all), own, { isLeft: column === 0, width: roomBeside(column), height: high + gap, pad, top: top - gap / 2, foot: top + height + gap / 2 }, room.metrics);
        unnamed += texts.length === 0 ? 1 : 0;
        placeOf.set(node.node, nodes.length);
        nodes.push(Object.freeze({ node: node.node, column, comesIn: node.comesIn, goesOut: node.goesOut, box: own, arc: null, texts: Object.freeze(texts) }));
    }
    let thin = 0;
    const flows: PlacedFlow[] = [];
    for (const { flows: together, hops } of inOrder(columns, bundles)) {
        let under = 0;
        for (const f of together) {
            const size = sizeOf(f);
            const at = under;
            under += size;
            if (!shown.has(f.series)) {
                continue;
            }
            const [from, to] = [placeOf.get(f.from), placeOf.get(f.to)];
            if (size * scale < leastSeen || from === undefined || to === undefined || f.flow.value === null) {
                thin += 1;
                continue;
            }
            flows.push(Object.freeze({
                seriesId: f.series.id, point: f.point, from, to, value: f.flow.value, height: size * scale,
                stops: Object.freeze(hops.flatMap(hop => [
                    Object.freeze({ x: xOf(hop.from.column) + width, y: top + hop.from.y + (hop.leaves + at) * scale }), Object.freeze({ x: xOf(hop.to.column), y: top + hop.to.y + (hop.arrives + at) * scale }),
                ])),
                ribbon: null,
            }));
        }
    }
    if (thin > 0) {
        notes.push(`${thin === 1 ? '1 flow is' : `${String(thin)} flows are`} too thin to see.`);
    }
    if (unnamed > 0) {
        notes.push(`${unnamed === 1 ? '1 name has' : `${String(unnamed)} names have`} no room: point at ${unnamed === 1 ? 'its bar' : 'a bar'} to read it.`);
    }
    const heads = names.flatMap((name, i): readonly FlowText[] => {
        const isFirst = i === 0;
        const x = isFirst ? xOf(0) + width : xOf(i);
        const wide = isFirst ? left + width : i === columns.length - 1 ? right + width : apart - pad;
        return textWidth(name) > wide ? [] : [Object.freeze({ text: name, x, y: box.y + lh / 2, anchor: isFirst ? 'end' : 'start', isName: true })];
    });
    if (heads.length < names.length) {
        const without = names.length - heads.length;
        notes.push(`${without === 1 ? '1 column has' : `${String(without)} columns have`} no room for ${without === 1 ? 'its name' : 'their names'}.`);
    }
    return { flows: Object.freeze({ as, title, nodes: Object.freeze(nodes), flows: Object.freeze(flows), heads: Object.freeze(heads), centre: null }), notes };
}

// What a Node comes to as it is written beside it, or nothing where its two sides differ or one has no total.
function written(node: FlowNode, all: readonly ChartSeries[]): string {
    const total = nodeTotal(node);
    return total === null ? '' : writeWhole(all, total);
}

// The columns with what stands in each, in the axis' order, and the bundles that join them; what has no size takes no room.
function slotsOf(graph: FlowGraph): { readonly columns: readonly Slot[][]; readonly bundles: readonly Bundle[] } {
    const columns = Array.from({ length: graph.columns }, (): Slot[] => []);
    const [into, out] = [new Map<number, number>(), new Map<number, number>()];
    const bundles = new Map<string, Bundle>();
    for (const f of graph.flows) {
        const size = sizeOf(f);
        if (!isFlowing(f.flow)) {
            continue;
        }
        into.set(f.to, sumAt(into, f.to) + size);
        out.set(f.from, sumAt(out, f.from) + size);
        const key = `${String(f.from)} ${String(f.to)}`;
        const own = bundles.get(key);
        if (own === undefined) {
            bundles.set(key, { flows: [f], size, hops: [] });
        } else {
            own.flows.push(f);
            own.size += size;
        }
    }
    const slot = (node: FlowNode | null, column: number, size: number): Slot => {
        const made: Slot = { node, column, size, height: 0, y: 0, before: [], after: [] };
        elementAt(columns, column).push(made);
        return made;
    };
    const slots = new Map(graph.nodes.flatMap(n => {
        const size = Math.max(sumAt(into, n.node), sumAt(out, n.node));
        return size === 0 ? [] : [[n.node, slot(n, n.column, size)] as const];
    }));
    for (const bundle of bundles.values()) {
        const [f] = bundle.flows;
        const [first, last] = f === undefined ? [undefined, undefined] : [slots.get(f.from), slots.get(f.to)];
        if (first === undefined || last === undefined) {
            continue;
        }
        let from = first;
        for (let column = first.column + 1; column <= last.column; column++) {
            const to = column === last.column ? last : slot(null, column, bundle.size);
            const hop: Hop = { from, to, size: bundle.size, leaves: 0, arrives: 0 };
            from.after.push(hop);
            to.before.push(hop);
            bundle.hops.push(hop);
            from = to;
        }
    }
    return { columns, bundles: [...bundles.values()] };
}

const sumAt = (sums: ReadonlyMap<number, number>, node: number): number => { const own = sums.get(node); return own === undefined ? 0 : own; };

const middleOf = ({ y, height }: Slot): number => y + height / 2;

// Draws each column toward what it is joined to, there and back, a little less each time, and keeps what stands in one apart (after d3-sankey's relaxation).
function settle(columns: readonly Slot[][], scale: number, gap: number, height: number): void {
    for (const column of columns) {
        const taken = column.reduce((sum, s) => sum + s.size * scale, 0) + gap * (column.length - 1);
        let y = (height - taken) / 2;
        for (const s of column) {
            s.height = s.size * scale;
            s.y = y;
            y += s.height + gap;
        }
    }
    for (const s of columns.flat()) {
        order(s);
    }
    let pull = 1;
    for (let i = 0; i < passes; i++) {
        // Onward first, so that the first column keeps the axis' order wherever that crosses no more.
        for (let c = 1; c < columns.length; c++) {
            draw(elementAt(columns, c), s => s.before, h => h.from.y + (h.leaves - h.arrives) * scale, pull, gap, height);
        }
        for (let c = columns.length - 2; c >= 0; c--) {
            draw(elementAt(columns, c), s => s.after, h => h.to.y - (h.leaves - h.arrives) * scale, pull, gap, height);
        }
        pull *= cooling;
    }
}

// Moves what stands in a column to where the hops on one side of it would run level, the wider ones counting for more, and puts them in that order.
function draw(column: Slot[], side: (s: Slot) => readonly Hop[], level: (h: Hop) => number, pull: number, gap: number, height: number): void {
    for (const s of column) {
        const hops = side(s);
        const size = hops.reduce((sum, h) => sum + h.size, 0);
        if (size > 0) {
            s.y += (hops.reduce((sum, h) => sum + h.size * level(h), 0) / size - s.y) * pull;
        }
    }
    const sorted = column.toSorted((a, b) => middleOf(a) - middleOf(b));
    column.splice(0, column.length, ...sorted);
    let free = 0;
    for (const s of column) {
        s.y = Math.max(s.y, free);
        free = s.y + s.height + gap;
    }
    let foot = height;
    for (const s of column.toReversed()) {
        s.y = Math.min(s.y, foot - s.height);
        foot = s.y - gap;
    }
    for (const s of column) {
        order(s);
        s.before.forEach(h => { order(h.from); });
        s.after.forEach(h => { order(h.to); });
    }
}

// The hops at both sides of a slot in the order of what they are joined to, so that two never cross on the way from one Node.
function order(slot: Slot): void {
    slot.after.sort((a, b) => middleOf(a.to) - middleOf(b.to));
    slot.before.sort((a, b) => middleOf(a.from) - middleOf(b.from));
    let under = 0;
    for (const hop of slot.after) {
        hop.leaves = under;
        under += hop.size;
    }
    under = 0;
    for (const hop of slot.before) {
        hop.arrives = under;
        under += hop.size;
    }
}

// The bundles as they leave their Nodes, column by column from the top.
function inOrder(columns: readonly Slot[][], bundles: readonly Bundle[]): readonly Bundle[] {
    const of = new Map(bundles.map(b => [elementAt(b.hops, 0), b]));
    return columns.flat().flatMap(s => s.after.flatMap(hop => { const own = of.get(hop); return own === undefined ? [] : [own]; }));
}

interface Beside {
    readonly isLeft: boolean;
    readonly width: number;
    /** How much of the column's height is the Node's own: no other text stands in it. */
    readonly height: number;
    readonly pad: number;
    readonly top: number;
    readonly foot: number;
}

// A Node's name beside it, in as many lines as its words take, with what it comes to under it where both fit.
function textsBeside(name: string, value: string, box: Box, { isLeft, width, height, pad, top, foot }: Beside, { lineHeight: lh, textWidth }: ChartMetricsResolved): readonly FlowText[] {
    const names = wholeWords(name, width, textWidth);
    if (names === null || names.length * lh > height) {
        return [];
    }
    const hasValue = value !== '' && textWidth(value) <= width && (names.length + 1) * lh <= height;
    const lines = [...names, ...(hasValue ? [value] : [])];
    const half = lines.length * lh / 2;
    const middle = Math.min(Math.max(box.y + box.height / 2, top + half), foot - half);
    const x = isLeft ? box.x - pad : box.x + box.width + pad;
    return lines.map((text, i) => Object.freeze({ text, x, y: middle + lh * (i - (lines.length - 1) / 2), anchor: isLeft ? 'end' : 'start', isName: i < names.length } as const));
}
