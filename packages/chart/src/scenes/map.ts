// Names on a map, laid out as a chart (ADR-0961).
import type { ChartDefinition } from '../definition';
import { layMap } from '../map-layout';
import { mapColour } from '../maps';
import type { ChartMetricsResolved } from '../metrics';
import type { ChartSeries } from '../model';
import { defined, elementAt } from '../must';
import { legendKeysOf, pieceOf, repeating, unmatched, visibleOf, type ChartScene, type SceneOptions } from '../scene';
import { framedPieces } from './framed';

// Names on a map (ADR-0961): the colour bar of its Level and the size key of its Amount, a legend where it has both, and in what is left of the chart the map.
export function mapScene(definition: ChartDefinition, m: ChartMetricsResolved, options: SceneOptions): ChartScene {
    const drawing = defined(definition.map, 'how the map are drawn');
    const { view = {} } = options;
    const { axis, series } = definition;
    const hidden = new Set<string>(view.hidden);
    const keyed = visibleOf(definition, hidden, legendKeysOf(series)).map((s): ChartSeries => (s.kind === 'level' ? { ...s, colourBy: mapColour(drawing, s) } : { ...s, sizeBy: { title: s.name, values: s.points.map(p => p.y) } }));
    const { visible, lookOf, coloursRepeat, from, to, box, legendOf, colourKeys, sizeKeys } = framedPieces(definition, m, options, { keyed, hasLegend: series.length > 1 });
    const { map, notes: said } = layMap({ axis, drawing, all: series, visible, box, metrics: m });
    const none = Object.freeze([]);
    return Object.freeze({
        down: false, rises: false, round: null, circles: none, heatMap: null, profiles: null, parts: null, flows: null, stages: null, nodes: null, gauge: null, polar: null, map, tasks: null,
        panels: Object.freeze([Object.freeze({
            name: elementAt(series, 0).panel, plot: box, left: null, right: null, zeroY: null, labels: none, volumeOf: null,
            // A square of its colours stands for the Level, as for Parts coloured from a column.
            legend: Object.freeze(legendOf('part').map(e => Object.freeze(series.some(s => s.id === e.id && s.kind === 'level') ? { ...e, byColour: true } : { ...e, kind: 'amount' as const }))),
            series: Object.freeze(visible.map(s => pieceOf(s, lookOf(s), s.name, false, { colourDiverging: map.diverging }))),
            changeKey: none, totals: none, totalLines: none, referenceLines: none, eventStems: none, eventRings: none, eventFrames: none,
        })]),
        xTicks: none, xFrom: from, xTo: to,
        notes: Object.freeze([
            ...definition.notes, ...unmatched(definition, hidden), ...(view.yScale === 'logarithmic' ? ['A map has no axis to be logarithmic.'] : []), ...said, ...(coloursRepeat ? [repeating] : []),
        ]),
        positions: none, scatter: false, marks: none, edgeMarks: none, eventStrip: null, logarithmicX: false, colourKeys, sizeKeys, xTitle: '', xAngle: 0, xGroups: none, xInset: 0,
    });
}
