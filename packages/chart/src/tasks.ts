// Tasks (ADR-0962): what such a chart refuses, the row each stands in, how long one takes, what waits for what, and what is said of them. The port of the C#
// engine's `Tasks`, held to it by the shared cases under tests/cases/chart/.
import { millisecondsOf, msPerDay } from './day-numbers';
import { listed } from './distributions';
import { grouped, roundTrip } from './invariant-text';
import type { AxisBreak, ChartAxis, ChartSeries, ChartTask, EventMark, HeatMap, ReferenceLine, RoundShape, TaskDrawing } from './model';
import { defined, elementAt } from './must';
import { greatest, least } from './numbers';
import { isDatePosition, writeObject, writePoint, writePosition } from './values';

/** What a chart has beside its series, most of which tasks refuse. */
export interface BesideTasks {
    readonly referenceLines: readonly Pick<ReferenceLine, 'name'>[];
    readonly eventMarks: readonly Pick<EventMark, 'name' | 'series'>[];
    readonly axisBreaks: readonly AxisBreak[];
    readonly round: RoundShape | undefined;
    readonly heatMap: HeatMap | undefined;
}

/** How the tasks of a chart are drawn, its defaults said. */
export type HeldTasks = TaskDrawing & Required<Pick<TaskDrawing, 'links'>>;

/** A task, among all of a chart's. */
export interface TaskAt {
    readonly series: ChartSeries;
    /** Its place among its series' tasks. */
    readonly point: number;
    readonly task: ChartTask;
}

/** Whether what waits begins no earlier than what it waits for ends: it does, it does not, or nobody can say yet, there being no end. */
export type TaskLinkState = 'holds' | 'fails' | 'open';

/** A link by the places of the two tasks among all of a chart's: `to` begins when `from` has ended. */
export interface LinkAt {
    readonly from: number;
    readonly to: number;
    readonly state: TaskLinkState;
}

/** A row of a chart of tasks: one name, under a heading or under none. */
export interface TaskRow {
    /** The heading it stands under, or `null`. */
    readonly group: string | null;
    readonly name: string;
    /** The tasks in it, of every series. */
    readonly tasks: readonly number[];
}

/** The tasks of a chart, those of the hidden series included, their rows from the top, and what waits for what. */
export interface TaskPlan {
    readonly tasks: readonly TaskAt[];
    readonly rows: readonly TaskRow[];
    readonly links: readonly LinkAt[];
}

/** The tasks of a series. */
export const tasksOf = (s: ChartSeries): readonly ChartTask[] => defined(s.tasks, `the tasks of '${s.id}'`);

/** What a link names a task by: its Row Key, or its name where it has none. */
export const taskKey = ({ row, name }: ChartTask): unknown => (row === undefined || row === null ? name : row);

/** Whether a task is a moment and no stretch of time. */
export const isMilestone = ({ milestone }: ChartTask): boolean => milestone === true;

/** The share of a task that is done, `null` where it does not say. */
export const doneOf = ({ done }: ChartTask): number | null => (done === undefined ? null : done);

/** The heading a task stands under, `null` for none. */
const groupOf = ({ group }: ChartTask): string | null => (group === undefined || group.trim() === '' ? null : group);

/** The last position a task takes: its end, where it is a milestone or has none yet its beginning. */
export const lastOf = ({ from, to }: ChartTask): number => (to === null ? from : to);

/** Every position a series holds: where its points stand, or where its tasks begin and end, whose points are at their places among them (ADR-0962). */
export const heldPositions = ({ points, tasks }: Pick<ChartSeries, 'points' | 'tasks'>): readonly number[] => (tasks === undefined ? points.map(p => p.x) : tasks.flatMap(t => [t.from, lastOf(t)]));

/** Whether an axis counts whole days, of which a task takes its first and its last. */
export const countsDays = ({ values, clock }: ChartAxis): boolean => values === 'dates' && clock === 'day';

/** Where a task begins and ends along the axis, its whole last day in it on one of days; `null` where it has no end yet. A milestone is a moment. */
export function reachOfTask(axis: ChartAxis, task: ChartTask): { readonly from: number; readonly to: number | null } {
    const half = countsDays(axis) && !isMilestone(task) ? 0.5 : 0;
    return { from: task.from - half, to: isMilestone(task) ? task.from : task.to === null ? null : task.to + half };
}

/** Whether what reaches from `from` to `to` stands in the range from `first` to `last`, whose last day is whole on an axis of days: one that ends where the range begins shares nothing with it, and a moment is where it is. */
export function isWithin(axis: ChartAxis, { from, to }: { readonly from: number; readonly to: number | null }, first: number, last: number): boolean {
    const half = countsDays(axis) ? 0.5 : 0;
    return from === to ? from >= first - half && from <= last + half : (to === null || to > first - half) && from < last + half;
}

/** Why a chart cannot draw its tasks as asked, or `undefined`. */
export function taskRefusal(drawing: TaskDrawing | undefined, axis: ChartAxis, series: readonly ChartSeries[], beside: BesideTasks): string | undefined {
    const [first] = series.filter(s => s.kind === 'task');
    if (first === undefined) {
        const misplaced = series.find(s => s.tasks !== undefined);
        return misplaced !== undefined ? `'${misplaced.name}' has tasks, but is not of the kind Task.`
            : drawing === undefined || series.length === 0 ? undefined : `The chart says what its tasks wait for, and '${elementAt(series, 0).name}' has none.`;
    }
    const other = series.find(s => s.kind !== 'task');
    if (other !== undefined) {
        return `'${first.name}' is of tasks, and '${other.name}' beside it is not: the rows of a chart are tasks' or none are.`;
    }
    return axisRefusal(first, axis) ?? besideRefusal(first, beside) ?? firstOf(series, s => seriesRefusal(s, first)) ?? firstOf(series, s => firstOf(tasksOf(s), t => oneRefusal(t, s, axis))) ?? linksRefusal(series, drawing);
}

function axisRefusal({ name }: ChartSeries, axis: ChartAxis): string | undefined {
    const why = axis.values === 'labels' ? 'run along dates or numbers, and this axis is of names'
        : axis.down ? 'run across, their rows being down the page'
        : axis.packed ? 'are as long as they take, and this axis leaves out the days without a session'
        : axis.binWidth !== undefined ? 'run from one position to another, and this axis is divided into bins'
        : axis.effectiveScale !== 'proportional' ? 'are as long as they take, which only a proportional axis draws'
        : axis.opens.length > 0 ? 'begin and end at positions that do not open'
        : axis.navigator ? 'have no Navigator: narrow the axis by a drag, the wheel or a period'
        : axis.crosshair ? 'stand at no value a Crosshair could be read at' : undefined;
    return why === undefined ? undefined : `'${name}' is of tasks, which ${why}.`;
}

function besideRefusal({ name }: ChartSeries, { referenceLines, eventMarks, axisBreaks, round, heatMap }: BesideTasks): string | undefined {
    if (round !== undefined || heatMap !== undefined) {
        return `'${name}' is of tasks, which are drawn in rows and not as a ${round === undefined ? 'heat map' : round}.`;
    }
    const [line] = referenceLines;
    if (line !== undefined) {
        return `'${line.name}' is a line that values are read against, and tasks have none: a moment is an Event Mark.`;
    }
    const about = eventMarks.find(m => m.series !== undefined);
    return about !== undefined ? `'${about.name}' is about a series, and what happened over tasks goes through every row: leave the series out.`
        : axisBreaks.length > 0 ? 'An axis break leaves out a stretch of an axis, and a task is as long as it takes.' : undefined;
}

function seriesRefusal(s: ChartSeries, first: ChartSeries): string | undefined {
    if (s.tasks === undefined) {
        return `'${s.name}' is of tasks, handed in as its tasks, each with its name and where it begins and ends, not as points.`;
    }
    if (s.panel !== first.panel) {
        return `Tasks are read in one panel, and '${s.name}' is in another than '${first.name}'.`;
    }
    if (s.axis === 'right') {
        return `'${s.name}' is of tasks, which are read on no axis up, and on no right one.`;
    }
    const taken = s.stack !== undefined ? 'stand in no Stack' : s.held !== undefined || s.interpolated || s.segments.length > 0 ? 'have nothing between them to hold or to interpolate'
        : s.interval !== undefined || s.xInterval !== undefined ? 'have no Interval' : s.sampler !== undefined ? 'are no function' : s.edges.length > 0 ? 'wait for one another by the chart\'s links and not by an edge'
        : s.target !== undefined ? 'have no target: what was planned is a series of its own' : s.forecasts.length > 0 ? 'have no Forecast Part: what is to come is a task that has not begun'
        : s.colourBy !== undefined || s.sizeBy !== undefined ? 'take their colour from their series and their length from the axis' : undefined;
    if (taken !== undefined) {
        return `'${s.name}' is of tasks, which ${taken}.`;
    }
    return s.keys?.marker === undefined ? undefined : `'${s.name}' is of tasks, which are drawn as bars: a marker key has no marker to choose.`;
}

function oneRefusal(t: ChartTask, s: ChartSeries, axis: ChartAxis): string | undefined {
    if (t.name.trim() === '') {
        return `A task of '${s.name}' has no name, and nothing else says which row it stands in.`;
    }
    const who = `'${t.name}' of '${s.name}'`;
    const no = [t.from, lastOf(t)].find(x => !Number.isFinite(x) || (axis.values === 'dates' && !isDatePosition(x)));
    if (no !== undefined) {
        return `${who} begins or ends at ${roundTrip(no)}, which is no ${axis.values === 'dates' ? 'date' : 'position'}.`;
    }
    if (isMilestone(t) && t.to !== null && t.to !== t.from) {
        return `${who} is a milestone, a moment, and ends at another: ${writePosition(axis, t.from)} and ${writePosition(axis, t.to)}.`;
    }
    if (lastOf(t) < t.from) {
        return `${who} begins at ${writePosition(axis, t.from)} and ends before it, at ${writePosition(axis, lastOf(t))}.`;
    }
    const done = doneOf(t);
    if (done === null) {
        return undefined;
    }
    return !(done >= 0 && done <= 1) ? `${who} is ${roundTrip(done)} done, and what is done is a share from 0 to 1.`
        : isMilestone(t) && done !== 0 && done !== 1 ? `${who} is a milestone, which is reached or not: its share done is 1 or 0, and not ${roundTrip(done)}.` : undefined;
}

// The series whose tasks the links of a chart join.
const linkedOf = (series: readonly ChartSeries[], among: readonly string[] | undefined): readonly ChartSeries[] => (among === undefined ? series : series.filter(s => among.includes(s.id)));

function linksRefusal(series: readonly ChartSeries[], { links = [], among }: TaskDrawing = {}): string | undefined {
    const unknown = among?.find(id => series.every(s => s.id !== id));
    if (unknown !== undefined) {
        return `The links of the tasks are said to be among '${unknown}', and no series has that id.`;
    }
    const names = new Map<unknown, readonly string[]>();
    for (const t of links.length === 0 ? [] : linkedOf(series, among).flatMap(tasksOf)) {
        const key = taskKey(t);
        const own = names.get(key);
        names.set(key, own === undefined ? [t.name] : [...own, t.name]);
    }
    const said = new Map<unknown, Set<unknown>>();
    for (const { from, to } of links) {
        for (const key of [from, to]) {
            const own = names.get(key);
            if (own === undefined) {
                return `A link runs from ${writeObject(from)} to ${writeObject(to)}, and no task${among === undefined ? '' : ' among them'} is keyed ${writeObject(key)}.`;
            }
            if (own.length > 1) {
                return `A link names the task ${writeObject(key)}, which ${String(own.length)} tasks are: give them Row Keys of their own.`;
            }
        }
        if (from === to) {
            return `${writeObject(from)} waits for itself.`;
        }
        const own = said.get(from);
        if (own?.has(to) === true) {
            return `Two links say that ${writeObject(to)} waits for ${writeObject(from)}, and one says it.`;
        }
        if (own === undefined) {
            said.set(from, new Set([to]));
        } else {
            own.add(to);
        }
    }
    return undefined;
}

function firstOf<T>(items: readonly T[], refusal: (item: T) => string | undefined): string | undefined {
    for (const item of items) {
        const problem = refusal(item);
        if (problem !== undefined) {
            return problem;
        }
    }
    return undefined;
}

/** What joins a chart's tasks, its defaults said; `undefined` for a chart that has none. */
export const heldTasks = (series: readonly ChartSeries[], { links = [], among }: TaskDrawing = {}): HeldTasks | undefined =>
    (series.every(s => s.kind !== 'task') ? undefined : Object.freeze({
        links: Object.freeze(links.map(({ from, to }) => Object.freeze({ from, to }))), ...(among === undefined ? {} : { among: Object.freeze([...among]) }),
    }));

// A chart's own, found once: it is asked for at every reading, and the drawing is the chart's alone and never changes.
const plans = new WeakMap<HeldTasks, TaskPlan>();

/** The tasks of a chart, which it has been found not to refuse, in their rows; `drawing` is the one the chart itself holds. */
export function planOf(series: readonly ChartSeries[], drawing: HeldTasks): TaskPlan {
    const known = plans.get(drawing);
    if (known !== undefined) {
        return known;
    }
    const tasks = series.flatMap(s => tasksOf(s).map((task, point): TaskAt => Object.freeze({ series: s, point, task })));
    // The rows of a heading stand together where it is first said, and one of none where its own name is.
    const under = new Map<string, Map<string, number[]>>();
    const apart = new Map<string, number[]>();
    const blocks: { readonly group: string | null; readonly rows: Map<string, number[]> }[] = [];
    tasks.forEach(({ task }, i) => {
        const group = groupOf(task);
        const rows = group === null ? undefined : under.get(group);
        const own = group === null ? apart.get(task.name) : rows?.get(task.name);
        if (own !== undefined) {
            own.push(i);
            return;
        }
        const row = [i];
        if (rows !== undefined) {
            rows.set(task.name, row);
            return;
        }
        const block = new Map([[task.name, row]]);
        blocks.push({ group, rows: block });
        if (group === null) {
            apart.set(task.name, row);
        } else {
            under.set(group, block);
        }
    });
    const linked = new Set(linkedOf(series, drawing.among));
    const places = new Map(tasks.flatMap(({ series: s, task }, i) => (linked.has(s) ? [[taskKey(task), i] as const] : [])));
    const at = (key: unknown): number => defined(places.get(key), `the task ${writeObject(key)}`);
    const plan = Object.freeze({
        tasks: Object.freeze(tasks),
        rows: Object.freeze(blocks.flatMap(({ group, rows }) => [...rows].map(([name, own]): TaskRow => Object.freeze({ group, name, tasks: Object.freeze(own) })))),
        links: Object.freeze(drawing.links.map(({ from, to }): LinkAt => {
            const [a, b] = [at(from), at(to)];
            return Object.freeze({ from: a, to: b, state: stateOf(elementAt(tasks, a).task, elementAt(tasks, b).task) });
        })),
    });
    plans.set(drawing, plan);
    return plan;
}

/** The tasks of a chart that has them. */
export const planIn = ({ series, tasks }: { readonly series: readonly ChartSeries[]; readonly tasks: HeldTasks | undefined }): TaskPlan => planOf(series, defined(tasks, 'what the tasks wait for'));

// One that begins on the day the other ends may do so after it: nothing says at what hour.
const stateOf = (from: ChartTask, to: ChartTask): TaskLinkState => (to.from < lastOf(from) ? 'fails' : from.to === null && !isMilestone(from) ? 'open' : 'holds');

/** Whether two tasks share a stretch of the axis, or are the same moment. */
export function areTogether(axis: ChartAxis, a: ChartTask, b: ChartTask): boolean {
    const [p, q] = [reachOfTask(axis, a), reachOfTask(axis, b)];
    const ends = ({ to }: typeof p): number => (to === null ? Infinity : to);
    return (p.from < ends(q) && q.from < ends(p)) || (p.from === q.from && (ends(p) === p.from || ends(q) === q.from));
}

/** The lines the tasks `own` of a row stand on, from the top: those at one time under each other, in the order of the series and then of their beginnings. */
export function linesOf(axis: ChartAxis, { tasks }: TaskPlan, own: readonly number[]): readonly (readonly number[])[] {
    const task = (i: number): ChartTask => elementAt(tasks, i).task;
    const lines: number[][] = [];
    // Sorting is stable, and a series' tasks stand together.
    const ordered = [...new Set(own.map(i => elementAt(tasks, i).series))].flatMap(s => own.filter(i => elementAt(tasks, i).series === s).toSorted((a, b) => task(a).from - task(b).from));
    for (const i of ordered) {
        const free = lines.find(line => line.every(other => !areTogether(axis, task(i), task(other))));
        if (free === undefined) {
            lines.push([i]);
        } else {
            free.push(i);
        }
    }
    return lines;
}

const units: readonly (readonly [ms: number, name: string])[] = [[msPerDay, 'd'], [3_600_000, 'h'], [60_000, 'min'], [1000, 's'], [1, 'ms']];

/** How long a task takes, on an axis of dates: `12 days`, its first and its last among them, or by the clock `2 h 30 min`. `null` on an axis of numbers, for a milestone and where it has no end yet. */
export function lengthSaid(axis: ChartAxis, task: ChartTask): string | null {
    if (axis.values !== 'dates' || isMilestone(task) || task.to === null) {
        return null;
    }
    if (countsDays(axis)) {
        return counted(task.to - task.from + 1, 'day');
    }
    let left = millisecondsOf(task.to) - millisecondsOf(task.from);
    const parts = units.flatMap(([ms, name]) => {
        const count = Math.floor(left / ms);
        left -= count * ms;
        return count === 0 ? [] : [`${grouped(count)} ${name}`];
    });
    return parts.length === 0 ? '0 min' : parts.join(' ');
}

/** From when to when a task runs: `2026-01-05 – 2026-01-16`, one day or one moment alone, and `from 2026-01-05` where it has no end yet. */
export function stretchSaid(axis: ChartAxis, task: ChartTask): string {
    const from = writePosition(axis, task.from);
    return isMilestone(task) || task.to === task.from ? from : task.to === null ? `from ${from}` : `${from} – ${writePosition(axis, task.to)}`;
}

/** How far a task is done: `60% done`, `reached` or `not reached` of a milestone, and `null` where it does not say. */
export function doneSaid(task: ChartTask): string | null {
    const done = doneOf(task);
    return done === null ? null : isMilestone(task) ? (done === 1 ? 'reached' : 'not reached') : `${percentOf(done)} done`;
}

// A share as a whole number of hundredths, one that is not all of it and not none of it never said to be.
const percentOf = (done: number): string => (done > 0 && done < 0.01 ? 'under 1%' : done < 1 && done > 0.99 ? 'over 99%' : `${String(Math.floor(done * 100 + 0.5))}%`);

/** A task as it is named among others: the heading its row stands under, and the row. */
export const taskCalled = (task: ChartTask): string => { const group = groupOf(task); return group === null ? task.name : `${group} / ${task.name}`; };

const counted = (count: number, what: string): string => `${grouped(count)} ${what}${count === 1 ? '' : 's'}`;

/** The most links that do not hold which are named one by one. */
const mostLinks = 3;

/** What does not hold, a link each: `Build begins before Design ends`; of the tasks in `among` alone where it is given, by their places in the plan. */
export function brokenLinks({ tasks, links }: TaskPlan, among?: ReadonlySet<number>): readonly string[] {
    return links.filter(l => l.state === 'fails' && (among === undefined || among.has(l.from) || among.has(l.to))).map(({ from, to }) => {
        const [first, next] = [elementAt(tasks, from).task, elementAt(tasks, to).task];
        return `${next.name} ${isMilestone(next) ? 'is' : 'begins'} before ${first.name}${isMilestone(first) ? '' : ' ends'}`;
    });
}

const some = (all: readonly string[]): string => `${all.slice(0, mostLinks).join('; ')}${all.length > mostLinks ? `; and ${grouped(all.length - mostLinks)} more` : ''}`;

/** What the Notes say of the tasks before any is placed: those without an end, those that do not say how far they are, and the links that do not hold or wait for what has no end. */
export function taskNotes(plan: TaskPlan, visible: readonly ChartSeries[]): readonly string[] {
    const { tasks, links } = plan;
    if (tasks.length === 0) {
        return ['There are no tasks.'];
    }
    const running = visible.flatMap(tasksOf).filter(t => t.to === null && !isMilestone(t)).map(t => t.name);
    const unsaid = visible.flatMap(s => (tasksOf(s).some(t => doneOf(t) !== null) ? tasksOf(s).filter(t => doneOf(t) === null) : [])).length;
    const broken = brokenLinks(plan);
    const waiting = links.filter(l => l.state === 'open').map(({ from, to }) => `${elementAt(tasks, to).task.name} waits for ${elementAt(tasks, from).task.name}`);
    return [
        ...(running.length === 0 ? [] : [`${counted(running.length, 'task')} ${running.length === 1 ? 'has no end yet and is' : 'have no end yet and are'} drawn to the edge, ending in a point: ${listed(running)}.`]),
        ...(unsaid === 0 ? [] : [`${counted(unsaid, 'task')} ${unsaid === 1 ? 'does not say how far it is done, and has' : 'do not say how far they are done, and have'} a broken outline.`]),
        ...(broken.length === 0 ? [] : [`${counted(broken.length, 'link')} ${broken.length === 1 ? 'does' : 'do'} not hold: ${some(broken)}.`]),
        ...(waiting.length === 0 ? [] : [`What has no end yet is waited for: ${some(waiting)}.`]),
    ];
}

/**
 * The tasks from `first` to `last` as the summary says them: how many in how many rows, from when to when, how many are milestones, are done or have no end yet, the longest,
 * and the links that do not hold.
 */
export function tasksSaid(axis: ChartAxis, plan: TaskPlan, visible: readonly ChartSeries[], first: number, last: number): readonly string[] {
    const all = visible.flatMap(tasksOf).length;
    const places = new Set([...plan.tasks.keys()].filter(i => {
        const { series, task } = elementAt(plan.tasks, i);
        return visible.includes(series) && isWithin(axis, reachOfTask(axis, task), first, last);
    }));
    if (places.size === 0) {
        return [plan.tasks.length === 0 ? 'There are no tasks.' : all === 0 ? 'No task is shown.' : `No task runs between ${writePoint(axis, first)} and ${writePoint(axis, last)}.`];
    }
    const shown = [...places].map(i => elementAt(plan.tasks, i).task);
    const rows = plan.rows.filter(r => r.tasks.some(i => places.has(i))).length;
    const [from, to] = [least(shown.map(t => t.from)), greatest(shown.map(lastOf))];
    const milestones = shown.filter(isMilestone).length;
    const running = shown.filter(t => t.to === null && !isMilestone(t)).length;
    const says = shown.filter(t => doneOf(t) !== null);
    const lengths = shown.filter(t => !isMilestone(t) && t.to !== null);
    const longest = lengths.length === 0 ? undefined : lengths.reduce((a, b) => (lastOf(b) - b.from > lastOf(a) - a.from ? b : a));
    const length = longest === undefined ? null : lengthSaid(axis, longest);
    const broken = brokenLinks(plan, places);
    return [
        `${shown.length === all ? '' : `${grouped(shown.length)} of `}${counted(all, 'task')} in ${counted(rows, 'row')}, ${from === to ? `at ${writePosition(axis, from)}` : `from ${writePosition(axis, from)} to ${writePosition(axis, to)}`}.`,
        ...(milestones === 0 ? [] : [`${counted(milestones, 'milestone')} among them.`]),
        ...(running === 0 ? [] : [`${grouped(running)} without an end yet.`]),
        ...(says.length === 0 ? [] : [`Done: ${grouped(says.filter(t => doneOf(t) === 1).length)} of ${grouped(says.length)} that say how far they are.`]),
        ...(longest === undefined || length === null || shown.length === 1 ? [] : [`The longest is ${taskCalled(longest)}, ${length}.`]),
        ...(broken.length === 0 ? [] : [`${counted(broken.length, 'link')} ${broken.length === 1 ? 'does' : 'do'} not hold: ${some(broken)}.`]),
    ];
}
