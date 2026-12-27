// Nodes and the Edges between them, drawn (ADR-0954): the Edges in one path under the Nodes, a series' boxes or dots in one path each, and what is written in and beside
// them. The DOM grows with the names there is room for, and not with the Nodes (CH-3).
import type { Box } from '../metrics';
import { elementAt } from '../must';
import type { NodePlace, NodeText, PlacedNode, PlacedNodeEdge, PlacedNodes } from '../placed-nodes';
import type { SeriesPiece } from '../scene';
import { nodeScene } from '../scenes/nodes';
import type { ChosenPoints } from '../selected-points';
import { legendMarkup, sizeKeyMarkup } from './chart-drawing';
import { placedIn, seriesIn, type OwnDrawing } from './own-drawing';
import { element, escapeText, lookClasses, n } from './svg-markup';

const path = (cls: string, d: string): string => (d === '' ? '' : element('path', [['class', cls], ['d', d]]));

/** How round the corners of a box are, in CSS pixels. */
const corner = 3;

function boxOutline({ x, y, width, height }: Box): string {
    const r = Math.min(corner, width / 2, height / 2);
    const turn = (dx: number, dy: number): string => `a${n(r)},${n(r)} 0 0 1 ${n(dx)},${n(dy)}`;
    return `M${n(x + r)},${n(y)}H${n(x + width - r)}${turn(r, r)}V${n(y + height - r)}${turn(-r, r)}H${n(x + r)}${turn(-r, -r)}V${n(y + r)}${turn(r, -r)}Z`;
}

const dotOutline = ({ x, y }: NodePlace, radius: number): string => `M${n(x - radius)},${n(y)}a${n(radius)},${n(radius)} 0 1 0 ${n(2 * radius)},0a${n(radius)},${n(radius)} 0 1 0 ${n(-2 * radius)},0Z`;

const outlineOf = ({ box, middle, radius }: PlacedNode): string => (box !== null ? boxOutline(box) : radius === null ? '' : dotOutline(middle, radius));

const lineOf = ({ line }: PlacedNodeEdge): string => `M${line.map(({ x, y }) => `${n(x)},${n(y)}`).join('L')}`;

const arrowOf = ({ arrow }: PlacedNodeEdge): string => (arrow.length === 0 ? '' : `M${arrow.map(({ x, y }) => `${n(x)},${n(y)}`).join('L')}Z`);

// The lines of a tree, each stretch once however many of those under one share it: drawn over itself a thin line is a darker one.
function treeLines(edges: readonly PlacedNodeEdge[]): string {
    const [across, down] = [new Map<string, [number, number][]>(), new Map<string, [number, number][]>()];
    for (const { line } of edges) {
        line.slice(1).forEach((b, i) => {
            const a = elementAt(line, i);
            const isLevel = a.y === b.y;
            const [rows, at, from, to] = isLevel ? [across, n(a.y), a.x, b.x] : [down, n(a.x), a.y, b.y];
            const own = rows.get(at);
            const stretch: [number, number] = [Math.min(from, to), Math.max(from, to)];
            if (own === undefined) {
                rows.set(at, [stretch]);
            } else {
                own.push(stretch);
            }
        });
    }
    return [...across].map(([y, own]) => merged(own).map(([a, b]) => `M${n(a)},${y}H${n(b)}`).join('')).join('')
        + [...down].map(([x, own]) => merged(own).map(([a, b]) => `M${x},${n(a)}V${n(b)}`).join('')).join('');
}

// Stretches of one line, those that touch as one.
function merged(stretches: readonly (readonly [from: number, to: number])[]): readonly (readonly [from: number, to: number])[] {
    const all: [number, number][] = [];
    for (const [from, to] of stretches.toSorted((a, b) => a[0] - b[0])) {
        const last = all.at(-1);
        if (last !== undefined && from <= last[1]) {
            last[1] = Math.max(last[1], to);
        } else {
            all.push([from, to]);
        }
    }
    return all;
}

/** The Edges, and the arrows those with a direction end in. */
export const nodeEdgesMarkup = ({ as, edges }: PlacedNodes): string => element('g', [['class', 'ex-chart-node-edges']],
    path('ex-chart-node-edge', as === 'tree' ? treeLines(edges) : edges.map(lineOf).join('')) + path('ex-chart-node-arrow', edges.map(arrowOf).join('')));

/** The boxes or the dots of a series, or of its `nodes` alone. */
export function nodesMarkup(piece: SeriesPiece, nodes: readonly PlacedNode[]): string {
    const [boxes, rings, dots] = [nodes.filter(own => own.box !== null), nodes.filter(own => own.box === null && own.hollow), nodes.filter(own => own.box === null && !own.hollow)];
    return element('g', [['class', `ex-chart-series ${lookClasses(piece.look)}`], ['data-series', piece.id]],
        path('ex-chart-node-box', boxes.map(outlineOf).join('')) + path('ex-chart-node-ring', rings.map(outlineOf).join('')) + path('ex-chart-node-dot', dots.map(outlineOf).join('')));
}

const written = (cls: string, { text, x, y, anchor }: NodeText): string =>
    element('text', [['class', cls], ['x', n(x)], ['y', n(y)], ['dy', '0.35em'], ['text-anchor', anchor]], escapeText(text));

/** What is written in the boxes, beside the dots and beside the Edges. */
export const nodeLabelsMarkup = ({ nodes, texts }: PlacedNodes): string =>
    element('g', [['class', 'ex-chart-node-labels']], [
        // Beside a line or a dot, where lines may run under it.
        ...[...texts, ...nodes.flatMap(own => (own.box === null ? own.texts : []))].map(text => written('ex-chart-node-beside', text)),
        ...nodes.flatMap(own => (own.box === null ? [] : own.texts)).map(text => written(`ex-chart-node-${text.says}`, text)),
    ].join(''));

/** The outline of the Node pointed at, with every Edge of a network that meets it, or of the Edge pointed at with its two ends, over all the others. */
export function nodeGuideMarkup({ as, nodes, edges }: PlacedNodes, index: number): string {
    const node = nodes[index];
    const own = node === undefined ? [elementAt(edges, index - nodes.length)] : as === 'tree' ? edges.filter(e => e.to === index) : edges.filter(e => e.from === index || e.to === index);
    const outlined = node === undefined ? own.flatMap(({ from, to }) => [elementAt(nodes, from), elementAt(nodes, to)]) : [node];
    const d = outlined.map(outlineOf).join('') + own.map(lineOf).join('');
    // An arrow is filled, for an outline of one runs on past its tip and into the dot.
    return path('ex-chart-cell-over ex-chart-cell-over-halo', d) + path('ex-chart-node-arrow-over', own.map(arrowOf).join('')) + path('ex-chart-cell-over', d);
}

/** The Nodes chosen, drawn again over the others, which the stylesheet pales (ADR-0935). */
export function nodesChosenMarkup({ nodes }: PlacedNodes, series: readonly SeriesPiece[], chosen: ChosenPoints): string {
    const drawn = series.map(piece => {
        const points = chosen.get(piece.id);
        const own = points === undefined ? [] : nodes.filter(({ seriesId, point }) => seriesId === piece.id && points.has(point));
        return own.length === 0 ? '' : nodesMarkup(piece, own);
    }).join('');
    return drawn === '' ? '' : element('g', [['class', 'ex-chart-selected']], drawn);
}

/** Nodes and the Edges between them (ADR-0954). */
export const drawing: OwnDrawing = {
    scene: nodeScene,
    parts: (scene, lineHeight) => {
        const nodes = placedIn(scene, 'nodes');
        return scene.panels.flatMap(({ name, series, legend }) => [
            { key: `edges:${name}`, markup: nodeEdgesMarkup(nodes) },
            ...series.map(piece => ({ key: `series:${piece.id}`, markup: nodesMarkup(piece, nodes.nodes.filter(node => node.seriesId === piece.id)) })),
            { key: `legend:${name}`, markup: legendMarkup(legend, [], lineHeight) },
            { key: `names:${name}`, markup: nodeLabelsMarkup(nodes) },
            ...scene.sizeKeys.map(key => ({ key: `size:${key.seriesId}`, markup: sizeKeyMarkup(key, lineHeight) })),
        ]);
    },
    chosen: (scene, points) => nodesChosenMarkup(placedIn(scene, 'nodes'), seriesIn(scene), points),
    guide: (scene, index) => nodeGuideMarkup(placedIn(scene, 'nodes'), index),
};
