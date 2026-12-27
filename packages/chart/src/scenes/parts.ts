// Parts within one another, laid out as a chart (ADR-0950).
import type { ChartDefinition } from '../definition';
import type { ChartMetricsResolved } from '../metrics';
import { defined, elementAt } from '../must';
import { layParts } from '../part-layout';
import { pieceOf, repeating, unmatched, type ChartScene, type SceneOptions } from '../scene';
import { framedPieces } from './framed';

// Parts within one another (ADR-0950): the legend, and in what is left of the chart a rectangle or a ring for each.
export function partScene(definition: ChartDefinition, m: ChartMetricsResolved, options: SceneOptions): ChartScene {
    const drawing = defined(definition.parts, 'how the parts are drawn');
    const { view = {} } = options;
    const { visible, lookOf, coloursRepeat, from, to, box, legendOf, colourKeys, sizeKeys } = framedPieces(definition, m, options);
    const { parts, notes: said } = layParts({ axis: definition.axis, drawing, all: definition.series, visible, box, metrics: m });
    const none = Object.freeze([]);
    return Object.freeze({
        down: false, rises: false, round: null, circles: none, heatMap: null, profiles: null, parts, flows: null, stages: null, nodes: null, gauge: null, polar: null, map: null, tasks: null,
        panels: Object.freeze([Object.freeze({
            name: elementAt(definition.series, 0).panel, plot: box, left: null, right: null, zeroY: null, legend: legendOf('part'), labels: none, volumeOf: null,
            series: Object.freeze(visible.map(s => pieceOf(s, lookOf(s), s.name, false, { colourDiverging: s.colourBy?.centre !== undefined }))),
            changeKey: none, totals: none, totalLines: none, referenceLines: none, eventStems: none, eventRings: none, eventFrames: none,
        })]),
        xTicks: none, xFrom: from, xTo: to,
        notes: Object.freeze([...definition.notes, ...unmatched(definition, new Set<string>(view.hidden)), ...said, ...(coloursRepeat ? [repeating] : [])]),
        positions: none, scatter: false, marks: none, edgeMarks: none, eventStrip: null, logarithmicX: false, colourKeys, sizeKeys, xTitle: '', xAngle: 0, xGroups: none, xInset: 0,
    });
}
