// What the tool an AI calls with a Chart Spec answers it (ADR-0320): the refusal, or the chart said in words
// (ADR-0275) with how many pixels were thinned and how many points are missing. The port of the C# engine's
// `ChartSpec.Answer`, held to it by the shared cases under tests/cases/chart/ (ADR-0370, section 3).
import type { ChartData } from './chart-data';
import type { ChartDefinition } from './definition';
import { roundTrip } from './invariant-text';
import type { ChartMetrics } from './metrics';
import type { PlacedFlows } from './placed-flows';
import { flowsOf } from './flows';
import type { PlacedNodes } from './placed-nodes';
import { hasValues, nodesOf, valueOf } from './nodes';
import type { PlacedParts } from './placed-parts';
import { profilesOf } from './profiles';
import type { PlacedGauge } from './placed-gauge';
import type { PlacedMap } from './placed-map';
import { mapReadings } from './maps';
import type { PlacedPolar } from './placed-polar';
import type { PlacedStages } from './placed-stages';
import type { PlacedTasks } from './placed-tasks';
import type { ChartScene } from './scene';
import { buildScene } from './whole-scene';
import { spansOf } from './spans';
import { ChartSpecRefusedError, readChartSpec, type ChartSpecReading } from './spec';
import { chartFigures, chartSummary } from './summary';
import { contourNotes } from './contours';
import { sketchesSaid } from './sketches';
import { surfaceFigures, surfaceSummary } from './surface-mesh';
import { ChartRefusedError } from './values';

/** What the tool answers the AI: the counterpart of C#'s `ChartSpecAnswer`. */
export type ChartSpecAnswer =
    | {
        /** The chart can be drawn. */
        readonly accepted: true;
        /** The chart said in words, to check against what was meant. */
        readonly text: string;
        /** The spec read. */
        readonly reading: ChartSpecReading;
    }
    | {
        /** The chart cannot be drawn. */
        readonly accepted: false;
        /** The refusal, which names the path and the reason, for the AI to act on. */
        readonly text: string;
        /** No reading: nothing was drawn. */
        readonly reading: undefined;
    };

/**
 * Reads `text`, a Chart Spec, against `tables` and answers as the tool answers the AI: the refusal, or the
 * chart said in words with how many pixels were thinned and how many points are missing, at `metrics`
 * (800 by 400 CSS pixels by default). A surface is said as a screen reader hears it, with why a scale it
 * asked for is not drawn. Anything thrown but a refusal of the spec or of the chart is thrown on.
 */
export function answerChartSpec(
    text: string, tables: (handle: string) => ChartData | undefined, metrics: ChartMetrics = { width: 800, height: 400 },
): ChartSpecAnswer {
    let reading: ChartSpecReading;
    try {
        reading = readChartSpec(text, tables);
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- ADR-0320: a refused spec is the tool's answer, said to the AI; anything else is rethrown
        if (error instanceof ChartSpecRefusedError) {
            return { accepted: false, text: error.message, reading: undefined };
        }
        throw error;
    }
    const surface = reading.surface;
    if (surface !== undefined) {
        const said = except(surface.allNotes, surface.notes.filter(n => !reading.remarks.includes(n))).filter(n => !n.startsWith('Interpolated by'));
        return { accepted: true, text: [surfaceSummary(surface, reading.title), surfaceFigures(surface), ...said, ...(surface.flat ? contourNotes(surface) : [])].join(' '), reading };
    }
    const definition = reading.definition;
    let scene: ChartScene;
    try {
        scene = buildScene(definition, metrics);
    } catch (error) { // oxlint-disable-line ex-grid/no-catch -- ADR-0320: a chart its definition refuses is the tool's answer, as C#'s; anything else is rethrown
        if (error instanceof ChartRefusedError) {
            return { accepted: false, text: error.message, reading: undefined };
        }
        throw error;
    }
    const parts = [chartSummary(definition, scene, reading.title), ...(scene.profiles !== null ? rowsSaid(definition, scene, metrics) : scene.parts !== null ? namesSaid(scene.parts, metrics) : scene.flows !== null ? nodesSaid(definition, scene.flows, metrics) : scene.stages !== null ? valuesSaid(scene.stages, metrics) : scene.nodes !== null ? joinedSaid(definition, scene.nodes, metrics) : scene.gauge !== null ? dialsSaid(scene.gauge, metrics) : scene.polar !== null ? spokesSaid(definition, scene.polar, metrics) : scene.map !== null ? standingSaid(definition, scene.map, metrics) : scene.tasks !== null ? besideSaid(scene.tasks, metrics) : pointsSaid(definition, scene, metrics))];
    // Where a click leads is no part of what is drawn, and is said to be checked all the same (ADR-0937).
    const { opensInto } = reading;
    if (opensInto.length > 0) {
        parts.push(`A click on a bar opens it into ${opensInto.join(', then ')}.`);
    }
    const drawn = sketchesSaid(definition.axis, reading.sketches === undefined ? [] : reading.sketches);
    parts.push(...reading.periodsInWords(), ...reading.otherNamesInWords(), ...(drawn === '' ? [] : [drawn]));
    // The spec's own notes are the AI's words; what the reading found to say is not (ADR-0812). What does not hold among tasks is said once, though the page says it in two places (ADR-0962).
    parts.push(...except(scene.notes, [...definition.notes.filter(n => !reading.remarks.includes(n)), ...(scene.tasks === null ? [] : chartFigures(definition, scene))]));
    return { accepted: true, text: parts.join(' '), reading };
}

const laidOut = ({ width, height }: ChartMetrics): string => `Laid out at ${roundTrip(width)} by ${roundTrip(height)} pixels, where`;

// How much of the chart one pixel says of several points, and how many points are missing.
function pointsSaid(definition: ChartDefinition, scene: ChartScene, metrics: ChartMetrics): readonly string[] {
    const thinned = scene.panels.reduce((sum, p) => sum + p.series.reduce((n, s) => n + s.thinned.length, 0), 0);
    // What is thinned, merged or left out is that size's, and a page may draw the chart at another.
    const said = `${laidOut(metrics)} ${thinned === 0 ? 'no pixel holds more than one point'
        : `${String(thinned)} ${thinned === 1 ? 'pixel holds more than one point, and says its range' : 'pixels each hold more than one point, and say their range'}`}.`;
    // A pair that has one of its two values is drawn, and the summary counts it; a range needs both (ADR-0908).
    const missing = definition.series.reduce((sum, s) => sum + (s.kind === 'span' ? s.points.length - spansOf(s).length : s.points.filter(p => p.y === null).length), 0);
    return [said, missing === 0 ? 'No point is missing.'
        : `${String(missing)} ${missing === 1 ? 'point is' : 'points are'} missing, drawn as ${missing === 1 ? 'a gap' : 'gaps'}.`];
}

// How many of a chart of Profiles' lines or dots stand for several rows (ADR-0949). Its notes say which columns lack a value, and how often.
function rowsSaid({ series, profiles }: ChartDefinition, { marks }: ChartScene, metrics: ChartMetrics): readonly string[] {
    const merged = marks.filter(({ count }) => count > 1).length;
    const drawn = profiles?.as === 'matrix' ? 'dot' : 'line';
    const isWhole = series.every(s => profilesOf(s).every(row => row.values.every(v => v !== null)));
    return [`${laidOut(metrics)} ${merged === 0 ? `no two rows are one ${drawn}` : merged === 1 ? `one ${drawn} stands for several rows` : `${String(merged)} ${drawn}s each stand for several rows`}.`,
        ...(isWhole ? ['No value is missing.'] : [])];
}

// How many of a chart's Parts have their name written in them (ADR-0950). Its notes say which cannot be drawn, and why.
function namesSaid({ nodes, whole }: PlacedParts, metrics: ChartMetrics): readonly string[] {
    if (whole.undrawn !== undefined) {
        return [];
    }
    const drawn = nodes.filter(n => n.point !== null);
    const named = drawn.filter(n => n.texts.length > 0).length;
    return [`${laidOut(metrics)} ${named === drawn.length ? 'every part drawn has its name written in it' : `${String(named)} of ${String(drawn.length)} parts drawn have their names written in them`}.`,
        ...(whole.lacking === 0 ? ['No value is missing.'] : [])];
}

// How many of the names Flows run between are written beside them (ADR-0951). Its notes say which flows cannot be drawn, and why.
function nodesSaid({ series }: ChartDefinition, { nodes, as }: PlacedFlows, metrics: ChartMetrics): readonly string[] {
    const named = nodes.filter(n => n.texts.length > 0).length;
    const drawn = as === 'chord' ? 'arc' : 'bar';
    return [...(nodes.length === 0 ? [] : [`${laidOut(metrics)} ${named === nodes.length ? `every name is written beside its ${drawn}` : `${String(named)} of ${String(nodes.length)} names are written beside their ${drawn}s`}.`]),
        ...(series.every(s => flowsOf(s).every(f => f.value !== null)) ? ['No value is missing.'] : [])];
}

// How many of the Stages' values are written at their bars (ADR-0952). Its notes say which stages have none, and why.
function valuesSaid({ stages }: PlacedStages, metrics: ChartMetrics): readonly string[] {
    const drawn = stages.filter(s => s.bar !== null);
    const written = drawn.filter(s => s.texts.some(t => t.says === 'value')).length;
    return drawn.length === 0 ? [] : [`${laidOut(metrics)} ${written === drawn.length ? 'every value is written at its bar' : `${String(written)} of ${String(drawn.length)} values are written at their bars`}.`];
}

// How many of a gauge's names and values are written (ADR-0959). Its notes say what each has none of, and why.
function dialsSaid({ as, readings }: PlacedGauge, metrics: ChartMetrics): readonly string[] {
    const written = readings.filter(r => r.texts.some(t => t.says === 'value')).length;
    const known = readings.filter(r => r.value !== null).length;
    const where = as === 'rings' ? ['before its ring', 'before their rings'] as const : ['in its dial', 'in their dials'] as const;
    return [...(known === 0 ? [] : [`${laidOut(metrics)} ${written === known ? `every value is written ${where[0]}` : `${String(written)} of ${String(known)} values are written ${where[1]}`}.`]),
        ...(readings.length > 0 && known === readings.length ? ['No value is missing.'] : [])];
}

// How many of the names around a middle are written (ADR-0960). Its notes say which values are missing.
function spokesSaid({ axis: { labels } }: ChartDefinition, { spokes, unnamed, pieces }: PlacedPolar, metrics: ChartMetrics): readonly string[] {
    const named = labels.filter(l => l.trim() !== '').length;
    return [...(spokes.length === 0 || named === 0 ? [] : [`${laidOut(metrics)} ${unnamed === 0 ? 'every name is written at its spoke' : `${String(named - unnamed)} of ${String(named)} names are written at their spokes`}.`]),
        ...(pieces.length > 0 && pieces.every(p => p.value !== null) ? ['No value is missing.'] : [])];
}

// How many of the names on a map are written (ADR-0961). Its notes say which are not on it, and which values are missing.
function standingSaid({ axis, series }: ChartDefinition, { names }: PlacedMap, metrics: ChartMetrics): readonly string[] {
    const written = names.filter(n => n.text !== null).length;
    return [...(names.length === 0 ? [] : [`${laidOut(metrics)} ${written === names.length ? 'every name on the map is written' : `${String(written)} of ${String(names.length)} names on the map are written`}.`]),
        ...(axis.labels.length > 0 && series.every(s => mapReadings(axis, s).every(r => r.value !== null)) ? ['No value is missing.'] : [])];
}

// How many of the Nodes that Edges join have their names written (ADR-0954). Its notes say what else has no room, and which have no value.
function joinedSaid({ series }: ChartDefinition, { nodes }: PlacedNodes, metrics: ChartMetrics): readonly string[] {
    const named = nodes.filter(n => n.texts.length > 0).length;
    const where = nodes.some(n => n.box !== null) ? ['in its box', 'in their boxes'] as const : ['beside its dot', 'beside their dots'] as const;
    return [...(nodes.length === 0 ? [] : [`${laidOut(metrics)} ${named === nodes.length ? `every name is written ${where[0]}` : `${String(named)} of ${String(nodes.length)} names are written ${where[1]}`}.`]),
        ...(hasValues(series) && series.every(s => nodesOf(s).every(n => valueOf(n) !== null)) ? ['No value is missing.'] : [])];
}

// How many of the rows of a chart of tasks have their name beside them (ADR-0962). Its notes say which labels have no room.
function besideSaid({ names }: PlacedTasks, metrics: ChartMetrics): readonly string[] {
    const written = names.filter(n => n.text !== null).length;
    return names.length === 0 ? [] : [`${laidOut(metrics)} ${written === names.length ? 'every name is written beside its row' : `${String(written)} of ${String(names.length)} names are written beside their rows`}.`];
}

// The distinct lines of `lines` that `said` does not hold, in their order, as C#'s `Except` gives them.
function except(lines: readonly string[], said: readonly string[]): string[] {
    const seen = new Set(said);
    const kept: string[] = [];
    for (const line of lines) {
        if (!seen.has(line)) {
            seen.add(line);
            kept.push(line);
        }
    }
    return kept;
}
