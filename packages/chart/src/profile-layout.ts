// Rows read on several columns laid out (ADR-0949): a scale for each column with a line for each row across them, or a plot for every two.
import type { Box, ChartMetricsResolved } from './metrics';
import type { ChartAxis, ChartSeries, ProfileDrawing } from './model';
import { elementAt } from './must';
import { greatest, least } from './numbers';
import {
    bandsOf, coloursOf, heightsOf, onPixels, profilesOf, shareOn, type PlacedProfile, type PlacedProfiles, type PlacedScale, type ProfileScale, type ProfileTitle,
} from './profiles';
import { digitsOfStep, writeTick } from './tick-writing';
import { cut, fitLabels, nice, steps } from './ticks';
import { labelName, toNumber } from './values';
import { wrappedText } from './wrapped-text';

/** The most round steps a scale is given; fewer where their labels would touch. */
const mostSteps = 5;

/** The least a plot of the matrix is high and wide, in lines of text. */
const leastPlot = 2.5;

/** The least two scales stand apart, in lines of text. */
const leastApart = 2;

/** The scale of each column, over the values of every series, hidden or not. `room` says how many round steps a column's labels have room for. */
export function profileScales(axis: ChartAxis, { columns }: Required<ProfileDrawing>, series: readonly ChartSeries[], room: number): readonly ProfileScale[] {
    return Object.freeze(columns.map((column, i) => {
        const name = labelName(axis, i);
        const { names, reversed = false, formatCode } = column;
        const turned = (from: number, to: number): { readonly from: number; readonly to: number } => (reversed ? { from: to, to: from } : { from, to });
        if (names !== undefined) {
            // Half a place is kept at each end, as beside the first and the last of any axis' names.
            return Object.freeze({ name, ...turned(-0.5, names.length - 0.5), ticks: Object.freeze(names.map((n, k) => Object.freeze([k, n] as const))) });
        }
        const values = series.flatMap(s => profilesOf(s).flatMap(p => {
            const v = elementAt(p.values, i);
            return v === null ? [] : [toNumber(v)];
        }));
        if (values.length === 0) {
            return Object.freeze({ name, ...turned(0, 1), ticks: Object.freeze([]) });
        }
        const [lo, hi] = [least(values), greatest(values)];
        const n = stepsWithin(lo, hi, room);
        const digits = digitsOfStep(n.step, n.min, n.max);
        return Object.freeze({ name, ...turned(n.min, n.max), ticks: Object.freeze(steps(n.min, n.max, n.step).map(v => Object.freeze([v, writeTick(v, digits, formatCode)] as const))) });
    }));
}

// As many round steps as there is room for, or the fewest there are.
function stepsWithin(lo: number, hi: number, room: number): ReturnType<typeof nice> {
    for (let count = mostSteps; ; count--) {
        const n = nice(lo, hi, count);
        if (count === 1 || (n.max - n.min) / n.step <= room) {
            return n;
        }
    }
}

/** What a chart of Profiles is laid out from. */
export interface ProfileRoom {
    readonly axis: ChartAxis;
    readonly drawing: Required<ProfileDrawing>;
    /** Every series, which the scales are of. */
    readonly all: readonly ChartSeries[];
    /** Those drawn. */
    readonly visible: readonly ChartSeries[];
    /** The box the whole of it has, its names and its ticks included. */
    readonly box: Box;
    readonly metrics: ChartMetricsResolved;
}

/** Profiles laid out, with the plots a pointer is over: one over all the scales, or one for every two columns. */
export interface LaidProfiles {
    readonly profiles: PlacedProfiles;
    readonly plots: readonly Box[];
    /** The columns, or their names, that did not fit; what the Notes say of them. */
    readonly notes: readonly string[];
}

/** Lays Profiles out as they are asked for. */
export const layProfiles = (room: ProfileRoom): LaidProfiles => (room.drawing.as === 'matrix' ? layMatrix(room) : layLines(room));

const unplaced = ({ drawing, all }: ProfileRoom, scales: readonly ProfileScale[], plots: readonly Box[], note: string): LaidProfiles => ({
    profiles: Object.freeze({ as: drawing.as, scales, placed: Object.freeze([]), titles: Object.freeze([]), colours: coloursOf(all), lines: Object.freeze([]), pairs: Object.freeze([]) }), plots, notes: [note],
});

// A name in at most `most` lines no wider than `width`, the last cut where there is more.
function titleLines(name: string, width: number, most: number, textWidth: (text: string) => number): readonly string[] {
    const lines = wrappedText(name, width, textWidth);
    return Object.freeze(lines.length <= most ? lines : [...lines.slice(0, most - 1), cut(lines.slice(most - 1).join(' '), width, textWidth)]);
}

// The ticks of a scale from `start` to `end`, before any label is left out.
const ticksAlong = (scale: ProfileScale, start: number, end: number): readonly (readonly [value: number, at: number, label: string])[] =>
    scale.ticks.map(([value, label]) => [value, start + shareOn(scale, value) * (end - start), label] as const);

function layLines(room: ProfileRoom): LaidProfiles {
    const { axis, drawing, all, visible, box, metrics: { lineHeight: lh, textWidth, devicePixelRatio: dpr } } = room;
    const count = drawing.columns.length;
    // A name takes a column's share of the width, in two lines at most.
    const usual = box.width / count - lh / 2;
    const linesIn = (width: number): readonly (readonly string[])[] => axis.labels.map((_, i) => titleLines(labelName(axis, i), Math.max(width, 1), 2, textWidth));
    const over = greatest(linesIn(usual).map(l => l.length));
    const top = box.y + (over + 0.5) * lh;
    const height = Math.max(1, box.y + box.height - lh / 2 - top);
    const foot = top + height;
    const scales = profileScales(axis, drawing, all, height / (1.5 * lh));
    const half = (i: number): number => greatest([0, ...elementAt(linesIn(usual), i).map(textWidth)]) / 2;
    const beside = greatest([0, ...elementAt(scales, 0).ticks.map(t => textWidth(t[1]))]) + lh / 2;
    const [left, right] = [Math.max(beside, half(0)), Math.max(half(count - 1), lh / 2)];
    const apart = (box.width - left - right) / (count - 1);
    const across = Object.freeze({ x: box.x, y: top, width: box.width, height });
    if (apart < leastApart * lh) {
        return unplaced(room, scales, [across], `The ${String(count)} columns do not fit side by side; show fewer or make the chart wider.`);
    }
    const names = linesIn(Math.min(usual, apart - lh / 2));
    const xs = scales.map((_, i) => box.x + left + i * apart);
    const notes: string[] = [];
    const placed = scales.map((scale, column): PlacedScale => {
        const ticks = ticksAlong(scale, foot, top);
        // From the scale's foot up, in the order they stand.
        const rising = ticks.toSorted((a, b) => b[1] - a[1]);
        const fitted = fitLabels(rising.map((t, i) => [i, t[2]] as const), 0, i => -elementAt(rising, i)[1], () => lh, lh, 0);
        if (elementAt(drawing.columns, column).names !== undefined && fitted.labelled < rising.length) {
            notes.push(unnamed(scale.name, rising.length - fitted.labelled, rising.length));
        }
        return Object.freeze({
            column, lies: false, at: elementAt(xs, column), start: foot, end: top,
            ticks: Object.freeze(rising.map(([value, at], i) => Object.freeze([value, at, elementAt(fitted.ticks, i).label] as const))),
        });
    });
    const colours = coloursOf(all);
    const lines = visible.flatMap(s => linesOfRows({ scales, placed, colours }, s, dpr));
    return {
        profiles: Object.freeze({
            as: 'lines', scales, placed: Object.freeze(placed), colours, lines: Object.freeze(lines), pairs: Object.freeze([]),
            titles: Object.freeze(names.map((own, i) => Object.freeze({ lines: own, x: elementAt(xs, i), y: top - (own.length - 0.5) * lh - lh / 2 }))),
        }),
        plots: [Object.freeze({ x: elementAt(xs, 0) - lh / 2, y: top, width: apart * (count - 1) + lh, height })], notes,
    };
}

const unnamed = (column: string, left: number, all: number): string => `${String(left)} of ${String(all)} names do not fit beside the scale of ${column}; the tooltip says each.`;

// Lines on the same device pixels at every scale are one, in the colour of the first; those of two bands stay apart, being two answers.
function mergedLines(lines: readonly PlacedProfile[], dpr: number): readonly PlacedProfile[] {
    const kept = new Map<string, { readonly line: PlacedProfile; count: number }>();
    for (const line of lines) {
        const key = `${String(line.band)}${String(line.uncoloured)};${onPixels(line.heights, dpr)}`;
        const same = kept.get(key);
        if (same === undefined) {
            kept.set(key, { line, count: 1 });
        } else {
            same.count++;
        }
    }
    return [...kept.values()].map(({ line, count }) => Object.freeze({ ...line, count }));
}

/** The lines of a series' rows, or of `rows` alone, those on the same device pixels as one. */
export function linesOfRows(laid: Pick<PlacedProfiles, 'scales' | 'placed' | 'colours'>, s: ChartSeries, dpr: number, rows?: ReadonlySet<number>): readonly PlacedProfile[] {
    const bandOf = bandsOf(laid, s);
    return mergedLines(profilesOf(s).flatMap((row, point): PlacedProfile[] => {
        if ((rows !== undefined && !rows.has(point)) || row.values.every(v => v === null)) {
            return [];
        }
        const band = bandOf(point);
        return [{ seriesId: s.id, point, count: 1, band: band === undefined ? null : band, uncoloured: band === null, heights: heightsOf(laid, row) }];
    }), dpr);
}

function layMatrix(room: ProfileRoom): LaidProfiles {
    const { axis, drawing, all, box, metrics: { lineHeight: lh, textWidth } } = room;
    const count = drawing.columns.length;
    const gap = lh / 2;
    const foot = 1.5 * lh;
    const high = (box.height - foot - gap * (count - 1)) / count;
    const scales = profileScales(axis, drawing, all, Math.min(4, high / (1.5 * lh)));
    const left = greatest([0, ...scales.flatMap(s => s.ticks.map(t => textWidth(t[1])))]) + lh / 2;
    const right = greatest([0, ...elementAt(scales, count - 1).ticks.map(t => textWidth(t[1]))]) / 2;
    const wide = (box.width - left - right - gap * (count - 1)) / count;
    if (Math.min(high, wide) < leastPlot * lh) {
        return unplaced(room, scales, [Object.freeze({ ...box })], `The plots of ${String(count)} columns do not fit; show fewer or make the chart larger.`);
    }
    const x = (column: number): number => box.x + left + column * (wide + gap);
    const y = (column: number): number => box.y + column * (high + gap);
    const pairs = scales.flatMap((_, up) => scales.flatMap((__, across) => (up === across ? [] : [Object.freeze([across, up] as const)])));
    // The labels of one side stand clear of one another whichever scale they are of.
    const standing = scales.map((s, i) => ticksAlong(s, y(i) + high, y(i)).toSorted((a, b) => a[1] - b[1]));
    const lying = scales.map((s, i) => ticksAlong(s, x(i), x(i) + wide).toSorted((a, b) => a[1] - b[1]));
    const labelled = (sides: readonly (readonly (readonly [value: number, at: number, label: string])[])[], width: (label: string) => number, between: number): readonly (string | null)[] => {
        const ticks = sides.flat();
        return fitLabels(ticks.map((t, i) => [i, t[2]] as const), 0, i => elementAt(ticks, i)[1], width, lh, between).ticks.map(t => t.label);
    };
    const [beside, under] = [labelled(standing, () => lh, 0), labelled(lying, textWidth, lh / 3)];
    const notes: string[] = [];
    const place = (sides: typeof standing, labels: readonly (string | null)[], lies: boolean): readonly PlacedScale[] => {
        let done = 0;
        return sides.map((ticks, column) => {
            const own = labels.slice(done, done += ticks.length);
            return Object.freeze({
                column, lies, at: lies ? box.y + box.height - foot : box.x + left, start: lies ? x(column) : y(column) + high, end: lies ? x(column) + wide : y(column),
                ticks: Object.freeze(ticks.map(([value, at], i) => Object.freeze([value, at, elementAt(own, i)] as const))),
            });
        });
    };
    const placed = [...place(standing, beside, false), ...place(lying, under, true)];
    drawing.columns.forEach(({ names }, column) => {
        const [up, across] = [elementAt(placed, column), elementAt(placed, column + count)].map(s => s.ticks.filter(t => t[2] === null).length);
        if (names !== undefined && up !== undefined && across !== undefined && Math.max(up, across) > 0) {
            notes.push(unnamed(elementAt(scales, column).name, Math.max(up, across), names.length));
        }
    });
    const titles = scales.map(({ name }, i): ProfileTitle => {
        const lines = titleLines(name, wide - lh / 2, Math.max(1, Math.floor(high / lh)), textWidth);
        return Object.freeze({ lines, x: x(i) + wide / 2, y: y(i) + high / 2 - (lines.length - 1) * lh / 2 });
    });
    return {
        profiles: Object.freeze({ as: 'matrix', scales, placed: Object.freeze(placed), titles: Object.freeze(titles), colours: coloursOf(all), lines: Object.freeze([]), pairs: Object.freeze(pairs) }),
        plots: pairs.map(([across, up]) => Object.freeze({ x: x(across), y: y(up), width: wide, height: high })), notes,
    };
}

/** The radius of a matrix' dots in a plot, in CSS pixels: a scatter's, or less where the plot is small. */
export const plotDotRadius = ({ width, height }: Box, lineHeight: number): number => Math.max(1.5, Math.min(lineHeight / 5, Math.min(width, height) / 30));

/** What the Notes say of the rows that lack a column, of the scales that are reversed, and of the rows with no value to colour them by. */
export function profileNotes({ as, scales }: PlacedProfiles, { columns }: Required<ProfileDrawing>, visible: readonly ChartSeries[]): readonly string[] {
    const rows = visible.flatMap(profilesOf);
    const notes = scales.flatMap(({ name }, i) => {
        const lacking = rows.filter(p => elementAt(p.values, i) === null).length;
        const lost = as === 'lines' ? ['its line is', 'their lines are'].map(l => `${l} broken there`) : ['it has', 'they have'].map(l => `${l} no dot in its plots`);
        return [
            ...(lacking === 0 ? [] : [lacking === rows.length ? `No row has a value for ${name}.`
                : `${lacking === 1 ? '1 row has' : `${String(lacking)} rows have`} no value for ${name}: ${elementAt(lost, lacking === 1 ? 0 : 1)}.`]),
            ...(elementAt(columns, i).reversed === true ? [`The scale of ${name} runs the other way: ${elementAt(columns, i).names?.[0] ?? 'its least'} is at the top${as === 'lines' ? '' : ' and at the right'}.`] : []), // oxlint-disable-line ex-grid/no-stand-in-default -- a column of a quantity has no first name
        ];
    });
    for (const s of visible) {
        const colour = s.colourBy;
        const missing = colour === undefined ? 0 : profilesOf(s).filter((p, i) => elementAt(colour.values, i) === null && p.values.some(v => v !== null)).length;
        if (colour !== undefined && missing > 0) {
            notes.push(`${s.name}: ${missing === 1 ? '1 row has' : `${String(missing)} rows have`} no ${colour.title}, drawn ${as === 'lines' ? 'in grey' : missing === 1 ? 'as an outline' : 'as outlines'}.`);
        }
    }
    return notes;
}

/** Where a line is first on a scale: the place the keys and a tap know it by. */
export function startOfLine({ placed }: PlacedProfiles, { heights }: PlacedProfile): { readonly x: number; readonly y: number } {
    for (const [i, y] of heights.entries()) {
        if (y !== null) {
            return { x: elementAt(placed, i).at, y };
        }
    }
    throw new Error('Internal: a row with no value on any column was drawn.');
}
