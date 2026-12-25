// The Update Marks (ADR-0938): over an unchanged drawing, a glow in the series' own colour on what the last update brought or changed. It says where to look and
// no value, so it is drawn wide and pale, and what it lies on is read through it.
import { standsBeside } from '../bars';
import type { ChartDefinition } from '../definition';
import type { PlacedHeatMap } from '../heat-map';
import type { ChartSeries } from '../model';
import { defined, elementAt } from '../must';
import type { ChartScene, PanelScene, SeriesPiece } from '../scene';
import { pixelsOf, placer, standingStacks, type Place } from '../selected-points';
import { hasInterval, stepInterval } from '../series-drawing';
import type { StandingStack } from '../stacked-areas';
import type { UpdatedPoints } from '../updates';
import { cellOutline, rect, sliceOutline } from './chart-drawing';
import { heldIn, marksOfPoints } from './selection-drawing';
import { element, lookClasses, n } from './svg-markup';

/** What is drawn over panel `panel` for the points an update brought or changed there; empty where none of them is shown. */
export function updateMarkup(definition: ChartDefinition, scene: ChartScene, panel: number, updated: UpdatedPoints, lineHeight: number, devicePixelRatio: number): string {
    const p = elementAt(scene.panels, panel);
    if (scene.heatMap !== null) {
        return cellsUpdated(definition, scene.heatMap, updated, lineHeight);
    }
    const standing = standingStacks(definition, p);
    return p.series.map(piece => {
        const points = updated.get(piece.id);
        const outline = points === undefined ? '' : outlineOf(definition, scene, p, piece, [...points.keys()], standing.get(piece.id), devicePixelRatio);
        // Wider around a line, which is thin, than around what has a size of its own.
        return outline === '' ? '' : glow(lookClasses(piece.look), piece.id, outline, lineHeight * (hasSize(scene, piece) ? 0.35 : 0.8));
    }).join('');
}

const glow = (classes: string, id: string, d: string, width: number): string =>
    element('g', [['class', `ex-chart-updated ${classes}`.trimEnd()], ['data-series', id]], element('path', [['class', 'ex-chart-updated-mark'], ['stroke-width', n(width)], ['d', d]]));

const hasSize = (scene: ChartScene, piece: SeriesPiece): boolean => scene.round !== null || standsBeside(piece) || piece.kind === 'priceRange';

function outlineOf(definition: ChartDefinition, scene: ChartScene, panel: PanelScene, piece: SeriesPiece, points: readonly number[], standing: StandingStack | undefined,
    devicePixelRatio: number): string {
    const s = defined(definition.series.find(own => own.id === piece.id), `the series '${piece.id}'`);
    if (hasSize(scene, piece)) {
        const held = heldIn(points.map(i => elementAt(s.points, i).x));
        const block = (x: number, halfWidth: number, a: number, b: number): string => (scene.down
            ? rect(Math.min(a, b), x - halfWidth, Math.max(a, b), x + halfWidth) : rect(x - halfWidth, Math.min(a, b), x + halfWidth, Math.max(a, b)));
        return scene.round !== null
            ? scene.circles.filter(c => held(c.position, c.position)).flatMap(c => c.slices.filter(slice => slice.seriesId === piece.id && slice.to > slice.from).map(slice => sliceOutline(c, slice))).join('')
            : [
                ...piece.bars.filter(b => held(b.from, b.to)).map(b => block(b.x, b.halfWidth, b.baseY, b.endY)),
                ...piece.candles.filter(c => held(c.from, c.to)).map(c => block(c.x, c.halfWidth, c.highY, c.lowY)),
                ...piece.volumes.filter(v => held(v.from, v.to)).map(v => block(v.x, v.halfWidth, v.topY, v.baseY)),
            ].join('');
    }
    const at = placer(definition, s, panel, scene, standing);
    const places = [...points].toSorted((a, b) => a - b).flatMap(i => {
        const place = at(i);
        return place === null ? [] : [{ i, ...place }];
    });
    const say = ({ x, y }: Place): string => (scene.down ? `${n(y)},${n(x)}` : `${n(x)},${n(y)}`);
    if (piece.kind === 'observation') {
        // A line of no length with round ends is a disc.
        return marksOfPoints(piece, places, devicePixelRatio).map(m => `M${say(m)}h0`).join('');
    }
    if (piece.kind !== 'level') {
        return places.map(place => {
            const [from, to] = extentOf(s, scene, place.i, place.x);
            return `M${say({ x: from, y: place.y })}L${say({ x: to, y: place.y })}`;
        }).join('');
    }
    // What came one after another is one stretch of its line, and a point alone is a disc on it.
    let d = '';
    let before: (Place & { readonly i: number }) | undefined;
    for (const place of thinnedAlong(places)) {
        d += before !== undefined && place.follows ? `L${say(place)}` : `M${say(place)}h0`;
        before = place;
    }
    return d;
}

// How far across a step goes, as far as the plot shows it.
function extentOf(s: ChartSeries, scene: ChartScene, i: number, x: number): readonly [from: number, to: number] {
    if (!hasInterval(s, i)) {
        return [x, x];
    }
    const across = pixelsOf(scene);
    const [from, to] = stepInterval(s, i).map(at => across.get(at));
    // An end out of the range shown is cut at the position that is in it.
    return [from ?? x, to ?? x];
}

interface Along extends Place {
    readonly i: number;
    /** Whether the line goes on to it from the one before. */
    readonly follows: boolean;
}

// The places a line goes through, one column of pixels keeping its first, its highest, its lowest and its last (CH-3).
function thinnedAlong(places: readonly (Place & { readonly i: number })[]): readonly Along[] {
    const kept: Along[] = [];
    let column: Along[] = [];
    const flush = (): void => {
        const heights = column.map(p => p.y);
        const [top, foot] = [Math.min(...heights), Math.max(...heights)];
        column.forEach((p, at) => {
            if (at === 0 || at === column.length - 1 || !p.follows || p.y === top || p.y === foot) {
                kept.push(p);
            }
        });
        column = [];
    };
    places.forEach((p, at) => {
        const before = places[at - 1];
        const next = { ...p, follows: before !== undefined && before.i === p.i - 1 };
        const [first] = column;
        if (first !== undefined && Math.round(first.x) !== Math.round(next.x)) {
            flush();
        }
        column.push(next);
    });
    flush();
    return kept;
}

function cellsUpdated(definition: ChartDefinition, heat: PlacedHeatMap, updated: UpdatedPoints, lineHeight: number): string {
    const d = heat.rows.flatMap((row, r) => {
        const points = updated.get(row.seriesId);
        if (points === undefined) {
            return [];
        }
        const s = defined(definition.series.find(own => own.id === row.seriesId), `the series '${row.seriesId}'`);
        const held = heldIn([...points.keys()].map(i => elementAt(s.points, i).x));
        return heat.columns.flatMap((c, i) => (held(c.from, c.to) ? [cellOutline(heat, r * heat.columns.length + i)] : []));
    }).join('');
    return d === '' ? '' : element('g', [['class', 'ex-chart-updated']], element('path', [['class', 'ex-chart-updated-mark'], ['stroke-width', n(lineHeight * 0.35)], ['d', d]]));
}
