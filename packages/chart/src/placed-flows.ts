// Flows between Nodes as they are placed (ADR-0951, ADR-0953), and which of them a place on the chart is of. flow-layout.ts and chord-layout.ts place them.
import type { FlowSide } from './flows';
import type { Box } from './metrics';
import type { ChartValue, FlowShape } from './model';
import { elementAt, present } from './must';
import { isOnArc, middleOfArc, type PartArc } from './placed-parts';
import { isInRibbon, middleOfRibbon, type FlowRibbon } from './ribbons';

/** A place a band passes: its upper edge there, in CSS pixels (ADR-0951). */
export interface FlowStop {
    /** How far across it is. */
    readonly x: number;
    /** How far down the band's upper edge is there. */
    readonly y: number;
}

/** A flow as drawn (ADR-0951): a band of one height from its first stop to its last, or in a chord diagram a ribbon across the ring (ADR-0953). */
export interface PlacedFlow {
    /** The series it is in. */
    readonly seriesId: string;
    /** Its place among its series' flows. */
    readonly point: number;
    /** The Node it runs from, as its place among those drawn. */
    readonly from: number;
    /** The Node it runs to. */
    readonly to: number;
    /** Its value. */
    readonly value: ChartValue;
    /** How high it is, or how wide a ribbon is at both its ends, measured along the ring. */
    readonly height: number;
    /**
     * Its stops, none in a chord diagram: two for each time it goes from a column to the next: it curves from the first of the two to the second, and runs level from there to the next two,
     * past the Nodes of a column it does not stop at.
     */
    readonly stops: readonly FlowStop[];
    /** Its ribbon in a chord diagram; `null` in a Sankey diagram. */
    readonly ribbon: FlowRibbon | null;
}

/** A text of a chart of Flows: a line of a Node's name, what it comes to, or a column's name (ADR-0951). */
export interface FlowText {
    /** The text, whole. */
    readonly text: string;
    /** Where it starts or ends across, in CSS pixels. */
    readonly x: number;
    /** The middle of it down. */
    readonly y: number;
    /** What stands at `x`. */
    readonly anchor: 'start' | 'middle' | 'end';
    /** Whether it is a name, and not a value. */
    readonly isName: boolean;
}

/** A Node as drawn (ADR-0951). */
export interface PlacedFlowNode {
    /** Its place among the axis' names. */
    readonly node: number;
    /** The column it stands in, from 0; 0 in a chord diagram, which has none. */
    readonly column: number;
    /** What comes into it, those of the hidden series included. */
    readonly comesIn: FlowSide;
    /** What goes out of it. */
    readonly goesOut: FlowSide;
    /** Its bar in a Sankey diagram; `null` in a chord diagram. */
    readonly box: Box | null;
    /** Its arc in a chord diagram; `null` in a Sankey diagram. */
    readonly arc: PartArc | null;
    /** Its name, and in a Sankey diagram what it comes to; nothing where there is no room. */
    readonly texts: readonly FlowText[];
}

/** A chart of Flows, laid out (ADR-0951). */
export interface PlacedFlows {
    /** The form. */
    readonly as: FlowShape;
    /** What the values are. */
    readonly title: string;
    /** The Nodes a drawn flow meets, column by column from the top, or clockwise around the ring. */
    readonly nodes: readonly PlacedFlowNode[];
    /** The flows drawn, in the order they leave their Nodes. */
    readonly flows: readonly PlacedFlow[];
    /** The columns' names over them, where the axis' groups say them and there is room. */
    readonly heads: readonly FlowText[];
    /** The middle of the ring, or `null` in a Sankey diagram and where none is drawn. */
    readonly centre: { readonly x: number; readonly y: number } | null;
}

/** The Node or the flow at a place of the plot: a Node by its place among them, and a flow by its own after all of them; −1 where there is none. */
export function flowAt({ nodes, flows, centre }: PlacedFlows, x: number, y: number): number {
    const node = nodes.findIndex(({ box, arc }) => (box !== null ? x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height
        : isOnArc(present(arc, 'an arc'), x - present(centre, 'the middle of the ring').x, y - present(centre, 'the middle of the ring').y)));
    if (node >= 0) {
        return node;
    }
    // Where bands cross, the thinner one: the other can be pointed at elsewhere.
    let found = -1;
    const isOver = (flow: PlacedFlow): boolean => {
        if (flow.ribbon !== null) {
            return isInRibbon(present(centre, 'the middle of the ring'), flow.ribbon, x, y);
        }
        const upper = upperEdge(flow, x);
        return upper !== undefined && y >= upper && y < upper + flow.height;
    };
    flows.forEach((flow, i) => {
        if (isOver(flow) && (found < 0 || flow.height < elementAt(flows, found).height)) {
            found = i;
        }
    });
    return found < 0 ? -1 : nodes.length + found;
}

// A band's upper edge at a place across, or `undefined` where it does not run.
function upperEdge({ stops }: PlacedFlow, x: number): number | undefined {
    const next = stops.findIndex(s => s.x > x);
    if (next <= 0) {
        return undefined;
    }
    const [a, b] = [elementAt(stops, next - 1), elementAt(stops, next)];
    if (next % 2 === 0) {
        return a.y;
    }
    // The curve leaves and arrives level, its two handles half way across, so that it goes ever onward: how far along it `x` is, is found by halving.
    const share = (x - a.x) / (b.x - a.x);
    let [low, high] = [0, 1];
    for (let i = 0; i < 40; i++) {
        const t = (low + high) / 2;
        if (1.5 * t - 1.5 * t * t + t * t * t < share) {
            low = t;
        } else {
            high = t;
        }
    }
    const t = (low + high) / 2;
    return a.y + (b.y - a.y) * (3 * t * t - 2 * t * t * t);
}

/** The middle of a Node or of a flow, by its place as {@link flowAt} counts them: where a key's reading stands. */
export function middleOfFlow(placed: PlacedFlows, index: number): { readonly x: number; readonly y: number } {
    const { nodes, flows, centre } = placed;
    if (index < nodes.length) {
        const { box, arc } = elementAt(nodes, index);
        return box === null ? middleOfArc(present(centre, 'the middle of the ring'), present(arc, 'an arc')) : { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }
    const flow = elementAt(flows, index - nodes.length);
    if (flow.ribbon !== null) {
        return middleOfRibbon(present(centre, 'the middle of the ring'), flow.ribbon);
    }
    // Half way along its first curve, whose middle stands half way between its ends.
    const [a, b] = [elementAt(flow.stops, 0), elementAt(flow.stops, 1)];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y + flow.height) / 2 };
}
