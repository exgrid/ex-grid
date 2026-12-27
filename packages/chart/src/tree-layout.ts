// Where the Nodes of a tree stand (ADR-0954): boxes under the one above them, the subtrees packed as close as they go with each Node over the middle of its own, in the
// first of its forms in which every word is whole; and dots with their names beside them where no form has the room. The port of the C# engine's `TreeLayout`, held
// to it by the shared cases under tests/cases/chart/.
import type { Box, ChartMetricsResolved } from './metrics';
import { elementAt } from './must';
import { edgesDrawn, isWithin, roomOf, Taken, unwrittenNote, type LaidNodes, type NodeRoom } from './node-layout';
import type { NodePlace, NodeText, PlacedNode, PlacedNodeEdge } from './placed-nodes';
import { hasDetail, nodeNotes, treeOf, valueOf, type EdgeAt, type NodeAt, type NodeGraph, type NodeTree } from './nodes';
import { greatest } from './numbers';
import { writeValue } from './values';
import { wholeWords } from './wrapped-text';

/** The most lines a name takes in its box, and a second line. */
const nameLines = 3;
const detailLines = 2;

/** The least and the most a box is wide, in lines of text. */
const narrowest = 2.5;
const widest = 14;

/** What a text may be wider than the room of a box by, in CSS pixels: a box is made as wide as its widest text, in sums that are rounded. */
const rounding = 1e-6;

/** What a box has around its text on either side, across and down, in lines. */
const padAcross = 0.5;
const padDown = 0.3;

/** The gap between two boxes of a level, and the least between two of a list or of a column, in lines. */
const gapBeside = 0.75;
const gapInList = 0.4;

/** The least and the most of the way from a level to the next, in lines: down the page, and across it. */
const leastDown = 1.25;
const mostDown = 3;
const leastAcross = 2;
const mostAcross = 5;

/** How far a list is set in under the one above it, in lines; its line comes down in the middle of that. */
const setIn = 1;

/** What an Edge's text has around it, and how far over the line its middle stands, in lines. */
const besideText = 0.25;
const overLine = 0.6;

/** A dot's radius, and how far before the next level the lines to it turn, where the Nodes are dots, in lines. */
const dot = 0.3;
const turn = 0.75;

/** How a tree is laid: down the page; down it, those who have nobody under them in a list under the one above where they all have none; or across it. */
type Way = 'down' | 'listed' | 'across';

/** A tree in one of its forms: every Node in its box, and the line to each from the one above it. */
interface Boxes {
    readonly nodes: readonly PlacedNode[];
    readonly lineOf: (edge: EdgeAt) => { readonly line: readonly NodePlace[]; readonly text: NodeText | null };
}

/** Lays a tree out in the room there is. */
export function layTree(room: NodeRoom): LaidNodes {
    const { drawing: { as, title, across }, visible, all, graph } = room;
    const tree = treeOf(graph);
    const shown = new Set(visible.map(s => s.id));
    const isShown = ({ seriesId }: PlacedNode): boolean => shown.has(seriesId);
    const notes = nodeNotes({ as }, all, visible);
    const ways: readonly Way[] = across === null ? ['down', 'listed', 'across'] : across ? ['across'] : ['down', 'listed'];
    for (const isWhole of [true, false]) {
        for (const way of ways) {
            const laid = boxesOf(room, tree, way, isWhole);
            if (laid !== null) {
                const nodes = laid.nodes.filter(isShown);
                const lines = edgesDrawn(graph, nodes).map(e => ({ e, ...laid.lineOf(e) }));
                const isLess = !isWhole && (graph.edges.some(e => e.text !== null) || graph.nodes.some(({ node }) => hasDetail(node) || valueOf(node) !== null));
                return {
                    nodes: Object.freeze({
                        as, title, directed: false, across: way === 'across', nodes: Object.freeze(nodes),
                        edges: Object.freeze(lines.map(({ e, line }) => edgeOf(e, line))),
                        texts: Object.freeze(lines.flatMap(({ text }) => (text === null ? [] : [text]))),
                    }),
                    notes: [...notes, ...(isLess ? ['The boxes have room for the names alone: point at one to read the rest.'] : [])],
                };
            }
        }
    }
    return dotted(room, tree, across === null ? graph.nodes.length > 0 : across, isShown, notes);
}

const edgeOf = ({ ends: [from, to], text }: ReturnType<typeof edgesDrawn>[number], line: readonly NodePlace[]): PlacedNodeEdge =>
    Object.freeze({ from, to, text, line: Object.freeze(line.map(p => Object.freeze(p))), arrow: Object.freeze([]) });

// ---- Who stands beside whom ----

/** How far a subtree reaches to the left and to the right of its own Node, level by level from its own. */
type Reach = readonly (readonly [left: number, right: number])[];

// Where each of some subtrees stands beside the first, as near one another as the nearest two of their Nodes at one level may be. They are packed from the left and
// from the right, and stand halfway between the two, so that what is loose is loose alike on both sides.
function packed(own: readonly Reach[]): readonly number[] {
    const from = (isLeft: boolean): readonly number[] => {
        // How far those already placed reach, level by level, towards those still to come.
        const outer: number[] = [];
        const shifts = own.map(() => 0);
        for (let n = 0; n < own.length; n++) {
            const i = isLeft ? n : own.length - 1 - n;
            const mine = elementAt(own, i);
            // Counted away from the side it is packed against, so that both ways are one sum.
            const near = mine.map(([left, right]) => (isLeft ? left : -right));
            const far = mine.map(([left, right]) => (isLeft ? right : -left));
            let shift = n === 0 ? 0 : -Infinity;
            for (let l = 0; l < Math.min(near.length, outer.length); l++) {
                shift = Math.max(shift, elementAt(outer, l) - elementAt(near, l) + 1);
            }
            far.forEach((reach, l) => { outer[l] = Math.max(l < outer.length ? elementAt(outer, l) : -Infinity, shift + reach); });
            shifts[i] = shift;
        }
        return shifts;
    };
    const [left, right] = [from(true), from(false)];
    const last = own.length === 0 ? 0 : elementAt(left, own.length - 1);
    return left.map((at, i) => (at + last - elementAt(right, i)) / 2);
}

// How far some subtrees reach together, each from where it stands.
function together(own: readonly Reach[], shifts: readonly number[]): Reach {
    const all: [number, number][] = [];
    own.forEach((mine, i) => {
        const shift = elementAt(shifts, i);
        mine.forEach(([left, right], l) => {
            const before = all[l];
            all[l] = before === undefined ? [left + shift, right + shift] : [Math.min(before[0], left + shift), Math.max(before[1], right + shift)];
        });
    });
    return all;
}

// The places of the Nodes across the levels, one box each, from 0: each over the middle of those under it. A list takes the place of the Node over it, all the way down.
function slotsOf({ order, under, levels }: NodeTree, isListed: (node: number) => boolean): { readonly at: readonly number[]; readonly count: number } {
    const depth = greatest([0, ...levels]) + 1;
    const reaches = new Map<number, Reach>();
    const beside = levels.map(() => 0);
    const taken = (own: readonly number[]): readonly Reach[] => own.map(node => {
        const reach = reaches.get(node);
        if (reach === undefined) {
            throw new Error('Internal: a Node is placed before those under it.');
        }
        reaches.delete(node);
        return reach;
    });
    for (const node of order.toReversed()) {
        const own = elementAt(under, node);
        const reach = taken(own);
        if (own.length === 0) {
            reaches.set(node, [[0, 0]]);
        } else if (isListed(node)) {
            reaches.set(node, Array.from({ length: depth - elementAt(levels, node) }, () => [0, 0] as const));
        } else {
            const shifts = packed(reach);
            const middle = (elementAt(shifts, 0) + elementAt(shifts, own.length - 1)) / 2;
            own.forEach((child, i) => { beside[child] = elementAt(shifts, i) - middle; });
            reaches.set(node, [[0, 0], ...together(reach, shifts.map(s => s - middle))]);
        }
    }
    const top = order.filter(node => elementAt(levels, node) === 0);
    const reach = taken(top);
    const shifts = packed(reach);
    const all = together(reach, shifts);
    const first = all.reduce((least, [left]) => Math.min(least, left), 0);
    top.forEach((node, i) => { beside[node] = elementAt(shifts, i) - first; });
    const at = levels.map(() => 0);
    for (const node of order) {
        at[node] = elementAt(at, node) + elementAt(beside, node);
        elementAt(under, node).forEach(child => { at[child] = elementAt(at, node); });
    }
    return { at, count: all.reduce((most, [, right]) => Math.max(most, right), first) - first + 1 };
}

// ---- Boxes ----

// The widest of `texts`, or 0 where there is none.
const widestOf = (texts: readonly { readonly width: number }[]): number => greatest([0, ...texts.map(t => t.width)]);

// The Node in one of its forms, or `null` where a word would have to be broken or a box would not fit.
function boxesOf({ graph, box, metrics }: NodeRoom, tree: NodeTree, way: Way, isWhole: boolean): Boxes | null {
    const { lineHeight: lh, textWidth } = metrics;
    const { levels, under } = tree;
    const listed = new Set(way === 'listed' ? tree.order.filter(node => { const own = elementAt(under, node); return own.length > 1 && own.every(child => elementAt(under, child).length === 0); }) : []);
    if (graph.nodes.length === 0 || (way === 'listed' && listed.size === 0)) {
        return null;
    }
    // Who stands in a list, and under whom.
    const over = new Map([...listed].flatMap(node => elementAt(under, node).map(child => [child, node] as const)));
    const says = graph.nodes.map(n => saidOf(n, isWhole));
    const edgeTexts = isWhole ? graph.edges.flatMap(({ text, to }) => (text === null ? [] : [{ to, width: textWidth(text) + 2 * besideText * lh }])) : [];
    const inList = Math.max(setIn * lh, setIn / 2 * lh + widestOf(edgeTexts.filter(t => over.has(t.to))));
    const wide = widestOf(edgeTexts.filter(t => !over.has(t.to)));
    const natural = Math.min(widest * lh, greatest([narrowest * lh, ...says.map((own, node) => greatest(own.map(t => textWidth(t.text))) + 2 * padAcross * lh + (over.has(node) ? inList : 0))]));
    const slots = slotsOf(tree, node => listed.has(node));
    const count = greatest(levels.filter((_, node) => !over.has(node))) + 1;
    const texts = (node: number, width: number): readonly Said[] | null => linesIn(elementAt(says, node), width - 2 * padAcross * lh + rounding, textWidth);
    const height = (lines: readonly Said[]): number => (lines.length + 2 * padDown) * lh;

    if (way === 'across') {
        const least = Math.max(leastAcross * lh, wide + setIn / 2 * lh);
        const width = Math.min(natural, (box.width - (count - 1) * least) / count);
        const lines = width < narrowest * lh ? null : allOf(says.map((_, node) => texts(node, width)));
        if (lines === null) {
            return null;
        }
        const high = greatest(lines.map(height));
        const gap = Math.min(gapBeside * lh, slots.count <= 1 ? 0 : (box.height - slots.count * high) / (slots.count - 1));
        if (slots.count * high > box.height || (slots.count > 1 && gap < gapInList * lh)) {
            return null;
        }
        const join = count === 1 ? 0 : Math.min(Math.max(least, mostAcross * lh), (box.width - count * width) / (count - 1));
        const left = box.x + (box.width - count * width - (count - 1) * join) / 2;
        const top = box.y + (box.height - slots.count * high - (slots.count - 1) * gap) / 2;
        const boxes = levels.map((level, node): Box => ({ x: left + level * (width + join), y: top + elementAt(slots.at, node) * (high + gap), width, height: high }));
        const stub = Math.max(join / 2, wide);
        return {
            nodes: placed(graph, boxes, lines, lh),
            lineOf: ({ from, to, text }) => {
                const [a, b] = [elementAt(boxes, from), elementAt(boxes, to)];
                const [start, end] = [{ x: a.x + a.width, y: a.y + a.height / 2 }, { x: b.x, y: b.y + b.height / 2 }];
                return { line: turned(start, end, { x: end.x - stub, y: start.y }, { x: end.x - stub, y: end.y }), text: text === null || !isWhole ? null : overEnd(text, end) };
            },
        };
    }

    // Beside the line down to a box its text has the half of the box and of the gap.
    const beside = Math.min(widest * lh, 2 * wide - gapBeside * lh);
    const width = Math.min(Math.max(natural, beside), (box.width + gapBeside * lh) / slots.count - gapBeside * lh);
    if (width < narrowest * lh || wide > (width + gapBeside * lh) / 2 + rounding) {
        return null;
    }
    const lines = allOf(says.map((_, node) => texts(node, width - (over.has(node) ? inList : 0))));
    if (lines === null) {
        return null;
    }
    const heights = Array.from({ length: count }, (_, level) => greatest([0, ...lines.flatMap((own, node) => (elementAt(levels, node) === level && !over.has(node) ? [height(own)] : []))]));
    const [least, most] = wide > 0 ? [leastDown + 1, mostDown] : [leastDown, mostDown];
    // How far down each level begins, and how far a list under one of its Nodes ends below that.
    const downTo = (join: number): readonly number[] => heights.map((_, level) => heights.slice(0, level).reduce((sum, h) => sum + h + join, 0));
    const listHeight = (node: number): number => elementAt(under, node).reduce((sum, child) => sum + gapInList * lh + height(elementAt(lines, child)), 0);
    const listHeights = new Map([...listed].map(node => [node, listHeight(node)] as const));
    const foot = (join: number): number => {
        const tops = downTo(join);
        return greatest([elementAt(tops, count - 1) + elementAt(heights, count - 1),
            ...[...listHeights].map(([node, own]) => elementAt(tops, elementAt(levels, node)) + elementAt(heights, elementAt(levels, node)) + own)]);
    };
    const needed = foot(least * lh);
    if (needed > box.height) {
        return null;
    }
    const join = count === 1 ? 0 : Math.min(most * lh, least * lh + (box.height - needed) / (count - 1));
    const tops = downTo(join);
    const left = box.x + (box.width - slots.count * (width + gapBeside * lh) + gapBeside * lh) / 2;
    const top = box.y + (box.height - foot(join)) / 2;
    const boxes = levels.map((level, node): Box => ({ x: left + elementAt(slots.at, node) * (width + gapBeside * lh), y: top + (over.has(node) ? 0 : elementAt(tops, level)), width, height: over.has(node) ? 0 : elementAt(heights, level) }));
    for (const node of listed) {
        const own = elementAt(boxes, node);
        let y = own.y + own.height;
        for (const child of elementAt(under, node)) {
            const high = height(elementAt(lines, child));
            boxes[child] = { x: own.x + inList, y: y + gapInList * lh, width: width - inList, height: high };
            y += gapInList * lh + high;
        }
    }
    return {
        nodes: placed(graph, boxes, lines, lh),
        lineOf: ({ from, to, text }) => {
            const [a, b] = [elementAt(boxes, from), elementAt(boxes, to)];
            if (over.has(to)) {
                const [start, end] = [{ x: a.x + setIn / 2 * lh, y: a.y + a.height }, { x: b.x, y: b.y + b.height / 2 }];
                return { line: [start, { x: start.x, y: end.y }, end], text: text === null || !isWhole ? null : overEnd(text, end) };
            }
            const [start, end] = [{ x: a.x + a.width / 2, y: a.y + a.height }, { x: b.x + b.width / 2, y: b.y }];
            return {
                line: turned(start, end, { x: start.x, y: end.y - join / 2 }, { x: end.x, y: end.y - join / 2 }),
                text: text === null || !isWhole ? null : Object.freeze({ text, x: end.x + besideText * lh, y: end.y - join / 4, anchor: 'start', says: 'edge' }),
            };
        },
    };

    // An Edge's text over the end of its line, before the box it comes to.
    function overEnd(text: string, end: NodePlace): NodeText {
        return Object.freeze({ text, x: end.x - besideText * lh, y: end.y - overLine * lh, anchor: 'end', says: 'edge' });
    }
}

// A line that turns twice, or not at all where its ends are opposite.
const turned = (start: NodePlace, end: NodePlace, first: NodePlace, second: NodePlace): readonly NodePlace[] =>
    (first.x === second.x && first.y === second.y ? [start, end] : start.x === end.x || start.y === end.y ? [start, end] : [start, first, second, end]);

/** A text of a box and what it says. */
type Said = Pick<NodeText, 'text' | 'says'>;

// What a Node's box says, each whole: its name, its second line and its value, or its name alone.
function saidOf(n: NodeAt, isWhole: boolean): readonly Said[] {
    const { node: { name, detail }, series } = n;
    const value = valueOf(n.node);
    return [
        { text: name, says: 'name' },
        ...(isWhole && detail !== undefined && hasDetail(n.node) ? [{ text: detail, says: 'detail' } as const] : []),
        ...(isWhole && value !== null ? [{ text: writeValue(series, value), says: 'value' } as const] : []),
    ];
}

// The same in the lines a box of that width holds, or `null` where a word is too wide for it or there are too many lines.
function linesIn(says: readonly Said[], width: number, textWidth: (text: string) => number): readonly Said[] | null {
    const lines: Said[] = [];
    for (const { text, says: what } of says) {
        const own = what === 'value' ? (textWidth(text) <= width ? [text] : null) : wholeWords(text, width, textWidth);
        if (own === null || own.length > (what === 'name' ? nameLines : detailLines)) {
            return null;
        }
        lines.push(...own.map(line => ({ text: line, says: what })));
    }
    return lines;
}

const allOf = <T extends object>(items: readonly (T | null)[]): readonly T[] | null => {
    const held = items.filter(item => item !== null);
    return held.length < items.length ? null : held;
};

const placed = ({ nodes }: NodeGraph, boxes: readonly Box[], lines: readonly (readonly Said[])[], lh: number): readonly PlacedNode[] => nodes.map(({ series, point }, node) => {
    const box = elementAt(boxes, node);
    const own = elementAt(lines, node);
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    return Object.freeze({
        seriesId: series.id, point, node, box: Object.freeze(box), middle: Object.freeze({ x, y }), radius: null, hollow: false,
        texts: Object.freeze(own.map(({ text, says }, i): NodeText => Object.freeze({ text, x, y: y + (i - (own.length - 1) / 2) * lh, anchor: 'middle', says }))),
    });
});

// ---- Dots ----

// A tree no form of boxes has room for: a dot for each Node, and its name beside it where it touches no other and no line, those nearest the top first.
function dotted({ drawing: { as, title }, graph, box, metrics }: NodeRoom, tree: NodeTree, across: boolean, isShown: (node: PlacedNode) => boolean, notes: readonly string[]): LaidNodes {
    const { lineHeight: lh, textWidth }: ChartMetricsResolved = metrics;
    const { levels, order, under } = tree;
    const slots = slotsOf(tree, () => false);
    const count = greatest([0, ...levels]) + 1;
    const [along, beside] = across ? [box.width, box.height] : [box.height, box.width];
    // The last level's names have the room of a level after them.
    const way = across ? along / count : Math.min(along / count, 4 * lh);
    const pitch = Math.min(beside / Math.max(1, slots.count), 2 * lh);
    const radius = Math.max(1, Math.min(dot * lh, 0.35 * pitch));
    const from = across ? box.x + radius : box.y + (along - way * count) / 2 + radius;
    const side = (across ? box.y : box.x) + (beside - slots.count * pitch) / 2;
    const at = (level: number, slot: number): NodePlace => {
        const [l, s] = [from + level * way, side + (slot + 0.5) * pitch];
        return Object.freeze(across ? { x: l, y: s } : { x: s, y: l });
    };
    const middles = levels.map((level, node) => at(level, elementAt(slots.at, node)));
    const back = Math.min(turn * lh, way / 2);
    const bare = graph.nodes.map(({ series, point }, node): PlacedNode => ({ seriesId: series.id, point, node, box: null, middle: elementAt(middles, node), radius, hollow: false, texts: [] }));
    const shown = bare.filter(isShown);
    const isThere = new Set(shown.map(n => n.node));
    const lines = edgesDrawn(graph, shown).map(e => {
        const [start, end] = [elementAt(middles, e.from), elementAt(middles, e.to)];
        return { e, line: across ? turned(start, end, { x: end.x - back, y: start.y }, { x: end.x - back, y: end.y }) : turned(start, end, { x: start.x, y: end.y - back }, { x: end.x, y: end.y - back }) };
    });

    const taken = new Taken(lh);
    for (const { middle: { x, y } } of shown) {
        taken.add({ x: x - radius, y: y - radius, width: 2 * radius, height: 2 * radius });
    }
    for (const node of order.filter(own => isThere.has(own))) {
        // The line from a Node to where it turns, and the one along those under it.
        const own = elementAt(under, node).filter(child => isThere.has(child)).map(child => elementAt(middles, child));
        const [first] = own;
        if (first !== undefined) {
            const { x, y } = elementAt(middles, node);
            const [a, b] = across ? [least(own.map(p => p.y), y), most(own.map(p => p.y), y)] : [least(own.map(p => p.x), x), most(own.map(p => p.x), x)];
            taken.add(across ? { x, y: y - 0.5, width: first.x - back - x, height: 1 } : { x: x - 0.5, y, width: 1, height: first.y - back - y });
            taken.add(across ? { x: first.x - back - 0.5, y: a, width: 1, height: b - a } : { x: a, y: first.y - back - 0.5, width: b - a, height: 1 });
        }
    }
    const written = new Map<number, NodeText>();
    for (const node of order.filter(own => isThere.has(own))) {
        const { x, y } = elementAt(middles, node);
        const isLeaf = elementAt(under, node).length === 0;
        const text = elementAt(graph.nodes, node).node.name;
        const own: NodeText = across || !isLeaf ? { text, x: x + radius + besideText * lh, y: across && !isLeaf ? y - overLine * lh : y, anchor: 'start', says: 'name' }
            : { text, x, y: y + radius + overLine * lh, anchor: 'middle', says: 'name' };
        const room = roomOf(own, textWidth(text), lh);
        if (isWithin(room, box) && taken.isFree(room)) {
            taken.add(room);
            written.set(node, Object.freeze(own));
        }
    }
    const nodes = shown.map((n): PlacedNode => { const text = written.get(n.node); return Object.freeze({ ...n, texts: Object.freeze(text === undefined ? [] : [text]) }); });
    return {
        nodes: Object.freeze({
            as, title, directed: false, across, nodes: Object.freeze(nodes), edges: Object.freeze(lines.map(({ e, line }) => edgeOf(e, line))), texts: Object.freeze([]),
        }),
        notes: [...notes, ...unwrittenNote(nodes.length - written.size)],
    };
}

const least = (values: readonly number[], from: number): number => values.reduce((a, b) => Math.min(a, b), from);
const most = (values: readonly number[], from: number): number => values.reduce((a, b) => Math.max(a, b), from);
