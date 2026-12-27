// Nodes and the Edges between them as they are placed (ADR-0954), and which of them a place on the chart is of. tree-layout.ts and network-layout.ts place them.
import type { Box } from './metrics';
import type { NodeShape } from './model';
import { elementAt } from './must';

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
