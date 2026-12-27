// Rows read on several columns, laid out as a chart (ADR-0949).
import type { ChartDefinition } from '../definition';
import type { ChartMetricsResolved } from '../metrics';
import { defined, elementAt } from '../must';
import { layProfiles, plotDotRadius, profileNotes, startOfLine } from '../profile-layout';
import { bandsOf, dotAt, profilesOf, type PlacedProfiles } from '../profiles';
import { mergedMarks, pieceOf, repeating, unmatched, type ChartMark, type ChartScene, type SceneOptions } from '../scene';
import { marker } from '../series-drawing';
import { framedPieces } from './framed';

// Rows read on several columns (ADR-0949): the legend, and in what is left of the chart a scale for each column or a plot for every two.
export function profileScene(definition: ChartDefinition, m: ChartMetricsResolved, options: SceneOptions): ChartScene {
    const drawing = defined(definition.profiles, 'how the profiles are drawn');
    const { view = {} } = options;
    const { visible, lookOf, coloursRepeat, from, to, box, legendOf, colourKeys, sizeKeys } = framedPieces(definition, m, options);
    const { axis } = definition;
    const { lineHeight: lh, devicePixelRatio: dpr } = m;
    const { panel } = elementAt(definition.series, 0);
    const { profiles, plots, notes: unfit } = layProfiles({ axis, drawing, all: definition.series, visible, box, metrics: m });
    const matrix = drawing.as === 'matrix';
    const isDrawn = profiles.placed.length > 0;

    const bands = visible.map(s => bandsOf(profiles, s));
    const pieces = plots.map((plot, i) => visible.map(s => pieceOf(s, lookOf(s), s.name, false, {
        colourDiverging: s.colourBy?.centre !== undefined,
        markers: !matrix || !isDrawn ? [] : mergedMarks(profilesOf(s).flatMap((row, point) => {
            const at = dotAt(profiles, i, plot, row);
            const colour = elementAt(bands, visible.indexOf(s))(point);
            return at === null ? [] : [marker(at.x, at.y, colour !== null, { point, radius: plotDotRadius(plot, lh), ...(colour === undefined || colour === null ? {} : { band: colour }) })];
        }), dpr),
    })));
    const marks = matrix
        ? pieces.flatMap((own, i) => own.flatMap(p => p.markers.map((mk): ChartMark => Object.freeze({ seriesId: p.id, panel: i, x: mk.x, y: mk.y, point: mk.point, count: mk.count }))))
        : profiles.lines.map((line): ChartMark => Object.freeze({ seriesId: line.seriesId, panel: 0, ...startOfLine(profiles, line), point: line.point, count: line.count }));

    const notes: string[] = [...definition.notes, ...unmatched(definition, new Set<string>(view.hidden)), ...unfit, ...(isDrawn ? profileNotes(profiles, drawing, visible) : [])];
    if (view.scale === 'logarithmic' || view.yScale === 'logarithmic') {
        notes.push('Each column stays on a proportional scale of its own.');
    }
    if (coloursRepeat) {
        notes.push(repeating);
    }
    const legend = legendOf(matrix ? 'observation' : 'profile');
    const none = Object.freeze([]);
    return Object.freeze({
        down: false, rises: false, round: null, circles: none, heatMap: null, profiles, parts: null, flows: null, stages: null, nodes: null, gauge: null, polar: null, map: null, tasks: null,
        panels: Object.freeze(plots.map((plot, i) => Object.freeze({
            // A plot of a matrix is known by its two columns, which are the axis' own names and none twice.
            name: isDrawn && matrix ? pairName(profiles, i) : panel, plot, left: null, right: null, zeroY: null, legend: i === 0 ? legend : none, labels: none, volumeOf: null,
            series: Object.freeze(elementAt(pieces, i)), changeKey: none, totals: none, totalLines: none, referenceLines: none, eventStems: none, eventRings: none, eventFrames: none,
        }))),
        xTicks: none, xFrom: from, xTo: to, notes: Object.freeze(notes), positions: none, scatter: true, marks: Object.freeze(marks), edgeMarks: none, eventStrip: null, logarithmicX: false,
        colourKeys, sizeKeys, xTitle: axis.title, xAngle: 0, xGroups: none, xInset: 0,
    });
}

const pairName = ({ pairs, scales }: PlacedProfiles, panel: number): string => {
    const [across, up] = elementAt(pairs, panel);
    return `${elementAt(scales, up).name} by ${elementAt(scales, across).name}`;
};
