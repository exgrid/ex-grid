// Where the Stages of a chart stand (ADR-0952): a lane for each series, a bar in the middle of it at each stage as wide as its value, and a shape from each to the
// next. The port of the C# engine's `StageLayout`, held to it by the shared cases under tests/cases/chart/.
import type { Box, ChartMetricsResolved } from './metrics';
import type { ChartAxis, ChartSeries, ChartValue, StageDrawing, StageShape } from './model';
import { elementAt } from './must';
import { greatest } from './numbers';
import { writeShare } from './shares';
import { reachedIn, stageNotes } from './stages';
import { labelName, toNumber, writeValue } from './values';
import { wholeWords } from './wrapped-text';

/** The most of the chart's width the names beside the stages take. */
const nameShare = 0.3;

/** The most lines a name under a stage takes. */
const mostLines = 3;

/** How much of the way from a stage to the next lies between their bars, where the shares ask for no more and where none is written. */
const usualJoin = 1 / 3;
const bareJoin = 1 / 4;

/** What a line of text takes with the room around it, in lines. */
const lined = 1.15;

/** The least a bar is wide, in CSS pixels, so that zero and what is next to nothing are seen to be there. */
const leastBar = 1;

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

/** What Stages are laid out from. */
export interface StageRoom {
    readonly axis: ChartAxis;
    readonly drawing: Required<StageDrawing>;
    /** The series drawn. */
    readonly visible: readonly ChartSeries[];
    readonly box: Box;
    readonly metrics: ChartMetricsResolved;
    /** The series whose shares between the stages are written, where those are not these: the ones these are on their way to (ADR-0963). */
    readonly partedAs?: readonly ChartSeries[] | undefined;
}

/** Stages laid out, with what the Notes say of them. */
export interface LaidStages {
    readonly stages: PlacedStages;
    readonly notes: readonly string[];
}

/** Lays Stages out as they are asked for. */
export function layStages(room: StageRoom): LaidStages {
    const { axis, drawing: { as, title }, visible, metrics: { lineHeight: lh, textWidth }, partedAs = visible } = room;
    const { down } = axis;
    const count = axis.labels.length;
    const runs = visible.map(s => ({ s, run: reachedIn(axis, s) }));
    const { names, plot, unnamed } = named(room);
    // Along the way the stages run, and across it, where the lanes and the widths are.
    const [start, length, side, breadth] = down ? [plot.y, plot.height, plot.x, plot.width] : [plot.x, plot.width, plot.y, plot.height];
    const pitch = length / Math.max(1, count);
    const shares = partedAs.flatMap(s => reachedIn(axis, s).flatMap(({ ofBefore }) => (ofBefore === null ? [] : [writeShare(ofBefore)])));
    const wanted = shares.length === 0 ? 0 : down ? lined * lh : greatest(shares.map(textWidth)) + lh / 2;
    const isShared = wanted > 0 && pitch - Math.max(wanted, pitch * usualJoin) >= lh * lined;
    const join = isShared ? Math.max(wanted, pitch * usualJoin) : pitch * bareJoin;
    const thick = pitch - join;
    const between = visible.length > 1 ? lh : 0;
    const lane = Math.max(1, (breadth - between * (visible.length - 1)) / Math.max(1, visible.length));
    const most = greatest([0, ...runs.flatMap(({ run }) => run.flatMap(({ value }) => (value === null ? [] : [toNumber(value)])))]);
    const at = (along: number, across: number): StageCorner => Object.freeze(down ? { x: across, y: along } : { x: along, y: across });
    // Where a stage's bar begins along the way: a pyramid's first stands at the far end.
    const placeOf = (stage: number): number => start + (as === 'pyramid' ? count - 1 - stage : stage) * pitch + join / 2;
    let unwritten = 0;
    const stages = runs.flatMap(({ s, run }, i) => {
        const middle = side + i * (lane + between) + lane / 2;
        const widthOf = (value: ChartValue): number => Math.max(leastBar, most === 0 ? 0 : toNumber(value) / most * lane);
        return run.flatMap(({ stage, point, value, ofBefore, ofFirst }): readonly PlacedStage[] => {
            if (point === null) {
                return [];
            }
            const from = placeOf(stage);
            const wide = value === null ? null : widthOf(value);
            const bar = wide === null ? null : boxed(at(from, middle - wide / 2), at(from + thick, middle + wide / 2));
            const before = stage === 0 ? null : elementAt(run, stage - 1).value;
            const corners = wide === null || before === null ? [] : joined(placeOf(stage - 1), from, widthOf(before), wide);
            const texts: StageText[] = [];
            if (value !== null && wide !== null) {
                const text = writtenAt(writeValue(s, value), from, middle, wide);
                if (text === null) {
                    unwritten += 1;
                } else {
                    texts.push(text);
                }
            }
            if (isShared && ofBefore !== null) {
                const share = writeShare(ofBefore);
                if (textWidth(share) <= (down ? lane : join) && lh <= (down ? join : lane)) {
                    const along = as === 'pyramid' ? from + thick + join / 2 : from - join / 2;
                    texts.push(Object.freeze({ text: share, ...at(along, middle), anchor: 'middle', says: 'share' }));
                }
            }
            return [Object.freeze({
                seriesId: s.id, point, stage, value, ofBefore, ofFirst, bar, join: Object.freeze(corners), middle: at(from + thick / 2, middle), texts: Object.freeze(texts),
            })];
        });

        // The shape between two bars, from the end of the one nearer to the start of the way to the beginning of the other.
        function joined(before: number, own: number, wideBefore: number, wide: number): readonly StageCorner[] {
            const [near, far, nearWide, farWide] = before < own ? [before + thick, own, wideBefore, wide] : [own + thick, before, wide, wideBefore];
            return [at(near, middle - nearWide / 2), at(near, middle + nearWide / 2), at(far, middle + farWide / 2), at(far, middle - farWide / 2)];
        }
    });
    const written = stages.reduce((sum, { texts }) => sum + texts.filter(t => t.says === 'share').length, 0);
    const left = shares.length - written;
    return {
        stages: Object.freeze({ as, title, down, stages: Object.freeze(stages), names }),
        notes: [
            ...(written === 0 ? [] : ['A percentage between two stages is the share of the earlier that got as far as the later.']),
            ...stageNotes(axis, visible),
            ...(unnamed === 0 ? [] : [`${counted(unnamed, 'stage')} ${unnamed === 1 ? 'has' : 'have'} no room for ${unnamed === 1 ? 'its name' : 'their names'}: point at one to read it.`]),
            ...(unwritten === 0 ? [] : [`${counted(unwritten, 'value')} ${unwritten === 1 ? 'has' : 'have'} no room beside ${unwritten === 1 ? 'its bar' : 'their bars'}: point at one to read it.`]),
            ...(left === 0 ? [] : [`${counted(left, 'share')} of the stage before ${left === 1 ? 'has' : 'have'} no room: point at a stage to read it.`]),
        ],
    };

    // A value in the middle of its bar, or beside it, or above it where the stages run across; `null` where there is no room for it.
    function writtenAt(text: string, from: number, middle: number, wide: number): StageText | null {
        const width = textWidth(text);
        const along = from + thick / 2;
        const [isIn, isBeside] = down
            ? [lh <= thick && width + lh / 2 <= wide, lh <= thick && width + lh / 2 <= (lane - wide) / 2]
            : [width + 2 <= thick && lined * lh <= wide, width + 2 <= thick && lined * lh <= (lane - wide) / 2];
        return isIn ? Object.freeze({ text, ...at(along, middle), anchor: 'middle', says: 'value' })
            : !isBeside ? null
            : down ? Object.freeze({ text, ...at(along, middle + wide / 2 + lh / 4), anchor: 'start', says: 'value' })
            : Object.freeze({ text, ...at(along, middle - wide / 2 - lined * lh / 2), anchor: 'middle', says: 'value' });
    }
}

const counted = (count: number, what: string): string => `${String(count)} ${what}${count === 1 ? '' : 's'}`;

const boxed = (a: StageCorner, b: StageCorner): Box => Object.freeze({ x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y });

// The names of the stages, beside them or under them, with what is left of the chart for the stages, and how many have no room.
function named({ axis, drawing: { as }, box, metrics: { lineHeight: lh, textWidth } }: StageRoom): { readonly names: readonly StageText[]; readonly plot: Box; readonly unnamed: number } {
    const { down } = axis;
    const count = axis.labels.length;
    const pitch = (down ? box.height : box.width) / Math.max(1, count);
    const width = down ? box.width * nameShare : pitch - lh / 2;
    const most = down ? Math.floor(pitch / lh) : mostLines;
    const lines = axis.labels.map((_, stage) => {
        const own = wholeWords(labelName(axis, stage), width, textWidth);
        return own === null || own.length > most ? null : own;
    });
    const written = lines.filter(own => own !== null);
    const taken = written.length === 0 ? 0 : down ? greatest(written.flat().map(textWidth)) + lh / 2 : greatest(written.map(own => own.length)) * lh + lh / 4;
    const plot = Object.freeze(down ? { x: box.x + taken, y: box.y, width: Math.max(1, box.width - taken), height: box.height } : { x: box.x, y: box.y, width: box.width, height: Math.max(1, box.height - taken) });
    const names = lines.flatMap((own, stage) => {
        const middle = ((as === 'pyramid' ? count - 1 - stage : stage) + 0.5) * pitch;
        return own === null ? [] : own.map((text, i): StageText => Object.freeze(down
            ? { text, x: plot.x - lh / 2, y: box.y + middle + (i - (own.length - 1) / 2) * lh, anchor: 'end', says: 'name' }
            : { text, x: box.x + middle, y: plot.y + plot.height + lh / 4 + (i + 0.5) * lh, anchor: 'middle', says: 'name' }));
    });
    return { names: Object.freeze(names), plot, unnamed: count - written.length };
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
