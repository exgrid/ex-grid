// Where the tasks of a chart stand (ADR-0962): a line each at one time, the lines of a row together, the rows of a heading under it, and what waits for what as
// lines between them. The port of the C# engine's `TaskLayout`, held to it by the shared cases under tests/cases/chart/.
import { grouped } from './invariant-text';
import type { Box, ChartMetricsResolved } from './metrics';
import type { ChartAxis, ChartSeries } from './model';
import { defined, elementAt } from './must';
import type { NodePlace } from './node-layout';
import { greatest, least } from './numbers';
import { labelHeight } from './point-labels';
import { doneOf, isMilestone, isWithin, linesOf, reachOfTask, taskNotes, tasksOf, type TaskLinkState, type TaskPlan } from './tasks';
import { cut, fitLabels } from './ticks';
import { writePoint } from './values';

/** How a task is filled (ADR-0962): whole, where no task of its series says how far it is; by its share; or not at all, where others of its series say and it does not. */
export type TaskFill = 'whole' | 'share' | 'unsaid';

/** What is written in a task's bar or beside it. */
export interface TaskText {
    /** It, whole: what has no room is left out and counted. */
    readonly text: string;
    /** Where it is written across, in CSS pixels: its start, its middle or its end. */
    readonly x: number;
    /** The middle of it down. */
    readonly y: number;
    /** What stands at `x`: the middle in a bar, an end beside one. */
    readonly anchor: 'start' | 'middle' | 'end';
}

/** A task as drawn (ADR-0962). */
export interface PlacedTask {
    /** The series it is in. */
    readonly seriesId: string;
    /** Its place among its series' tasks. */
    readonly point: number;
    /** Its place among all the chart's. */
    readonly task: number;
    /** The line it stands on, counted from the top, headings among them. */
    readonly line: number;
    /** Its bar, as far as it is in what is shown, or the square around a milestone. */
    readonly box: Box;
    /** Whether it is a milestone, drawn as a diamond. */
    readonly milestone: boolean;
    /** What its bar says of how far it is done. */
    readonly fill: TaskFill;
    /** How far across the part done reaches, or `null` where there is none to draw. */
    readonly doneTo: number | null;
    /** Whether it has no end yet, and so ends in a point. */
    readonly open: boolean;
    /** Whether it goes on past the left of what is shown. */
    readonly before: boolean;
    /** Whether it goes on past the right of it. */
    readonly after: boolean;
    /** What is written in it or beside it, or `null`. */
    readonly text: TaskText | null;
}

/** A row's name or a heading, beside the plot. */
export interface TaskName {
    /** It, cut where it is long, or `null` where it would touch the one above it. */
    readonly text: string | null;
    /** Where it begins across. */
    readonly x: number;
    /** The middle of it down. */
    readonly y: number;
    /** Whether it is a heading, and not a row's name. */
    readonly heading: boolean;
}

/** A heading's bracket over what is under it (ADR-0962). */
export interface PlacedTaskGroup {
    /** The heading. */
    readonly name: string;
    /** The line it stands on, counted from the top. */
    readonly line: number;
    /** Its bracket, from the first beginning to the last end of what is shown under it. */
    readonly box: Box;
    /** Whether something under it has no end yet, so that the bracket has none. */
    readonly open: boolean;
    /** Whether something under it goes on past the left of what is shown. */
    readonly before: boolean;
    /** Whether something under it goes on past the right of it. */
    readonly after: boolean;
    /** The tasks under it, by their places among all the chart's, those of a hidden series left out. */
    readonly tasks: readonly number[];
}

/** What waits for what, as a line (ADR-0962). */
export interface PlacedTaskLink {
    /** The task waited for, by its place among all the chart's. */
    readonly from: number;
    /** The one that waits. */
    readonly to: number;
    /** Whether it holds, does not, or waits for what has no end yet. */
    readonly state: TaskLinkState;
    /** The corners of its line, from the task waited for. */
    readonly line: readonly NodePlace[];
    /** The corners of the arrow it ends in. */
    readonly arrow: readonly NodePlace[];
}

/** A chart of tasks, laid out (ADR-0962). */
export interface PlacedTasks {
    /** The plot. */
    readonly box: Box;
    /** What stands beside it. */
    readonly names: readonly TaskName[];
    /** Where one row ends and the next begins, down the page. */
    readonly rules: readonly number[];
    /** Where the axis' ticks run up through the rows, across it: at the beginning of a day, where the axis counts days. */
    readonly grid: readonly number[];
    /** The tasks drawn, series by series. */
    readonly tasks: readonly PlacedTask[];
    /** The brackets of its headings. */
    readonly groups: readonly PlacedTaskGroup[];
    /** What waits for what, as lines. */
    readonly links: readonly PlacedTaskLink[];
}

/** What tasks are laid out from. */
export interface TaskRoom {
    readonly axis: ChartAxis;
    readonly plan: TaskPlan;
    readonly visible: readonly ChartSeries[];
    /** The plot, what stands beside it left of it. */
    readonly box: Box;
    /** Where what stands beside the plot begins, and how wide it may be. */
    readonly beside: { readonly x: number; readonly width: number };
    /** The first position shown, and the last. */
    readonly from: number;
    readonly to: number;
    /** Where a position stands across. */
    readonly at: (position: number) => number;
    readonly grid: readonly number[];
    readonly metrics: ChartMetricsResolved;
}

/** How far a row's name stands in from its heading, in lines of text. */
const inset = 0.75;

/** The least a line of tasks is high, in pixels of the device: two on one would be a row nobody has. */
const leastLine = 2;

/** The names beside the plot, whole, each with how far it stands in: what the column beside it is as wide as. */
export const namesBeside = ({ rows }: TaskPlan, lineHeight: number): readonly { readonly name: string; readonly indent: number }[] =>
    rows.flatMap(({ group, name }, i) => [
        ...(group === null || group === rows[i - 1]?.group ? [] : [{ name: group, indent: 0 }]),
        { name, indent: group === null ? 0 : inset * lineHeight },
    ]);

const onPixel = (y: number, dpr: number): number => Math.floor(y * dpr + 0.5) / dpr;

// A heading, or a row with the lines its tasks take: what stands down the page, and how many lines of it.
interface Slot {
    readonly heading: string | null;
    readonly lines: readonly (readonly number[])[];
    readonly first: number;
    readonly count: number;
    readonly tasks: readonly number[];
}

/** The tasks of a chart in their places, with what the Notes say of them. */
export function layTasks(room: TaskRoom): { readonly tasks: PlacedTasks; readonly notes: readonly string[] } {
    const { axis, plan, visible, box, beside, grid, from, to, metrics: m } = room;
    const slots = slotsOf(axis, plan, visible);
    const total = slots.reduce((sum, s) => sum + s.count, 0);
    const line = box.height / Math.max(1, total);
    const notes = [...taskNotes(plan, visible)];
    if (total === 0 || line * m.devicePixelRatio < leastLine) {
        const none = Object.freeze([]);
        return {
            tasks: Object.freeze({ box, names: none, rules: none, grid, tasks: none, groups: none, links: none }),
            notes: total === 0 ? notes : [...notes, `The ${grouped(plan.rows.length)} rows do not fit; hide some or make the chart taller.`],
        };
    }
    const placed = placeTasks(room, slots, line);
    if (visible.some(s => tasksOf(s).length > 0) && placed.tasks.length === 0) {
        notes.push(`No task runs between ${writePoint(axis, from)} and ${writePoint(axis, to)}.`);
    }
    if (placed.tasks.some(t => t.doneTo !== null)) {
        notes.push('The full part of a bar is the share of it that is done.');
    }
    const middleOf = ({ first, count }: Slot): number => box.y + (first + count / 2) * line;
    const indents = namesBeside(plan, m.lineHeight).map(({ indent }) => indent);
    const written = fitLabels(slots.map((_, i): readonly [number, string] => [i, cut(nameOf(plan, slots, i), beside.width - elementAt(indents, i), m.textWidth)]), 0,
        i => middleOf(elementAt(slots, i)), () => m.lineHeight, m.lineHeight, 0);
    if (written.labelled < slots.length) {
        notes.push(`${grouped(slots.length - written.labelled)} of ${grouped(slots.length)} names do not fit beside the plot; the tooltip says each.`);
    }
    if (placed.unwritten > 0) {
        notes.push(`${grouped(placed.unwritten)} of ${grouped(placed.asked)} labels have no room; the tooltip says each.`);
    }
    return {
        tasks: Object.freeze({
            box, grid,
            names: Object.freeze(slots.map((s, i): TaskName => Object.freeze({
                text: elementAt(written.ticks, i).label, x: beside.x + elementAt(indents, i), y: middleOf(s), heading: s.heading !== null,
            }))),
            rules: Object.freeze(slots.slice(1).map(s => onPixel(box.y + s.first * line, m.devicePixelRatio))),
            tasks: placed.tasks, groups: placed.groups, links: placed.links,
        }),
        notes,
    };
}

// The rows from the top, a heading over the first of its own. A row of which nothing is shown keeps a line, so that hiding a series takes none away.
function slotsOf(axis: ChartAxis, plan: TaskPlan, visible: readonly ChartSeries[]): readonly Slot[] {
    const shown = new Set(visible);
    const isShown = (i: number): boolean => shown.has(elementAt(plan.tasks, i).series);
    const slots: Slot[] = [];
    let first = 0;
    const add = (heading: string | null, lines: readonly (readonly number[])[], tasks: readonly number[]): void => {
        const count = Math.max(1, lines.length);
        slots.push({ heading, lines, first, count, tasks });
        first += count;
    };
    plan.rows.forEach(({ group, tasks }, i) => {
        if (group !== null && group !== plan.rows[i - 1]?.group) {
            add(group, [], plan.rows.flatMap(r => (r.group === group ? r.tasks : [])).filter(isShown));
        }
        const own = tasks.filter(isShown);
        add(null, linesOf(axis, plan, own), own);
    });
    return slots;
}

// What stands beside a slot: the heading, or the name of the row, which is the first after the headings before it.
function nameOf({ rows }: TaskPlan, slots: readonly Slot[], i: number): string {
    const { heading } = elementAt(slots, i);
    return heading === null ? elementAt(rows, slots.slice(0, i).filter(s => s.heading === null).length).name : heading;
}

// The tasks, the brackets and the links in what is shown, and how many labels were asked for and found no room.
function placeTasks(room: TaskRoom, slots: readonly Slot[], line: number): Pick<PlacedTasks, 'tasks' | 'groups' | 'links'> & { readonly asked: number; readonly unwritten: number } {
    const { plan, visible, box, metrics: { lineHeight: lh, devicePixelRatio: dpr } } = room;
    const high = Math.max(1 / dpr, onPixel(Math.min(line * 0.7, lh * 1.5), dpr));
    const topOf = (at: number): number => onPixel(box.y + (at + 0.5) * line - high / 2, dpr);
    const says = new Set(visible.filter(s => tasksOf(s).some(t => doneOf(t) !== null)));
    const unwritten: { readonly drawn: Omit<PlacedTask, 'text'>; readonly label: string | undefined }[] = slots.flatMap(({ lines, first }) => lines.flatMap((own, l) => own.flatMap(i => {
        const drawn = placeTask(room, i, says.has(elementAt(plan.tasks, i).series), first + l, topOf(first + l), high);
        return drawn === null ? [] : [{ drawn, label: elementAt(plan.tasks, i).task.label }];
    }))).toSorted((a, b) => a.drawn.task - b.drawn.task);
    const byLine = new Map<number, Box[]>();
    for (const { drawn } of unwritten) {
        const own = byLine.get(drawn.line);
        if (own === undefined) {
            byLine.set(drawn.line, [drawn.box]);
        } else {
            own.push(drawn.box);
        }
    }
    const places = new Map(unwritten.map(({ drawn }) => [drawn.task, drawn] as const));
    const links = plan.links.flatMap(({ from, to, state }): readonly PlacedTaskLink[] => {
        const [a, b] = [places.get(from), places.get(to)];
        return a === undefined || b === undefined ? [] : [Object.freeze({ from, to, state, ...wayBetween(a, b, state, box, line, lh) })];
    });
    const ways = new Map<number, PlacedTaskLink[]>();
    for (const link of links) {
        for (const end of [link.from, link.to]) {
            const own = ways.get(end);
            if (own === undefined) {
                ways.set(end, [link]);
            } else {
                own.push(link);
            }
        }
    }
    const tasks = unwritten.map(({ drawn, label }): PlacedTask => {
        const own = ways.get(drawn.task);
        const text = label === undefined || label.trim() === '' ? null
            : textOf(room, drawn, label, { high, line }, defined(byLine.get(drawn.line), `the tasks of line ${String(drawn.line)}`), own === undefined ? [] : own);
        return Object.freeze({ ...drawn, text });
    });
    const asked = unwritten.filter(({ label }) => label !== undefined && label.trim() !== '').length;
    return {
        tasks: Object.freeze(tasks), asked, unwritten: asked - tasks.filter(t => t.text !== null).length,
        groups: Object.freeze(slots.flatMap(({ heading, tasks: own, first }) => {
            const group = heading === null ? null : placeGroup(room, heading, own, first, topOf(first), high);
            return group === null ? [] : [group];
        })),
        links: Object.freeze(links),
    };
}

// Where a stretch of the axis stands in what is shown, or `null` where none of it does.
function stretchOf({ axis, box, from: first, to: last, at }: TaskRoom, from: number, to: number | null): { readonly x: number; readonly end: number; readonly before: boolean; readonly after: boolean } | null {
    const half = axis.values === 'dates' && axis.clock === 'day' ? 0.5 : 0;
    const ends = to === null ? Infinity : to;
    if (!isWithin(axis, { from, to }, first, last)) {
        return null;
    }
    const [low, high] = [box.x, box.x + box.width];
    const [before, after] = [from < first - half, ends > last + half];
    return { x: before ? low : Math.max(low, Math.min(high, at(from))), end: after || to === null ? high : Math.max(low, Math.min(high, at(to))), before, after: after && to !== null };
}

function placeTask(room: TaskRoom, index: number, says: boolean, line: number, y: number, height: number): Omit<PlacedTask, 'text'> | null {
    const { plan, axis, at, box, metrics: { devicePixelRatio: dpr } } = room;
    const { series, point, task } = elementAt(plan.tasks, index);
    const { from, to } = reachOfTask(axis, task);
    const stretch = stretchOf(room, from, to);
    if (stretch === null) {
        return null;
    }
    const done = doneOf(task);
    const milestone = isMilestone(task);
    const fill: TaskFill = !says ? 'whole' : done === null ? 'unsaid' : 'share';
    const own = { seriesId: series.id, point, task: index, line, milestone, fill, open: !milestone && to === null, before: stretch.before, after: stretch.after };
    if (milestone) {
        return { ...own, box: Object.freeze({ x: stretch.x - height / 2, y, width: height, height }), doneTo: done === 1 ? stretch.x + height / 2 : null };
    }
    // A task of a minute on an axis of weeks is there to be seen, a pixel wide, and stays in the plot.
    const width = Math.max(1 / dpr, stretch.end - stretch.x);
    const x = Math.min(stretch.x, box.x + box.width - width);
    const reached = done === null || done === 0 || to === null ? null : Math.min(x + width, done === 1 ? x + width : at(from + done * (to - from)));
    return { ...own, box: Object.freeze({ x, y, width, height }), doneTo: reached === null || reached <= x ? null : reached };
}

// A label in its bar where it fits whole; beside it, after it or before it, where nothing else stands on its line and none of its own links runs, which may be past
// the turn they take there; and none otherwise.
function textOf(room: TaskRoom, { box, milestone }: Pick<PlacedTask, 'box' | 'milestone'>, text: string, { high, line: pitch }: { readonly high: number; readonly line: number }, line: readonly Box[], links: readonly PlacedTaskLink[]): TaskText | null {
    const { box: plot, metrics: { lineHeight: lh, textWidth } } = room;
    const width = textWidth(text);
    const y = box.y + box.height / 2;
    if (!milestone && high >= labelHeight(lh) && width + lh / 2 <= box.width) {
        return Object.freeze({ text, x: box.x + box.width / 2, y, anchor: 'middle' });
    }
    // Beside a bar it would touch the text of the line above or below.
    if (pitch < lh) {
        return null;
    }
    const [own, apart] = [lh / 4, lh / 2];
    const isClear = (from: number, to: number): boolean => from >= plot.x && to <= plot.x + plot.width
        && line.every(other => other === box || other.x + other.width + apart <= from || other.x >= to + apart)
        && links.every(({ line: way }) => way.slice(1).every((end, i) => {
            const start = elementAt(way, i);
            return Math.max(start.x, end.x) <= from || Math.min(start.x, end.x) >= to || Math.max(start.y, end.y) <= y - lh / 2 || Math.min(start.y, end.y) >= y + lh / 2;
        }));
    for (const away of [own, own + turnAt * lh]) {
        const [after, before] = [box.x + box.width + away, box.x - away];
        if (isClear(after, after + width)) {
            return Object.freeze({ text, x: after, y, anchor: 'start' });
        }
        if (isClear(before - width, before)) {
            return Object.freeze({ text, x: before, y, anchor: 'end' });
        }
    }
    return null;
}

// A heading's bracket: over what is shown of the chart's series under it, cut to what is shown of the axis.
function placeGroup(room: TaskRoom, name: string, tasks: readonly number[], line: number, y: number, high: number): PlacedTaskGroup | null {
    const { axis, plan, metrics: { devicePixelRatio: dpr } } = room;
    if (tasks.length === 0) {
        return null;
    }
    const reach = tasks.map(i => reachOfTask(axis, elementAt(plan.tasks, i).task));
    const open = reach.some(r => r.to === null);
    const stretch = stretchOf(room, least(reach.map(r => r.from)), open ? null : greatest(reach.map(({ from, to }) => (to === null ? from : to))));
    return stretch === null ? null : Object.freeze({
        name, line, box: Object.freeze({ x: stretch.x, y, width: Math.max(1 / dpr, stretch.end - stretch.x), height: high }), open, before: stretch.before, after: stretch.after, tasks: Object.freeze([...tasks]),
    });
}

const place = (x: number, y: number): NodePlace => Object.freeze({ x, y });

// How far from a task its link turns, in lines of text.
const turnAt = 0.5;

// The line from the end of one task to the beginning of another, and the arrow it ends in. Where the second begins at once, down into its bar near its beginning; with room between
// them, along to its beginning; and where it begins before the first has ended, back between two rows.
function wayBetween(a: Pick<PlacedTask, 'box' | 'milestone'>, b: Pick<PlacedTask, 'box' | 'milestone'>, state: TaskLinkState, plot: Box, line: number, lh: number): Pick<PlacedTaskLink, 'line' | 'arrow'> {
    const [gap, size] = [lh * turnAt, lh * 0.3];
    const [x1, y1, x2, y2] = [a.box.x + a.box.width, a.box.y + a.box.height / 2, b.box.x, b.box.y + b.box.height / 2];
    const right = [place(x2, y2), place(x2 - size, y2 - size * 0.6), place(x2 - size, y2 + size * 0.6)];
    if (x2 - x1 >= 2 * gap || (y1 === y2 && x2 >= x1)) {
        const turn = x1 + gap;
        return { line: Object.freeze(y1 === y2 ? [place(x1, y1), place(x2, y2)] : [place(x1, y1), place(turn, y1), place(turn, y2), place(x2, y2)]), arrow: Object.freeze(right) };
    }
    const way = Math.sign(y2 - y1);
    const moment = x1 - a.box.width / 2;
    const [into, edge] = [x2 + (b.milestone ? b.box.width / 2 : Math.min(gap, b.box.width / 2)), y2 - way * b.box.height / 2];
    if (x2 >= x1 - 0.5 || (a.milestone && state === 'holds')) {
        // A milestone is a moment, and its diamond reaches past it: what begins that day or right after it is reached from the corner that points there.
        const x = Math.max(x2 >= x1 - 0.5 ? x1 : moment, into);
        const [foot, between] = [y1 + way * a.box.height / 2, y1 + way * line / 2];
        return {
            line: Object.freeze(x2 >= x1 - 0.5 ? [place(x1, y1), place(x, y1), place(x, edge)] : [place(moment, foot), place(moment, between), place(x, between), place(x, edge)]),
            arrow: Object.freeze([place(x, edge), place(x - size * 0.6, edge - way * size), place(x + size * 0.6, edge - way * size)]),
        };
    }
    const [out, back] = [Math.min(plot.x + plot.width, x1 + gap), Math.max(plot.x, x2 - gap)];
    const between = y1 + way * line / 2;
    return { line: Object.freeze([place(x1, y1), place(out, y1), place(out, between), place(back, between), place(back, y2), place(x2, y2)]), arrow: Object.freeze(right) };
}

/** How many pieces the pointer can be on: the tasks drawn, and after them the brackets of the headings. */
export const countOfTasks = ({ tasks, groups }: PlacedTasks): number => tasks.length + groups.length;

/** The middle of a task, or of a heading's bracket. */
export function middleOfTask({ tasks, groups }: PlacedTasks, index: number): NodePlace {
    const { x, y, width, height } = (index < tasks.length ? elementAt(tasks, index) : elementAt(groups, index - tasks.length)).box;
    return { x: x + width / 2, y: y + height / 2 };
}

/** The task a place is on or nearly on, or the heading's bracket, by its place among them; −1 where there is none. */
export function taskAt({ tasks, groups }: PlacedTasks, x: number, y: number, lineHeight: number): number {
    const reach = lineHeight / 4;
    let best = -1;
    let nearest = Infinity;
    [...tasks, ...groups].forEach(({ box }, i) => {
        const away = Math.max(0, box.x - x, x - box.x - box.width);
        // Of two as near, the one drawn over the other.
        if (y >= box.y - 1 && y <= box.y + box.height + 1 && away <= reach && away <= nearest) {
            [best, nearest] = [i, away];
        }
    });
    return best;
}

/** The tasks and the brackets as they are read, by their places among them: line by line from the top, and along each. */
export const readInOrder = ({ tasks, groups }: PlacedTasks): readonly number[] =>
    [...tasks, ...groups].map(({ line, box }, i) => ({ i, line, x: box.x })).toSorted((a, b) => (a.line === b.line ? a.x - b.x : a.line - b.line)).map(({ i }) => i);
