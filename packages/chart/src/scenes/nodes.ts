// Nodes and the Edges between them, laid out as a chart (ADR-0954).
import type { ChartDefinition } from '../definition';
import type { ChartMetricsResolved } from '../metrics';
import type { ChartSeries, NodeDrawing } from '../model';
import { defined, elementAt } from '../must';
import { layNetwork } from '../network-layout';
import { graphOfNodes, hasValues, nodesOf, valueOf } from '../nodes';
import { pieceOf, repeating, unmatched, type ChartScene, type SceneOptions } from '../scene';
import { sharedCode } from '../tick-writing';
import { layTree } from '../tree-layout';
import { framedPieces } from './framed';

// Nodes and the Edges between them (ADR-0954): the legend, the key of the dots' areas where a network's Nodes have values, and in what is left of the chart a tree or a network.
export function nodeScene(definition: ChartDefinition, m: ChartMetricsResolved, options: SceneOptions): ChartScene {
    const drawing = defined(definition.nodes, 'how the nodes are drawn');
    const { view = {} } = options;
    const { series } = definition;
    const { visible, lookOf, coloursRepeat, from, to, box, legendOf, sizeKeys } = framedPieces(definition, m, options, drawing.as === 'network' && hasValues(series) ? { keyed: [areaOf(drawing, series)], hasLegend: true } : undefined);
    const { nodes, notes: said } = (drawing.as === 'tree' ? layTree : layNetwork)({ drawing, all: series, visible, graph: graphOfNodes(series, drawing), box, metrics: m });
    const none = Object.freeze([]);
    return Object.freeze({
        down: false, rises: false, round: null, circles: none, heatMap: null, profiles: null, parts: null, flows: null, stages: null, nodes, gauge: null, polar: null, map: null, tasks: null,
        panels: Object.freeze([Object.freeze({
            name: elementAt(series, 0).panel, plot: box, left: null, right: null, zeroY: null, legend: legendOf('node'), labels: none, volumeOf: null,
            series: Object.freeze(visible.map(s => pieceOf(s, lookOf(s), s.name, false, {}))),
            changeKey: none, totals: none, totalLines: none, referenceLines: none, eventStems: none, eventRings: none, eventFrames: none,
        })]),
        xTicks: none, xFrom: from, xTo: to,
        notes: Object.freeze([...definition.notes, ...unmatched(definition, new Set<string>(view.hidden)), ...said, ...(coloursRepeat ? [repeating] : [])]),
        positions: none, scatter: false, marks: none, edgeMarks: none, eventStrip: null, logarithmicX: false, colourKeys: none, sizeKeys, xTitle: '', xAngle: 0, xGroups: none, xInset: 0,
    });
}

// What the area of a network's dots is read on: one key for the values of every series, written as they are where they all are alike.
function areaOf({ title }: Required<NodeDrawing>, series: readonly ChartSeries[]): ChartSeries {
    const { formatCode: _, ...first } = elementAt(series, 0);
    const code = sharedCode(series, first.panel, first.axis);
    return { ...first, sizeBy: { title, values: series.flatMap(s => nodesOf(s).map(valueOf)) }, ...(code === undefined ? {} : { formatCode: code }) };
}
