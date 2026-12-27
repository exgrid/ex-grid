// Nodes and the Edges between them, as they are placed (ADR-0954): what a tree (`TreeLayout`) and a network (`NetworkLayout`) come to, and what of them the pointer
// is on. The port of the C# engine's `NodeLayout`, held to it by the shared cases under tests/cases/chart/.
import type { Box, ChartMetricsResolved } from './metrics';
import type { ChartSeries, NodeDrawing } from './model';
import type { EdgeAt, NodeGraph } from './nodes';
import type { NodePlace, NodeText, PlacedNode, PlacedNodes } from './placed-nodes';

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

/** Names that are not written, as the Notes count them. */
export const unwrittenNote = (count: number): readonly string[] =>
    (count === 0 ? [] : [`${String(count)} ${count === 1 ? 'name has' : 'names have'} no room: point at ${count === 1 ? 'its dot' : 'a dot'} to read it.`]);
