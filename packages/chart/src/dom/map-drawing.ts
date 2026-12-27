// Names on a map, drawn (ADR-0961): the ground in one path an outline, a region in its colour, hatched where it has no value, the discs and the dots, and the names over them all, cut at
// the edges of the map. The DOM grows with the outlines and the names, and not with the corners.
import { isInkTurned } from '../heat-map';
import type { MapLine, MapShape, PlacedMap, PlacedMapDisc, PlacedMapName } from '../placed-map';
import { elementAt } from '../must';
import type { SeriesPiece } from '../scene';
import { mapScene } from '../scenes/map';
import type { ChosenPoints } from '../selected-points';
import { colourKeyMarkup, legendMarkup, sizeKeyMarkup } from './chart-drawing';
import { placedIn, type OwnDrawing } from './own-drawing';
import { element, escapeText, lookClasses, markerPath, n } from './svg-markup';

/** How far apart the lines through a region without a value are, in CSS pixels. */
const hatchStep = 6;

const path = (cls: string, d: string): string => (d === '' ? '' : element('path', [['class', cls], ['d', d]]));

const cornersOf = (line: MapLine): string => {
    let out = `M${n(elementAt(line, 0))},${n(elementAt(line, 1))}`;
    for (let i = 2; i < line.length; i += 2) {
        out += `${i === 2 ? 'L' : ' '}${n(elementAt(line, i))},${n(elementAt(line, i + 1))}`;
    }
    return out;
};

const ringsOf = ({ rings }: MapShape): string => rings.map(ring => `${cornersOf(ring)}Z`).join('');

// A region that is cut at the end of the globe has its borders apart, so that the cut is not drawn as one.
const shape = (cls: string, own: MapShape): string => (own.borders === null ? path(cls, ringsOf(own))
    : path(`${cls} ex-chart-map-cut`, ringsOf(own)) + path('ex-chart-map-border', own.borders.map(cornersOf).join('')));

// Within the map's box and cut there.
const cut = ({ x, y, width, height }: PlacedMap['box'], cls: string, markup: string): string => (markup === '' ? '' : element('svg', [
    ['class', cls], ['x', n(x)], ['y', n(y)], ['width', n(width)], ['height', n(height)], ['viewBox', `${n(x)} ${n(y)} ${n(width)} ${n(height)}`],
], markup));

// Lines from the lower left to the upper right, `hatchStep` apart across the whole map, as far as each lies in the region.
function hatching({ rings }: MapShape, { x, y, width, height }: PlacedMap['box']): string {
    let out = '';
    for (let at = Math.ceil((x + y) / hatchStep) * hatchStep; at < x + y + width + height; at += hatchStep) {
        const ends: number[] = [];
        for (const ring of rings) {
            let [ax, ay] = [elementAt(ring, ring.length - 2), elementAt(ring, ring.length - 1)];
            for (let i = 0; i < ring.length; i += 2) {
                const [bx, by] = [elementAt(ring, i), elementAt(ring, i + 1)];
                const [from, to] = [ax + ay - at, bx + by - at];
                if (from > 0 !== to > 0) {
                    ends.push(ax + (bx - ax) * from / (from - to));
                }
                [ax, ay] = [bx, by];
            }
        }
        const inOrder = ends.toSorted((a, b) => a - b);
        for (let i = 0; i + 1 < inOrder.length; i += 2) {
            const [from, to] = [Math.max(x, at - y - height, elementAt(inOrder, i)), Math.min(x + width, at - y, elementAt(inOrder, i + 1))];
            out += from < to ? `M${n(from)},${n(at - from)}L${n(to)},${n(at - to)}` : '';
        }
    }
    return out;
}

/** The outlines no name is. */
export const mapGroundMarkup = ({ box, ground }: PlacedMap): string => cut(box, 'ex-chart-map-ground', ground.map(own => shape('ex-chart-map-land', own)).join(''));

const scaleOf = ({ diverging }: PlacedMap): string => (diverging ? 'diverge' : 'ramp');

/** The regions, the largest first, so that one within another lies over it. */
export function mapRegionsMarkup(map: PlacedMap): string {
    return cut(map.box, 'ex-chart-map-regions', map.names.toSorted((a, b) => b.area - a.area).map(({ shape: own, band, missing }) => (own === null ? ''
        : shape(`ex-chart-map-region${band === null ? '' : ` ex-chart-${scaleOf(map)}-${String(band)}`}`, own) + (missing ? path('ex-chart-map-missing', hatching(own, map.box)) : ''))).join(''));
}

const outlineOf = ({ x, y, radius }: PlacedMapDisc): string => markerPath('circle', x, y, radius);

/** The discs of an Amount, or the dots of a Level, the largest first. */
export function mapDiscsMarkup(map: PlacedMap, piece: SeriesPiece): string {
    const own = map.names.flatMap(({ disc }) => (disc === null || disc.seriesId !== piece.id ? [] : [disc])).toSorted((a, b) => b.radius - a.radius);
    return own.length === 0 ? '' : element('g', [['class', `ex-chart-series ex-chart-by-colour ${lookClasses(piece.look)}`], ['data-series', piece.id]], own.map(disc =>
        path(`ex-chart-map-disc${disc.hollow ? ' ex-chart-map-hollow' : disc.band === null ? '' : ` ex-chart-${scaleOf(map)}-${String(disc.band)}`}`, outlineOf(disc))).join(''));
}

// Beside a disc a name has a halo of the background; on a region it has the ink of its band.
const nameClass = ({ disc, band }: PlacedMapName, diverging: boolean): string => (disc !== null ? 'ex-chart-map-name'
    : `ex-chart-cell-labels${band !== null && diverging ? ' ex-chart-cell-labels-diverge' : ''}${band !== null && isInkTurned(band, diverging) ? ' ex-chart-cell-labels-turned' : ''}`);

/** The names that have room. */
export const mapLabelsMarkup = (map: PlacedMap): string => element('g', [['class', 'ex-chart-map-labels']], map.names.map(name => (name.text === null ? ''
    : element('text', [
        ['class', nameClass(name, map.diverging)],
        ['x', n(name.text.x)], ['y', n(name.text.y)], ['dy', '0.35em'], ['text-anchor', name.text.anchor],
    ], escapeText(name.text.text)))).join(''));

// The outline of a region, and of its disc, over everything else.
function over(map: PlacedMap, names: readonly PlacedMapName[]): string {
    const regions = names.map(({ shape: own }) => (own === null ? '' : own.borders === null ? ringsOf(own) : own.borders.map(cornersOf).join(''))).join('');
    const discs = names.map(({ disc }) => (disc === null ? '' : outlineOf(disc))).join('');
    return cut(map.box, 'ex-chart-map-over', path('ex-chart-cell-over ex-chart-cell-over-halo', regions + discs) + path('ex-chart-cell-over', regions + discs));
}

/** The outline of the name pointed at. */
export const mapGuideMarkup = (map: PlacedMap, index: number): string => over(map, [elementAt(map.names, index)]);

/** The outlines of the names chosen: where a colour is a value nothing is paled (ADR-0935). */
export function mapChosenMarkup(map: PlacedMap, chosen: ChosenPoints): string {
    const own = map.names.filter(({ points }) => points.some(({ seriesId, point }) => chosen.get(seriesId)?.has(point) === true));
    return own.length === 0 ? '' : element('g', [['class', 'ex-chart-selected']], over(map, own));
}

/** Names on a map (ADR-0961). */
export const drawing: OwnDrawing = {
    scene: mapScene,
    parts: (scene, lineHeight) => {
        const map = placedIn(scene, 'map');
        return scene.panels.flatMap(({ name, series, legend }) => [
            { key: `ground:${name}`, markup: mapGroundMarkup(map) },
            { key: `regions:${name}`, markup: mapRegionsMarkup(map) },
            ...series.map(piece => ({ key: `series:${piece.id}`, markup: mapDiscsMarkup(map, piece) })),
            { key: `names:${name}`, markup: mapLabelsMarkup(map) },
            { key: `legend:${name}`, markup: legendMarkup(legend, [], lineHeight) },
            ...scene.colourKeys.map(key => ({ key: `colour:${key.seriesId}`, markup: colourKeyMarkup(key, lineHeight, 'ramp') })),
            ...scene.sizeKeys.map(key => ({ key: `size:${key.seriesId}`, markup: sizeKeyMarkup(key, lineHeight) })),
        ]);
    },
    chosen: (scene, points) => mapChosenMarkup(placedIn(scene, 'map'), points),
    guide: (scene, index) => mapGuideMarkup(placedIn(scene, 'map'), index),
};
