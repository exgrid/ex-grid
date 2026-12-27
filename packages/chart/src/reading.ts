// What the tooltip says (ADR-0270): every visible series of the pointer's panel read at the position under
// the pointer, each by its own Series Kind, an Observation's mark (ADR-0290) and an edge (ADR-0321). A value
// is only ever one the Consumer handed in or its sampler answered; nothing is read between two points. The
// port of the C# engine's `ChartReadings`, held to it by the shared cases under tests/cases/chart/.
import { reachOfValue } from './back-to-back';
import { lackOf, stackAt, stackOf, stacksOf } from './bars';
import type { ChartDefinition } from './definition';
import { boxesOf, type DrawnBox } from './distributions';
import { eventPosition, eventTextWidth } from './event-marks';
import { forecastAt, standForecastAt, sumMeaning } from './forecast';
import { grouped } from './invariant-text';
import { resolveMetrics, type ChartMetrics, type ChartMetricsResolved } from './metrics';
import type { ChartAxis, ChartPoint, ChartSeries, ChartSpan, ChartTask, ChartValue, DistributionBox, ForecastPart, PriceBoxes, ReferenceTone, SeriesInterval, SeriesKind, SeriesLook, StepSide } from './model';
import { defined, elementAt, unreachable } from './must';
import { firstBy, greatest, least } from './numbers';
import { pointName, profileName } from './point-labels';
import { boxesIn } from './price-boxes';
import { candlesOf, hasOpen, percentChange, periodStart, wholeBar } from './price-ranges';
import { middleOfFlow } from './placed-flows';
import { reachedIn } from './stages';
import { countOfTasks, middleOfTask } from './placed-tasks';
import { doneOf, doneSaid, isMilestone, lastOf, lengthSaid, planIn, stretchSaid, taskCalled, tasksOf, type LinkAt } from './tasks';
import { countOfNodes, middleOfNode } from './placed-nodes';
import { allUnder, edgeName, graphOfNodes, hasValues, joinedTo, nodeCalled, treeOf, valueOf, type NodeGraph } from './nodes';
import { nodeName, untitled, wayOf, type FlowSide } from './flows';
import { middleOfPart, type PlacedPart } from './placed-parts';
import { partShare, writePath, writeWhole } from './parts';
import { bandsOf, colourSaid, profilesOf, writeColumn, type PlacedProfiles } from './profiles';
import { isUnmarked, yOf, type ChartMark, type ChartScene, type PanelScene, type SeriesPiece } from './scene';
import { pointedSlices } from './round';
import { segmentAt } from './series-drawing';
import { withoutShares, writeShare, type Shares } from './shares';
import { differenceOf, heldEnds, spansOf } from './spans';
import { againstTarget } from './targets';
import { pointAt } from './held';
import { isStackedLevel, standingAt } from './stacked-areas';
import { writeComputed, writeWithin } from './tick-writing';
import { invariantText, labelName, toNumber, writeObject, writePosition, writeSpan, writeValue, yearsBetween } from './values';
import { lacking, walkOf, type WalkStep } from './walks';

/** One series' line in the tooltip (ADR-0270). */
export interface ReadingLine {
    /** The series' identity. */
    readonly id: string;
    /** Its name. */
    readonly name: string;
    /** Its look, for the swatch. */
    readonly look: SeriesLook;
    /** Its Series Kind, which says whether the swatch is a line or a bar's box (ADR-0750). */
    readonly kind: SeriesKind;
    /** Whether it is a Level that stands in a Stack, whose swatch is an area's (ADR-0900). */
    readonly stacked: boolean;
    /** Whether it is of Spans whose ends have names, whose swatch is an open and a filled circle (ADR-0908). */
    readonly paired: boolean;
    /** Whether it is a Level whose line has no marker on its points, whose swatch is the line alone (ADR-0256). */
    readonly unmarked: boolean;
    /** The colour of its cell, which its swatch is filled with, where the chart is read by colour (ADR-0906), or of the row, where a column colours it (ADR-0949); `null` on any other. */
    readonly cell: ReadingCell | null;
    /** Its value at the position, written through the series' format; `null` when it has none there. */
    readonly value: string | null;
    /** What the value is: a step's interval, a thinned pixel's count, interpolated or extrapolated, or why there is no value. */
    readonly note: string | null;
    /** The value's height in pixels, or how far across it stands where the positions run down (ADR-0753), which the nearest lines are chosen by; `null` when it has none there. */
    readonly y: number | null;
}

/** The colour of a heat map's cell (ADR-0906), or of a row coloured by a column (ADR-0949), in the tooltip. */
export interface ReadingCell {
    /** The band of the scale, low to high, or `null` where the cell has no value. */
    readonly band: number | null;
    /** Whether the scale diverges from a centre. */
    readonly diverging: boolean;
}

/** What a Stack adds up to at the position, or where a walk stands after it, under the tooltip's lines (ADR-0750, ADR-0751). */
export interface ReadingTotal {
    /** What it is: the Stack's name and that it is the total, or the Change's name and that it is what it comes to so far. */
    readonly name: string;
    /** The total, written as the Stack's first series writes its values, or the Change as its own; `null` where a value is missing. */
    readonly value: string | null;
    /** How many of the Stack's series it adds up where some are hidden, or which of them, or which change, has no value. */
    readonly note: string | null;
}

/** One Event Mark in the tooltip (ADR-0815). */
export interface ReadingEvent {
    /** What happened. */
    readonly name: string;
    /** Its position as the axis writes it, or `null` where that is the reading's own. */
    readonly position: string | null;
    /** What its text says, or `null` where it has none, or it had no room. */
    readonly text: string | null;
    /** Its tone, or `null`. */
    readonly tone: ReferenceTone | null;
}

/** What a row of a Profile series holds on one column, in the tooltip (ADR-0949). */
export interface ReadingColumn {
    /** The column's name. */
    readonly name: string;
    /** The row's value there, as the column writes it; `null` where it has none. */
    readonly value: string | null;
    /** Whether the plot of a matrix the row was read in is of this column. */
    readonly read: boolean;
}

/** What the tooltip says at one position in one panel, over a mark, over an edge or over a dot of the strip (ADR-0270, ADR-0815). */
export interface ChartReading {
    /** The position, written as the axis writes it, or what the mark or the edge is named by. */
    readonly position: string;
    /** The lines shown, top to bottom: the nearest to the pointer's height, as many as fit the plot. */
    readonly lines: readonly ReadingLine[];
    /** What a row of a Profile series holds on each column, in their order (ADR-0949); its one line then names its series and has an empty value. None over anything else. */
    readonly columns: readonly ReadingColumn[];
    /** How many series are not listed, which the tooltip says as "and M more series"; never a silent cut. */
    readonly more: number;
    /** The totals of the panel's Stacks at the position (ADR-0750), and where its walks stand after a change there (ADR-0751). */
    readonly totals: readonly ReadingTotal[];
    /** What happened there (ADR-0815): the Event Marks nearest to the position, or a dot's. */
    readonly events: readonly ReadingEvent[];
    /** How many of those are not listed. */
    readonly moreEvents: number;
}

// The most Event Marks said beside the values of a position.
const mostBeside = 3;

/**
 * What the tooltip says at `position` in panel `panel` of `scene`, built from `definition` at `metrics`.
 * Past what fits the plot's height, the series nearest `pointerY` are listed and the rest counted; where the
 * positions run down, `pointerY` is how far across the pointer is (ADR-0753). `followed`, the series the user follows (ADR-0931), is listed wherever its value
 * is. The view is the scene's own: what it hides and the range it shows are already laid out in it.
 */
export function readingAt(definition: ChartDefinition, scene: ChartScene, metrics: ChartMetrics, position: number, panel: number,
    pointerY: number, followed: string | null = null): ChartReading {
    const p = scene.panels[panel];
    if (p === undefined) {
        throw new RangeError(`The scene has no panel ${String(panel)}; it has ${String(scene.panels.length)}.`);
    }
    const axis = definition.axis;
    const { lines, totals } = heldAt(definition, scene, position, p);

    // A header line, the lines, the "more" line and the totals, all inside the plot's height; what happened there takes what the lines leave, or half.
    const m = resolveMetrics(metrics);
    const height = Math.max(1, Math.floor(p.plot.height / m.lineHeight) - 2 - totals.length);
    const written = writePosition(axis, position);
    const happened = beside(eventsNear(scene, position).map(e => readingEvent(definition, e, written)), m, Math.max(height / 2, height - lines.reduce((sum, l) => sum + linesTaken(l), 0)));
    const room = Math.max(1, Math.floor((height - happened.height) / greatest([1, ...lines.map(linesTaken)])));
    const shown = lines.length <= room ? lines
        : lines.map((l, i) => ({ l, i, d: l.id === followed ? -1 : l.y === null ? Infinity : Math.abs(l.y - pointerY) }))
            .toSorted((a, b) => (a.d === b.d ? a.i - b.i : a.d < b.d ? -1 : 1)).slice(0, room).map(t => t.l);
    const ordered = shown.map(l => ({ l, i: lines.indexOf(l) }))
        .toSorted((a, b) => {
            // Top to bottom as they stand; where the bars lie, that is the definition's order (ADR-0753).
            const byHeight = scene.down ? 0 : heightOrder(a.l.y, b.l.y);
            return byHeight === 0 ? a.i - b.i : byHeight;
        }).map(t => t.l);
    return reading(written, ordered, lines.length - shown.length, totals, happened.events, happened.more);
}

/** What the tooltip says over a dot of the strip (ADR-0815): each of its Event Marks with its text, as many as fit the first plot's height. */
export function readingOfEvents(definition: ChartDefinition, scene: ChartScene, metrics: ChartMetrics, mark: number): ChartReading {
    const strip = scene.eventStrip;
    const of = strip?.marks[mark];
    if (of === undefined) {
        throw new RangeError(`The scene has no dot ${String(mark)} in its strip; it has ${String(strip === null ? 0 : strip.marks.length)}.`);
    }
    const m = resolveMetrics(metrics);
    const at = (e: number): string => eventPosition(definition.axis, elementAt(definition.eventMarks, e).at);
    const [first, last] = [at(elementAt(of.events, 0).event), at(elementAt(of.events, of.events.length - 1).event)];
    const position = first === last ? first : `${first} – ${last}`;
    const events = of.events.map(e => readingEvent(definition, e.event, position));
    const room = Math.floor(elementAt(scene.panels, 0).plot.height / m.lineHeight) - 2;
    let height = 0;
    const fitting = events.filter((e, i) => {
        height += linesOf(e, m);
        return i === 0 || height <= room;
    });
    return reading(position, [], 0, [], fitting, events.length - fitting.length);
}

// Every line and every total of a panel at a position, whatever has room.
function heldAt(definition: ChartDefinition, scene: ChartScene, position: number, p: PanelScene): { readonly lines: readonly ReadingLine[]; readonly totals: readonly ReadingTotal[] } {
    const axis = definition.axis;
    const byId = new Map(definition.series.map(s => [s.id, s] as const));
    const visible = p.series.map(piece => defined(byId.get(piece.id), `the series '${piece.id}'`));
    const lines = p.series.map(piece => {
        const s = defined(byId.get(piece.id), `the series '${piece.id}'`);
        return s.kind === 'priceRange' ? candle(s, piece, p, scene, axis, position) : Object.freeze({ ...line(s, piece, p, axis, position, visible, definition.series), unmarked: isUnmarked(s, definition) });
    });
    return { lines, totals: p.volumeOf === null ? [...totalsAt(definition, p, visible, position), ...visible.flatMap(s => standsAt(s, axis, position))] : [] };
}

/** Every line of panel `panel` at a position, in the definition's order, whatever the tooltip has room for: what the keyboard goes through (ADR-0930). */
export function linesAt(definition: ChartDefinition, scene: ChartScene, position: number, panel: number): readonly ReadingLine[] {
    return heldAt(definition, scene, position, elementAt(scene.panels, panel)).lines;
}

/**
 * What the tooltip says over a slice of a chart drawn round (ADR-0902): its series and the whole's total, or over a ring with no shares every
 * series and why. `index` counts the slices through the circles in their order, a ring with no shares as one.
 */
export function readingOfSlice(definition: ChartDefinition, scene: ChartScene, index: number): ChartReading {
    const { circle, slice } = defined(pointedSlices(scene.circles)[index], `the slice ${String(index)}`);
    const { position, slices } = elementAt(scene.circles, circle);
    const { lines, totals } = heldAt(definition, scene, position, elementAt(scene.panels, 0));
    // A circle whose position has no name is called by its stack.
    const written = writePosition(definition.axis, position);
    // A slice is filled as a bar is, whichever kind its series is of.
    return reading(written.trim() === '' ? String(elementAt(definition.series, 0).stack) : written,
        lines.filter(l => slice === null || l.id === elementAt(slices, slice).seriesId).map(l => Object.freeze({ ...l, kind: 'amount', stacked: false })), 0, totals, [], 0);
}

/** What the tooltip says over a cell of a heat map (ADR-0906): its position, its row and its value, or of the values one narrower than a pixel holds the one it shows. */
export function readingOfCell(definition: ChartDefinition, scene: ChartScene, index: number): ChartReading {
    const heat = scene.heatMap;
    if (heat === null) {
        throw new RangeError('The scene is no heat map.');
    }
    const cell = defined(heat.cells[index], `the cell ${String(index)}`);
    const { from, to } = elementAt(heat.columns, index % heat.columns.length);
    const s = seriesOf(definition, elementAt(heat.rows, Math.floor(index / heat.columns.length)).seriesId);
    const { axis } = definition;
    const point = cell.point < 0 ? undefined : elementAt(s.points, cell.point);
    const chosen = definition.heatMap?.centre === undefined ? 'the highest' : `the farthest from ${writeWithin(definition.heatMap.centre, 0, s.formatCode)}`;
    const note = point === undefined ? 'missing' : cell.count > 1 ? `${chosen} of ${String(cell.count)} values, at ${writePosition(axis, point.x)}` : null;
    const held = readingLine(s, s.name, lookOf(scene, 0, s.id), point === undefined || point.y === null ? null : writeValue(s, point.y), note, null);
    return reading(from === to ? writePosition(axis, from) : writeSpan(axis, from, to),
        [Object.freeze({ ...held, cell: Object.freeze({ band: cell.band, diverging: heat.diverging }) })], 0);
}

// The Event Marks nearest to a position of the pointer, by index: each is read at one position, however few the series have (ADR-0815).
function eventsNear(scene: ChartScene, position: number): number[] {
    if (scene.eventStrip === null) {
        return [];
    }
    const i = scene.positions.findIndex(([x]) => x === position);
    const [before, own, after] = [scene.positions[i - 1], scene.positions[i], scene.positions[i + 1]];
    if (own === undefined) {
        return [];
    }
    const from = before === undefined ? -Infinity : (before[1] + own[1]) / 2;
    const to = after === undefined ? Infinity : (own[1] + after[1]) / 2;
    return scene.eventStrip.marks.flatMap(m => m.events.flatMap(e => (e.x >= from && e.x < to ? [e.event] : [])));
}

function readingEvent(definition: ChartDefinition, event: number, position: string): ReadingEvent {
    const { at, name, text = null, tone = null } = elementAt(definition.eventMarks, event);
    const own = eventPosition(definition.axis, at);
    return Object.freeze({ name, position: own === position ? null : own, text, tone });
}

// The lines an Event Mark takes in the tooltip: its name's, and those its text is wrapped into, with room for the words that do not fill one.
const linesOf = (e: ReadingEvent, m: ChartMetricsResolved): number =>
    1 + (e.text === null ? 0 : Math.ceil(m.textWidth(e.text) * 1.1 / eventTextWidth(m.lineHeight, m.width)));

// What is said of `events` beside the values of a position, in at most `room` lines: with their texts where they fit, or by name, each
// name whose text is left out followed by an ellipsis, so the reader knows there is more at the dot.
function beside(events: readonly ReadingEvent[], m: ChartMetricsResolved, room: number): { readonly events: readonly ReadingEvent[]; readonly more: number; readonly height: number } {
    if (events.length === 0) {
        return { events, more: 0, height: 0 };
    }
    const most = events.slice(0, mostBeside);
    const lines = (list: readonly ReadingEvent[]): number => list.reduce((sum, e) => sum + linesOf(e, m), list.length < events.length ? 1 : 0);
    if (lines(most) <= room) {
        return { events: most, more: events.length - most.length, height: lines(most) };
    }
    // The line that counts the others is one of them.
    const fits = Math.floor(room);
    const named = most.slice(0, events.length <= Math.min(mostBeside, fits) ? fits : Math.max(1, fits - 1)).map(e => Object.freeze({ ...e, name: e.text === null ? e.name : `${e.name} …`, text: null }));
    return { events: named, more: events.length - named.length, height: lines(named) };
}

/**
 * What the tooltip says over an Observation's mark (ADR-0290): the point's name, or its position across,
 * then the series with the point's x and y, and how many points the mark stands for when markers on one
 * device pixel were merged — never one of them as if it were the only one.
 */
export function readingOfMark(definition: ChartDefinition, scene: ChartScene, mark: number): ChartReading {
    const m = scene.marks[mark];
    if (m === undefined) {
        throw new RangeError(`The scene has no mark ${String(mark)}; it has ${String(scene.marks.length)}.`);
    }
    const s = seriesOf(definition, m.seriesId);
    const look = lookOf(scene, m.panel, s.id);
    const p = elementAt(s.points, m.point);
    const axis = definition.axis;
    if (scene.profiles !== null) {
        return readingOfRow(definition, scene.profiles, s, m, look);
    }
    const value = `${writePosition(axis, p.x)}, ${p.y === null ? '' : writeValue(s, p.y)}`;
    let note = join(join(observedBounds(s.interval, m.point, v => writeValue(s, v), s.xInterval === undefined ? '' : 'y '),
        observedBounds(s.xInterval, m.point, v => writePosition(axis, toNumber(v)), 'x ')),
    m.count > 1 ? `${String(m.count)} points here: ${p.name === undefined ? 'this one' : p.name} and ${String(m.count - 1)} more` : null);
    // A colour or a size read from a column is said with its value (ADR-0320).
    if (s.colourBy !== undefined) {
        note = join(note, `${s.colourBy.title} ${said(elementAt(s.colourBy.values, m.point))}`);
    }
    if (s.sizeBy !== undefined) {
        note = join(note, `${s.sizeBy.title} ${said(elementAt(s.sizeBy.values, m.point))}`);
    }
    // The columns the Consumer named for the tooltip, and no other (ADR-0321).
    for (const d of s.details) {
        const v = elementAt(d.values, m.point);
        note = join(note, `${d.title} ${v === null ? 'has no value' : v}`);
    }
    // A node with no label is named by its key (ADR-0321).
    return reading(pointName(s, axis, p), [readingLine(s, s.name, look, value, note, m.y)], 0);
}

// What a line or a dot of a chart of Profiles says (ADR-0949): the row, and its value on every column wherever it is read.
function readingOfRow({ axis, profiles }: ChartDefinition, placed: PlacedProfiles, s: ChartSeries, { point, count, panel, y }: ChartMark, look: SeriesLook): ChartReading {
    const p = elementAt(s.points, point);
    const { columns } = defined(profiles, 'how the Profiles are drawn');
    const { values } = elementAt(profilesOf(s), point);
    const note = join(count > 1 ? `${String(count)} rows here: ${profileName(s, p)} and ${String(count - 1)} more` : null, colourSaid(s, point));
    const pair = placed.pairs[panel];
    // The swatch has the row's own colour: the series' would be read as a value of the key.
    const band = bandsOf(placed, s)(point);
    const cell = band === undefined ? null : Object.freeze({ band, diverging: s.colourBy?.centre !== undefined });
    return Object.freeze({
        ...reading(pointName(s, axis, p), [Object.freeze({ ...readingLine(s, s.name, look, '', note, y), kind: placed.as === 'matrix' ? 'observation' : 'profile', cell })], 0),
        columns: Object.freeze(values.map((v, i) => Object.freeze({
            name: elementAt(placed.scales, i).name, value: v === null ? null : writeColumn(elementAt(columns, i), v), read: pair !== undefined && pair.includes(i),
        }))),
    });
}

/**
 * What the tooltip says over a Part, or over the strip or the arc of a branch (ADR-0950), by its place among those drawn: its names, what it comes to, its share of
 * the whole, and its share of each branch it is in.
 */
export function readingOfPart(definition: ChartDefinition, scene: ChartScene, index: number): ChartReading {
    const { parts } = scene;
    const node = parts?.nodes[index];
    if (parts === null || node === undefined) {
        throw new RangeError(`The scene has no part ${String(index)}; it has ${String(parts === null ? 0 : parts.nodes.length)}.`);
    }
    const s = seriesOf(definition, node.seriesId);
    const written = ({ total }: Pick<PlacedPart, 'total'>): string | null => (total === null ? null : writeValue(s, total));
    const share = partShare(node, parts.whole);
    const count = node.points.length;
    const note = join(share === null ? null : `${share} of the whole`, node.point !== null ? colourSaid(s, node.point)
        : `${count === 1 ? '1 part' : `${String(count)} parts`}${node.lacking === 0 ? '' : `, ${String(node.lacking)} without a value`}`);
    const isOver = ({ seriesId, path }: PlacedPart): boolean => seriesId === node.seriesId && path.length < node.path.length && path.every((name, i) => name === node.path[i]);
    const diverging = s.colourBy?.centre !== undefined;
    return Object.freeze({
        ...reading(writePath(node.path), [Object.freeze({
            ...readingLine(s, parts.title, lookOf(scene, 0, s.id), written(node), note, middleOfPart(parts, node).y), cell: s.colourBy === undefined ? null : Object.freeze({ band: node.band, diverging }),
        })], 0),
        // The nearest branch first, whose name stands beside the part's.
        columns: Object.freeze(parts.nodes.filter(isOver).toReversed().map(over => {
            const total = written(over);
            return Object.freeze({ name: `Share of ${elementAt(over.path, over.path.length - 1)}${total === null ? '' : ` (${total})`}`, value: partShare(node, over), read: false });
        })),
    });
}

/**
 * What the tooltip says over a Node or a band of a chart of Flows (ADR-0951), a Node by its place among those drawn and a band by its own after all of them: of a band
 * where it runs from and to, its value, and its share of what leaves the one and of what enters the other; of a Node what comes in and what goes out.
 */
export function readingOfFlow({ axis, series }: ChartDefinition, scene: ChartScene, index: number): ChartReading {
    const { flows: placed } = scene;
    const count = placed === null ? 0 : placed.nodes.length + placed.flows.length;
    if (placed === null || index < 0 || index >= count) {
        throw new RangeError(`The scene has no Node and no flow ${String(index)}; it has ${String(count)} of both.`);
    }
    const node = placed.nodes[index];
    if (node !== undefined) {
        const side = (name: string, { count: many, lacking: without, total }: FlowSide): readonly ReadingColumn[] => (many === 0 ? [] : [Object.freeze({
            name: `${name} (${many === 1 ? '1 flow' : `${String(many)} flows`}${without === 0 ? '' : `, ${String(without)} without a value`})`,
            value: total === null ? null : writeWhole(series, total), read: false,
        })]);
        return Object.freeze({ ...reading(nodeName(axis, node.node), [], 0), columns: Object.freeze([...side('Comes in', node.comesIn), ...side('Goes out', node.goesOut)]) });
    }
    const flow = elementAt(placed.flows, index - placed.nodes.length);
    const s = defined(series.find(own => own.id === flow.seriesId), `the series '${flow.seriesId}'`);
    const [from, to] = [elementAt(placed.nodes, flow.from), elementAt(placed.nodes, flow.to)];
    const share = (of: string, at: number, { total }: FlowSide): ReadingColumn => Object.freeze({
        name: `Share of what ${of} ${nodeName(axis, at)}${total === null ? '' : ` (${writeWhole(series, total)})`}`,
        value: total === null ? null : writeShare(toNumber(flow.value) / toNumber(total)), read: false,
    });
    return Object.freeze({
        ...reading(wayOf(axis, { from: from.node, to: to.node }), [readingLine(s, s.name, lookOf(scene, 0, s.id), writeValue(s, flow.value), placed.title === untitled || placed.title === s.name ? null : placed.title, middleOfFlow(placed, index).y)], 0),
        columns: Object.freeze([share('leaves', from.node, from.goesOut), share('enters', to.node, to.comesIn)]),
    });
}

/** What the tooltip says over a Stage (ADR-0952), by its place among those drawn: its value, and its share of the stage before and of the first. */
export function readingOfStage({ axis, series }: ChartDefinition, scene: ChartScene, index: number): ChartReading {
    const { stages: placed } = scene;
    const own = placed?.stages[index];
    if (placed === null || own === undefined) {
        throw new RangeError(`The scene has no Stage ${String(index)}; it has ${String(placed === null ? 0 : placed.stages.length)}.`);
    }
    const s = defined(series.find(one => one.id === own.seriesId), `the series '${own.seriesId}'`);
    const run = reachedIn(axis, s);
    const share = (at: number, of: number | null): ReadingColumn => {
        const { value } = elementAt(run, at);
        return Object.freeze({ name: `Share of ${labelName(axis, at)}${value === null ? '' : ` (${writeValue(s, value)})`}`, value: of === null ? null : writeShare(of), read: false });
    };
    const { y } = elementAt(s.points, own.point);
    const title = placed.title === untitled || placed.title === s.name ? null : placed.title;
    return Object.freeze({
        ...reading(labelName(axis, own.stage), [readingLine(s, s.name, lookOf(scene, 0, s.id), y === null ? null : writeValue(s, y), title, own.middle.y)], 0),
        // The second stage's stage before is the first, and is said once.
        columns: Object.freeze([...(own.stage === 0 ? [] : [share(own.stage - 1, own.ofBefore)]), ...(own.stage < 2 ? [] : [share(0, own.ofFirst)])]),
    });
}

/** What the tooltip says over a dial or a ring (ADR-0959), by its place among those drawn: its value, and what it is read against. */
export function readingOfGauge({ axis, series }: ChartDefinition, scene: ChartScene, index: number): ChartReading {
    const own = scene.gauge?.readings[index];
    if (own === undefined) {
        throw new RangeError(`The scene has no dial ${String(index)}; it has ${String(scene.gauge === null ? 0 : scene.gauge.readings.length)}.`);
    }
    const s = defined(series.find(one => one.id === own.seriesId), `the series '${own.seriesId}'`);
    const { position, value, middle } = own;
    const [written, against] = [value === null ? null : writeValue(s, value), againstTarget(s, position, value)];
    // Filled as a bar is, whichever kind it is of.
    const amount = readingLine(s, s.name, lookOf(scene, 0, s.id), written, value === null ? join('missing', against) : against, middle.y);
    return reading(labelName(axis, position), [Object.freeze({ ...amount, kind: 'amount' })], 0);
}

/** What the tooltip says around a middle (ADR-0960), over a piece by its place among those drawn: every series at its name, or of more than fit the chart that piece's and the first of the others, and the totals of the Stacks. */
export function readingOfPolar(definition: ChartDefinition, scene: ChartScene, metrics: ChartMetrics, index: number): ChartReading {
    const own = scene.polar?.pieces[index];
    if (own === undefined) {
        throw new RangeError(`The scene has no piece ${String(index)} around a middle; it has ${String(scene.polar === null ? 0 : scene.polar.pieces.length)}.`);
    }
    const panel = elementAt(scene.panels, 0);
    const { lines, totals } = heldAt(definition, scene, own.position, panel);
    const room = Math.max(1, Math.floor(panel.plot.height / resolveMetrics(metrics).lineHeight) - 2 - totals.length);
    const others = lines.filter(l => l.id !== own.seriesId).slice(0, room - 1);
    const shown = lines.length <= room ? lines : lines.filter(l => l.id === own.seriesId || others.includes(l));
    return reading(labelName(definition.axis, own.position), shown, lines.length - shown.length, totals);
}

/** What the tooltip says over a name on a map (ADR-0961), by its place among those drawn: every series shown there. */
export function readingOfMap(definition: ChartDefinition, scene: ChartScene, index: number): ChartReading {
    const own = scene.map?.names[index];
    if (own === undefined) {
        throw new RangeError(`The scene has no name ${String(index)} on a map; it has ${String(scene.map === null ? 0 : scene.map.names.length)}.`);
    }
    const { band } = own;
    const diverging = scene.map?.diverging === true;
    const { lines } = heldAt(definition, scene, own.position, elementAt(scene.panels, 0));
    return reading(labelName(definition.axis, own.position), lines.map(l => (l.kind === 'level' ? Object.freeze({ ...l, cell: Object.freeze({ band, diverging }) }) : l)), 0);
}

/**
 * What the tooltip says over a task, or over a heading's bracket by its place after all of them (ADR-0962): of a task when it is and how long, how far it is done, what it waits for and
 * what waits for it, those of a hidden series among them; of a bracket from when to when, and how many tasks are under it.
 */
export function readingOfTask(definition: ChartDefinition, scene: ChartScene, index: number): ChartReading {
    const { tasks: placed } = scene;
    if (placed === null || index < 0 || index >= countOfTasks(placed)) {
        throw new RangeError(`The scene has no task and no heading ${String(index)}; it has ${String(placed === null ? 0 : countOfTasks(placed))} of both.`);
    }
    const { axis } = definition;
    const plan = planIn(definition);
    const own = placed.tasks[index];
    if (own === undefined) {
        const { name, tasks } = elementAt(placed.groups, index - placed.tasks.length);
        const under = tasks.map(i => elementAt(plan.tasks, i).task);
        const running = under.filter(t => t.to === null && !isMilestone(t)).length;
        return Object.freeze({
            ...reading(name, [], 0),
            columns: Object.freeze([
                columnOf('From', writePosition(axis, least(under.map(t => t.from)))),
                columnOf('To', running > 0 ? 'no end yet' : writePosition(axis, greatest(under.map(lastOf)))),
                columnOf('Tasks', `${grouped(under.length)}${running === 0 ? '' : `, ${grouped(running)} without an end yet`}`),
            ]),
        });
    }
    const { series: s, task } = elementAt(plan.tasks, own.task);
    const says = tasksOf(s).some(t => doneOf(t) !== null);
    const done = doneSaid(task);
    const note = [isMilestone(task) ? 'milestone' : task.to === null ? 'no end yet' : lengthSaid(axis, task), done === null && says ? 'how far done is not said' : done].filter(part => part !== null).join(', ');
    const joined = (links: readonly LinkAt[], waits: boolean): readonly ReadingColumn[] => {
        const what = waits ? 'Waits for' : 'Waited for by';
        return [
            ...links.slice(0, mostJoined).map(({ from, to, state }) => {
                const { task: other } = elementAt(plan.tasks, waits ? from : to);
                const [stands, broken] = waits ? [endsSaid(axis, other), 'after this begins'] : [`begins ${writePosition(axis, other.from)}`, 'before this ends'];
                return columnOf(what, [other.name, stands, ...(state === 'fails' ? [broken] : [])].join(', '));
            }),
            ...(links.length > mostJoined ? [columnOf(what, `and ${grouped(links.length - mostJoined)} more`)] : []),
        ];
    };
    return Object.freeze({
        ...reading(taskCalled(task), [readingLine(s, s.name, lookOf(scene, 0, s.id), stretchSaid(axis, task), note === '' ? null : note, middleOfTask(placed, index).y)], 0),
        columns: Object.freeze([
            ...(task.label === undefined || task.label.trim() === '' ? [] : [columnOf('Label', task.label)]),
            ...joined(plan.links.filter(l => l.to === own.task), true), ...joined(plan.links.filter(l => l.from === own.task), false),
        ]),
    });
}

const endsSaid = (axis: ChartAxis, task: ChartTask): string => (isMilestone(task) ? `on ${writePosition(axis, task.from)}` : task.to === null ? 'no end yet' : `ends ${writePosition(axis, task.to)}`);

/** How many names a reading says of those an Edge joins a Node to. */
const mostJoined = 3;

/**
 * What the tooltip says over a Node, or over an Edge of a network by its place after all of them (ADR-0954): of a Node its name, its second line, its value and what it is
 * joined to, those of a hidden series among them; of an Edge the two names and what it says.
 */
export function readingOfNode({ series, nodes: drawing }: ChartDefinition, scene: ChartScene, index: number): ChartReading {
    const { nodes: placed } = scene;
    const count = placed === null ? 0 : countOfNodes(placed);
    if (placed === null || drawing === undefined || index < 0 || index >= count) {
        throw new RangeError(`The scene has no Node and no Edge ${String(index)}; it has ${String(count)} of both.`);
    }
    const graph = graphOfNodes(series, drawing);
    const own = placed.nodes[index];
    if (own === undefined) {
        const { from, to, text } = elementAt(placed.edges, index - placed.nodes.length);
        const ends = { from: elementAt(placed.nodes, from).node, to: elementAt(placed.nodes, to).node };
        return Object.freeze({ ...reading(edgeName(graph, ends, placed.directed), [], 0), columns: Object.freeze(text === null ? [] : [columnOf('Edge', text)]) });
    }
    const { series: s, node } = elementAt(graph.nodes, own.node);
    const value = valueOf(node);
    const title = value === null ? (hasValues(series) ? 'no value' : null) : placed.title === untitled || placed.title === s.name ? null : placed.title;
    return Object.freeze({
        ...reading(nodeCalled(node), [readingLine(s, s.name, lookOf(scene, 0, s.id), value !== null ? writeValue(s, value) : hasValues(series) ? null : '', title, middleOfNode(placed, index).y)], 0),
        columns: Object.freeze(placed.as === 'tree' ? columnsOfTree(graph, own.node) : columnsOfNetwork(graph, own.node, placed.directed)),
    });
}

const columnOf = (name: string, value: string): ReadingColumn => Object.freeze({ name, value, read: false });

function columnsOfTree(graph: NodeGraph, node: number): readonly ReadingColumn[] {
    const tree = treeOf(graph);
    const above = elementAt(tree.above, node);
    const edge = above === null ? null : elementAt(graph.edges, above);
    const [directly, all] = [elementAt(tree.under, node).length, elementAt(allUnder(tree), node)];
    return [
        ...(edge === null ? [] : [columnOf('Under', `${elementAt(graph.nodes, edge.from).node.name}${edge.text === null ? '' : ` (${edge.text})`}`)]),
        ...(directly === 0 ? [] : [columnOf('Directly under it', grouped(directly))]), ...(all === directly ? [] : [columnOf('Under it in all', grouped(all))]),
    ];
}

function columnsOfNetwork(graph: NodeGraph, node: number, directed: boolean): readonly ReadingColumn[] {
    const named = (what: string, others: readonly number[]): readonly ReadingColumn[] => (others.length === 0 ? []
        : [columnOf(`${what} (${grouped(others.length)})`, `${others.slice(0, mostJoined).map(i => elementAt(graph.nodes, i).node.name).join(', ')}${others.length > mostJoined ? ` and ${grouped(others.length - mostJoined)} more` : ''}`)]);
    return directed
        ? [...named('Goes to', graph.edges.flatMap(e => (e.from === node ? [e.to] : []))), ...named('Comes from', graph.edges.flatMap(e => (e.to === node ? [e.from] : [])))]
        : named('Joined to', elementAt(joinedTo(graph), node));
}

/**
 * What the tooltip says over an edge (ADR-0321): its two keys. An edge has no value of its own, and nothing
 * about it is read from its nodes.
 */
export function readingOfEdge(definition: ChartDefinition, scene: ChartScene, edge: number): ChartReading {
    const m = scene.edgeMarks[edge];
    if (m === undefined) {
        throw new RangeError(`The scene has no edge ${String(edge)}; it has ${String(scene.edgeMarks.length)}.`);
    }
    const s = seriesOf(definition, m.seriesId);
    const look = lookOf(scene, m.panel, s.id);
    const e = elementAt(s.edges, m.edge.index);
    const from = writeObject(e.from);
    const to = writeObject(e.to);
    return reading(`${from} → ${to}`, [readingLine(s, s.name, look, `edge from ${from} to ${to}`, null, (m.edge.y1 + m.edge.y2) / 2)], 0);
}

function reading(position: string, lines: readonly ReadingLine[], more: number, totals: readonly ReadingTotal[] = [], events: readonly ReadingEvent[] = [], moreEvents = 0): ChartReading {
    return Object.freeze({ position, lines: Object.freeze([...lines]), columns: Object.freeze([]), more, totals: Object.freeze([...totals]), events: Object.freeze([...events]), moreEvents });
}

function readingLine(s: ChartSeries, name: string, look: SeriesLook, value: string | null, note: string | null, y: number | null): ReadingLine {
    return Object.freeze({ id: s.id, name, look, kind: s.kind, stacked: isStackedLevel(s), paired: s.ends !== undefined, unmarked: false, cell: null, value, note, y });
}

// What each Stack of two visible series or more adds up to at `x`. A total of what is shown says how many of the
// Stack's series that is, and a Stack that lacks a value has none (ADR-0750).
function totalsAt(definition: ChartDefinition, panel: PanelScene, visible: readonly ChartSeries[], x: number): ReadingTotal[] {
    return stacksOf(visible, definition.series).filter(stack => stack.members.length > 1).flatMap(stack => {
        const at = stackAt(stack, x);
        if (at === undefined) {
            return [];
        }
        const all = definition.series.filter(s => s.panel === panel.name && s.stack === stack.name).length;
        const shown = stack.members.length < all ? `${String(stack.members.length)} of ${String(all)} series` : null;
        const lacks = at.missing.length === 0 ? null : `no ${lackOf(stack)} for ${at.missing.join(', ')}`;
        // What the shown ones are of the whole, which is all of it where every one is shown.
        const whole = shown === null || at.total === null ? undefined : stack.shares?.wholeAt(x);
        const part = whole === undefined || at.total === null ? null : writeShare(toNumber(at.total) / whole);
        return [Object.freeze({
            name: `${stack.name} total`,
            value: at.total === null ? null : writeValue(elementAt(stack.members, 0), at.total),
            note: join(join(join(stack.shares === undefined ? lacks : withoutWhole(stack.shares, x), part), shown), at.total === null ? null : sumMeaning(stack.members, x)),
        })];
    });
}

// Why a Stack of shares has none at `x`, or `null` where it has (ADR-0901).
function withoutWhole({ of }: Shares, x: number): string | null {
    const at = stackAt(of, x);
    const why = at === undefined ? undefined : withoutShares(at);
    switch (why) {
        case undefined:
            return null;
        case 'missing':
            return `no shares: no ${lackOf(of)} for ${defined(at, 'what the stack holds').missing.join(', ')}`;
        case 'mixed':
            return 'no shares: values of both signs';
        case 'zero':
            return 'no shares: the total is zero';
        default:
            return unreachable(why);
    }
}

// Where a Change's walk stands after the change at `x` (ADR-0751); at a total its own line says it.
function standsAt(s: ChartSeries, axis: ChartAxis, x: number): ReadingTotal[] {
    const step = stepAt(s, x);
    if (step === undefined || step.part !== 'change') {
        return [];
    }
    return [Object.freeze({
        name: `${s.name} so far`,
        value: step.stands === null ? null : writeValue(s, step.stands),
        note: step.stands === null ? lacking(axis, step.missing) : meaningOf(standForecastAt(s, x)),
    })];
}

function stepAt(s: ChartSeries, x: number): WalkStep | undefined {
    return s.kind === 'change' ? walkOf(s).find(step => step.x === x) : undefined;
}

// What a step of a walk is, beside its value (ADR-0751): that it is a total, whose sum it is, and where the changes do
// not come to it.
function stepNote(s: ChartSeries, axis: ChartAxis, step: WalkStep): string | null {
    switch (step.part) {
        case 'change':
            return step.value === null ? 'missing' : null;
        case 'total':
            return step.value === null ? 'total, missing'
                : join('total', step.otherwise === null ? null : `the changes bring it to ${writeValue(s, step.otherwise)}`);
        case 'sum':
            return join('added up by the chart', step.value === null ? lacking(axis, step.missing) : null);
        default:
            return unreachable(step.part);
    }
}

function seriesOf(definition: ChartDefinition, id: string): ChartSeries {
    const s = definition.series.find(x => x.id === id);
    if (s === undefined) {
        throw new Error(`The scene names a series '${id}' the definition does not have.`);
    }
    return s;
}

function lookOf(scene: ChartScene, panel: number, id: string): SeriesLook {
    const piece = scene.panels[panel]?.series.find(p => p.id === id);
    if (piece === undefined) {
        throw new Error(`The scene's panel ${String(panel)} does not draw the series '${id}'.`);
    }
    return piece.look;
}

// A height a line has before one it has not, as C# orders a missing height last.
function heightOrder(a: number | null, b: number | null): number {
    if (a === null || b === null) {
        return a === null ? (b === null ? 0 : 1) : -1;
    }
    return a - b;
}

// A value read from a column, or that it has none.
function said(v: ChartValue | null): string {
    return v === null ? 'has no value' : invariantText(v);
}

function line(s: ChartSeries, piece: SeriesPiece, panel: PanelScene, axis: ChartAxis, x: number, visible: readonly ChartSeries[],
    all: readonly ChartSeries[]): ReadingLine {
    const vertical = s.axis === 'right' ? panel.right : panel.left;
    const y = (height: number): number | null => (vertical === null ? null : yOf(vertical, height, panel.plot));
    const make = (value: string | null, note: string | null, at: number | null): ReadingLine => readingLine(s, s.name, piece.look, value, note, at);

    // A Level of a Stack is read at its own value, and stands at its area's outer edge (ADR-0900).
    const stack = stackOf(visible, s, all);
    const stands = (own: number): number | null => {
        const end = stack?.kind === 'level' ? standingAt(stack, s.id, x)?.end : own;
        return end === undefined ? null : y(end);
    };
    // Its share beside it, in a Stack of shares that has any at `x` (ADR-0901).
    const shareOf = (own: number): string | null => {
        const whole = stack?.shares?.wholeAt(x);
        return whole === undefined ? null : writeShare(own / whole);
    };

    // A thinned pixel names its range, never one point as if it were the only one (ADR-0254).
    const thinned = piece.thinned.find(t => t.from <= x && x <= t.to);
    if (thinned !== undefined && s.sampler === undefined) {
        const held = s.points.flatMap(q => (q.x >= thinned.from && q.x <= thinned.to && q.y !== null ? [q.y] : []));
        if (held.length > 1) {
            const lo = firstBy(held, toNumber, (a, b) => a < b);
            const hi = firstBy(held, toNumber, (a, b) => a > b);
            const middle = s.kind === 'amountPerPeriod' ? undefined : reachOfValue(s, (toNumber(lo) + toNumber(hi)) / 2);
            const at = middle === undefined ? null : stands(middle);
            return make(`${writeValue(s, lo)} – ${writeValue(s, hi)}`,
                `${String(held.length)} points, ${writeSpan(axis, thinned.from, thinned.to)}`, at);
        }
    }

    const f = s.sampler;
    if (f !== undefined) {
        if (x < f.from || x > f.to) {
            return make(null, 'outside its range', null);
        }
        const v = f.valueAt(x);
        return v === null ? make(null, 'missing', null) : make(writeValue(s, v), method(s, x), y(toNumber(v)));
    }

    const points = s.points;
    if (s.kind === 'amount') {
        const own = points.find(q => q.x === x);
        if (own === undefined) {
            return make(null, 'no amount here', null);
        }
        const bar = piece.bars.find(b => b.from <= x && x <= b.to);
        const against = s.backToBack && own.y !== null && toNumber(own.y) < 0 ? 'below zero, not drawn' : againstTarget(s, x, own.y);
        return own.y === null ? make(null, join('missing', against), null)
            : make(writeValue(s, own.y), join(join(shareOf(toNumber(own.y)), against), forecast(s, x)), bar === undefined ? null : bar.endY);
    }
    if (s.kind === 'change') {
        const step = stepAt(s, x);
        if (step === undefined) {
            return make(null, 'no change here', null);
        }
        const bar = piece.bars.find(b => b.from === x);
        return make(step.value === null ? null : writeValue(s, step.value), join(stepNote(s, axis, step), forecast(s, x)), bar === undefined ? null : bar.endY);
    }
    if (s.kind === 'distribution') {
        const held = s.distribution?.boxes.find(b => b.x === x);
        if (held === undefined) {
            return make(null, 'no box here', null);
        }
        const drawn = boxesOf(s).find(b => b.x === x);
        return drawn === undefined || held.median === null ? make(null, 'missing', null) : make(writeValue(s, held.median), boxNote(s, held, drawn), y(drawn.median));
    }
    if (s.kind === 'span') {
        const held = s.spans?.find(b => b.x === x);
        const drawn = spansOf(s).find(b => b.x === x);
        return held === undefined ? make(null, 'no span here', null) : drawn === undefined ? make(null, 'missing', null) : make(...spanSays(s, held), y(drawn.to === null ? least(heldEnds(drawn)) : drawn.to));
    }
    if (s.kind === 'level') {
        const point = pointAt(s, x)?.point;
        if (point === undefined) {
            return make(null, 'no point here', null);
        }
        if (point.y === null) {
            return make(null, 'missing', null);
        }
        // Between two of its points a held Level has another position's value, and says which (ADR-0944).
        const from = point.x === x ? null : `${s.held === 'preceding' ? 'held until' : 'held since'} ${writePosition(axis, point.x)}`;
        return make(writeValue(s, point.y), join(join(join(join(shareOf(toNumber(point.y)), method(s, x)), from), forecast(s, point.x)), bounds(s, x)), stands(toNumber(point.y)));
    }

    // A step names its interval (ADR-0253): the point whose value holds at x, and the interval it holds over.
    const found = intervalAt(points, x, s.step);
    if (found === undefined) {
        return make(null, 'no interval here', null);
    }
    const [index, from, to] = found;
    const held = elementAt(points, index).y;
    if (held === null) {
        return make(null, 'missing', null);
    }
    const interval = from === to ? `at ${writePosition(axis, from)}` : `${writePosition(axis, from)} – ${writePosition(axis, to)}`;
    const m = method(s, x);
    const note = join(join(interval, m), forecast(s, elementAt(points, index).x));
    if (s.kind !== 'amountPerPeriod' || from === to) {
        return make(writeValue(s, held), note, y(toNumber(held)));
    }
    // The height is the amount a year, so it is said beside the amount (ADR-0253).
    const yearly = toNumber(held) / yearsBetween(axis, from, to);
    const written = s.format === undefined && s.formatCode === undefined && vertical !== null ? writeComputed(yearly, vertical.max - vertical.min) : writeValue(s, yearly);
    return make(writeValue(s, held), join(`${written} a year`, note), y(yearly));
}


// What a Span says (ADR-0908): a range from where to where it runs, and a pair its second value and beside it the first and how far it is from it.
function spanSays(s: ChartSeries, { from, to }: ChartSpan): readonly [value: string | null, note: string | null] {
    const written = (v: ChartValue | null): string => (v === null ? 'missing' : writeValue(s, v));
    if (s.ends === undefined) {
        return [`${written(from)} – ${written(to)}`, null];
    }
    const difference = from === null || to === null ? '' : `, difference ${writeValue(s, differenceOf(from, to))}`;
    return [written(to), `${s.ends.to}; ${s.ends.from} ${written(from)}${difference}`];
}

// What a box says beside its median (ADR-0907); its mean is in the table.
function boxNote(s: ChartSeries, { beyond = [], count = null }: DistributionBox, drawn: DrawnBox): string {
    const between = (from: ChartValue, to: ChartValue): string => `${writeValue(s, from)} – ${writeValue(s, to)}`;
    const [lowest, highest] = beyond.length === 0 ? [0, 0] : [firstBy(beyond, toNumber, (a, b) => a < b), firstBy(beyond, toNumber, (a, b) => a > b)];
    return [
        'median', `box ${between(drawn.lowerQuartile, drawn.upperQuartile)}`, `whiskers ${between(drawn.low, drawn.high)}`,
        ...(beyond.length === 0 ? [] : [`${grouped(beyond.length)} beyond (${lowest === highest ? writeValue(s, lowest) : between(lowest, highest)})`]),
        ...(count === null ? [] : [`of ${count === 1 ? '1 value' : `${grouped(count)} values`}`]),
    ].join(', ');
}

/** How many lines of text a series takes in the tooltip: a box says what one line has no room for (ADR-0907). */
export const linesTaken = ({ kind, value }: ReadingLine): number => (kind === 'distribution' && value !== null ? 3 : 1);

// A candle's four values, its change from the previous candle's close and its volume; a merged candle names
// its period and how many rows it holds (ADR-0300, ADR-0302). In a volume panel, the volume alone.
function candle(s: ChartSeries, piece: SeriesPiece, panel: PanelScene, scene: ChartScene, axis: ChartAxis, x: number): ReadingLine {
    const vertical = panel.left;
    const plot = panel.plot;
    // Through the axis' own scale, as the candle is drawn, so a logarithmic axis reads where it paints.
    const y = (height: number): number | null => (vertical === null ? null : yOf(vertical, height, plot));
    const make = (value: string | null, note: string | null, at: number | null): ReadingLine => readingLine(s, piece.name, piece.look, value, note, at);
    const period = piece.period;
    // The candles as drawn, over the range shown, so the tooltip reads what the plot draws.
    const candles = candlesOf(s, scene.xFrom, scene.xTo, period);
    const c = candles.find(k => (period === 'row' ? k.from === x : periodStart(s, k.from, period) === periodStart(s, x, period)));
    if (c === undefined) {
        return s.bars.some(b => b.x === x) ? make(null, '(no value)', null) : make(null, 'no candle here', null);
    }
    const w = (v: number): string => writeValue(s, v);
    if (s.inBoxes !== undefined && c.open !== null) {
        return make(runText(s.inBoxes, c.open, c.close, w), null, y(c.close));
    }
    const volume = c.volume === null ? null : `Vol ${w(c.volume)}`;
    const span = c.rows > 1 || period !== 'row' ? `${writePosition(axis, c.from)} – ${writePosition(axis, c.to)}, ${String(c.rows)} rows` : null;
    if (panel.volumeOf !== null) {
        return make(volume === null ? '(no value)' : volume, span, c.volume === null ? null : y(c.volume));
    }
    const values = c.open === null ? `H ${w(c.high)} L ${w(c.low)} C ${w(c.close)}` : `O ${w(c.open)} H ${w(c.high)} L ${w(c.low)} C ${w(c.close)}`;
    // The change from the last close before this candle, shown or not.
    const withOpen = hasOpen(s.bars);
    const before = s.bars.filter(b => b.x < c.from && wholeBar(b, withOpen));
    const last = before[before.length - 1];
    const change = last === undefined || last.close === null ? 'Chg —' : changeFrom(c.close, toNumber(last.close), w);
    return make(values, join(join(span, c.unchanged ? 'unchanged' : null), join(change, volume)), y(c.close));
}

// A run of boxes (ADR-0943): how many, which way, and from where to where.
function runText({ size, as }: PriceBoxes, open: number, close: number, w: (v: number) => string): string {
    const [count, rising] = [boxesIn(size, open, close), close > open];
    const what = as === 'bricks' ? `${grouped(count)} ${count === 1 ? 'brick' : 'bricks'} ${rising ? 'up' : 'down'}` : `${grouped(count + 1)} ${rising ? 'X up' : 'O down'}`;
    return `${what}, ${w(open)} to ${w(close)}`;
}

function changeFrom(close: number, previous: number, w: (v: number) => string): string {
    const delta = close - previous;
    return `Chg ${delta >= 0 ? '+' : ''}${w(delta)}${percentChange(delta, previous)}`;
}

function bounds(s: ChartSeries, x: number): string | null {
    const iv = s.interval;
    if (iv === undefined) {
        return null;
    }
    const found = iv.bounds.filter(b => b.x === x);
    const [b] = found;
    return found.length === 1 && b !== undefined && b.lower !== null && b.upper !== null
        ? `[${writeValue(s, b.lower)}, ${writeValue(s, b.upper)}] ${iv.meaning}`
        : '(no interval)';
}

// An Observation's bounds at its row, with their meaning (ADR-0304).
function observedBounds(iv: SeriesInterval | undefined, point: number, write: (v: ChartValue) => string, which: string): string | null {
    if (iv === undefined) {
        return null;
    }
    const b = elementAt(iv.bounds, point);
    return b.lower !== null && b.upper !== null ? `${which}[${write(b.lower)}, ${write(b.upper)}] ${iv.meaning}` : `${which}(no interval)`;
}

/** Two notes of a value as one, either of which may be absent. */
export function join(a: string | null, b: string | null): string | null {
    return a === null ? b : b === null ? a : `${a}, ${b}`;
}

// Preceding: a point's value holds over (previous, point]; Following: over [point, next). At an edge with no
// interval, the point's own value at its own position.
function intervalAt(points: readonly ChartPoint[], x: number, side: StepSide): readonly [index: number, from: number, to: number] | undefined {
    for (let i = 0; i < points.length; i++) {
        const here = elementAt(points, i).x;
        if (side === 'preceding' && i > 0 && elementAt(points, i - 1).x < x && x <= here) {
            return [i, elementAt(points, i - 1).x, here];
        }
        if (side === 'following' && i < points.length - 1 && here <= x && x < elementAt(points, i + 1).x) {
            return [i, here, elementAt(points, i + 1).x];
        }
    }
    const first = points[0];
    const last = points[points.length - 1];
    if (first !== undefined && side === 'preceding' && first.x === x) {
        return [0, x, x];
    }
    if (last !== undefined && side === 'following' && last.x === x) {
        return [points.length - 1, x, x];
    }
    return undefined;
}

// A forecast value says what it is (ADR-0812).
function forecast(s: ChartSeries, x: number): string | null {
    return meaningOf(forecastAt(s, x));
}

function meaningOf(part: ForecastPart | undefined): string | null {
    return part === undefined ? null : part.meaning;
}

// An interpolated value says so (ADR-0257), with its Segment's method where one covers it.
function method(s: ChartSeries, x: number): string | null {
    const g = segmentAt(s, x);
    if (g !== undefined) {
        return g.extrapolated === true ? `${g.method}, extrapolated` : s.interpolated ? `interpolated, ${g.method}` : g.method;
    }
    return s.interpolated ? 'interpolated' : null;
}
