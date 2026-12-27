// The places of a chart an arrow key goes to (ADR-0930): a position with a series of a panel, a mark, a cell, a slice, a part, a Node or a flow or an Edge, a Stage, a dial, a place around a middle, or a dot
// of the strip that names what happened. A place is known two ways: by its index in the scene, which the reading is made
// from, and by its name in the data's terms, by which it is found again when the chart is drawn anew (ADR-0272).
import type { ChartDefinition } from './definition';
import type { PlacedFlows } from './placed-flows';
import { defined, elementAt, present } from './must';
import { countOfNodes, type PlacedNodes } from './placed-nodes';
import { graphOfNodes, keyOf, treeOf, type NodeGraph } from './nodes';
import type { PlacedParts } from './placed-parts';
import { linesAt, type ChartReading } from './reading';
import { pointedSlices } from './round';
import type { ChartScene } from './scene';
import type { PlacedGauge } from './placed-gauge';
import type { PlacedMap } from './placed-map';
import type { PlacedPolar } from './placed-polar';
import type { PlacedStage, PlacedStages } from './placed-stages';
import { countOfTasks, readInOrder, type PlacedTasks } from './placed-tasks';
import { taskCalled, tasksOf } from './tasks';
import { labelName } from './values';

/** The panel a place in the strip above the plots is said to be in, whose dots are counted apart from any panel's positions (ADR-0815). */
export const stripPanel = -1;

/** A place of a scene the keyboard can stand on. */
export interface ReadPlace {
    /** The panel, or {@link stripPanel}. */
    readonly panel: number;
    /** The position, the mark (the edges after the marks), the cell, the slice, the part or the branch of parts, the Node or, after all of them, the flow or the Edge, the Stage, the dial or the ring, the series at a name around a middle, or the strip's dot, as the pointer counts them. */
    readonly index: number;
    /** The series read there, or `null` in the strip, on a Node that Flows meet at, on an Edge and on a ring that has no shares. */
    readonly series: string | null;
}

/** Where a key goes: the way it points, to either end, or a tenth of the way back or on. */
export type ReadStep = 'left' | 'right' | 'up' | 'down' | 'first' | 'last' | 'back' | 'on';

/** A place in the data's terms. */
export interface NamedPlace {
    /** The panel's name, or `null` for the strip. */
    readonly panel: string | null;
    /** The position on the axis. */
    readonly x: number;
    readonly series: string | null;
    /** An Observation's own value and Row Key, or `null` on any other chart. */
    readonly mark: { readonly y: unknown; readonly row: unknown } | null;
    /** The names of a Part or of a branch of them, the name of a Node, the two a flow runs between, or the row a task stands in or the heading of a bracket; absent on any other chart. */
    readonly path?: readonly string[];
    /** What names a Node that Edges join, the two an Edge does (ADR-0954), or a task that has a Row Key (ADR-0962); absent on any other chart. */
    readonly keys?: readonly unknown[];
}

/** How many places the pointer counts in a panel, or in the strip, which the chart's slider counts too. */
export function placesBeside(scene: ChartScene, panel: number): number {
    return panel === stripPanel ? (scene.eventStrip === null ? 0 : scene.eventStrip.marks.length)
        : scene.round !== null ? pointedSlices(scene.circles).length
            : scene.heatMap !== null ? scene.heatMap.cells.length
                : scene.parts !== null ? scene.parts.nodes.length
                : scene.flows !== null ? scene.flows.nodes.length + scene.flows.flows.length
                : scene.stages !== null ? scene.stages.stages.length
                : scene.nodes !== null ? countOfNodes(scene.nodes)
                : scene.gauge !== null ? scene.gauge.readings.length
                : scene.polar !== null ? scene.polar.pieces.length
                : scene.map !== null ? scene.map.names.length
                : scene.tasks !== null ? countOfTasks(scene.tasks)
                : scene.scatter ? scene.marks.length + scene.edgeMarks.length : scene.positions.length;
}

/** The place a chart is read from first, or `undefined` where it draws nothing to read. */
export function firstPlace(definition: ChartDefinition, scene: ChartScene): ReadPlace | undefined {
    if (scene.round !== null) {
        return sliceAtIndex(scene, 0);
    }
    if (scene.heatMap !== null) {
        return cellAtIndex(scene, 0);
    }
    if (scene.parts !== null) {
        return nodeAtIndex(scene, scene.parts.nodes.findIndex(n => n.point !== null));
    }
    if (scene.flows !== null) {
        return onFlows(scene.flows, scene.flows.nodes.length);
    }
    if (scene.stages !== null) {
        return onStages(scene.stages, 0);
    }
    if (scene.nodes !== null) {
        return onNodes(scene.nodes, scene.nodes.as === 'network' ? 0 : topOf(graphIn(definition), scene.nodes));
    }
    if (scene.gauge !== null) {
        return onDials(scene.gauge, 0);
    }
    if (scene.polar !== null) {
        const { pieces, spokes } = scene.polar;
        return onPieces(scene.polar, Math.max(0, pieces.slice(0, pieces.length / Math.max(1, spokes.length)).findIndex(p => p.value !== null)));
    }
    if (scene.map !== null) {
        return onNames(scene.map, 0);
    }
    if (scene.tasks !== null) {
        const [first] = readInOrder(scene.tasks);
        return first === undefined ? undefined : onTasks(scene.tasks, first);
    }
    if (scene.scatter) {
        const all = marksOf(scene);
        return scene.panels.map((_, panel) => all.filter(m => m.panel === panel).toSorted(inOrder(false))[0]).find(m => m !== undefined)?.place;
    }
    for (let panel = 0; panel < scene.panels.length; panel++) {
        const lines = linesOf(definition, scene, panel, 0);
        const line = lines.find(l => l.value !== null) ?? lines[0];
        if (line !== undefined) {
            return { panel, index: 0, series: line.id };
        }
    }
    return undefined;
}

/** Where `step` goes from `from`; `from` itself where nothing lies that way. */
export function stepFrom(definition: ChartDefinition, scene: ChartScene, from: ReadPlace, step: ReadStep): ReadPlace {
    if (from.panel === stripPanel) {
        return stepInStrip(definition, scene, from, step);
    }
    if (scene.round !== null) {
        return stepOnCircles(scene, from, step);
    }
    if (scene.heatMap !== null) {
        return stepOnCells(scene, from, step);
    }
    if (scene.parts !== null) {
        return stepOnParts(scene, scene.parts, from, step);
    }
    if (scene.flows !== null) {
        return stepOnFlows(scene.flows, from, step);
    }
    if (scene.stages !== null) {
        return stepOnStages(scene.stages, from, step);
    }
    if (scene.nodes !== null) {
        return scene.nodes.as === 'network' ? stepOnNetwork(scene.nodes, from, step) : stepOnTree(graphIn(definition), scene.nodes, from, step);
    }
    if (scene.gauge !== null) {
        return stepOnDials(scene.gauge, from, step);
    }
    if (scene.polar !== null) {
        return stepAround(scene.polar, from, step);
    }
    if (scene.map !== null) {
        return stepOnMap(scene.map, from, step);
    }
    if (scene.tasks !== null) {
        return stepOnTasks(scene.tasks, from, step);
    }
    return scene.scatter ? stepOnMarks(scene, from, step) : stepOnPositions(definition, scene, from, step);
}

/** The place in the data's terms. */
export function namePlace(definition: ChartDefinition, scene: ChartScene, { panel, index, series }: ReadPlace): NamedPlace {
    if (panel === stripPanel) {
        const { event } = elementAt(elementAt(stripOf(scene), index).events, 0);
        return { panel: null, x: elementAt(definition.eventMarks, event).at, series: null, mark: null };
    }
    const { name } = elementAt(scene.panels, panel);
    if (scene.round !== null) {
        return { panel: name, x: elementAt(scene.circles, elementAt(pointedSlices(scene.circles), index).circle).position, series, mark: null };
    }
    if (scene.heatMap !== null) {
        return { panel: name, x: elementAt(scene.heatMap.columns, index % scene.heatMap.columns.length).from, series, mark: null };
    }
    if (scene.parts !== null) {
        return { panel: name, x: 0, series, mark: null, path: elementAt(scene.parts.nodes, index).path };
    }
    if (scene.flows !== null) {
        const { nodes, flows } = scene.flows;
        const nameOf = (node: number): string => labelName(definition.axis, elementAt(nodes, node).node);
        if (index < nodes.length) {
            return { panel: name, x: 0, series, mark: null, path: [nameOf(index)] };
        }
        const { from, to, point } = elementAt(flows, index - nodes.length);
        return { panel: name, x: point, series, mark: null, path: [nameOf(from), nameOf(to)] };
    }
    if (scene.stages !== null) {
        return { panel: name, x: elementAt(scene.stages.stages, index).stage, series, mark: null };
    }
    if (scene.nodes !== null) {
        const { nodes } = scene;
        const graph = graphIn(definition);
        return { panel: name, x: 0, series, mark: null, keys: endsOf(nodes, index).map(i => keyIn(graph, nodes, i)) };
    }
    if (scene.gauge !== null) {
        return { panel: name, x: elementAt(scene.gauge.readings, index).position, series, mark: null };
    }
    if (scene.polar !== null) {
        return { panel: name, x: elementAt(scene.polar.pieces, index).position, series, mark: null };
    }
    if (scene.map !== null) {
        return { panel: name, x: elementAt(scene.map.names, index).position, series, mark: null };
    }
    if (scene.tasks !== null) {
        return { panel: name, series, mark: null, ...nameOfTask(definition, scene.tasks, index) };
    }
    if (scene.scatter) {
        // An edge has no value of its own to be found again by, so it is known by the place it had.
        const m = scene.marks[index];
        const point = m === undefined ? undefined : elementAt(seriesNamed(definition, m.seriesId).points, m.point);
        return point === undefined ? { panel: name, x: index, series, mark: null } : { panel: name, x: point.x, series, mark: { y: point.y, row: point.row } };
    }
    return { panel: name, x: elementAt(scene.positions, index)[0], series, mark: null };
}

/** The place `named` has in `scene`, or the nearest to it along the axis; `undefined` where its panel or its mark is gone. */
export function placeNamed(definition: ChartDefinition, scene: ChartScene, { panel: panelName, x, series, mark, path, keys }: NamedPlace): ReadPlace | undefined {
    if (panelName === null) {
        const index = scene.eventStrip === null ? -1
            : nearest(scene.eventStrip.marks.map(m => Math.min(...m.events.map(e => Math.abs(elementAt(definition.eventMarks, e.event).at - x)))));
        return index < 0 ? undefined : { panel: stripPanel, index, series: null };
    }
    const panel = scene.panels.findIndex(p => p.name === panelName);
    if (panel < 0) {
        return undefined;
    }
    if (scene.round !== null) {
        const circle = nearest(scene.circles.map(c => Math.abs(c.position - x)));
        return circle < 0 ? undefined : sliceIn(scene, circle, series);
    }
    if (scene.heatMap !== null) {
        const { rows, columns } = scene.heatMap;
        const row = rows.findIndex(r => r.seriesId === series);
        const column = nearest(columns.map(c => (x >= c.from && x <= c.to ? 0 : Math.min(Math.abs(c.from - x), Math.abs(c.to - x)))));
        return row < 0 || column < 0 ? undefined : { panel, index: row * columns.length + column, series };
    }
    if (scene.parts !== null) {
        return path === undefined ? undefined : nodeAtIndex(scene, scene.parts.nodes.findIndex(n => n.seriesId === series && isSamePath(n.path, path)));
    }
    if (scene.flows !== null) {
        const { nodes, flows } = scene.flows;
        const [from, to] = (path === undefined ? [] : path).map(own => nodes.findIndex(n => labelName(definition.axis, n.node) === own));
        if (from === undefined || from < 0) {
            return undefined;
        }
        if (to === undefined) {
            return onFlows(scene.flows, from);
        }
        // Of several between the same two names the one at its place among its series', or else the first.
        const between = flows.flatMap((f, i) => (f.seriesId === series && f.from === from && f.to === to ? [{ i, point: f.point }] : []));
        const own = between.find(f => f.point === x) ?? between[0];
        return own === undefined ? undefined : onFlows(scene.flows, nodes.length + own.i);
    }
    if (scene.stages !== null) {
        return onStages(scene.stages, scene.stages.stages.findIndex(own => own.seriesId === series && own.stage === x));
    }
    if (scene.nodes !== null) {
        const { nodes } = scene;
        const graph = graphIn(definition);
        const [from, to] = (keys === undefined ? [] : keys).map(key => nodes.nodes.findIndex((_, i) => Object.is(keyIn(graph, nodes, i), key)));
        return from === undefined || from < 0 ? undefined : onNodes(nodes, to === undefined ? from : nodes.nodes.length + nodes.edges.findIndex(e => e.from === from && e.to === to));
    }
    if (scene.gauge !== null) {
        return onDials(scene.gauge, scene.gauge.readings.findIndex(own => own.seriesId === series && own.position === x));
    }
    if (scene.polar !== null) {
        return onPieces(scene.polar, scene.polar.pieces.findIndex(own => own.seriesId === series && own.position === x));
    }
    if (scene.map !== null) {
        return onNames(scene.map, scene.map.names.findIndex(own => own.position === x));
    }
    if (scene.tasks !== null) {
        return taskNamed(definition, scene.tasks, x, series, path, keys);
    }
    if (scene.scatter) {
        const index = mark === null ? -1 : scene.marks.findIndex(m => {
            const point = elementAt(seriesNamed(definition, m.seriesId).points, m.point);
            return m.seriesId === series && m.panel === panel && (mark.row === undefined ? Object.is(point.x, x) && Object.is(point.y, mark.y) : Object.is(point.row, mark.row));
        });
        return index < 0 ? undefined : { panel, index, series };
    }
    const index = nearest(scene.positions.map(([at]) => Math.abs(at - x)));
    if (index < 0) {
        return undefined;
    }
    const lines = linesOf(definition, scene, panel, index);
    const line = lines.find(l => l.id === series) ?? lines[0];
    return line === undefined ? undefined : { panel, index, series: line.id };
}

/** The place of what a pointer at height `y` reads at `index`: on an axis of positions, with the series whose value there is nearest. */
export function placeAt(definition: ChartDefinition, scene: ChartScene, panel: number, index: number, y: number): ReadPlace {
    if (panel === stripPanel) {
        return { panel, index, series: null };
    }
    const own = scene.round !== null ? sliceAtIndex(scene, index) : scene.heatMap !== null ? cellAtIndex(scene, index)
        : scene.parts !== null ? nodeAtIndex(scene, index)
        : scene.flows !== null ? onFlows(scene.flows, index)
        : scene.stages !== null ? onStages(scene.stages, index)
        : scene.nodes !== null ? onNodes(scene.nodes, index)
        : scene.gauge !== null ? onDials(scene.gauge, index)
        : scene.polar !== null ? onPieces(scene.polar, index)
        : scene.map !== null ? onNames(scene.map, index)
        : scene.tasks !== null ? onTasks(scene.tasks, index)
        : scene.scatter ? elementAt(marksOf(scene), index).place : undefined;
    if (own !== undefined) {
        return own;
    }
    const lines = linesOf(definition, scene, panel, index);
    const at = nearest(lines.map(l => (l.y === null ? Infinity : Math.abs(l.y - y))));
    return { panel, index, series: at < 0 ? null : elementAt(lines, at).id };
}

/** How far down (or across, where the positions run down) the value of `series` stands at a place, or `null` where it has none there. */
export function heightAt(definition: ChartDefinition, scene: ChartScene, { panel, index, series }: ReadPlace): number | null {
    const line = linesOf(definition, scene, panel, index).find(l => l.id === series);
    return line === undefined ? null : line.y;
}

const said = (name: string, value: string | null, note: string | null): string =>
    `${name}${value === null || value === '' ? '' : ` ${value}`}${note === null ? '' : `, ${note}`}`;

/**
 * A reading in one line of text, as a screen reader says it (ADR-0930): the position, then the value of `series`, or every line where that is
 * `null`, as a slice, a cell or a mark has one; then a row's value on each column, and what happened there.
 */
export function readingText({ position, lines, columns, totals, events }: ChartReading, series: string | null): string {
    const own = lines.filter(l => series === null || l.id === series).map(l => said(l.name, l.value, l.note));
    const sums = series === null ? totals.map(t => said(t.name, t.value, t.note)) : [];
    const happened = events.map(e => [e.name, e.position, e.text].filter(t => t !== null).join(', '));
    const all = [...own, ...columns.map(c => `${c.name} ${c.value === null ? 'missing' : c.value}`), ...sums, ...happened];
    return all.length === 0 ? position : `${position}: ${all.join('; ')}`;
}

// ---- Along positions ----

type Line = ReturnType<typeof linesAt>[number];

// The lines of a panel at a position as the keys go through them: top to bottom, those with no value there last, or where the positions run down
// in the definition's order, as the tooltip lists them (ADR-0753).
function linesOf(definition: ChartDefinition, scene: ChartScene, panel: number, index: number): readonly Line[] {
    const at = scene.positions[index];
    const lines = at === undefined ? [] : linesAt(definition, scene, at[0], panel);
    const height = (l: Line): number => (l.y === null ? Infinity : l.y);
    return scene.down ? lines : lines.toSorted((a, b) => (height(a) === height(b) ? 0 : height(a) - height(b)));
}

function stepOnPositions(definition: ChartDefinition, scene: ChartScene, from: ReadPlace, step: ReadStep): ReadPlace {
    const to = along(step, from.index, scene.positions.length, scene.down);
    if (to !== null) {
        // The series stays the current one where it has a line there, as every series of the panel has.
        return { ...from, index: to };
    }
    const by = step === 'up' || step === 'left' ? -1 : 1;
    const lines = linesOf(definition, scene, from.panel, from.index);
    const next = lines[lines.findIndex(l => l.id === from.series) + by];
    if (next !== undefined) {
        return { ...from, series: next.id };
    }
    for (let panel = from.panel + by; panel >= 0 && panel < scene.panels.length; panel += by) {
        const line = linesOf(definition, scene, panel, from.index).at(by < 0 ? -1 : 0);
        if (line !== undefined) {
            return { panel, index: from.index, series: line.id };
        }
    }
    return step === 'up' ? intoStrip(scene, elementAt(scene.positions, from.index)[1]) ?? from : from;
}

// The index a step along the positions goes to, held at either end, or `null` for a step across them.
function along(step: ReadStep, index: number, count: number, down: boolean): number | null {
    const tenth = Math.max(1, Math.round(count / 10));
    const held = (i: number): number => Math.max(0, Math.min(count - 1, i));
    switch (step) {
        case 'first': return 0;
        case 'last': return count - 1;
        case 'back': return held(index - tenth);
        case 'on': return held(index + tenth);
        case 'left': return down ? null : held(index - 1);
        case 'right': return down ? null : held(index + 1);
        case 'up': return down ? held(index - 1) : null;
        case 'down': return down ? held(index + 1) : null;
        default: throw new Error(`Internal: ${String(step satisfies never)} is no step.`);
    }
}

// ---- In the strip of what happened (ADR-0815) ----

function stripOf(scene: ChartScene): readonly { readonly x: number; readonly events: readonly { readonly event: number }[] }[] {
    if (scene.eventStrip === null) {
        throw new Error('Internal: a place in a strip the chart does not have.');
    }
    return scene.eventStrip.marks;
}

function intoStrip(scene: ChartScene, x: number): ReadPlace | undefined {
    const index = scene.eventStrip === null ? -1 : nearest(scene.eventStrip.marks.map(m => Math.abs(m.x - x)));
    return index < 0 ? undefined : { panel: stripPanel, index, series: null };
}

function stepInStrip(definition: ChartDefinition, scene: ChartScene, from: ReadPlace, step: ReadStep): ReadPlace {
    const marks = stripOf(scene);
    const to = along(step, from.index, marks.length, false);
    if (to !== null) {
        return { ...from, index: to };
    }
    if (step === 'up') {
        return from;
    }
    const { x } = elementAt(marks, from.index);
    if (scene.scatter) {
        const all = marksOf(scene);
        const top = Math.min(...all.map(m => m.panel));
        const own = all.filter(m => m.panel === top);
        return own[nearest(own.map(m => Math.abs(m.x - x)))]?.place ?? from;
    }
    const index = nearest(scene.positions.map(([, at]) => Math.abs(at - x)));
    const first = scene.panels.map((_, panel) => ({ panel, line: linesOf(definition, scene, panel, index)[0] })).find(p => p.line !== undefined);
    return first?.line === undefined ? from : { panel: first.panel, index, series: first.line.id };
}

// ---- On a scatter's marks (ADR-0290) and edges (ADR-0321) ----

interface Reachable { readonly place: ReadPlace; readonly panel: number; readonly x: number; readonly y: number }

// Marks in the order of one of their two places, then of the other, so that each is reached once whatever they share.
const inOrder = (across: boolean) => (a: Reachable, b: Reachable): number => {
    const [first, second] = across ? [a.y - b.y, a.x - b.x] : [a.x - b.x, a.y - b.y];
    return first !== 0 ? first : second !== 0 ? second : a.place.index - b.place.index;
};

function marksOf(scene: ChartScene): readonly Reachable[] {
    return [
        ...scene.marks.map((m, index) => ({ place: { panel: m.panel, index, series: m.seriesId }, panel: m.panel, x: m.x, y: m.y })),
        ...scene.edgeMarks.map((m, i) => ({
            place: { panel: m.panel, index: scene.marks.length + i, series: m.seriesId }, panel: m.panel, x: (m.edge.x1 + m.edge.x2) / 2, y: (m.edge.y1 + m.edge.y2) / 2,
        })),
    ];
}

function stepOnMarks(scene: ChartScene, from: ReadPlace, step: ReadStep): ReadPlace {
    const all = marksOf(scene);
    const across = step === 'up' || step === 'down';
    const inPanel = (panel: number): readonly Reachable[] => all.filter(m => m.panel === panel).toSorted(inOrder(across));
    const own = inPanel(from.panel);
    const at = own.findIndex(m => m.place.index === from.index);
    if (!across) {
        // `along` answers every step but the two across.
        const to = along(step, at, own.length, false);
        return to === null ? from : elementAt(own, to).place;
    }
    const by = step === 'up' ? -1 : 1;
    const next = own[at + by];
    if (next !== undefined) {
        return next.place;
    }
    for (let panel = from.panel + by; panel >= 0 && panel < scene.panels.length; panel += by) {
        const mark = inPanel(panel).at(by < 0 ? -1 : 0);
        if (mark !== undefined) {
            return mark.place;
        }
    }
    return step === 'up' ? intoStrip(scene, elementAt(own, at).x) ?? from : from;
}

// ---- On a heat map's cells (ADR-0906) ----

function cellAtIndex({ heatMap }: ChartScene, index: number): ReadPlace | undefined {
    return heatMap === null || index >= heatMap.cells.length ? undefined
        : { panel: 0, index, series: elementAt(heatMap.rows, Math.floor(index / heatMap.columns.length)).seriesId };
}

function stepOnCells(scene: ChartScene, from: ReadPlace, step: ReadStep): ReadPlace {
    if (scene.heatMap === null) {
        throw new Error('Internal: a cell of a chart that is no heat map.');
    }
    const width = scene.heatMap.columns.length;
    const [row, column] = [Math.floor(from.index / width), from.index % width];
    const to = along(step, column, width, false);
    const index = to === null ? Math.max(0, Math.min(scene.heatMap.rows.length - 1, row + (step === 'up' ? -1 : 1))) * width + column : row * width + to;
    return cellAtIndex(scene, index) ?? from;
}

// ---- On circles (ADR-0902) ----

function sliceAtIndex(scene: ChartScene, index: number): ReadPlace | undefined {
    const at = pointedSlices(scene.circles)[index];
    return at === undefined ? undefined : { panel: 0, index, series: at.slice === null ? null : elementAt(elementAt(scene.circles, at.circle).slices, at.slice).seriesId };
}

// The slice of `series` in a circle, or its first, or its ring where that has none.
function sliceIn(scene: ChartScene, circle: number, series: string | null): ReadPlace | undefined {
    const own = pointedSlices(scene.circles).flatMap((s, index) => {
        const place = s.circle === circle ? sliceAtIndex(scene, index) : undefined;
        return place === undefined ? [] : [place];
    });
    return own.find(p => p.series === series) ?? own[0];
}

function stepOnCircles(scene: ChartScene, from: ReadPlace, step: ReadStep): ReadPlace {
    const all = pointedSlices(scene.circles);
    const { circle } = elementAt(all, from.index);
    if (step === 'up' || step === 'down') {
        const to = circle + (step === 'up' ? -1 : 1);
        return to < 0 || to >= scene.circles.length ? from : sliceIn(scene, to, from.series) ?? from;
    }
    if (step === 'first' || step === 'last') {
        const index = step === 'first' ? all.findIndex(s => s.circle === circle) : all.findLastIndex(s => s.circle === circle);
        return sliceAtIndex(scene, index) ?? from;
    }
    const to = along(step, from.index, all.length, false);
    return to === null ? from : sliceAtIndex(scene, to) ?? from;
}

// ---- On Parts (ADR-0950) ----

function nodeAtIndex({ parts }: ChartScene, index: number): ReadPlace | undefined {
    const node = parts?.nodes[index];
    return node === undefined ? undefined : { panel: 0, index, series: node.seriesId };
}

const isSamePath = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((name, i) => name === b[i]);

// From part to part as they are drawn, and across to the first part of the next branch or of the one before; a branch read by the pointer is left for a part beside it.
function stepOnParts(scene: ChartScene, { nodes }: PlacedParts, from: ReadPlace, step: ReadStep): ReadPlace {
    const all = nodes.flatMap((node, index) => (node.point === null ? [] : [{ index, branch: [node.seriesId, ...node.path.slice(0, -1)] }]));
    const own = all.findIndex(p => p.index >= from.index);
    const at = own < 0 ? all.length - 1 : own;
    const isBranch = elementAt(nodes, from.index).point === null;
    if (step !== 'up' && step !== 'down') {
        const to = isBranch && step === 'right' ? at : along(step, at, all.length, false);
        return to === null ? from : nodeAtIndex(scene, elementAt(all, to).index) ?? from;
    }
    const isFirst = (i: number): boolean => i === 0 || !isSamePath(elementAt(all, i).branch, elementAt(all, i - 1).branch);
    const firsts = all.flatMap((p, i) => (isFirst(i) ? [{ i, index: p.index }] : []));
    const now = firsts.findLastIndex(f => f.i <= at);
    const to = firsts[now + (step === 'up' ? -1 : 1)];
    return to === undefined ? from : nodeAtIndex(scene, to.index) ?? from;
}

// ---- On Flows (ADR-0951) ----

function onFlows({ nodes, flows }: PlacedFlows, index: number): ReadPlace | undefined {
    const flow = flows[index - nodes.length];
    return index >= 0 && index < nodes.length ? { panel: 0, index, series: null } : flow === undefined ? undefined : { panel: 0, index, series: flow.seriesId };
}

// Left and right from band to band, in the order they leave their Nodes; from a Node to what comes in and to what goes out. Up and down from Node to Node; from a band to the one it
// leaves and to the one it reaches.
function stepOnFlows(placed: PlacedFlows, from: ReadPlace, step: ReadStep): ReadPlace {
    const { nodes, flows } = placed;
    const to = (index: number): ReadPlace => onFlows(placed, index) ?? from;
    const own = flows[from.index - nodes.length];
    if (own !== undefined) {
        const next = step === 'up' || step === 'down' ? null : along(step, from.index - nodes.length, flows.length, false);
        return to(next === null ? step === 'up' ? own.from : own.to : nodes.length + next);
    }
    if (step === 'left' || step === 'right') {
        const at = step === 'right' ? flows.findIndex(f => f.from === from.index) : flows.findIndex(f => f.to === from.index);
        return at < 0 ? from : to(nodes.length + at);
    }
    const next = along(step, from.index, nodes.length, true);
    return next === null ? from : to(next);
}

// ---- On Stages (ADR-0952) ----

function onStages({ stages }: PlacedStages, index: number): ReadPlace | undefined {
    const own = stages[index];
    return own === undefined ? undefined : { panel: 0, index, series: own.seriesId };
}

// From stage to stage as they stand on the page, and to the same stage of the series beside, past one that has no point there.
function stepOnStages(placed: PlacedStages, from: ReadPlace, step: ReadStep): ReadPlace {
    const { stages, down, as } = placed;
    const own = elementAt(stages, from.index);
    const to = (one: PlacedStage | undefined): ReadPlace => (one === undefined ? from : onStages(placed, stages.indexOf(one)) ?? from);
    const lane = stages.filter(one => one.seriesId === own.seriesId);
    const run = as === 'pyramid' ? lane.toReversed() : lane;
    const next = along(step, run.indexOf(own), run.length, down);
    if (next !== null) {
        return to(run[next]);
    }
    const beside = stages.filter(one => one.stage === own.stage);
    return to(beside[beside.indexOf(own) + (step === 'left' || step === 'up' ? -1 : 1)]);
}

// ---- On dials (ADR-0959) ----

function onDials({ readings }: PlacedGauge, index: number): ReadPlace | undefined {
    const own = readings[index];
    return own === undefined ? undefined : { panel: 0, index, series: own.seriesId };
}

// Along the dials, and to the one over or under in the same column; along the rings of one either way, the first the outermost.
function stepOnDials(gauge: PlacedGauge, from: ReadPlace, step: ReadStep): ReadPlace {
    const { as, dials, readings } = gauge;
    const to = (index: number): ReadPlace => onDials(gauge, index) ?? from;
    const next = along(step, from.index, readings.length, false);
    if (next !== null) {
        return to(next);
    }
    const way = step === 'up' ? -1 : 1;
    if (as === 'rings') {
        return to(from.index + way);
    }
    const { middle: { y } } = elementAt(dials, 0);
    return to(from.index + way * dials.filter(d => d.middle.y === y).length);
}

// ---- Around a middle (ADR-0960) ----

function onPieces({ pieces }: PlacedPolar, index: number): ReadPlace | undefined {
    const own = pieces[index];
    return own === undefined ? undefined : { panel: 0, index, series: own.seriesId };
}

// From name to name of one series, past the last to the first; and at one name to the next value further out or in, what is missing the innermost.
function stepAround(polar: PlacedPolar, from: ReadPlace, step: ReadStep): ReadPlace {
    const { pieces, spokes: { length: names } } = polar;
    const series = pieces.length / names;
    const [position, own] = [Math.floor(from.index / series), from.index % series];
    const tenth = Math.max(1, Math.round(names / 10));
    const by = { left: -1, right: 1, back: -tenth, on: tenth } as const;
    const to = (index: number): ReadPlace => onPieces(polar, index) ?? from;
    if (step === 'first' || step === 'last') {
        return to((step === 'first' ? 0 : names - 1) * series + own);
    }
    if (step !== 'up' && step !== 'down') {
        return to((position + by[step] + names) % names * series + own);
    }
    const reachOf = (index: number): number => { const away = elementAt(pieces, index).to; return away === null ? -1 : away; };
    const outward = Array.from({ length: series }, (_, i) => position * series + i).toSorted((a, b) => reachOf(a) - reachOf(b));
    const next = outward[outward.indexOf(from.index) + (step === 'up' ? 1 : -1)];
    return next === undefined ? from : to(next);
}

// ---- On tasks (ADR-0962) ----

function onTasks({ tasks, groups }: PlacedTasks, index: number): ReadPlace | undefined {
    const own = tasks[index];
    return own !== undefined ? { panel: 0, index, series: own.seriesId } : index >= 0 && index < tasks.length + groups.length ? { panel: 0, index, series: null } : undefined;
}

// What names a task when the chart is drawn anew: its Row Key, or its row with where it begins; and of a bracket its heading, which is of no series.
function nameOfTask({ series: all }: ChartDefinition, { tasks, groups }: PlacedTasks, index: number): Pick<NamedPlace, 'x' | 'path' | 'keys'> {
    const own = tasks[index];
    if (own === undefined) {
        return { x: 0, path: [elementAt(groups, index - tasks.length).name] };
    }
    const task = elementAt(tasksOf(defined(all.find(s => s.id === own.seriesId), `the series '${own.seriesId}'`)), own.point);
    return { x: task.from, path: [taskCalled(task)], ...(task.row === undefined ? {} : { keys: [task.row] }) };
}

function taskNamed(definition: ChartDefinition, placed: PlacedTasks, x: number, series: string | null, path: readonly string[] | undefined, keys: readonly unknown[] | undefined): ReadPlace | undefined {
    const { tasks, groups } = placed;
    if (series === null) {
        const group = groups.findIndex(g => path !== undefined && g.name === path[0]);
        return group < 0 ? undefined : onTasks(placed, tasks.length + group);
    }
    return onTasks(placed, tasks.findIndex((t, i) => {
        if (t.seriesId !== series) {
            return false;
        }
        const own = nameOfTask(definition, placed, i);
        return (keys !== undefined ? own.keys !== undefined && Object.is(own.keys[0], keys[0]) : own.keys === undefined && own.x === x && path !== undefined && own.path?.[0] === path[0]);
    }));
}

// Left and right along a line; up and down to the line above or below, to what is nearest in time there; and through them all as they are read.
function stepOnTasks(placed: PlacedTasks, from: ReadPlace, step: ReadStep): ReadPlace {
    const all = [...placed.tasks, ...placed.groups];
    const order = readInOrder(placed);
    const to = (index: number | undefined): ReadPlace => (index === undefined ? from : onTasks(placed, index) ?? from);
    if (step === 'first' || step === 'last' || step === 'back' || step === 'on') {
        return to(order[present(along(step, order.indexOf(from.index), order.length, false), 'the task a key goes to')]);
    }
    const { line, box } = elementAt(all, from.index);
    if (step === 'left' || step === 'right') {
        const next = order[order.indexOf(from.index) + (step === 'left' ? -1 : 1)];
        return next !== undefined && elementAt(all, next).line === line ? to(next) : from;
    }
    const beyond = order.filter(i => (step === 'up' ? elementAt(all, i).line < line : elementAt(all, i).line > line));
    const next = step === 'up' ? beyond.at(-1) : beyond[0];
    if (next === undefined) {
        return from;
    }
    const beside = beyond.filter(i => elementAt(all, i).line === elementAt(all, next).line);
    const away = (i: number): number => { const own = elementAt(all, i).box; return Math.max(0, own.x - box.x - box.width, box.x - own.x - own.width); };
    return to(beside.reduce((a, b) => (away(b) < away(a) ? b : a)));
}

// ---- On a map (ADR-0961) ----

function onNames({ names }: PlacedMap, index: number): ReadPlace | undefined {
    const own = names[index];
    if (own === undefined) {
        return undefined;
    }
    const [first] = own.points;
    return { panel: 0, index, series: first === undefined ? null : first.seriesId };
}

// To the nearest name that lies more in a key's direction than to either side of it, one off to the side being farther than it is; and through them all in the axis' order.
function stepOnMap(map: PlacedMap, from: ReadPlace, step: ReadStep): ReadPlace {
    const { names } = map;
    const to = (index: number): ReadPlace => onNames(map, index) ?? from;
    if (step === 'first' || step === 'last' || step === 'back' || step === 'on') {
        return to(present(along(step, from.index, names.length, false), 'the name a key goes to'));
    }
    const { x, y } = elementAt(names, from.index).middle;
    let [found, least] = [-1, Infinity];
    names.forEach(({ middle }, i) => {
        const [dx, dy] = [middle.x - x, middle.y - y];
        const [ahead, aside] = step === 'left' ? [-dx, dy] : step === 'right' ? [dx, dy] : step === 'up' ? [-dy, dx] : [dy, dx];
        const away = ahead + 2 * Math.abs(aside);
        if (ahead > 0 && Math.abs(aside) <= ahead && away < least) {
            [found, least] = [i, away];
        }
    });
    return found < 0 ? from : to(found);
}

// ---- On Nodes that Edges join (ADR-0954) ----

const graphIn = ({ series, nodes }: ChartDefinition): NodeGraph => graphOfNodes(series, defined(nodes, 'how the Nodes are drawn'));

const keyIn = (graph: NodeGraph, placed: PlacedNodes, index: number): unknown => keyOf(elementAt(graph.nodes, elementAt(placed.nodes, index).node).node);

function onNodes(placed: PlacedNodes, index: number): ReadPlace | undefined {
    const node = placed.nodes[index];
    return node !== undefined ? { panel: 0, index, series: node.seriesId } : index >= 0 && index < countOfNodes(placed) ? { panel: 0, index, series: null } : undefined;
}

// The Node at a place, or the two ends of the Edge there.
function endsOf({ nodes, edges }: PlacedNodes, index: number): readonly number[] {
    const { from, to } = index < nodes.length ? { from: index, to: null } : elementAt(edges, index - nodes.length);
    return to === null ? [from] : [from, to];
}

// Left and right from Edge to Edge, and from a Node to the first and the last that meet it; up and down from Node to Node, and from an Edge to either end.
function stepOnNetwork(placed: PlacedNodes, from: ReadPlace, step: ReadStep): ReadPlace {
    const { nodes, edges } = placed;
    const to = (index: number): ReadPlace => onNodes(placed, index) ?? from;
    const own = edges[from.index - nodes.length];
    if (own !== undefined) {
        const next = step === 'up' || step === 'down' ? null : along(step, from.index - nodes.length, edges.length, false);
        return to(next === null ? step === 'up' ? own.from : own.to : nodes.length + next);
    }
    if (step === 'left' || step === 'right') {
        const meets = ({ from: a, to: b }: { readonly from: number; readonly to: number }): boolean => a === from.index || b === from.index;
        const at = step === 'right' ? edges.findIndex(meets) : edges.findLastIndex(meets);
        return at < 0 ? from : to(nodes.length + at);
    }
    const next = along(step, from.index, nodes.length, true);
    return next === null ? from : to(next);
}

// The first Node drawn from the top of a tree, or −1.
function topOf(graph: NodeGraph, { nodes }: PlacedNodes): number {
    const top = treeOf(graph).order.find(node => nodes.some(n => n.node === node));
    return nodes.findIndex(n => n.node === top);
}

// Where the eye goes: towards the top to the one above, away from it to the first of those under, and to either side to the next at its level. In a list, down its column and
// back up to the one it hangs from. One of a hidden series is passed over.
function stepOnTree(graph: NodeGraph, placed: PlacedNodes, from: ReadPlace, step: ReadStep): ReadPlace {
    const { above, under, levels, order } = treeOf(graph);
    const drawn = new Map(placed.nodes.map((n, i) => [n.node, i] as const));
    const to = (node: number | undefined): ReadPlace => {
        const index = node === undefined ? undefined : drawn.get(node);
        return index === undefined ? from : onNodes(placed, index) ?? from;
    };
    const own = elementAt(placed.nodes, from.index).node;
    if (step === 'first' || step === 'last' || step === 'back' || step === 'on') {
        const all = order.filter(node => drawn.has(node));
        const next = along(step, all.indexOf(own), all.length, true);
        return next === null ? from : to(all[next]);
    }
    // Across the levels and along them, whichever way the tree runs.
    const middle = (node: number): { readonly level: number; readonly beside: number } => {
        const { x, y } = elementAt(placed.nodes, defined(drawn.get(node), 'a Node that is drawn')).middle;
        return placed.across ? { level: x, beside: y } : { level: y, beside: x };
    };
    const [back, on] = placed.across ? ['left', 'right'] : ['up', 'down'];
    const at = middle(own);
    const level = levels.flatMap((l, node) => (l === elementAt(levels, own) && node !== own && drawn.has(node) ? [{ node, ...middle(node) }] : []));
    if (step === back || step === on) {
        const by = step === back ? -1 : 1;
        // Those of its list stand over and under it.
        const list = level.filter(n => n.beside === at.beside && (n.level - at.level) * by > 0).toSorted((a, b) => (a.level - b.level) * by);
        const parentOf = (node: number): number | undefined => {
            const edge = elementAt(above, node);
            const parent = edge === null ? undefined : elementAt(graph.edges, edge).from;
            return parent === undefined || drawn.has(parent) ? parent : parentOf(parent);
        };
        const firstUnder = (nodes: readonly number[]): number | undefined => {
            const next = nodes.find(node => drawn.has(node));
            return next !== undefined || nodes.length === 0 ? next : firstUnder(nodes.flatMap(node => elementAt(under, node)));
        };
        return to(list[0]?.node ?? (step === back ? parentOf(own) : firstUnder(elementAt(under, own))));
    }
    const by = step === 'left' || step === 'up' ? -1 : 1;
    const beside = level.filter(n => (n.beside - at.beside) * by > 0).toSorted((a, b) => (a.beside === b.beside ? Math.abs(a.level - at.level) - Math.abs(b.level - at.level) : (a.beside - b.beside) * by));
    return to(beside[0]?.node);
}

// ---- What the above share ----

// The index of the least of `distances`, the first of those alike, or -1 where there is none.
function nearest(distances: readonly number[]): number {
    return distances.reduce((best, d, i) => (best < 0 || d < elementAt(distances, best) ? i : best), -1);
}

function seriesNamed(definition: ChartDefinition, id: string): ChartDefinition['series'][number] {
    const s = definition.series.find(own => own.id === id);
    if (s === undefined) {
        throw new Error(`Internal: the scene drew the series '${id}', which its definition does not have.`);
    }
    return s;
}
