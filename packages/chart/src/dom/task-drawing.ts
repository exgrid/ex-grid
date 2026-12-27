// Tasks, drawn (ADR-0962): the rules between their rows and the axis' ticks through them in one path each, a series' bars in one path for each way one is filled, and
// what waits for what as lines over them. The DOM grows with the names and the labels there is room for, and not with the tasks (CH-3).
import type { Box } from '../metrics';
import { elementAt } from '../must';
import type { SeriesPiece, ChartScene, PanelScene } from '../scene';
import { taskScene } from '../scenes/tasks';
import type { ChosenPoints } from '../selected-points';
import type { PlacedTask, PlacedTaskGroup, PlacedTaskLink, PlacedTasks } from '../placed-tasks';
import { eventStemsMarkup, eventStripMarkup, legendMarkup, underMarkup } from './chart-drawing';
import { placedIn, seriesIn, type OwnDrawing } from './own-drawing';
import { element, escapeText, lookClasses, n } from './svg-markup';

const path = (cls: string, d: string): string => (d === '' ? '' : element('path', [['class', cls], ['d', d]]));

/** How round the corners of a bar are, in CSS pixels. */
const corner = 2;

// An end cut off by what is shown is straight, and one that is not there yet is a point.
function barOutline({ box: { x, y, width, height }, open, before, after }: Pick<PlacedTask, 'box' | 'open' | 'before' | 'after'>): string {
    const [end, foot] = [x + width, y + height];
    const r = Math.min(corner, width / 2, height / 2);
    const turn = (round: boolean, dx: number, dy: number): string => (round ? `a${n(r)},${n(r)} 0 0 1 ${n(dx)},${n(dy)}` : `l${n(dx)},${n(dy)}`);
    const tip = Math.min(height / 2, width);
    const right = open ? `H${n(end - tip)}L${n(end)},${n(y + height / 2)}L${n(end - tip)},${n(foot)}`
        : after ? `H${n(end)}V${n(foot)}` : `H${n(end - r)}${turn(true, r, r)}V${n(foot - r)}${turn(true, -r, r)}`;
    return before ? `M${n(x)},${n(y)}${right}H${n(x)}Z` : `M${n(x + r)},${n(y)}${right}H${n(x + r)}${turn(true, -r, -r)}V${n(y + r)}${turn(true, r, -r)}Z`;
}

const diamondOutline = ({ x, y, width, height }: Box): string => `M${n(x + width / 2)},${n(y)}L${n(x + width)},${n(y + height / 2)}L${n(x + width / 2)},${n(y + height)}L${n(x)},${n(y + height / 2)}Z`;

const outlineOf = (task: PlacedTask): string => (task.milestone ? diamondOutline(task.box) : barOutline(task));

// The part that is done, as round at the ends it shares with the whole.
function doneOutline(task: PlacedTask): string {
    const { box, doneTo, milestone } = task;
    if (doneTo === null) {
        return '';
    }
    if (milestone || doneTo >= box.x + box.width) {
        return outlineOf(task);
    }
    return barOutline({ box: { ...box, width: doneTo - box.x }, open: false, before: task.before, after: true });
}

/** The rules between the rows, and the axis' ticks run up through them. */
export const taskGridMarkup = ({ box, rules, grid }: PlacedTasks): string => element('g', [['class', 'ex-chart-task-grid']],
    path('ex-chart-task-rule', rules.map(y => `M${n(box.x)},${n(y)}H${n(box.x + box.width)}`).join('')) + path('ex-chart-task-tick', grid.map(x => `M${n(x)},${n(box.y)}V${n(box.y + box.height)}`).join('')));

/** The rows' names and their headings, beside the plot. */
export const taskNamesMarkup = ({ names }: PlacedTasks): string => element('g', [['class', 'ex-chart-task-names']], names.map(({ text, x, y, heading }) => (text === null ? ''
    : element('text', [...(heading ? [['class', 'ex-chart-task-heading'] as const] : []), ['x', n(x)], ['y', n(y)], ['dy', '0.35em']], escapeText(text)))).join(''));

// A bracket: a bar a third as high as a task's, with a foot at each end it has.
function bracketOutline({ box: { x, y, width, height }, open, before, after }: PlacedTaskGroup): string {
    const [top, thick, foot, end] = [y + height / 4, Math.max(1, height / 4), Math.min(height / 2, width / 2), x + width];
    const low = top + thick;
    const right = open || after ? `H${n(end)}V${n(low)}` : `H${n(end)}V${n(low + foot / 2)}L${n(end - foot)},${n(low)}`;
    return `M${n(x)},${n(top)}${right}${before ? `H${n(x)}Z` : `H${n(x + foot)}L${n(x)},${n(low + foot / 2)}Z`}`;
}

/** The brackets of the headings. */
export const taskGroupsMarkup = ({ groups }: PlacedTasks): string => path('ex-chart-task-group', groups.map(bracketOutline).join(''));

/** The bars and the milestones of a series, or of `tasks` alone. */
export function tasksMarkup(piece: SeriesPiece, tasks: readonly PlacedTask[]): string {
    const of = (fill: PlacedTask['fill']): string => tasks.filter(t => t.fill === fill).map(outlineOf).join('');
    return element('g', [['class', `ex-chart-series ${lookClasses(piece.look)}`], ['data-series', piece.id]],
        path('ex-chart-task-bar', of('whole')) + path('ex-chart-task-rest', of('share')) + path('ex-chart-task-rest ex-chart-task-unsaid', of('unsaid')) + path('ex-chart-task-done', tasks.map(doneOutline).join('')));
}

const lineOf = ({ line }: PlacedTaskLink): string => `M${line.map(({ x, y }) => `${n(x)},${n(y)}`).join('L')}`;

const arrowOf = ({ arrow }: PlacedTaskLink): string => `M${arrow.map(({ x, y }) => `${n(x)},${n(y)}`).join('L')}Z`;

/** What waits for what: the lines, and the arrows they end in, those that do not hold apart from those that do. */
export const taskLinksMarkup = ({ links }: PlacedTasks, over = ''): string => (links.length === 0 ? '' : element('g', [['class', `ex-chart-task-links${over}`]], (['holds', 'open', 'fails'] as const).map(state => {
    const own = links.filter(l => l.state === state);
    return path(`ex-chart-task-link ex-chart-task-link-${state}`, own.map(lineOf).join('')) + path(`ex-chart-task-arrow ex-chart-task-arrow-${state}`, own.map(arrowOf).join(''));
}).join('')));

/** What is written in the bars and beside them. */
export const taskLabelsMarkup = ({ tasks }: PlacedTasks): string => element('g', [['class', 'ex-chart-task-labels']], tasks.map(({ text }) => (text === null ? ''
    : element('text', [...(text.anchor === 'middle' ? [] : [['class', 'ex-chart-task-beside'] as const]), ['x', n(text.x)], ['y', n(text.y)], ['dy', '0.35em'], ['text-anchor', text.anchor]], escapeText(text.text)))).join(''));

/** The task under the pointer in a line, with what it waits for and what waits for it over every other link; or the bracket. */
export function taskGuideMarkup(placed: PlacedTasks, index: number): string {
    const { tasks, groups, links } = placed;
    const own = tasks[index];
    return own === undefined ? path('ex-chart-task-over', bracketOutline(elementAt(groups, index - tasks.length)))
        : path('ex-chart-task-over', outlineOf(own)) + taskLinksMarkup({ ...placed, links: links.filter(l => l.from === own.task || l.to === own.task) }, ' ex-chart-task-links-over');
}

/** The chosen tasks once more, over the others, which have gone pale. */
export const tasksChosenMarkup = ({ tasks }: PlacedTasks, series: readonly SeriesPiece[], chosen: ChosenPoints): string => {
    const drawn = series.map(piece => {
        const own = chosen.get(piece.id);
        const held = own === undefined ? [] : tasks.filter(t => t.seriesId === piece.id && own.has(t.point));
        return held.length === 0 ? '' : tasksMarkup(piece, held);
    }).join('');
    return drawn === '' ? '' : element('g', [['class', 'ex-chart-selected']], drawn);
};

// The rows' names beside a chart of tasks, the rules between them, and the axis' names under it (ADR-0962).
const taskAxesMarkup = (tasks: PlacedTasks, { plot }: PanelScene, { xTicks, xGroups, xAngle }: ChartScene, lineHeight: number): string =>
    taskGridMarkup(tasks) + taskNamesMarkup(tasks) + element('g', [['class', 'ex-chart-axes']], underMarkup(plot, xTicks, xGroups, lineHeight, xAngle));

/** Tasks in rows over an axis of dates or numbers (ADR-0962). */
export const drawing: OwnDrawing = {
    scene: taskScene,
    parts: (scene, lineHeight) => {
        const tasks = placedIn(scene, 'tasks');
        return scene.panels.flatMap(panel => [
            { key: `axes:${panel.name}`, markup: taskAxesMarkup(tasks, panel, scene, lineHeight) },
            ...(panel.eventStems.length === 0 ? [] : [{ key: `event-stems:${panel.name}`, markup: eventStemsMarkup(panel) }]),
            { key: `groups:${panel.name}`, markup: taskGroupsMarkup(tasks) },
            ...panel.series.map(piece => ({ key: `series:${piece.id}`, markup: tasksMarkup(piece, tasks.tasks.filter(task => task.seriesId === piece.id)) })),
            // Over what is chosen of the bars, as every kind's text is.
            { key: `links:${panel.name}`, markup: taskLinksMarkup(tasks) },
            { key: `labels:${panel.name}`, markup: taskLabelsMarkup(tasks) },
            { key: `legend:${panel.name}`, markup: legendMarkup(panel.legend, [], lineHeight) },
            ...(scene.eventStrip === null ? [] : [{ key: 'events', markup: eventStripMarkup(scene.eventStrip, lineHeight) }]),
        ]);
    },
    chosen: (scene, points) => tasksChosenMarkup(placedIn(scene, 'tasks'), seriesIn(scene), points),
    guide: (scene, index) => taskGuideMarkup(placedIn(scene, 'tasks'), index),
};
