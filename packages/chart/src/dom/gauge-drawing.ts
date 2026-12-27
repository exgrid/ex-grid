// A series on dials, drawn (ADR-0959): the track of each and the bands beside it, the arcs or the needles in one path, and over them the lines across and what is
// written. The DOM grows with the dials there is room for.
import { needleFoot } from '../gauge-layout';
import type { GaugeRim, GaugeText, PlacedDial, PlacedGauge, PlacedGaugeReading } from '../placed-gauge';
import { elementAt } from '../must';
import { onCircle } from '../round';
import type { SeriesPiece } from '../scene';
import { gaugeScene } from '../scenes/gauge';
import type { ChosenPoints } from '../selected-points';
import type { StageCorner } from '../placed-stages';
import { arcOutline } from './arcs';
import { legendMarkup } from './chart-drawing';
import { placedIn, seriesIn, type OwnDrawing } from './own-drawing';
import { element, escapeText, lookClasses, n } from './svg-markup';

/** How far a line across an arc reaches past it on either side, in CSS pixels. */
const past = 3;

/** Half of how wide a needle is at its foot, of the arc's radius. */
const needleHalf = 0.035;

const path = (cls: string, d: string): string => (d === '' ? '' : element('path', [['class', cls], ['d', d]]));

const outlineOf = (middle: StageCorner, { radius, hole }: GaugeRim, from: number, to: number): string => arcOutline(middle, { from, to, inner: hole, outer: radius });

const across = (middle: StageCorner, { radius, hole }: GaugeRim, turn: number, over: number): string =>
    `M${onCircle(middle, hole - over, turn).map(n).join(',')}L${onCircle(middle, radius + over, turn).map(n).join(',')}`;

// A needle: a point at the arc's outer edge, on a foot within its hole.
function needleOutline(middle: StageCorner, { radius, hole }: GaugeRim, turn: number): string {
    const [x, y] = onCircle(middle, hole - radius * needleFoot, turn);
    const [dx, dy] = onCircle({ x: 0, y: 0 }, radius * needleHalf, turn + 0.25);
    return `M${onCircle(middle, radius, turn).map(n).join(',')}L${n(x + dx)},${n(y + dy)}L${n(x - dx)},${n(y - dy)}Z`;
}

const middleIn = (dials: readonly PlacedDial[], { dial }: PlacedGaugeReading): StageCorner => elementAt(dials, dial).middle;

const drawn = ({ dials }: PlacedGauge, own: PlacedGaugeReading): string => (own.arc !== null ? outlineOf(middleIn(dials, own), own.rim, own.arc.from, own.arc.to)
    : own.needle !== null ? needleOutline(middleIn(dials, own), own.rim, own.needle) : '');

/** What every arc runs along, and the bands of the Reference Lines beside it. */
export function gaugeTracksMarkup({ begins, ends, dials, readings, lines }: PlacedGauge): string {
    const bands = lines.filter(l => l.band).map(({ tone, from, to }) => element('g', [['class', `ex-chart-reference${tone === null ? '' : ` ex-chart-reference-${tone}`}`]],
        path('ex-chart-gauge-band', dials.map(({ middle, bands: rim }) => (rim === null ? '' : outlineOf(middle, rim, from, to))).join(''))));
    return element('g', [['class', 'ex-chart-gauge-tracks']], path('ex-chart-gauge-track', readings.map(own => outlineOf(middleIn(dials, own), own.rim, begins, ends)).join('')) + bands.join(''));
}

/** The arcs of a series, or its needles, or those of `readings` alone. */
export const gaugeMarkup = (gauge: PlacedGauge, piece: SeriesPiece, readings: readonly PlacedGaugeReading[]): string => element('g', [['class', `ex-chart-series ${lookClasses(piece.look)}`], ['data-series', piece.id]],
    path('ex-chart-bars', readings.map(own => drawn(gauge, own)).join('')));

const written = ({ text, x, y, anchor, says, size }: GaugeText): string => element('text', [
    ['class', `ex-chart-gauge-${says}`], ['x', n(x)], ['y', n(y)], ['dy', '0.35em'], ['text-anchor', anchor], ...(size === 1 ? [] : [['font-size', `${n(size)}em`] as const]),
], escapeText(text));

// Where the numbers stand: past the arc, and the bands beside it.
function outside({ rim, bands }: PlacedDial): GaugeRim {
    const { radius } = bands === null ? rim : bands;
    return { radius, hole: radius };
}

/** Over the arcs: where zero is, the Reference Lines and the whole of a target across them, then every text. */
export function gaugeLabelsMarkup({ dials, readings, lines, zero, whole, ticks }: PlacedGauge): string {
    const every = (rimOf: (dial: PlacedDial) => GaugeRim, turn: number, over: number): string => dials.map(dial => across(dial.middle, rimOf(dial), turn, over)).join('');
    const targets = whole === null ? '' : every(d => d.rim, whole, past);
    return element('g', [['class', 'ex-chart-gauge-labels']],
        path('ex-chart-gauge-tick', ticks.map(turn => every(outside, turn, past / 2)).join('') + (zero === null ? '' : every(d => d.rim, zero, 0)))
        + lines.map(({ tone, band, from }) => (band ? '' : element('g', [['class', `ex-chart-reference${tone === null ? '' : ` ex-chart-reference-${tone}`}`]], path('ex-chart-reference-line ex-chart-gauge-line', every(d => d.rim, from, past))))).join('')
        + (targets === '' ? '' : element('g', [['class', 'ex-chart-targets']], path('ex-chart-target ex-chart-target-halo', targets) + path('ex-chart-target', targets)))
        + [...dials.flatMap(d => d.texts), ...readings.flatMap(r => r.texts)].map(written).join(''));
}

/** The outline of the arc pointed at, or of the track where nothing is drawn on it, over all the others, on a halo of the background. */
export function gaugeGuideMarkup(gauge: PlacedGauge, index: number): string {
    const own = elementAt(gauge.readings, index);
    const outline = drawn(gauge, own);
    const d = outline === '' ? outlineOf(middleIn(gauge.dials, own), own.rim, gauge.begins, gauge.ends) : outline;
    return path('ex-chart-cell-over ex-chart-cell-over-halo', d) + path('ex-chart-cell-over', d);
}

/** The arcs chosen, drawn again over the others, which the stylesheet pales (ADR-0935). */
export function gaugeChosenMarkup(gauge: PlacedGauge, series: readonly SeriesPiece[], chosen: ChosenPoints): string {
    const kept = series.map(piece => {
        const points = chosen.get(piece.id);
        const own = points === undefined ? [] : gauge.readings.filter(({ seriesId, point }) => seriesId === piece.id && point !== null && points.has(point));
        return own.length === 0 ? '' : gaugeMarkup(gauge, piece, own);
    }).join('');
    return kept === '' ? '' : element('g', [['class', 'ex-chart-selected']], kept);
}

/** Values read on dials (ADR-0959). */
export const drawing: OwnDrawing = {
    scene: gaugeScene,
    parts: (scene, lineHeight) => {
        const gauge = placedIn(scene, 'gauge');
        return scene.panels.flatMap(({ name, series, legend }) => [
            { key: `dials:${name}`, markup: gaugeTracksMarkup(gauge) },
            ...series.map(piece => ({ key: `series:${piece.id}`, markup: gaugeMarkup(gauge, piece, gauge.readings) })),
            { key: `names:${name}`, markup: gaugeLabelsMarkup(gauge) },
            { key: `legend:${name}`, markup: legendMarkup(legend, [], lineHeight) },
        ]);
    },
    chosen: (scene, points) => gaugeChosenMarkup(placedIn(scene, 'gauge'), seriesIn(scene), points),
    guide: (scene, index) => gaugeGuideMarkup(placedIn(scene, 'gauge'), index),
};
