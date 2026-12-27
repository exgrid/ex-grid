// Stages one after another, laid out as a chart (ADR-0952).
import type { ChartDefinition } from '../definition';
import type { ChartMetricsResolved } from '../metrics';
import { defined, elementAt } from '../must';
import { pieceOf, repeating, unmatched, type ChartScene, type SceneOptions } from '../scene';
import { layStages } from '../stage-layout';
import { framedPieces } from './framed';

// Stages one after another (ADR-0952): the legend, and in what is left of the chart a lane for each series with a bar at each stage.
export function stageScene(definition: ChartDefinition, m: ChartMetricsResolved, options: SceneOptions): ChartScene {
    const drawing = defined(definition.stages, 'how the stages are drawn');
    const { view = {} } = options;
    const { visible, lookOf, coloursRepeat, from, to, box, legendOf } = framedPieces(definition, m, options);
    const { stages, notes: said } = layStages({
        axis: definition.axis, drawing, visible, box, metrics: m, partedAs: options.towards?.definition.series.filter(s => visible.some(v => v.id === s.id)),
    });
    const none = Object.freeze([]);
    return Object.freeze({
        down: false, rises: false, round: null, circles: none, heatMap: null, profiles: null, parts: null, flows: null, stages, nodes: null, gauge: null, polar: null, map: null, tasks: null,
        panels: Object.freeze([Object.freeze({
            name: elementAt(definition.series, 0).panel, plot: box, left: null, right: null, zeroY: null, legend: legendOf('stage'), labels: none, volumeOf: null,
            series: Object.freeze(visible.map(s => pieceOf(s, lookOf(s), s.name, false, {}))),
            changeKey: none, totals: none, totalLines: none, referenceLines: none, eventStems: none, eventRings: none, eventFrames: none,
        })]),
        xTicks: none, xFrom: from, xTo: to,
        notes: Object.freeze([...definition.notes, ...unmatched(definition, new Set<string>(view.hidden)), ...said, ...(coloursRepeat ? [repeating] : [])]),
        positions: none, scatter: false, marks: none, edgeMarks: none, eventStrip: null, logarithmicX: false, colourKeys: none, sizeKeys: none, xTitle: '', xAngle: 0, xGroups: none, xInset: 0,
    });
}
