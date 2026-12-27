// Stages one after another as they are placed (ADR-0952), and which of them a place on the chart is of. stage-layout.ts places them.
import type { Box } from './metrics';
import type { ChartValue, StageShape } from './model';

/** The least of the lane the pointer takes for a bar's or for the shape's between two, either side of its middle, in lines of text. */
const leastReach = 1.5;

/** A text of a chart of Stages: a line of a stage's name, a value, or a share of the stage before (ADR-0952). */
export interface StageText {
    /** The text, whole. */
    readonly text: string;
    /** Where it is written across, in CSS pixels: its start, its middle or its end. */
    readonly x: number;
    /** The middle of it down. */
    readonly y: number;
    /** What stands at `x`. */
    readonly anchor: 'start' | 'middle' | 'end';
    /** What it says. */
    readonly says: 'name' | 'value' | 'share';
}

/** A place on the chart, in CSS pixels. */
export interface StageCorner {
    /** How far across it is. */
    readonly x: number;
    /** How far down it is. */
    readonly y: number;
}

/** A Stage as drawn (ADR-0952). */
export interface PlacedStage {
    /** The series it is in. */
    readonly seriesId: string;
    /** Its place among its series' points. */
    readonly point: number;
    /** The stage, as its place among the axis' names. */
    readonly stage: number;
    /** Its value, or `null` where it has none that can be drawn. */
    readonly value: ChartValue | null;
    /** Its share of the stage before, or `null` where there is none. */
    readonly ofBefore: number | null;
    /** Its share of the first stage, or `null` where there is none. */
    readonly ofFirst: number | null;
    /** Its bar, or `null` where it has no value. */
    readonly bar: Box | null;
    /** The corners of the shape from the bar of the stage before to its own, in their order round it; none where one of the two has no bar. */
    readonly join: readonly StageCorner[];
    /** The middle of the place it has, whether or not a bar stands there. */
    readonly middle: StageCorner;
    /** Its value and its share of the stage before, where there is room. */
    readonly texts: readonly StageText[];
}

/** A chart of Stages, laid out (ADR-0952). */
export interface PlacedStages {
    /** The form. */
    readonly as: StageShape;
    /** What the values are. */
    readonly title: string;
    /** Whether the stages run down the page, and across it otherwise. */
    readonly down: boolean;
    /** The stages of each series drawn, series by series in the axis' order. */
    readonly stages: readonly PlacedStage[];
    /** The names of the stages, where there is room. */
    readonly names: readonly StageText[];
}

/** The Stage at a place of the plot, as its place among those drawn, or −1: the one whose bar is there, or the shape that leads to it. */
export function stageAt({ stages, down }: PlacedStages, x: number, y: number, lineHeight: number): number {
    const [along, across] = down ? [y, x] : [x, y];
    // Where two lanes are so narrow that both would take it, the nearer has it.
    let [found, nearest] = [-1, Infinity];
    for (const [i, { bar, join, middle }] of stages.entries()) {
        const half = halfAt(bar, join, down, along);
        const away = Math.abs(across - (down ? middle.x : middle.y));
        if (half !== null && away <= Math.max(half, leastReach * lineHeight) && away < nearest) {
            [found, nearest] = [i, away];
        }
    }
    return found;
}

// How far a Stage reaches from its middle at a place along the way: half its bar, or half the shape before it there; `null` past both.
function halfAt(bar: Box | null, [a, b, c]: readonly StageCorner[], down: boolean, along: number): number | null {
    if (bar !== null) {
        const [from, thick, wide] = down ? [bar.y, bar.height, bar.width] : [bar.x, bar.width, bar.height];
        if (along >= from && along < from + thick) {
            return wide / 2;
        }
    }
    if (a === undefined || b === undefined || c === undefined) {
        return null;
    }
    const [near, far, nearHalf, farHalf] = down ? [a.y, c.y, (b.x - a.x) / 2, c.x - (a.x + b.x) / 2] : [a.x, c.x, (b.y - a.y) / 2, c.y - (a.y + b.y) / 2];
    return along >= near && along < far ? nearHalf + (farHalf - nearHalf) * (along - near) / (far - near) : null;
}
