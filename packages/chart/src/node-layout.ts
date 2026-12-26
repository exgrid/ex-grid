// Nodes and the Edges between them, as they are placed (ADR-0954): what a tree (`TreeLayout`) and a network (`NetworkLayout`) come to, and what of them the pointer
// is on. The port of the C# engine's `NodeLayout`, held to it by the shared cases under tests/cases/chart/.
import type { Box, ChartMetricsResolved } from './metrics';
import type { ChartSeries, NodeDrawing, NodeShape } from './model';
import { elementAt } from './must';
import type { EdgeAt, NodeGraph } from './nodes';

/** A place on the chart, in CSS pixels. */
export interface NodePlace {
    /** How far across it is. */
    readonly x: number;
    /** How far down it is. */
    readonly y: number;
}

/** A text of a chart of Nodes: a line of a Node's name, its second line or its value, or what an Edge says (ADR-0954). */
export interface NodeText {
    /** The text, whole. */
    readonly text: string;
    /** Where it is written across, in CSS pixels: its start, its middle or its end. */
    readonly x: number;
    /** The middle of it down. */
    readonly y: number;
    /** What stands at `x`. */
    readonly anchor: 'start' | 'middle' | 'end';
    /** What it says. */
    readonly says: 'name' | 'detail' | 'value' | 'edge';
}

/** A Node as drawn (ADR-0954). */
export interface PlacedNode {
    /** The series it is in. */
    readonly seriesId: string;
    /** Its place among its series' Nodes. */
    readonly point: number;
    /** Its place among all the chart's Nodes. */
    readonly node: number;
    /** Its box, or `null` where it is a dot. */
    readonly box: Box | null;
    /** The middle of it. */
    readonly middle: NodePlace;
    /** Its dot's radius in CSS pixels, or `null` where it is a box. */
    readonly radius: number | null;
    /** Whether its dot is a ring, having no value where others have one. */
    readonly hollow: boolean;
    /** What is written in its box or beside its dot. */
    readonly texts: readonly NodeText[];
}

/** An Edge as drawn (ADR-0954). */
export interface PlacedNodeEdge {
    /** The Node it starts at, as its place among those drawn. */
    readonly from: number;
    /** The Node it ends at. */
    readonly to: number;
    /** What it says, or `null`. */
    readonly text: string | null;
    /** The corners of its line, from the Node it starts at. */
    readonly line: readonly NodePlace[];
    /** The corners of the arrow it ends in; none where it has no direction. */
    readonly arrow: readonly NodePlace[];
}

/** A chart of Nodes, laid out (ADR-0954). */
export interface PlacedNodes {
    /** The form. */
    readonly as: NodeShape;
    /** What the Nodes' values are. */
    readonly title: string;
    /** Whether an Edge has a direction. */
    readonly directed: boolean;
    /** Whether a tree runs across the page; not in a network. */
    readonly across: boolean;
    /** The Nodes drawn, series by series. */
    readonly nodes: readonly PlacedNode[];
    /** The Edges drawn, in their own order. */
    readonly edges: readonly PlacedNodeEdge[];
    /** What is written beside the Edges. */
    readonly texts: readonly NodeText[];
}

/** What Nodes are laid out from. */
export interface NodeRoom {
    readonly drawing: Required<NodeDrawing>;
    /** Every series, the hidden ones too, whose Nodes keep their places. */
    readonly all: readonly ChartSeries[];
    readonly visible: readonly ChartSeries[];
    readonly graph: NodeGraph;
    readonly box: Box;
    readonly metrics: ChartMetricsResolved;
}

/** Nodes laid out, with what the Notes say of them. */
export interface LaidNodes {
    readonly nodes: PlacedNodes;
    readonly notes: readonly string[];
}

/** The Edges between Nodes that are drawn, each with the places of its ends among them. */
export function edgesDrawn({ edges }: NodeGraph, drawn: readonly Pick<PlacedNode, 'node'>[]): readonly (EdgeAt & { readonly ends: readonly [from: number, to: number] })[] {
    const places = new Map(drawn.map((n, i) => [n.node, i] as const));
    return edges.flatMap(e => {
        const [from, to] = [places.get(e.from), places.get(e.to)];
        return from === undefined || to === undefined ? [] : [{ ...e, ends: [from, to] as const }];
    });
}

/** Rectangles that no two may touch, kept by the rows they reach so that one is held against those near it alone. */
export class Taken {
    readonly #row: number;
    readonly #rows = new Map<number, Box[]>();

    /** `row` is about how high most of them are. */
    constructor(row: number) {
        this.#row = row;
    }

    /** Whether nothing taken touches `box`. */
    isFree(box: Box): boolean {
        return this.#rowsOf(box).every(row => {
            const own = this.#rows.get(row);
            return own === undefined || own.every(b => b.x >= box.x + box.width || b.x + b.width <= box.x || b.y >= box.y + box.height || b.y + b.height <= box.y);
        });
    }

    /** Takes `box`. */
    add(box: Box): void {
        for (const row of this.#rowsOf(box)) {
            const own = this.#rows.get(row);
            if (own === undefined) {
                this.#rows.set(row, [box]);
            } else {
                own.push(box);
            }
        }
    }

    #rowsOf({ y, height }: Box): readonly number[] {
        const [from, to] = [Math.floor(y / this.#row), Math.floor((y + height) / this.#row)];
        return Array.from({ length: to - from + 1 }, (_, i) => from + i);
    }
}

/** The room a line of text takes. */
export const roomOf = ({ x, y, anchor }: Pick<NodeText, 'x' | 'y' | 'anchor'>, width: number, height: number): Box =>
    ({ x: anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2, y: y - height / 2, width, height });

/** Whether `inner` lies in `outer`. */
export const isWithin = (inner: Box, outer: Box): boolean =>
    inner.x >= outer.x && inner.x + inner.width <= outer.x + outer.width && inner.y >= outer.y && inner.y + inner.height <= outer.y + outer.height;

/** Whether a stretch of a line comes into a box. */
export function crosses(a: NodePlace, b: NodePlace, { x, y, width, height }: Box): boolean {
    // Nearly every line is wholly to one side.
    if ((a.x <= x && b.x <= x) || (a.x >= x + width && b.x >= x + width) || (a.y <= y && b.y <= y) || (a.y >= y + height && b.y >= y + height)) {
        return false;
    }
    let [from, to] = [0, 1];
    for (const [start, way, low, high] of [[a.x, b.x - a.x, x, x + width], [a.y, b.y - a.y, y, y + height]] as const) {
        if (way === 0) {
            if (start <= low || start >= high) {
                return false;
            }
        } else {
            const [one, other] = [(low - start) / way, (high - start) / way];
            [from, to] = [Math.max(from, Math.min(one, other)), Math.min(to, Math.max(one, other))];
        }
    }
    return from < to;
}

/** How far from a dot, and from an Edge, the pointer still takes it, in lines of text. */
const dotReach = 0.6;
const edgeReach = 0.4;

/** How many places of a chart of Nodes are read: each Node, and each Edge of a network after them. */
export const countOfNodes = ({ as, nodes, edges }: PlacedNodes): number => nodes.length + (as === 'network' ? edges.length : 0);

/** The Node at a place of the plot, by its place among those drawn, or an Edge of a network, by its own after all of them; −1 where there is none. */
export function nodeAt({ as, nodes, edges }: PlacedNodes, x: number, y: number, lineHeight: number): number {
    const boxed = nodes.findIndex(({ box }) => box !== null && x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height);
    if (boxed >= 0) {
        return boxed;
    }
    let [found, nearest] = [-1, Infinity];
    for (const [i, { middle, radius }] of nodes.entries()) {
        const away = Math.sqrt((middle.x - x) * (middle.x - x) + (middle.y - y) * (middle.y - y));
        if (radius !== null && away <= Math.max(radius, dotReach * lineHeight) && away < nearest) {
            [found, nearest] = [i, away];
        }
    }
    if (found >= 0 || as === 'tree') {
        return found;
    }
    for (const [i, { line: [a, b] }] of edges.entries()) {
        const away = a === undefined || b === undefined ? Infinity : awayFrom(a, b, x, y);
        if (away <= edgeReach * lineHeight && away < nearest) {
            [found, nearest] = [nodes.length + i, away];
        }
    }
    return found;
}

// How far a place lies from a stretch of a line.
function awayFrom(a: NodePlace, b: NodePlace, x: number, y: number): number {
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const long = dx * dx + dy * dy;
    const t = long === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / long));
    const [ox, oy] = [a.x + t * dx - x, a.y + t * dy - y];
    return Math.sqrt(ox * ox + oy * oy);
}

/** Where the reading of a Node, or of an Edge after them, stands. */
export function middleOfNode({ nodes, edges }: PlacedNodes, index: number): NodePlace {
    const node = nodes[index];
    if (node !== undefined) {
        return node.middle;
    }
    const { line } = elementAt(edges, index - nodes.length);
    const [a, b] = [elementAt(line, 0), elementAt(line, line.length - 1)];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** Names that are not written, as the Notes count them. */
export const unwrittenNote = (count: number): readonly string[] =>
    (count === 0 ? [] : [`${String(count)} ${count === 1 ? 'name has' : 'names have'} no room: point at ${count === 1 ? 'its dot' : 'a dot'} to read it.`]);
