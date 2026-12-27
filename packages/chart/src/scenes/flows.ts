// Flows between Nodes, laid out as a chart (ADR-0951, ADR-0953).
import { layChord } from '../chord-layout';
import type { ChartDefinition } from '../definition';
import { laySankey } from '../flow-layout';
import type { ChartMetricsResolved } from '../metrics';
import { defined, elementAt } from '../must';
import { pieceOf, repeating, unmatched, type ChartScene, type SceneOptions } from '../scene';
import { framedPieces } from './framed';

// Flows between Nodes: the legend, and in what is left of the chart the Nodes in their columns with a band for each flow (ADR-0951), or around a ring (ADR-0953).
export function flowScene(definition: ChartDefinition, m: ChartMetricsResolved, options: SceneOptions): ChartScene {
    const drawing = defined(definition.flows, 'how the flows are drawn');
    const { view = {} } = options;
    const { visible, lookOf, coloursRepeat, from, to, box, legendOf } = framedPieces(definition, m, options);
    const { flows, notes: said } = (drawing.as === 'chord' ? layChord : laySankey)({ axis: definition.axis, drawing, all: definition.series, visible, box, metrics: m });
    const none = Object.freeze([]);
    return Object.freeze({
        down: false, rises: false, round: null, circles: none, heatMap: null, profiles: null, parts: null, flows, stages: null, nodes: null, gauge: null, polar: null, map: null, tasks: null,
        panels: Object.freeze([Object.freeze({
            name: elementAt(definition.series, 0).panel, plot: box, left: null, right: null, zeroY: null, legend: legendOf('flow'), labels: none, volumeOf: null,
            series: Object.freeze(visible.map(s => pieceOf(s, lookOf(s), s.name, false, {}))),
            changeKey: none, totals: none, totalLines: none, referenceLines: none, eventStems: none, eventRings: none, eventFrames: none,
        })]),
        xTicks: none, xFrom: from, xTo: to,
        notes: Object.freeze([...definition.notes, ...unmatched(definition, new Set<string>(view.hidden)), ...said, ...(coloursRepeat ? [repeating] : [])]),
        positions: none, scatter: false, marks: none, edgeMarks: none, eventStrip: null, logarithmicX: false, colourKeys: none, sizeKeys: none, xTitle: '', xAngle: 0, xGroups: none, xInset: 0,
    });
}
