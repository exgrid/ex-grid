// Names around a middle, drawn (ADR-0960): the rings and the spokes in one path each, the Reference Lines on them, the shapes of Levels with a dot at each value, or the
// bars of Amounts in one path a series, and over them the numbers of the rings and the names. The DOM grows with the series and the names, and no further.
import { elementAt } from '../must';
import { cornersAt } from '../polar-layout';
import type { PlacedPolar, PlacedPolarPiece, PolarText } from '../placed-polar';
import { onCircle } from '../round';
import type { SeriesPiece } from '../scene';
import { polarScene } from '../scenes/polar';
import type { ChosenPoints } from '../selected-points';
import type { StageCorner } from '../placed-stages';
import { legendMarkup } from './chart-drawing';
import { placedIn, seriesIn, type OwnDrawing } from './own-drawing';
import { element, escapeText, lookClasses, markerPath, n } from './svg-markup';

/** How far the outline of the value pointed at stands off its dot, in CSS pixels. */
const offDot = 3;

const path = (cls: string, d: string): string => (d === '' ? '' : element('path', [['class', cls], ['d', d]]));

const polyline = (corners: readonly StageCorner[], closed: boolean): string => `M${corners.map(({ x, y }) => `${n(x)},${n(y)}`).join('L')}${closed ? 'Z' : ''}`;

// A ring as the marks are read: straight from spoke to spoke around shapes, and a circle around bars.
const ring = (polar: PlacedPolar, away: number): string => (polar.straight ? polyline(cornersAt(polar, away), true) : markerPath('circle', polar.centre.x, polar.centre.y, away));

// A bar, as wide at its end as at its foot.
function barOutline({ centre, width }: PlacedPolar, turn: number, from: number, to: number): string {
    const [ax, ay] = onCircle(centre, from, turn);
    const [bx, by] = onCircle(centre, to, turn);
    const [dx, dy] = onCircle({ x: 0, y: 0 }, width / 2, turn + 0.25);
    return polyline([{ x: ax - dx, y: ay - dy }, { x: bx - dx, y: by - dy }, { x: bx + dx, y: by + dy }, { x: ax + dx, y: ay + dy }], true);
}

const dotRadius = (lineHeight: number): number => lineHeight / 5;

const barsMarkup = (polar: PlacedPolar, pieces: readonly PlacedPolarPiece[]): string =>
    path('ex-chart-bars', pieces.map(({ turn, from, to }) => (from === null || to === null || from === to ? '' : barOutline(polar, turn, from, to))).join(''));

const dotsMarkup = (piece: SeriesPiece, pieces: readonly PlacedPolarPiece[], lineHeight: number): string =>
    path('ex-chart-markers', pieces.map(({ to, middle: { x, y } }) => (to === null ? '' : markerPath(piece.look.shape, x, y, dotRadius(lineHeight)))).join(''));

const inSeries = (piece: SeriesPiece, markup: string): string => element('g', [['class', `ex-chart-series ${lookClasses(piece.look)}`], ['data-series', piece.id]], markup);

/** The spokes and the rings of the scale, zero's stronger, and the Reference Lines on them. */
export function polarRingsMarkup(polar: PlacedPolar): string {
    const { centre, hole, radius, spokes, rings, lines } = polar;
    const rays = spokes.map(turn => `M${onCircle(centre, hole, turn).map(n).join(',')}L${onCircle(centre, radius, turn).map(n).join(',')}`).join('');
    return element('g', [['class', 'ex-chart-polar-rings']],
        path('ex-chart-polar-spokes', rays) + path('ex-chart-polar-ring', rings.filter(r => r.value !== 0).map(r => ring(polar, r.radius)).join(''))
        + path('ex-chart-polar-ring ex-chart-polar-zero', rings.filter(r => r.value === 0).map(r => ring(polar, r.radius)).join(''))
        + lines.map(({ tone, band, from, to }) => element('g', [['class', `ex-chart-reference${tone === null ? '' : ` ex-chart-reference-${tone}`}`]], band
            ? element('path', [['class', 'ex-chart-reference-band'], ['fill-rule', 'evenodd'], ['d', (from === 0 ? '' : ring(polar, from)) + ring(polar, to)]])
            : path('ex-chart-reference-line ex-chart-polar-line', ring(polar, from)))).join(''));
}

/** A series' shape with a dot at each of its values, or its bars. */
export function polarMarkup(polar: PlacedPolar, piece: SeriesPiece, lineHeight: number): string {
    const own = polar.pieces.filter(p => p.seriesId === piece.id);
    if (polar.as === 'bars') {
        return inSeries(piece, barsMarkup(polar, own));
    }
    const drawn = polar.shapes.filter(s => s.seriesId === piece.id).map(({ lines, closed }) => {
        const d = lines.map(line => polyline(line, closed)).join('');
        return (polar.fill && closed ? path('ex-chart-polar-fill', d) : '') + path('ex-chart-path', d);
    }).join('');
    return inSeries(piece, drawn + dotsMarkup(piece, own, lineHeight));
}

const written = ({ text, x, y, anchor, says }: PolarText): string => element('text', [
    ['class', `ex-chart-polar-${says}`], ['x', n(x)], ['y', n(y)], ['dy', '0.35em'], ['text-anchor', anchor],
], escapeText(text));

/** The numbers of the rings and the names. */
export const polarLabelsMarkup = ({ texts }: PlacedPolar): string => element('g', [['class', 'ex-chart-polar-labels']], texts.map(written).join(''));

/** The spoke of the name pointed at, and the outline of the value nearest to the pointer on a halo of the background. */
export function polarGuideMarkup(polar: PlacedPolar, index: number, lineHeight: number): string {
    const { position, turn, from, to, middle: { x, y } } = elementAt(polar.pieces, index);
    const spoke = elementAt(polar.spokes, position);
    const line = path('ex-chart-guide-line', `M${onCircle(polar.centre, polar.hole, spoke).map(n).join(',')}L${onCircle(polar.centre, polar.radius, spoke).map(n).join(',')}`);
    const d = from === null || to === null ? '' : polar.as === 'bars' ? barOutline(polar, turn, from, to) : markerPath('circle', x, y, dotRadius(lineHeight) + offDot);
    return line + path('ex-chart-cell-over ex-chart-cell-over-halo', d) + path('ex-chart-cell-over', d);
}

/** The values chosen, drawn again over the others, which the stylesheet pales (ADR-0935): a shape's as dots, a line having no part that is one value's. */
export function polarChosenMarkup(polar: PlacedPolar, series: readonly SeriesPiece[], chosen: ChosenPoints, lineHeight: number): string {
    const kept = series.map(piece => {
        const points = chosen.get(piece.id);
        const own = points === undefined ? [] : polar.pieces.filter(({ seriesId, point }) => seriesId === piece.id && point !== null && points.has(point));
        return own.length === 0 ? '' : inSeries(piece, polar.as === 'bars' ? barsMarkup(polar, own) : dotsMarkup(piece, own, lineHeight));
    }).join('');
    return kept === '' ? '' : element('g', [['class', 'ex-chart-selected']], kept);
}

/** Values around a middle (ADR-0960). */
export const drawing: OwnDrawing = {
    scene: polarScene,
    parts: (scene, lineHeight) => {
        const polar = placedIn(scene, 'polar');
        return scene.panels.flatMap(({ name, series, legend }) => [
            { key: `rings:${name}`, markup: polarRingsMarkup(polar) },
            ...series.map(piece => ({ key: `series:${piece.id}`, markup: polarMarkup(polar, piece, lineHeight) })),
            { key: `names:${name}`, markup: polarLabelsMarkup(polar) },
            { key: `legend:${name}`, markup: legendMarkup(legend, [], lineHeight) },
        ]);
    },
    chosen: (scene, points, { lineHeight }) => polarChosenMarkup(placedIn(scene, 'polar'), seriesIn(scene), points, lineHeight),
    guide: (scene, index, { lineHeight }) => polarGuideMarkup(placedIn(scene, 'polar'), index, lineHeight),
};
