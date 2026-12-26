// The Selected Points drawn over an unchanged drawing (ADR-0935): each mark again as it was, by the writers that drew it, while the stylesheet
// pales the series under them; a line's points as dots, a line having no part that is one point's. Where colour is the value, a cell's or a mark's
// that takes it from a column, nothing is paled and the chosen are outlined, since a paler colour reads as another value.
import { standsBeside } from '../bars';
import type { ChartDefinition } from '../definition';
import type { PlacedHeatMap } from '../heat-map';
import { defined, elementAt } from '../must';
import { lowerBound } from '../numbers';
import type { ChartSeries } from '../model';
import { dotAt, profilesOf, type PlacedProfiles } from '../profiles';
import type { ChartScene, PanelScene, SeriesPiece } from '../scene';
import { placer, standingStacks, type ChosenPoints, type Place } from '../selected-points';
import type { StandingStack } from '../stacked-areas';
import type { DrawnMarker } from '../series-drawing';
import { breaksMarkup, cellOutline, isByColour, leavesOut, seriesMarkup, slicesMarkup, targetsMarkup } from './chart-drawing';
import { chosenLinesMarkup } from './profile-drawing';
import { element, lookClasses, markerPath } from './svg-markup';

/** What is drawn over panel `panel` for the points chosen in it; empty where none of them is shown there. */
export function selectionMarkup(definition: ChartDefinition, scene: ChartScene, panel: number, chosen: ChosenPoints, lineHeight: number, devicePixelRatio: number): string {
    const p = elementAt(scene.panels, panel);
    const standing = standingStacks(definition, p);
    const drawn = scene.heatMap !== null ? cellsChosen(definition, scene.heatMap, chosen)
        : p.series.map(piece => {
            const points = chosen.get(piece.id);
            return points === undefined ? '' : pieceMarkup(definition, scene, p, piece, points, standing.get(piece.id), lineHeight, devicePixelRatio);
        }).join('');
    // A bar drawn again is cut again where the axis leaves a stretch out (ADR-0945).
    return drawn === '' ? '' : element('g', [['class', 'ex-chart-selected']], drawn) + (leavesOut(p) ? breaksMarkup(p, lineHeight) : '');
}

/** The rows chosen of a chart of Profiles, over all its plots (ADR-0949): each row's line, or its dot in every plot, as it was drawn. The stylesheet pales the others. */
export function rowsChosenMarkup(definition: ChartDefinition, scene: ChartScene, profiles: PlacedProfiles, chosen: ChosenPoints, lineHeight: number, devicePixelRatio: number): string {
    const [first] = scene.panels;
    const drawn = first === undefined || profiles.placed.length === 0 ? '' : first.series.map(piece => {
        const points = chosen.get(piece.id);
        const s = defined(definition.series.find(own => own.id === piece.id), `the series '${piece.id}'`);
        return points === undefined ? '' : profiles.as === 'lines' ? chosenLinesMarkup(profiles, s, piece, points, devicePixelRatio)
            : seriesMarkup({ ...piece, markers: scene.panels.flatMap((panel, i) => dotsOf(profiles, s, panel, i, piece.id, points, devicePixelRatio)) }, first.plot, lineHeight, false);
    }).join('');
    return drawn === '' ? '' : element('g', [['class', 'ex-chart-selected']], drawn);
}

function dotsOf(profiles: PlacedProfiles, s: ChartSeries, { series, plot }: PanelScene, panel: number, id: string, chosen: ReadonlySet<number>, devicePixelRatio: number): readonly DrawnMarker[] {
    const places = [...chosen].flatMap(i => {
        const at = dotAt(profiles, panel, plot, elementAt(profilesOf(s), i));
        return at === null ? [] : [{ i, ...at }];
    });
    return marksOfPoints(defined(series.find(own => own.id === id), `the series '${id}' in plot ${String(panel)}`), places, devicePixelRatio);
}

function pieceMarkup(definition: ChartDefinition, scene: ChartScene, panel: PanelScene, piece: SeriesPiece, chosen: ReadonlySet<number>, standing: StandingStack | undefined,
    lineHeight: number, devicePixelRatio: number): string {
    const s = defined(definition.series.find(own => own.id === piece.id), `the series '${piece.id}'`);
    const held = heldIn([...chosen].map(i => elementAt(s.points, i).x));
    if (scene.round !== null) {
        return slicesMarkup(piece, scene.circles.filter(c => held(c.position, c.position)));
    }
    if (standsBeside(piece) || piece.kind === 'priceRange') {
        const bars = piece.bars.filter(b => held(b.from, b.to));
        const marks: SeriesPiece = {
            ...bare(piece), bars,
            boxes: piece.boxes.filter(b => chosen.has(b.point)),
            spans: piece.spans.filter(b => chosen.has(b.point)),
            candles: piece.candles.filter(c => held(c.from, c.to)),
            bricks: piece.bricks.filter(b => held(b.position, b.position)),
            volumes: piece.volumes.filter(v => held(v.from, v.to)),
            // An Interval stands on the middle of its bar, which would else be drawn over the half of it inside.
            whiskers: piece.whiskers.filter(w => bars.some(b => Math.abs(b.x - w.x) < b.halfWidth)),
        };
        const any = [marks.bars, marks.boxes, marks.spans, marks.candles, marks.volumes].some(own => own.length > 0);
        return any ? seriesMarkup(marks, panel.plot, lineHeight, scene.down)
            + (piece.targets.length === 0 ? '' : targetsMarkup({ ...piece, targets: piece.targets.filter(t => held(t.position, t.position)) }, scene.down)) : '';
    }
    const place = placer(definition, s, panel, scene, standing);
    const places = [...chosen].flatMap(i => {
        const at = place(i);
        return at === null ? [] : [{ i, ...at }];
    });
    if (piece.kind === 'observation') {
        const marks = marksOfPoints(piece, places, devicePixelRatio);
        return marks.length === 0 ? ''
            : isByColour(piece) ? ringsMarkup(marks, lineHeight) : seriesMarkup({ ...bare(piece), markers: marks }, panel.plot, lineHeight, scene.down);
    }
    // One column of pixels takes two dots at most, its highest and its lowest, however many of its points are chosen (CH-3).
    const columns = new Map<number, readonly [top: Place, foot: Place]>();
    for (const at of places) {
        const column = Math.round(at.x);
        const [top, foot] = columns.get(column) ?? [at, at];
        columns.set(column, [at.y < top.y ? at : top, at.y > foot.y ? at : foot]);
    }
    const dots = [...columns.values()].flatMap(([top, foot]) => (top === foot ? [top] : [top, foot]))
        .map(({ x, y }) => (scene.down ? markerPath(piece.look.shape, y, x, lineHeight / 4) : markerPath(piece.look.shape, x, y, lineHeight / 4)));
    return dots.length === 0 ? ''
        : element('g', [['class', `ex-chart-series ${lookClasses(piece.look)}`], ['data-series', piece.id]], element('path', [['class', 'ex-chart-selected-dots'], ['d', dots.join('')]]));
}

// A series' piece with nothing of its own drawn.
const bare = (piece: SeriesPiece): SeriesPiece => ({
    ...piece, lines: [], forecastLines: [], markers: [], extrapolated: [], candles: [], bricks: [], volumes: [], whiskers: [], bands: [], edges: [], bars: [], targets: [], boxes: [], spans: [], joins: [], areas: [],
});

/** Whether any of `positions` is from one to another. */
export function heldIn(positions: readonly number[]): (from: number, to: number) => boolean {
    const own = [...new Set(positions)].toSorted((a, b) => a - b);
    return (from, to) => {
        const first = own[lowerBound(own, from)];
        return first !== undefined && first <= to;
    };
}

/** The marks some points of an Observation stand in: their own, or the one they were merged into on their device pixel (ADR-0290). */
export function marksOfPoints(piece: SeriesPiece, places: readonly (Pick<Place, 'x' | 'y'> & { readonly i: number })[], devicePixelRatio: number): readonly DrawnMarker[] {
    const pixel = ({ x, y }: Pick<Place, 'x' | 'y'>): string => `${String(Math.floor(x * devicePixelRatio))},${String(Math.floor(y * devicePixelRatio))}`;
    const own = new Set(places.map(p => p.i));
    const pixels = new Set(places.map(pixel));
    return piece.markers.filter(m => own.has(m.point) || (m.count > 1 && pixels.has(pixel(m))));
}

// A ring around each mark, clear of it, on a halo that parts it from what lies behind.
function ringsMarkup(marks: readonly DrawnMarker[], lineHeight: number): string {
    const d = marks.map(m => markerPath('circle', m.x, m.y, (m.radius === undefined ? lineHeight / 5 : m.radius) + 2.5)).join('');
    return element('path', [['class', 'ex-chart-cell-over ex-chart-cell-over-halo'], ['d', d]]) + element('path', [['class', 'ex-chart-cell-over'], ['d', d]]);
}

function cellsChosen(definition: ChartDefinition, heat: PlacedHeatMap, chosen: ChosenPoints): string {
    const d = heat.rows.flatMap((row, r) => {
        const points = chosen.get(row.seriesId);
        if (points === undefined) {
            return [];
        }
        const s = defined(definition.series.find(own => own.id === row.seriesId), `the series '${row.seriesId}'`);
        const held = heldIn([...points].map(i => elementAt(s.points, i).x));
        return heat.columns.flatMap((c, i) => (held(c.from, c.to) ? [cellOutline(heat, r * heat.columns.length + i)] : []));
    }).join('');
    return d === '' ? '' : element('path', [['class', 'ex-chart-cell-over ex-chart-cell-over-halo'], ['d', d]]) + element('path', [['class', 'ex-chart-cell-over'], ['d', d]]);
}
