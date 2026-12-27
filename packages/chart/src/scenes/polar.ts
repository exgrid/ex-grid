// Names around a middle, laid out as a chart (ADR-0960).
import type { ChartDefinition } from '../definition';
import type { ChartMetricsResolved } from '../metrics';
import { defined, elementAt } from '../must';
import { layPolar } from '../polar-layout';
import { pieceOf, repeating, unmatched, type ChartScene, type SceneOptions } from '../scene';
import { framedPieces } from './framed';

// Names around a middle (ADR-0960): the legend, and in what is left of the chart the shapes of Levels, or the bars of Amounts.
export function polarScene(definition: ChartDefinition, m: ChartMetricsResolved, options: SceneOptions): ChartScene {
    const drawing = defined(definition.polar, 'how the polar are drawn');
    const { view = {} } = options;
    const { axis, series, referenceLines } = definition;
    const { visible, lookOf, coloursRepeat, from, to, box, legendOf } = framedPieces(definition, m, options);
    const { polar, notes: said } = layPolar({
        axis, drawing, all: series, visible, lines: referenceLines, box, metrics: m, scaledAs: options.towards?.definition.series.filter(s => visible.some(v => v.id === s.id)),
    });
    const none = Object.freeze([]);
    return Object.freeze({
        down: false, rises: false, round: null, circles: none, heatMap: null, profiles: null, parts: null, flows: null, stages: null, nodes: null, gauge: null, polar, map: null, tasks: null,
        panels: Object.freeze([Object.freeze({
            name: elementAt(series, 0).panel, plot: box, left: null, right: null, zeroY: null, legend: legendOf(elementAt(series, 0).kind), labels: none, volumeOf: null,
            series: Object.freeze(visible.map(s => pieceOf(s, lookOf(s), s.name, false, {}))),
            changeKey: none, totals: none, totalLines: none, referenceLines: none, eventStems: none, eventRings: none, eventFrames: none,
        })]),
        xTicks: none, xFrom: from, xTo: to,
        notes: Object.freeze([
            ...definition.notes, ...unmatched(definition, new Set<string>(view.hidden)), ...(view.yScale === 'logarithmic' ? ['The scale around a middle is not logarithmic.'] : []), ...said, ...(coloursRepeat ? [repeating] : []),
        ]),
        positions: none, scatter: false, marks: none, edgeMarks: none, eventStrip: null, logarithmicX: false, colourKeys: none, sizeKeys: none, xTitle: '', xAngle: 0, xGroups: none, xInset: 0,
    });
}
