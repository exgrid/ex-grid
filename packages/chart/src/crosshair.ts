// The pointer's place written on the axes (ADR-0818): which lines are drawn through it, and what stands in the boxes over the ticks.
import type { ChartDefinition } from './definition';
import { isLeftOut } from './axis-breaks';
import { writtenOn } from './back-to-back';
import { resolveMetrics, type Box, type ChartMetrics } from './metrics';
import type { AxisSide } from './model';
import { elementAt } from './must';
import { pixelWorth, positionAt, valueAt, type ChartScene, type PanelScene, type VerticalAxis } from './scene';
import { digitsOfStep, writeReadValue, writeTick } from './tick-writing';
import { writePosition } from './values';

/** Where a Crosshair stands, as a scene places things: `x` by a position and `y` by a value, whichever way the positions run. */
export interface CrosshairPlace {
    /** The panel it is in. */
    readonly panel: number;
    /** Where the guide stands. */
    readonly x: number;
    /** The position read there, or `null` where none is and the pointer's own place is written, beside the marks of a scatter. */
    readonly position: number | null;
    /** The height of the level line, or `null` for none. */
    readonly y: number | null;
    /** The axis on which the value at that height was read and not pointed at, or `null`. */
    readonly read: AxisSide | null;
}

/** What is written in a box over an axis' ticks. */
export interface AxisReading {
    /** The box, which its text stands in the middle of. */
    readonly box: Box;
    /** Each tick's label the box stands on a part of, whole: what is left of one beside the box would read as more of what is in it. */
    readonly covered: readonly Box[];
    readonly text: string;
}

/** What a Crosshair writes on the axes: the value at its level on each of its panel's, and the position. Names are written under their bars already. */
export function crosshairReadings(definition: ChartDefinition, scene: ChartScene, metrics: ChartMetrics, place: CrosshairPlace): readonly AxisReading[] {
    const panel = elementAt(scene.panels, place.panel);
    const readings: AxisReading[] = [];
    const { y } = place;
    if (y !== null) {
        for (const axis of [panel.left, panel.right]) {
            // Inside a break the axis has no value (ADR-0945).
            if (axis !== null && !isLeftOut(axis, valueAt(axis, y, panel.plot))) {
                readings.push(levelReading(axis, panel.plot, metrics, writeLevel(axis, y, panel, place.read === axis.side), y));
            }
        }
    }
    const written = positionWritten(definition, scene, place);
    if (written !== null) {
        readings.push(positionReading(scene, metrics, written, place.x));
    }
    return readings;
}

/** `text` in a box over an axis of values, where the axis writes a tick at the height `y`. */
export const levelReading = (axis: VerticalAxis, plot: Box, metrics: ChartMetrics, text: string, y: number): AxisReading =>
    boxed(text, y, besideLevel(axis, plot), axis.ticks, metrics, axis.lies ? 1 : 0.86);

/** `text` in a box over the axis of the positions, where it writes a tick at `x`. */
export function positionReading(scene: ChartScene, metrics: ChartMetrics, text: string, x: number): AxisReading {
    const { plot } = elementAt(scene.panels, scene.down ? 0 : scene.panels.length - 1);
    const beside: LabelAt = (at, wide, line) => [plot.x - line / 2 - wide, at - line / 2];
    return boxed(text, x, scene.down ? beside : underFoot(plot), scene.xTicks, metrics);
}

// A box where the axis would write the text as a tick's label, a quarter of a line wider at either end, and all of it on the chart. `inked` is how much of a line's
// height is covered of a label it stands on: beside the plot no more than letters take, for the lowest label's line reaches over the tops of those under the corner.
function boxed(text: string, at: number, labelAt: LabelAt, ticks: readonly Tick[], metrics: ChartMetrics, inked = 1): AxisReading {
    const { width, height, lineHeight, textWidth } = resolveMetrics(metrics);
    const label = (written: string, stands: number): Box => {
        const wide = textWidth(written);
        const [x, y] = labelAt(stands, wide, lineHeight);
        return { x, y, width: wide, height: lineHeight };
    };
    const { x, y, width: wide } = label(text, at);
    const across = wide + lineHeight / 2;
    const box = { x: Math.max(0, Math.min(width - across, x - lineHeight / 4)), y: Math.max(0, Math.min(height - lineHeight, y)), width: across, height: lineHeight };
    // A pixel past each label, for a letter wider than the metrics have it.
    const covered = ticks.flatMap(([, stands, written]) => (written === null ? [] : [grown(label(written, stands), 1)])).filter(tick => overlap(tick, box))
        .map(tick => (inked === 1 ? tick : { ...tick, y: tick.y + 1 + (lineHeight * (1 - inked)) / 2, height: lineHeight * inked }));
    return { text, box, covered };
}

type Tick = readonly [value: number, at: number, label: string | null];
/** Where an axis writes a label `wide` long at a place on it: the corner it starts from. */
type LabelAt = (at: number, wide: number, lineHeight: number) => readonly [x: number, y: number];

const underFoot = (plot: Box): LabelAt => (at, wide, line) => [at - wide / 2, plot.y + plot.height + line / 5];

// An axis of values writes its labels beside the plot, or along its foot or its head where the positions run down.
function besideLevel({ side, lies }: VerticalAxis, plot: Box): LabelAt {
    if (lies) {
        return side === 'left' ? underFoot(plot) : (at, wide, line) => [at - wide / 2, plot.y - line * 1.3];
    }
    return side === 'left' ? (at, wide, line) => [plot.x - line / 4 - wide, at - line / 2] : (at, _, line) => [plot.x + plot.width + line / 4, at - line / 2];
}

const overlap = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const grown = ({ x, y, width, height }: Box, by: number): Box => ({ x: x - by, y: y - by, width: width + 2 * by, height: height + 2 * by });

// The value at a height, with the decimals of the round step a pixel tells from the next: one that is pointed at as a multiple of it, and one that is read there as it is.
function writeLevel(axis: VerticalAxis, y: number, { plot }: PanelScene, isRead: boolean): string {
    const value = writtenOn(axis, valueAt(axis, y, plot));
    if (isRead && axis.formatCode === undefined) {
        return writeReadValue(value, axis.logarithmic ? value : axis.max - axis.min);
    }
    const step = roundStep(pixelWorth(axis, y, plot));
    return writeTick(isRead ? value : multipleOf(step, value), digitsOfStep(step, axis.min, axis.max), axis.formatCode);
}

function positionWritten({ axis }: ChartDefinition, scene: ChartScene, { x, position }: CrosshairPlace): string | null {
    if (axis.values === 'labels') {
        return null;
    }
    if (position !== null) {
        return writePosition(axis, position);
    }
    // A pixel of dates may be a week or a minute, and no date is read there.
    if (axis.values === 'dates') {
        return null;
    }
    return writePosition(axis, multipleOf(roundStep(Math.abs(positionAt(scene, x + 0.5) - positionAt(scene, x - 0.5))), positionAt(scene, x)));
}

/** The smallest step of 1, 2 or 5 times a power of ten that is no less than `least`. */
export function roundStep(least: number): number {
    const power = 10 ** Math.floor(Math.log10(least));
    const step = [1, 2, 5, 10].map(f => f * power).find(s => s >= least * (1 - 1e-9));
    if (step === undefined) {
        throw new Error(`Internal: no round step is as long as ${String(least)}.`);
    }
    return step;
}

/** The multiple of `step` nearest to `value`, to twelve digits, past which the product of two binary fractions has some of its own. Adding zero makes minus zero zero. */
export const multipleOf = (step: number, value: number): number => Number((Math.round(value / step) * step).toPrecision(12)) + 0;
