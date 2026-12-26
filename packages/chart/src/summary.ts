// The chart said in words, for a screen reader (ADR-0275): generated from the definition, so a chart nobody
// described still says what it is. The port of the C# engine's `ChartSummary`, held to it by the shared
// cases under tests/cases/chart/.
import { isHeld, stackAt, stackedAt, stackOf, stacksOf } from './bars';
import { edgesOf } from './bin-edges';
import { axisTitle } from './csv';
import type { ChartDefinition } from './definition';
import { boxesOf, reachOf, type DrawnBox } from './distributions';
import { summaryOfEvents } from './event-marks';
import { forecastAt, standForecastAt, sumMeaning } from './forecast';
import type { PlacedHeatMap } from './heat-map';
import { pointAt, pointsWithin } from './held';
import type { ChartAxis, ChartPoint, ChartSeries, ChartValue, ForecastPart, RoundShape, SeriesKind, SeriesTarget, SpanEnds } from './model';
import { defined, elementAt } from './must';
import { firstBy, greatest, least } from './numbers';
import { valueRange } from './point-scales';
import { flowsSaid } from './flows';
import { nodesSaid } from './nodes';
import { planIn, tasksOf, tasksSaid } from './tasks';
import { partsSaid } from './parts';
import { gaugeSaid } from './gauges';
import type { PlacedMap } from './map-layout';
import { mapSaid } from './maps';
import type { PlacedPolar } from './polar-layout';
import { polarSaid } from './polars';
import { stagesSaid } from './stages';
import { columnsSaid, profilesOf, type PlacedProfiles } from './profiles';
import type { ChartScene } from './scene';
import { writeShare } from './shares';
import { differenceOf, spansOf } from './spans';
import { isStackedLevel } from './stacked-areas';
import { sharedCode, writeWithin } from './tick-writing';
import { toNumber, writePoint, writePosition, writeValue } from './values';
import { walkNotes, walkOf } from './walks';

/**
 * The chart's name, the horizontal axis with its range, each panel's vertical axes with theirs, and each
 * visible series with its maximum, written through its format, then the Consumer's description. The view
 * is the scene's own: what it hides and the range it shows are already laid out in it.
 */
export function chartSummary(definition: ChartDefinition, scene: ChartScene, title?: string, description?: string): string {
    const axis = definition.axis;
    const parts: string[] = [];
    if (title !== undefined && title.trim() !== '') {
        parts.push(`${title.trim().replace(/\.+$/, '')}.`);
    }
    if (scene.profiles !== null) {
        parts.push(...rowsSaid(definition, scene, scene.profiles), ...(description === undefined || description.trim() === '' ? [] : [description.trim()]));
        return parts.join(' ');
    }
    if (scene.parts !== null) {
        parts.push(...treeSaid(definition, scene), ...(description === undefined || description.trim() === '' ? [] : [description.trim()]));
        return parts.join(' ');
    }
    if (scene.flows !== null) {
        parts.push(...flowsOfChartSaid(definition, scene), ...(description === undefined || description.trim() === '' ? [] : [description.trim()]));
        return parts.join(' ');
    }
    if (scene.stages !== null) {
        parts.push(...funnelSaid(definition, scene), ...(description === undefined || description.trim() === '' ? [] : [description.trim()]));
        return parts.join(' ');
    }
    if (scene.gauge !== null) {
        parts.push(...dialsSaid(definition, scene), ...(description === undefined || description.trim() === '' ? [] : [description.trim()]));
        return parts.join(' ');
    }
    if (scene.polar !== null) {
        parts.push(...aroundSaid(definition, scene, scene.polar), ...(description === undefined || description.trim() === '' ? [] : [description.trim()]));
        return parts.join(' ');
    }
    if (scene.map !== null) {
        parts.push(...onMapSaid(definition, scene, scene.map), ...(description === undefined || description.trim() === '' ? [] : [description.trim()]));
        return parts.join(' ');
    }
    if (scene.nodes !== null) {
        parts.push(...nodesOfChartSaid(definition, scene), ...(description === undefined || description.trim() === '' ? [] : [description.trim()]));
        return parts.join(' ');
    }
    if (scene.tasks !== null) {
        const happened = summaryOfEvents(definition.eventMarks, axis, definition.series, scene.eventStrip);
        parts.push(...(shownIn(definition, scene).every(s => tasksOf(s).length === 0) ? [] : [`${axisTitle(axis)}, ${shownRange(axis, scene)}.`]), ...(happened === undefined ? [] : [happened]), ...tasksOfChartSaid(definition, scene),
            ...(description === undefined || description.trim() === '' ? [] : [description.trim()]));
        return parts.join(' ');
    }
    parts.push(scene.round !== null && definition.series.length > 0 ? circles(definition, scene, scene.round) : `${axisTitle(axis)}, ${scene.logarithmicX ? 'logarithmic, ' : ''}${shownRange(axis, scene)}.`);
    // What stands on the axis of the positions, once however many panels it runs through (ADR-0814).
    parts.push(...new Set(scene.panels.flatMap(p => p.referenceLines.filter(l => l.axis === 'positions').map(l => `${l.says}.`))));
    const events = summaryOfEvents(definition.eventMarks, axis, definition.series, scene.eventStrip);
    if (events !== undefined) {
        parts.push(events);
    }
    if (scene.heatMap !== null) {
        parts.push(...heat(definition, scene, scene.heatMap));
        return [...parts, ...(description === undefined || description.trim() === '' ? [] : [description.trim()])].join(' ');
    }
    const byId = new Map(definition.series.map(s => [s.id, s] as const));
    for (const panel of scene.panels) {
        const named = scene.panels.length > 1 && panel.name.length > 0 ? `${panel.name}: ` : '';
        for (const v of [panel.left, panel.right]) {
            if (v !== null) {
                // An axis of shares is of a whole, whatever room it has past it (ADR-0901).
                const ofShares = panel.volumeOf === null && definition.series.some(s => s.panel === panel.name && s.axis === v.side && s.share);
                const [from, to] = ofShares ? [Math.max(v.min, v.backToBack ? -1 : 0), Math.min(v.max, 1)] : [v.min, v.max];
                const without = v.leftOut.map(b => range(b.from, b.to, v.formatCode)).join(' and ');
                parts.push(`${named}${v.side === 'left' ? 'Left' : 'Right'} axis, ${v.logarithmic ? 'logarithmic, ' : ''}${v.backToBack ? lengths(from, to, v.formatCode) : range(from, to, v.formatCode)}${without === '' ? '' : `, leaving out ${without}`}.`);
            }
        }
        for (const line of panel.referenceLines.filter(l => l.axis !== 'positions')) {
            parts.push(`${named}${line.says}.`);
        }
        for (const piece of panel.series) {
            const s = defined(byId.get(piece.id), `the series '${piece.id}'`);
            parts.push(panel.volumeOf === null ? series(s, axis, scene, definition) : volume(s, axis, scene));
        }
        if (panel.volumeOf === null) {
            parts.push(...totals(definition.series.filter(s => s.panel === panel.name), new Set(panel.series.map(p => p.id)), axis, scene));
        }
    }
    if (description !== undefined && description.trim() !== '') {
        parts.push(description.trim());
    }
    return parts.join(' ');
}

// What a chart of Profiles shows (ADR-0949): its form, what each column holds of the rows drawn, and how many rows each series has.
function rowsSaid({ series: all, profiles }: ChartDefinition, { panels }: ChartScene, placed: PlacedProfiles): string[] {
    const ids = new Set(panels.flatMap(p => p.series.map(piece => piece.id)));
    const shown = all.filter(s => ids.has(s.id));
    const { length } = placed.scales;
    return [
        placed.as === 'lines' ? `Each row is a line across ${String(length)} scales.` : `Each row is a dot in a plot of every two of ${String(length)} columns.`,
        ...(shown.length === 0 ? ['No row is shown.'] : columnsSaid(placed, defined(profiles, 'how the Profiles are drawn'), shown)),
        ...shown.map(s => { const rows = profilesOf(s).length; return `${s.name}, ${rows === 1 ? '1 row' : `${String(rows)} rows`}.`; }),
    ];
}

// What a heat map shows (ADR-0906): its rows, what its colours run over, and the highest and the lowest of the cells in view, with the count of those that have no value.
function heat({ series: all, axis, heatMap }: ChartDefinition, { panels, xFrom, xTo }: ChartScene, { key, cells }: PlacedHeatMap): string[] {
    const ids = new Set(panels.flatMap(p => p.series.map(piece => piece.id)));
    const shown = all.filter(s => ids.has(s.id));
    const [first, last] = [shown[0], shown.at(-1)];
    if (first === undefined || last === undefined) {
        return ['A heat map with no row.'];
    }
    const said = [`A heat map of ${shown.length === 1 ? `1 row, ${first.name}` : `${String(shown.length)} rows, ${first.name} to ${last.name}`}.`];
    if (key !== null) {
        const centre = heatMap?.centre;
        const code = sharedCode(all, first.panel, 'left');
        said.push(`The colour is ${key.title === null ? 'the value' : key.title}, ${range(key.from, key.to, code)}${centre === undefined ? '' : `, on either side of ${writeWithin(centre, key.to - key.from, code)}`}.`);
    }
    const held = shown.flatMap(s => valued(s.points.filter(p => p.x >= xFrom && p.x <= xTo)).map(p => ({ s, p })));
    if (held.length === 0) {
        return [...said, 'No value in range.'];
    }
    const at = ({ s, p }: { readonly s: ChartSeries; readonly p: Valued }): string => `${writeValue(s, p.y)}, ${s.name} at ${writePosition(axis, p.x)}`;
    const high = firstBy(held, h => toNumber(h.p.y), (a, b) => a > b);
    const low = firstBy(held, h => toNumber(h.p.y), (a, b) => a < b);
    said.push(`Maximum ${at(high)}; minimum ${at(low)}.`);
    const empty = cells.filter(c => c.band === null).length;
    return empty === 0 ? said : [...said, `${empty === 1 ? '1 cell has' : `${String(empty)} cells have`} no value.`];
}

// The range the chart shows, and the bins an axis divided into them has there (ADR-0903).
function shownRange(axis: ChartAxis, { xFrom, xTo, positions }: ChartScene): string {
    const { binWidth: width } = axis;
    if (width === undefined) {
        return `${writePosition(axis, xFrom)} to ${writePosition(axis, xTo)}`;
    }
    const middles = positions.map(p => p[0]);
    const [from, to] = middles.length === 0 ? [xFrom, xTo] : [edgesOf(least(middles), width)[0], edgesOf(greatest(middles), width)[1]];
    return `${writePoint(axis, from)} to ${writePoint(axis, to)} in bins of ${writePoint(axis, width)}`;
}

// What a round chart shows (ADR-0902): one circle, or how many and of what.
function circles({ axis }: ChartDefinition, { xFrom, xTo }: ChartScene, shape: RoundShape): string {
    const count = namesIn(axis, xFrom, xTo);
    const [from, to] = [writePosition(axis, xFrom), writePosition(axis, xTo)];
    return count === 1 ? `A ${shape}${from.trim() === '' ? '' : ` of ${from}`}.` : `${String(count)} ${shape}s, ${axis.title === '' ? '' : `${axis.title}, `}${from} to ${to}.`;
}

const namesIn = (axis: ChartAxis, from: number, to: number): number => axis.labels.filter((_, i) => i >= from && i <= to).length;

// One circle alone has no highest or lowest position to name (ADR-0902).
const isOne = (axis: ChartAxis, scene: ChartScene): boolean => scene.round !== null && namesIn(axis, scene.xFrom, scene.xTo) === 1;

function series(s: ChartSeries, axis: ChartAxis, scene: ChartScene, definition: ChartDefinition): string {
    if (s.kind === 'observation') {
        const seen = valued(s.points.filter(p => p.x >= scene.xFrom && p.x <= scene.xTo));
        if (seen.length === 0) {
            return `${s.name}: no point in range.`;
        }
        const low = firstBy(seen, p => toNumber(p.y), (a, b) => a < b);
        const high = firstBy(seen, p => toNumber(p.y), (a, b) => a > b);
        const xs = seen.map(p => p.x);
        const across = `${writePosition(axis, least(xs))} to ${writePosition(axis, greatest(xs))} across, ${writeValue(s, low.y)} to ${writeValue(s, high.y)} up.`;
        let said = s.edges.length > 0
            ? `${s.name}: ${String(s.points.length)} nodes and ${String(s.edges.length)} edges, ${across}`
            : `${s.name}: ${String(seen.length)} points, ${across}`;
        const colour = s.colourBy === undefined ? undefined : valueRange(s.colourBy.values);
        if (s.colourBy !== undefined && colour !== undefined) {
            said += ` ${s.name}: colour is ${s.colourBy.title}, ${range(colour[0], colour[1])}.`;
        }
        const size = s.sizeBy === undefined ? undefined : valueRange(s.sizeBy.values);
        if (s.sizeBy !== undefined && size !== undefined) {
            said += ` ${s.name}: size is ${s.sizeBy.title}, ${range(size[0], size[1])}.`;
        }
        return said;
    }
    if (s.kind === 'change') {
        return walk(s, axis, scene);
    }
    if (s.kind === 'distribution') {
        return boxes(s, axis, scene);
    }
    if (s.kind === 'span') {
        return s.ends === undefined ? ranges(s, axis, scene) : pairs(s, s.ends, axis, scene);
    }
    const seen = seenAlong(s, scene);
    if (seen.length === 0) {
        return `${s.name}: no value in range.`;
    }
    if (s.share) {
        return shares(s, seen, axis, definition, isOne(axis, scene));
    }
    const max = firstBy(seen, p => toNumber(p.y), (a, b) => a > b);
    const at = (p: Valued): string => `${writeValue(s, p.y)} at ${writePosition(axis, p.x)}${expected(expectedAt(s, p.x))}`;
    if (s.kind === 'amount' || isStackedLevel(s)) {
        // An Amount below zero is as much of the picture as the highest (ADR-0750).
        const min = firstBy(seen, p => toNumber(p.y), (a, b) => a < b);
        const lowest = toNumber(min.y) < 0 ? `, minimum ${at(min)}` : '';
        return `${s.name}${standsIn(s, definition)}: maximum ${at(max)}${lowest}.${s.target === undefined ? '' : ` ${against(s, s.target, axis, scene)}`}`;
    }
    return `${s.name}: maximum ${at(max)}.`;
}

// How far the values of a series of ranges run, and which is the widest (ADR-0908).
function ranges(s: ChartSeries, axis: ChartAxis, scene: ChartScene): string {
    const seen = heldSpans(s, scene);
    if (seen.length === 0) {
        return `${s.name}: no value in range.`;
    }
    const says = (b: HeldSpan): string => `${writeValue(s, b.from)} – ${writeValue(s, b.to)} at ${writePosition(axis, b.x)}`;
    const reaches = `the values run from ${writeValue(s, least(seen.map(b => toNumber(b.from))))} to ${writeValue(s, greatest(seen.map(b => toNumber(b.to))))}`;
    return `${s.name}: ${seen.length === 1 ? says(elementAt(seen, 0)) : `${String(seen.length)} spans; ${reaches}; the widest is ${says(firstBy(seen, b => toNumber(differenceOf(b.from, b.to)), (a, b) => a > b))}`}.`;
}

// At how many positions the second value of a series of pairs is above the first, at how many below, and the largest move each way (ADR-0908).
function pairs(s: ChartSeries, ends: SpanEnds, axis: ChartAxis, scene: ChartScene): string {
    const seen = heldSpans(s, scene);
    const of = `${s.name}, ${ends.from} to ${ends.to}`;
    const alone = spansOf(s).filter(b => b.x >= scene.xFrom && b.x <= scene.xTo).length - seen.length;
    const lacking = alone === 0 ? [] : [`only one of the two at ${String(alone)}`];
    if (seen.length === 0) {
        return `${of}: ${['no position has both', ...lacking].join('; ')}.`;
    }
    return `${of} at ${positionsOf(seen.length)}: ${[...apart(s, axis, seen, 'up', 'down', 'unchanged'), ...lacking].join('; ')}.`;
}

const positionsOf = (count: number): string => (count === 1 ? '1 position' : `${String(count)} positions`);

// At how many positions the second of two values is above the first and at how many below, with the furthest each way, and at how many they are the same.
function apart(s: ChartSeries, axis: ChartAxis, seen: readonly HeldSpan[], up: string, down: string, still: string): readonly string[] {
    const moves = seen.map(b => ({ x: b.x, by: differenceOf(b.from, b.to) }));
    const way = (word: string, further: (a: number, b: number) => boolean): readonly string[] => {
        const those = moves.filter(m => further(toNumber(m.by), 0));
        if (those.length === 0) {
            return [];
        }
        const furthest = firstBy(those, m => toNumber(m.by), further);
        return [`${word} at ${String(those.length)}, ${those.length === 1 ? '' : 'the most '}${writeValue(s, furthest.by)} at ${writePosition(axis, furthest.x)}`];
    };
    const same = moves.filter(m => toNumber(m.by) === 0).length;
    return [...way(up, (a, b) => a > b), ...way(down, (a, b) => a < b), ...(same === 0 ? [] : [`${still} at ${String(same)}`])];
}

// At how many positions an Amount is above what it is read against, and at how many below, with the furthest each way (ADR-0909).
function against(s: ChartSeries, target: SeriesTarget, axis: ChartAxis, { xFrom, xTo }: ChartScene): string {
    const at = new Map(target.values.map(t => [t.x, t.value] as const));
    const inRange = s.points.filter(p => p.x >= xFrom && p.x <= xTo).map(({ x, y }) => {
        const from = at.get(x);
        return { x, from: from === undefined ? null : from, to: y };
    });
    const seen = inRange.flatMap(({ x, from, to }) => (from === null || to === null ? [] : [{ x, from, to }]));
    const [alone, missing] = [inRange.filter(p => p.from === null && p.to !== null).length, inRange.filter(p => p.from !== null && p.to === null).length];
    const lacking = [...(alone === 0 ? [] : [`no ${target.name} at ${String(alone)}`]), ...(missing === 0 ? [] : [`a ${target.name} and no value at ${String(missing)}`])];
    const of = `${s.name} against ${target.name}`;
    return seen.length === 0 ? `${of}: ${['no position has both', ...lacking].join('; ')}.` : `${of} at ${positionsOf(seen.length)}: ${[...apart(s, axis, seen, 'above', 'below', 'equal'), ...lacking].join('; ')}.`;
}

interface HeldSpan {
    readonly x: number;
    readonly from: ChartValue;
    readonly to: ChartValue;
}

// The Spans in sight that have both their values.
const heldSpans = ({ spans = [] }: ChartSeries, { xFrom, xTo }: ChartScene): readonly HeldSpan[] =>
    spans.flatMap(({ x, from, to }) => (from === null || to === null || x < xFrom || x > xTo ? [] : [{ x, from, to }]));

// A Distribution's highest and lowest median, and how far its values reach (ADR-0907).
function boxes(s: ChartSeries, axis: ChartAxis, scene: ChartScene): string {
    const seen = boxesOf(s).filter(b => b.x >= scene.xFrom && b.x <= scene.xTo);
    if (seen.length === 0) {
        return `${s.name}: no value in range.`;
    }
    const [max, min] = [firstBy(seen, b => b.median, (a, b) => a > b), firstBy(seen, b => b.median, (a, b) => a < b)];
    const at = (b: DrawnBox): string => `${writeValue(s, b.median)} at ${writePosition(axis, b.x)}`;
    const reaches = seen.map(reachOf);
    return `${s.name}: ${seen.length === 1 ? `median ${at(max)}` : `${String(seen.length)} boxes, highest median ${at(max)}, lowest ${at(min)}`}; the values run from ${
        writeValue(s, least(reaches.map(r => r[0])))} to ${writeValue(s, greatest(reaches.map(r => r[1])))}.`;
}

// A series drawn as its share of a Stack (ADR-0901): the highest it is, and the lowest where it is not the same throughout.
function shares(s: ChartSeries, seen: readonly Valued[], axis: ChartAxis, definition: ChartDefinition, one: boolean): string {
    const of = stackOf([s], s, definition.series)?.shares;
    const held = seen.flatMap(p => {
        const whole = s.held === undefined ? of?.wholes.get(p.x) : of?.wholeAt(p.x);
        return whole === undefined ? [] : [{ x: p.x, share: toNumber(p.y) / whole + 0 }];
    });
    if (one) {
        const { x, y } = elementAt(seen, 0);
        const [own] = held;
        return `${s.name}: ${writeValue(s, y)}${own === undefined ? '' : `, ${writeShare(own.share)} of ${String(s.stack)}`}${expected(forecastAt(s, x))}.`;
    }
    const said = `${s.name} (share of ${String(s.stack)}${s.mirrored ? ', mirrored' : ''})`;
    if (held.length === 0) {
        return `${said}: none in range.`;
    }
    const at = ({ x, share }: { readonly x: number; readonly share: number }): string => `${writeShare(share)} at ${writePosition(axis, x)}${expected(expectedAt(s, x))}`;
    const max = firstBy(held, p => p.share, (a, b) => a > b);
    const min = firstBy(held, p => p.share, (a, b) => a < b);
    return `${said}: maximum ${at(max)}${min.share < max.share ? `, minimum ${at(min)}` : ''}.`;
}

// The Stack a series stands in with another: of one alone in its Stack, an area from zero, there is nothing to say.
const standsIn = (s: ChartSeries, { series: all }: ChartDefinition): string => aside([
    ...(s.stack !== undefined && all.some(o => o.id !== s.id && o.stack === s.stack && o.panel === s.panel) ? [`stacked in ${s.stack}`] : []),
    ...(s.mirrored ? ['mirrored'] : []),
]);

const aside = (said: readonly string[]): string => (said.length === 0 ? '' : ` (${said.join(', ')})`);

// The lengths an axis whose bars stand back to back shows (ADR-0955): those of the one side, and of the other.
function lengths(from: number, to: number, code: string | undefined): string {
    if (from >= 0 || to <= 0) {
        return range(Math.min(Math.abs(from), Math.abs(to)), Math.max(Math.abs(from), Math.abs(to)), code);
    }
    return `${range(0, to, code)} and the other way ${range(0, -from, code)}`;
}

// The forecast a value at `x` is of, which a held Level has from another of its positions (ADR-0944).
function expectedAt(s: ChartSeries, x: number): ForecastPart | undefined {
    const from = s.held === undefined ? undefined : pointAt(s, x)?.point.x;
    return forecastAt(s, from === undefined ? x : from);
}

// What a value that is a forecast is said to be (ADR-0812).
function expected(part: ForecastPart | undefined): string {
    return part === undefined ? '' : ` (${part.meaning})`;
}

// A Change's walk (ADR-0751): where it starts and ends in range, its largest rise and its largest fall, and what it must
// say of itself.
function walk(s: ChartSeries, axis: ChartAxis, scene: ChartScene): string {
    const steps = walkOf(s).filter(step => step.x >= scene.xFrom && step.x <= scene.xTo);
    const changes = valued(steps.filter(step => step.part === 'change').map(step => ({ x: step.x, y: step.value })));
    const stands = valued(steps.map(step => ({ x: step.x, y: step.stands })));
    const said = (which: string, p: Valued, part: ForecastPart | undefined): string => `${which} ${writeValue(s, p.y)} at ${writePosition(axis, p.x)}${expected(part)}`;
    const parts: string[] = [];
    const [first] = steps;
    if (first !== undefined && first.part !== 'change' && first.stands !== null) {
        parts.push(said('from', { x: first.x, y: first.stands }, standForecastAt(s, first.x)));
    }
    const last = stands.at(-1);
    if (last !== undefined && last.x !== first?.x) {
        parts.push(said(parts.length === 0 ? 'comes to' : 'to', last, standForecastAt(s, last.x)));
    }
    const words = parts.length === 0 ? [] : [parts.join(' ')];
    if (changes.length > 0) {
        const rise = firstBy(changes, p => toNumber(p.y), (a, b) => a > b);
        const fall = firstBy(changes, p => toNumber(p.y), (a, b) => a < b);
        words.push(...(toNumber(rise.y) > 0 ? [said('largest rise', rise, forecastAt(s, rise.x))] : []), ...(toNumber(fall.y) < 0 ? [said('largest fall', fall, forecastAt(s, fall.x))] : []));
    }
    return [`${s.name}: ${words.length === 0 ? 'no value in range' : words.join(', ')}.`, ...walkNotes(s, axis, scene.xFrom, scene.xTo)].join(' ');
}

// What each Stack of two visible series or more adds up to: its highest total, its lowest where that is below zero, and
// where a missing value leaves it with none (ADR-0750).
function totals(members: readonly ChartSeries[], visible: ReadonlySet<string>, axis: ChartAxis, scene: ChartScene): string[] {
    return stacksOf(members, members).flatMap(whole => {
        const [stack] = stacksOf(whole.members.filter(s => visible.has(s.id)), members);
        if (stack === undefined || stack.members.length < 2) {
            return [];
        }
        const own = stackedAt(stack).filter(a => a.x >= scene.xFrom && a.x <= scene.xTo);
        // What held Levels come to at an end of the range, where none of them has a point.
        const ends = isHeld(stack) ? [scene.xFrom, scene.xTo].flatMap(x => {
            const end = own.some(a => a.x === x) ? undefined : stackAt(stack, x);
            return end === undefined || end.total === null ? [] : [end];
        }) : [];
        const at = [...own, ...ends].toSorted((a, b) => a.x - b.x);
        const seen = valued(at.map(a => ({ x: a.x, y: a.total })));
        const lacking = at.filter(a => a.total === null);
        const first = elementAt(stack.members, 0);
        const said = (which: string, p: Valued): string => {
            const meaning = sumMeaning(stack.members, p.x);
            const value = writeValue(first, p.y);
            return `${isOne(axis, scene) ? value : `${which} ${value} at ${writePosition(axis, p.x)}`}${meaning === null ? '' : ` (${meaning})`}`;
        };
        const parts: string[] = [];
        if (seen.length > 0) {
            parts.push(said('maximum', firstBy(seen, p => toNumber(p.y), (a, b) => a > b)));
            const min = firstBy(seen, p => toNumber(p.y), (a, b) => a < b);
            if (toNumber(min.y) < 0 && !isOne(axis, scene)) {
                parts.push(said('minimum', min));
            }
        }
        if (lacking.length > 0) {
            parts.push(isOne(axis, scene) ? 'none' : `none at ${lacking.length === 1 ? writePosition(axis, elementAt(lacking, 0).x) : `${String(lacking.length)} positions`}`);
        }
        const shown = stack.members.length < whole.members.length ? ` of ${String(stack.members.length)} of ${String(whole.members.length)} series` : '';
        return parts.length === 0 ? [] : [`${stack.name} total${shown}: ${parts.join(', ')}.`];
    });
}

/**
 * The key figures of each visible series in words, for an AI that drew the chart (ADR-0761), in the scene's order: of
 * a series read along the axis, how many values the view shows, unless it is sampled, and the first, the last, the
 * least and the greatest, each with its position and written as the series writes it, and what it comes to against its
 * target (ADR-0909); of an Observation, a Change, a Distribution, a Span, a share of a whole, a heat map, Profiles, Parts and a
 * volume panel, what {@link chartSummary} says of it, and after a panel's series what its Stacks add up to, in its words. The counterpart of C#'s `ChartSummary.Figures`.
 */
export function chartFigures(definition: ChartDefinition, scene: ChartScene): readonly string[] {
    const { axis } = definition;
    if (scene.heatMap !== null) {
        return Object.freeze(heat(definition, scene, scene.heatMap));
    }
    if (scene.profiles !== null) {
        return Object.freeze(rowsSaid(definition, scene, scene.profiles));
    }
    if (scene.parts !== null) {
        return Object.freeze(treeSaid(definition, scene));
    }
    if (scene.flows !== null) {
        return Object.freeze(flowsOfChartSaid(definition, scene));
    }
    if (scene.stages !== null) {
        return Object.freeze(funnelSaid(definition, scene));
    }
    if (scene.gauge !== null) {
        return Object.freeze(dialsSaid(definition, scene));
    }
    if (scene.polar !== null) {
        return Object.freeze(aroundSaid(definition, scene, scene.polar));
    }
    if (scene.map !== null) {
        return Object.freeze(onMapSaid(definition, scene, scene.map));
    }
    if (scene.nodes !== null) {
        return Object.freeze(nodesOfChartSaid(definition, scene));
    }
    if (scene.tasks !== null) {
        return Object.freeze(tasksOfChartSaid(definition, scene));
    }
    const byId = new Map(definition.series.map(s => [s.id, s] as const));
    return Object.freeze(scene.panels.flatMap(panel => {
        const said = panel.series.map(piece => {
            const s = defined(byId.get(piece.id), `the series '${piece.id}'`);
            if (panel.volumeOf !== null) {
                return volume(s, axis, scene);
            }
            return s.share || saidWhole.has(s.kind) ? series(s, axis, scene, definition) : figures(s, axis, scene);
        });
        return panel.volumeOf !== null ? said
            : [...said, ...totals(definition.series.filter(s => s.panel === panel.name), new Set(panel.series.map(p => p.id)), axis, scene)];
    }));
}

// The kinds whose reading is no first, last, least and greatest of one value a position: the summary's own words say them.
const saidWhole: ReadonlySet<SeriesKind> = new Set<SeriesKind>(['observation', 'change', 'distribution', 'span']);

// A chart of Nodes (ADR-0954): its form, how many there are, and how they are joined.
const nodesOfChartSaid = ({ series: all, nodes }: ChartDefinition, { panels }: ChartScene): readonly string[] => {
    const shown = new Set(panels.flatMap(p => p.series.map(s => s.id)));
    return nodesSaid(defined(nodes, 'how the Nodes are drawn'), all, all.filter(s => shown.has(s.id)));
};

// A chart of tasks (ADR-0962): how many in how many rows, from when to when, and what does not hold.
const tasksOfChartSaid = (definition: ChartDefinition, scene: ChartScene): readonly string[] =>
    tasksSaid(definition.axis, planIn(definition), shownIn(definition, scene), scene.xFrom, scene.xTo);

// The series that are not hidden.
function shownIn({ series: all }: ChartDefinition, { panels }: ChartScene): readonly ChartSeries[] {
    const shown = new Set(panels.flatMap(p => p.series.map(s => s.id)));
    return all.filter(s => shown.has(s.id));
}

// A series read on dials (ADR-0959): its form and its scale, and what stands on each.
const dialsSaid = ({ axis, series: [s], gauge, referenceLines }: ChartDefinition, { panels }: ChartScene): readonly string[] =>
    (s === undefined || panels.every(p => p.series.length === 0) ? ['A gauge of nothing shown.'] : gaugeSaid(axis, s, defined(gauge, 'how the gauge is drawn'), referenceLines));

// Names around a middle (ADR-0960): the form, the names and the scale, and what each series shown is at them.
const aroundSaid = ({ axis, series: all }: ChartDefinition, { panels }: ChartScene, polar: PlacedPolar): readonly string[] => {
    const shown = new Set(panels.flatMap(p => p.series.map(s => s.id)));
    const visible = all.filter(s => shown.has(s.id));
    return visible.length === 0 ? ['A polar chart of nothing shown.'] : polarSaid(axis, visible, all, polar);
};

// Names on a map (ADR-0961): how many stand there, and what each series shown is at them.
const onMapSaid = ({ axis, series: all, map: drawing }: ChartDefinition, { panels }: ChartScene, map: PlacedMap): readonly string[] => {
    const shown = new Set(panels.flatMap(p => p.series.map(s => s.id)));
    const visible = all.filter(s => shown.has(s.id));
    return visible.length === 0 ? ['A map of nothing shown.'] : mapSaid(axis, visible, defined(drawing, 'how the map is drawn'), map);
};

// A chart of Stages (ADR-0952): its form, how many there are, and how each series drawn goes through them.
const funnelSaid = ({ axis, series: all, stages }: ChartDefinition, { panels }: ChartScene): readonly string[] => {
    const drawing = defined(stages, 'how the Stages are drawn');
    const shown = new Set(panels.flatMap(p => p.series.map(s => s.id)));
    return [drawing.as === 'funnel' ? 'Funnel.' : 'Pyramid.', ...stagesSaid(axis, drawing, all.filter(s => shown.has(s.id)))];
};

// A chart of Flows (ADR-0951): its form, how much runs between how many names, and where it begins and ends.
const flowsOfChartSaid = ({ axis, series: all, flows }: ChartDefinition, { panels }: ChartScene): readonly string[] => {
    const shown = new Set(panels.flatMap(p => p.series.map(s => s.id)));
    const drawing = defined(flows, 'how the Flows are drawn');
    return [drawing.as === 'chord' ? 'Chord diagram.' : 'Sankey diagram.', ...flowsSaid(axis, drawing, all, all.filter(s => shown.has(s.id)))];
};

// A chart of Parts (ADR-0950): its form, and what its branches and its largest part come to.
const treeSaid = ({ axis, series: all, parts }: ChartDefinition, { panels }: ChartScene): readonly string[] => {
    const drawing = defined(parts, 'how the Parts are drawn');
    const shown = new Set(panels.flatMap(p => p.series.map(s => s.id)));
    return [`${drawing.as === 'sunburst' ? 'Sunburst' : 'Treemap'}.`, ...partsSaid(axis, drawing, all, all.filter(s => shown.has(s.id)))];
};

function figures(s: ChartSeries, axis: ChartAxis, scene: ChartScene): string {
    const seen = seenAlong(s, scene);
    const [first] = seen;
    const last = seen.at(-1);
    const name = `${s.name}${s.mirrored ? ' (mirrored)' : ''}`;
    if (first === undefined || last === undefined) {
        return `${name}: no value in range.`;
    }
    const said = (p: Valued): string => `${writeValue(s, p.y)} at ${writePosition(axis, p.x)}${expected(forecastAt(s, p.x))}`;
    const targeted = s.target === undefined ? '' : ` ${against(s, s.target, axis, scene)}`;
    if (seen.length === 1) {
        return `${name}: 1 value, ${said(first)}.${targeted}`;
    }
    const min = firstBy(seen, p => toNumber(p.y), (a, b) => a < b);
    const max = firstBy(seen, p => toNumber(p.y), (a, b) => a > b);
    // A sampled series is read at the plot's own positions, whose number says nothing of the data.
    const many = s.sampler === undefined ? `${String(seen.length)} values, ` : '';
    return `${name}: ${many}first ${said(first)}, last ${said(last)}, least ${said(min)}, greatest ${said(max)}.${targeted}`;
}

// The values a series read along the axis shows in the scene's range.
function seenAlong(s: ChartSeries, scene: ChartScene): Valued[] {
    const f = s.sampler;
    const points: readonly ChartPoint[] = f === undefined
        ? pointsWithin(s, scene.xFrom, scene.xTo)
        : scene.positions.filter(([position]) => position >= f.from && position <= f.to).map(([position]) => ({ x: position, y: f.valueAt(position) }));
    return valued(points);
}

// A volume panel says the volume, never its series' prices again (ADR-0300).
function volume(s: ChartSeries, axis: ChartAxis, scene: ChartScene): string {
    const seen = s.bars.flatMap(b => (b.volume !== undefined && b.volume !== null && b.x >= scene.xFrom && b.x <= scene.xTo ? [{ x: b.x, y: b.volume }] : []));
    if (seen.length === 0) {
        return `${s.name} volume: no value in range.`;
    }
    const max = firstBy(seen, p => toNumber(p.y), (a, b) => a > b);
    return `${s.name} volume: maximum ${writeValue(s, max.y)} at ${writePosition(axis, max.x)}.`;
}

interface Valued {
    readonly x: number;
    readonly y: ChartValue;
}

function valued(points: readonly { readonly x: number; readonly y: ChartValue | null }[]): Valued[] {
    return points.flatMap(p => (p.y === null ? [] : [{ x: p.x, y: p.y }]));
}

// The first point whose value `before` puts ahead of every other's, as C#'s MinBy and MaxBy take it.

// A scale's two ends, as its ticks are written (ADR-0810).
const range = (from: number, to: number, code?: string): string => `${writeWithin(from, to - from, code)} to ${writeWithin(to, to - from, code)}`;
