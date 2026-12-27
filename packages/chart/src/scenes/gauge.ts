// A series read on dials, laid out as a chart (ADR-0959).
import type { ChartDefinition } from '../definition';
import { layGauge } from '../gauge-layout';
import type { ChartMetricsResolved } from '../metrics';
import { defined, elementAt } from '../must';
import { pieceOf, repeating, unmatched, type ChartScene, type SceneOptions } from '../scene';
import { framedPieces } from './framed';

// A series read on dials (ADR-0959): the legend, and in what is left of the chart a dial for each name, or a ring of one.
export function gaugeScene(definition: ChartDefinition, m: ChartMetricsResolved, options: SceneOptions): ChartScene {
    const drawing = defined(definition.gauge, 'how the gauge are drawn');
    const { view = {} } = options;
    const { visible, lookOf, coloursRepeat, from, to, box, legendOf } = framedPieces(definition, m, options);
    const { gauge, notes: said } = layGauge({
        axis: definition.axis, drawing, series: visible[0], lines: definition.referenceLines, box, metrics: m, scaledAs: options.towards?.definition.series.find(s => s.id === visible[0]?.id),
    });
    const none = Object.freeze([]);
    return Object.freeze({
        down: false, rises: false, round: null, circles: none, heatMap: null, profiles: null, parts: null, flows: null, stages: null, nodes: null, gauge, polar: null, map: null, tasks: null,
        panels: Object.freeze([Object.freeze({
            name: elementAt(definition.series, 0).panel, plot: box, left: null, right: null, zeroY: null, legend: legendOf('amount'), labels: none, volumeOf: null,
            series: Object.freeze(visible.map(s => pieceOf(s, lookOf(s), s.name, false, {}))),
            changeKey: none, totals: none, totalLines: none, referenceLines: none, eventStems: none, eventRings: none, eventFrames: none,
        })]),
        xTicks: none, xFrom: from, xTo: to,
        notes: Object.freeze([
            ...definition.notes, ...unmatched(definition, new Set<string>(view.hidden)), ...(view.yScale === 'logarithmic' ? ['A gauge has no axis to be logarithmic.'] : []), ...said, ...(coloursRepeat ? [repeating] : []),
        ]),
        positions: none, scatter: false, marks: none, edgeMarks: none, eventStrip: null, logarithmicX: false, colourKeys: none, sizeKeys: none, xTitle: '', xAngle: 0, xGroups: none, xInset: 0,
    });
}
