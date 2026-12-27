// Flows between Nodes, drawn (ADR-0951, and as a chord diagram ADR-0953): a band for each, whose height is its value all the way, the Nodes' bars over them, and the names beside those. What a
// series draws is one path, so that the DOM grows with the names there is room for and not with the flows (CH-3); its bands are pale, and their edges less so, which
// keeps each to be followed where two cross.
import type { FlowText, PlacedFlow, PlacedFlowNode, PlacedFlows } from '../placed-flows';
import type { Box } from '../metrics';
import { elementAt, present } from '../must';
import { cornersOf, sidesOf, type FlowRibbon, type RibbonSide } from '../ribbons';
import type { SeriesPiece } from '../scene';
import { flowScene } from '../scenes/flows';
import type { ChosenPoints } from '../selected-points';
import { arcOutline } from './arcs';
import { legendMarkup } from './chart-drawing';
import { placedIn, seriesIn, type OwnDrawing } from './own-drawing';
import { element, escapeText, lookClasses, n } from './svg-markup';

const path = (cls: string, d: string): string => (d === '' ? '' : element('path', [['class', cls], ['d', d]]));

// A band's outline: along its upper edge from stop to stop, and back along its lower one. Between two columns it curves, leaving and arriving level.
function outlineOf({ centre }: PlacedFlows, { stops, height, ribbon }: PlacedFlow): string {
    if (ribbon !== null) {
        return ribbonOutline(present(centre, 'the middle of the ring'), ribbon);
    }
    const upper = stops.map(({ x, y }, i) => {
        if (i === 0) {
            return `M${n(x)},${n(y)}`;
        }
        const before = elementAt(stops, i - 1);
        return i % 2 === 0 ? `L${n(x)},${n(y)}` : curve(before.x, before.y, x, y);
    }).join('');
    const lower = stops.toReversed().map(({ x, y }, i) => {
        const foot = y + height;
        if (i === 0) {
            return `V${n(foot)}`;
        }
        const before = elementAt(stops, stops.length - i);
        return i % 2 === 0 ? `L${n(x)},${n(foot)}` : curve(before.x, before.y + height, x, foot);
    }).join('');
    return `${upper}${lower}Z`;
}

const curve = (x0: number, y0: number, x1: number, y1: number): string => {
    const half = (x0 + x1) / 2;
    return `C${n(half)},${n(y0)} ${n(half)},${n(y1)} ${n(x1)},${n(y1)}`;
};

const at = ({ x, y }: { readonly x: number; readonly y: number }): string => `${n(x)},${n(y)}`;

const along = ([, out, into, end]: RibbonSide): string => `C${at(out)} ${at(into)} ${at(end)}`;

// A ribbon's outline: along the ring where it leaves, across to its arrow, and back.
function ribbonOutline(centre: { readonly x: number; readonly y: number }, ribbon: FlowRibbon): string {
    const [from, to, , tip] = cornersOf(centre, ribbon);
    const [away, back] = sidesOf(centre, ribbon);
    const { leaves, radius } = ribbon;
    return `M${at(from)}A${n(radius)},${n(radius)} 0 ${leaves.to - leaves.from > 0.5 ? '1' : '0'} 1 ${at(to)}${along(away)}L${at(tip)}L${at(back[0])}${along(back)}Z`;
}

function nodeOutline({ centre }: PlacedFlows, { box, arc }: PlacedFlowNode): string {
    return box === null ? arcOutline(present(centre, 'the middle of the ring'), present(arc, 'an arc')) : barOf(box);
}

const barOf = ({ x, y, width, height }: Box): string => `M${n(x)},${n(y)}H${n(x + width)}V${n(y + height)}H${n(x)}Z`;

/** The bands of a series, or those of its `flows` alone. */
export const flowsMarkup = (placed: PlacedFlows, piece: SeriesPiece, flows: readonly PlacedFlow[]): string =>
    element('g', [['class', `ex-chart-series ${lookClasses(piece.look)}`], ['data-series', piece.id]], path('ex-chart-flow', flows.map(flow => outlineOf(placed, flow)).join('')));

/** The Nodes' bars, or their arcs. */
export const flowNodesMarkup = (placed: PlacedFlows): string => element('g', [['class', 'ex-chart-flow-nodes']], path('ex-chart-flow-node', placed.nodes.map(node => nodeOutline(placed, node)).join('')));

const written = ({ text, x, y, anchor }: FlowText, cls: string): string =>
    element('text', [['class', cls], ['x', n(x)], ['y', n(y)], ['dy', '0.35em'], ['text-anchor', anchor]], escapeText(text));

/** The columns' names, and beside each Node its own and what it comes to. */
export const flowLabelsMarkup = ({ nodes, heads }: PlacedFlows): string => element('g', [['class', 'ex-chart-flow-labels']], [
    ...heads.map(t => written(t, 'ex-chart-flow-head')),
    ...nodes.flatMap(({ texts }) => texts.map(t => written(t, t.isName ? 'ex-chart-flow-name' : 'ex-chart-flow-value'))),
].join(''));

/** The outline of the band pointed at, or of a Node with every band that meets it, over all the others, on a halo of the background. */
export function flowGuideMarkup(placed: PlacedFlows, index: number): string {
    const { nodes, flows } = placed;
    const node = nodes[index];
    const d = node === undefined ? outlineOf(placed, elementAt(flows, index - nodes.length))
        : nodeOutline(placed, node) + flows.filter(f => f.from === index || f.to === index).map(flow => outlineOf(placed, flow)).join('');
    return path('ex-chart-cell-over ex-chart-cell-over-halo', d) + path('ex-chart-cell-over', d);
}

/** The bands chosen, drawn again over the others, which the stylesheet pales (ADR-0935). */
export function flowsChosenMarkup(placed: PlacedFlows, series: readonly SeriesPiece[], chosen: ChosenPoints): string {
    const drawn = series.map(piece => {
        const points = chosen.get(piece.id);
        const own = points === undefined ? [] : placed.flows.filter(({ seriesId, point }) => seriesId === piece.id && points.has(point));
        return own.length === 0 ? '' : flowsMarkup(placed, piece, own);
    }).join('');
    return drawn === '' ? '' : element('g', [['class', 'ex-chart-selected']], drawn);
}

/** Flows between Nodes (ADR-0951, ADR-0953). */
export const drawing: OwnDrawing = {
    scene: flowScene,
    parts: (scene, lineHeight) => {
        const flows = placedIn(scene, 'flows');
        return scene.panels.flatMap(({ name, series, legend }) => [
            ...series.map(piece => ({ key: `series:${piece.id}`, markup: flowsMarkup(flows, piece, flows.flows.filter(flow => flow.seriesId === piece.id)) })),
            // Over what is chosen of the bands, as every kind's text is.
            { key: `labels:${name}`, markup: flowNodesMarkup(flows) },
            { key: `names:${name}`, markup: flowLabelsMarkup(flows) },
            { key: `legend:${name}`, markup: legendMarkup(legend, [], lineHeight) },
        ]);
    },
    chosen: (scene, points) => flowsChosenMarkup(placedIn(scene, 'flows'), seriesIn(scene), points),
    guide: (scene, index) => flowGuideMarkup(placedIn(scene, 'flows'), index),
};
