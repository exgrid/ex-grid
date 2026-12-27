// Parts within one another, drawn (ADR-0950): a rectangle or an arc for each, the strips of a treemap's branches, and what is written in them. What a series draws
// is a path for each strength of its colour or each band of a column's, so that the DOM grows with the names there is room for and not with the parts (CH-3).
import { isInkTurned } from '../heat-map';
import type { Box } from '../metrics';
import { elementAt, present } from '../must';
import type { PartText, PlacedPart, PlacedParts } from '../placed-parts';
import type { SeriesPiece } from '../scene';
import { partScene } from '../scenes/parts';
import type { ChosenPoints } from '../selected-points';
import { arcOutline } from './arcs';
import { colourKeyMarkup, legendMarkup } from './chart-drawing';
import { placedIn, seriesIn, type OwnDrawing } from './own-drawing';
import { element, escapeText, lookClasses, n } from './svg-markup';

const path = (cls: string, d: string): string => (d === '' ? '' : element('path', [['class', cls], ['d', d]]));

const outlineOfBox = ({ x, y, width, height }: Box): string => `M${n(x)},${n(y)}H${n(x + width)}V${n(y + height)}H${n(x)}Z`;

function outlineOf({ centre }: PlacedParts, { box, arc }: PlacedPart): string {
    return box !== null ? outlineOfBox(box) : arcOutline(present(centre, 'the middle of the rings'), present(arc, 'an arc'));
}

// How strong a series' colour is in a part, from 1, the palest. In a treemap a branch is the ground of what stands in it; in a sunburst it is a ring of its own,
// the innermost the strongest. An ink that reads on the page reads on each of them.
function toneOf(as: PlacedParts['as'], { path: { length: depth }, point }: PlacedPart): number {
    return as === 'treemap' ? (point !== null ? 3 : depth === 1 ? 1 : 2) : Math.max(1, 5 - depth);
}

// The class of what a part is filled with: a band of its column's colours, grey where it has none, or a strength of its series' own.
function fillOf(parts: PlacedParts, { colourDiverging }: SeriesPiece, node: PlacedPart): string {
    return node.band !== null ? `ex-chart-part ex-chart-${colourDiverging ? 'diverge' : 'ramp'}-${String(node.band)}`
        : node.uncoloured && node.point !== null ? 'ex-chart-part ex-chart-part-missing'
        : `ex-chart-part ex-chart-part-tone-${String(toneOf(parts.as, node))}${node.uncoloured ? ' ex-chart-part-grey' : ''}`;
}

/** The rectangles or the arcs of a series, or of its `nodes` alone. */
export function partsMarkup(parts: PlacedParts, piece: SeriesPiece, nodes: readonly PlacedPart[]): string {
    // A branch lies under what is in it, and one level after another over the last.
    const layers = new Map<string, { readonly depth: number; d: string }>();
    for (const node of nodes) {
        const depth = node.point === null ? node.path.length : Infinity;
        const fill = fillOf(parts, piece, node);
        const key = `${String(depth)} ${fill}`;
        const own = layers.get(key);
        if (own === undefined) {
            layers.set(key, { depth, d: outlineOf(parts, node) });
        } else {
            own.d += outlineOf(parts, node);
        }
    }
    const drawn = [...layers].toSorted(([, a], [, b]) => (a.depth === b.depth ? 0 : a.depth - b.depth)).map(([key, { d }]) => path(key.slice(key.indexOf(' ') + 1), d));
    return element('g', [['class', `ex-chart-series ${lookClasses(piece.look)}${isByColour(nodes) ? ' ex-chart-by-colour' : ''}`], ['data-series', piece.id]], drawn.join(''));
}

const isByColour = (nodes: readonly PlacedPart[]): boolean => nodes.some(node => node.band !== null || node.uncoloured);

const written = ({ text, x, y, anchor, angle }: PartText, cls: string): string => element('text', [
    ['class', cls], ['x', n(x)], ['y', n(y)], ['dy', '0.35em'], ['text-anchor', anchor], ...(angle === 0 ? [] : [['transform', `rotate(${n(angle)} ${n(x)} ${n(y)})`] as const]),
], escapeText(text));

/** The names and the values written in the parts, each in ink that is read on what it stands on, and what they come to in the hole of the rings. */
export function partLabelsMarkup(parts: PlacedParts, series: readonly SeriesPiece[]): string {
    const isDiverging = new Map(series.map(s => [s.id, s.colourDiverging]));
    return element('g', [['class', 'ex-chart-part-labels']], [
        ...parts.nodes.flatMap(({ seriesId, band, point, texts }) => {
            const diverging = isDiverging.get(seriesId) === true;
            const ink = band === null ? '' : ` ex-chart-cell-labels${diverging ? ' ex-chart-cell-labels-diverge' : ''}${isInkTurned(band, diverging) ? ' ex-chart-cell-labels-turned' : ''}`;
            return texts.map(t => written(t, `${t.isName ? `ex-chart-part-name${point === null ? ' ex-chart-part-branch' : ''}` : 'ex-chart-part-value'}${ink}`));
        }),
        ...parts.texts.map(t => written(t, t.isName ? 'ex-chart-part-name ex-chart-part-branch' : 'ex-chart-part-value')),
    ].join(''));
}

/** The outline of the part or the branch pointed at, over all the others, on a halo of the background. */
export function partGuideMarkup(parts: PlacedParts, index: number): string {
    return outlinesMarkup(outlineOf(parts, elementAt(parts.nodes, index)));
}

const outlinesMarkup = (d: string): string => path('ex-chart-cell-over ex-chart-cell-over-halo', d) + path('ex-chart-cell-over', d);

/** The parts chosen: drawn again over the others, which the stylesheet pales, or outlined where their colours are values, a paler one being another value (ADR-0935). */
export function partsChosenMarkup(parts: PlacedParts, series: readonly SeriesPiece[], chosen: ChosenPoints): string {
    const drawn = series.map(piece => {
        const points = chosen.get(piece.id);
        const nodes = points === undefined ? [] : parts.nodes.filter(({ seriesId, point }) => seriesId === piece.id && point !== null && points.has(point));
        return nodes.length === 0 ? '' : isByColour(nodes) ? outlinesMarkup(nodes.map(node => outlineOf(parts, node)).join('')) : partsMarkup(parts, piece, nodes);
    }).join('');
    return drawn === '' ? '' : element('g', [['class', 'ex-chart-selected']], drawn);
}

/** Parts within one another (ADR-0950). */
export const drawing: OwnDrawing = {
    scene: partScene,
    parts: (scene, lineHeight) => {
        const tree = placedIn(scene, 'parts');
        return scene.panels.flatMap(({ name, series, legend }) => [
            ...series.map(piece => ({ key: `series:${piece.id}`, markup: partsMarkup(tree, piece, tree.nodes.filter(node => node.seriesId === piece.id)) })),
            { key: `labels:${name}`, markup: partLabelsMarkup(tree, series) },
            { key: `legend:${name}`, markup: legendMarkup(legend, [], lineHeight) },
            ...scene.colourKeys.map(key => ({ key: `colour:${key.seriesId}`, markup: colourKeyMarkup(key, lineHeight, 'ramp') })),
        ]);
    },
    chosen: (scene, points) => partsChosenMarkup(placedIn(scene, 'parts'), seriesIn(scene), points),
    guide: (scene, index) => partGuideMarkup(placedIn(scene, 'parts'), index),
};
