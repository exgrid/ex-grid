// Tasks in their rows as they are placed (ADR-0962), and which of them a place on the chart is of. task-layout.ts places them.
import type { Box } from './metrics';
import { elementAt } from './must';
import type { NodePlace } from './placed-nodes';
import type { TaskLinkState } from './tasks';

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
