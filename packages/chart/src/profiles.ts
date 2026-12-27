// Rows read on several columns (ADR-0949): what such a chart refuses, the scale each column has, and where the scales, the lines and the plots of every two
// columns stand. The port of the C# engine's `Profiles`, held to it by the shared cases under tests/cases/chart/.
import { firstBy } from './numbers';
import type { Box } from './metrics';
import type {
    AxisBreak, ChartAxis, ChartProfile, ChartSeries, ChartValue, EventMark, HeatMap, PointColour, ProfileColumn, ProfileDrawing, ProfileShape, ReferenceLine, RoundShape,
} from './model';
import { defined, elementAt } from './must';
import { colourBand, colourRun } from './point-scales';
import { invariantText, labelName, readCode, toNumber, writeCodeValue } from './values';

/** What a chart has beside its series, any of which Profiles refuse. */
export interface BesideProfiles {
    readonly referenceLines: readonly Pick<ReferenceLine, 'name'>[];
    readonly eventMarks: readonly Pick<EventMark, 'name'>[];
    readonly axisBreaks: readonly AxisBreak[];
    readonly round: RoundShape | undefined;
    readonly heatMap: HeatMap | undefined;
}

/** Why a chart cannot draw its Profiles as asked, or `undefined`. */
export function profileRefusal(drawing: ProfileDrawing | undefined, axis: ChartAxis, series: readonly ChartSeries[], beside: BesideProfiles): string | undefined {
    const [first] = series.filter(s => s.kind === 'profile');
    if (first === undefined) {
        const misplaced = series.find(s => s.profiles !== undefined);
        return misplaced !== undefined ? `'${misplaced.name}' has rows with a value for each column, but is not a Profile.`
            : drawing === undefined || series.length === 0 ? undefined : `The chart says how its Profiles are drawn, and '${elementAt(series, 0).name}' is none.`;
    }
    const other = series.find(s => s.kind !== 'profile');
    if (other !== undefined) {
        return `'${first.name}' is a Profile, which stands on a scale for each column, and '${other.name}' beside it has no such value.`;
    }
    return axisRefusal(first, axis) ?? besideRefusal(first, beside) ?? columnsRefusal(drawing, axis) ?? firstOf(series, s => rowsRefusal(s, first, axis, drawing));
}

function axisRefusal({ name }: ChartSeries, axis: ChartAxis): string | undefined {
    if (axis.values !== 'labels') {
        return `'${name}' is a Profile, whose columns are the names of a labels axis, and this chart's positions are ${axis.values}.`;
    }
    if (axis.down) {
        return `'${name}' is a Profile, whose scales stand side by side: the axis of its columns runs across.`;
    }
    if (axis.labels.length < 2) {
        return `'${name}' is a Profile on ${axis.labels.length === 0 ? 'no column' : 'one column'}: it takes two or more, whose values are read together.`;
    }
    const names = axis.labels.map((_, i) => labelName(axis, i));
    const blank = names.findIndex(n => n.trim() === '');
    if (blank >= 0) {
        return `Column ${String(blank + 1)} of '${name}' has no name, and nothing else says what its scale is of.`;
    }
    const twice = names.find((n, i) => names.indexOf(n) !== i);
    if (twice !== undefined) {
        return `Two columns of '${name}' are named '${twice}', and nothing else tells their scales apart.`;
    }
    return axis.groups.length > 0 || axis.grouped ? 'The columns of a Profile stand in no groups: each has a scale of its own.'
        : axis.opens.length > 0 ? 'The columns of a Profile do not open: a click is on a row, which stands on every one.'
        : axis.navigator ? 'A Navigator narrows an axis, and the columns of a Profile are read all together.'
        : axis.crosshair ? 'A Crosshair is read against one axis up and one across, and a Profile has a scale for each column.' : undefined;
}

function besideRefusal({ name }: ChartSeries, { referenceLines, eventMarks, axisBreaks, round, heatMap }: BesideProfiles): string | undefined {
    if (round !== undefined || heatMap !== undefined) {
        return `'${name}' is a Profile, which is drawn as lines or as a matrix and not ${round === undefined ? 'by colour' : `as a ${round}`}.`;
    }
    const [line] = referenceLines;
    if (line !== undefined) {
        return `'${line.name}' stands at one value of one axis, and a Profile has a scale for each column.`;
    }
    const [mark] = eventMarks;
    return mark !== undefined ? `'${mark.name}' happened somewhere along an axis, and the columns of a Profile are none.`
        : axisBreaks.length > 0 ? 'An axis break leaves out a stretch of one axis, and a Profile has a scale for each column.' : undefined;
}

function columnsRefusal(drawing: ProfileDrawing | undefined, axis: ChartAxis): string | undefined {
    if (drawing?.columns === undefined || drawing.columns.length === 0) {
        return undefined;
    }
    if (drawing.columns.length !== axis.labels.length) {
        return `The chart has ${counted(axis.labels.length, 'column')} and says how ${String(drawing.columns.length)} are drawn: say it for each, in the order of their names.`;
    }
    return firstOf(drawing.columns, ({ formatCode, names }, i) => {
        const column = labelName(axis, i);
        if (names !== undefined) {
            const twice = names.find((n, k) => names.indexOf(n) !== k);
            return formatCode !== undefined ? `'${column}' holds names, which are written as they are: the format code "${formatCode}" has nothing to write.`
                : names.length === 0 ? `'${column}' is a column of names, and is given none.`
                : twice === undefined ? undefined : `'${column}' names '${twice}' twice, and a value is one place among its names.`;
        }
        return formatCode === undefined ? undefined : columnCodeRefusal(column, formatCode);
    });
}

/** Why a column's values cannot be written with a format code, or `undefined`. */
export function columnCodeRefusal(column: string, formatCode: string): string | undefined {
    const reading = readCode(formatCode);
    return typeof reading === 'string' ? `The format code "${formatCode}" of '${column}' ${reading}.`
        : reading.isDate ? `The format code "${formatCode}" of '${column}' writes dates, and its values are numbers.` : undefined;
}

function rowsRefusal(s: ChartSeries, first: ChartSeries, axis: ChartAxis, drawing: ProfileDrawing | undefined): string | undefined {
    const profiles = s.profiles;
    if (profiles === undefined) {
        return `'${s.name}' is a Profile, handed in as its rows, each with a value for every column, not as points.`;
    }
    if (s.panel !== first.panel) {
        return `Profiles are read in one panel, and '${s.name}' is in another than '${first.name}'.`;
    }
    if (s.axis === 'right') {
        return `'${s.name}' is a Profile, which has a scale for each column and reads on no right axis.`;
    }
    if (s.format !== undefined || s.formatCode !== undefined) {
        return `'${s.name}' is a Profile, whose columns are each written their own way: say the format code on the column.`;
    }
    const taken = s.stack !== undefined ? 'stands in no Stack' : s.held !== undefined || s.interpolated || s.segments.length > 0 ? 'has nothing between its columns to hold or to interpolate'
        : s.interval !== undefined || s.xInterval !== undefined ? 'has no Interval' : s.sampler !== undefined ? 'is rows and no function' : undefined;
    if (taken !== undefined) {
        return `'${s.name}' is a Profile, which ${taken}.`;
    }
    const { length } = axis.labels;
    return firstOf(profiles, ({ values }, i) => {
        const row = (): string => rowSaid(s, i);
        if (values.length !== length) {
            return `'${s.name}' has ${counted(values.length, 'value')} in ${row()} and ${counted(length, 'column')}: a row has one for each, and null where it has none.`;
        }
        return firstOf(values, (v, column) => {
            const names = drawing?.columns?.[column]?.names;
            if (v === null || names === undefined) {
                return undefined;
            }
            const at = toNumber(v);
            return Number.isInteger(at) && at >= 0 && at < names.length ? undefined
                : `'${s.name}' has ${invariantText(v)} for '${labelName(axis, column)}' in ${row()}, which holds one of ${counted(names.length, 'name')}: a value is a place among them, from 0.`;
        });
    });
}

const rowSaid = (s: ChartSeries, i: number): string => {
    const { name } = elementAt(s.points, i);
    return name === undefined ? `row ${String(i + 1)}` : name;
};

const counted = (count: number, what: string): string => `${String(count)} ${what}${count === 1 ? '' : 's'}`;

function firstOf<T>(items: readonly T[], refusal: (item: T, index: number) => string | undefined): string | undefined {
    for (const [i, item] of items.entries()) {
        const problem = refusal(item, i);
        if (problem !== undefined) {
            return problem;
        }
    }
    return undefined;
}

/** How a chart's Profiles are drawn, every column said; `undefined` for a chart that has none. */
export function profileDrawing(axis: ChartAxis, series: readonly ChartSeries[], { as = 'lines', columns = [] }: ProfileDrawing = {}): Required<ProfileDrawing> | undefined {
    if (series.every(s => s.kind !== 'profile')) {
        return undefined;
    }
    return Object.freeze({ as, columns: Object.freeze(axis.labels.map((_, i) => ownColumn(columns[i]))) });
}

const ownColumn = (column: ProfileColumn = {}): ProfileColumn => Object.freeze({ ...column, ...(column.names === undefined ? {} : { names: Object.freeze([...column.names]) }) });

/** A value of a column as the tooltip and the summary write it. */
export function writeColumn({ names, formatCode }: ProfileColumn, value: ChartValue): string {
    return names !== undefined ? elementAt(names, toNumber(value)) : formatCode === undefined ? invariantText(value) : writeCodeValue(formatCode, value);
}

/** The scale a column has in a chart of Profiles (ADR-0949). */
export interface ProfileScale {
    /** The column's name, whole. */
    readonly name: string;
    /** The value at the scale's start: the left, or the foot. */
    readonly from: number;
    /** The value at its end, less than `from` where the scale is reversed. */
    readonly to: number;
    /** Its ticks, each a value and its label. */
    readonly ticks: readonly (readonly [value: number, label: string])[];
}

/** A scale as drawn: where it stands, and where its ticks do (ADR-0949). */
export interface PlacedScale {
    /** The column, by its place among the axis' names. */
    readonly column: number;
    /** Whether it lies along the foot of the matrix; it stands up otherwise. */
    readonly lies: boolean;
    /** Where it stands across, or down where it lies, in CSS pixels. */
    readonly at: number;
    /** Where its first value is along it. */
    readonly start: number;
    /** Where its last value is. */
    readonly end: number;
    /** Its ticks: each a value, where it is along the scale, and its label, or `null` where that would touch another. */
    readonly ticks: readonly (readonly [value: number, at: number, label: string | null])[];
}

/** A column's name as written: over its scale, or in the matrix' diagonal (ADR-0949). */
export interface ProfileTitle {
    /** Its lines. */
    readonly lines: readonly string[];
    /** The middle of each of them across, in CSS pixels. */
    readonly x: number;
    /** The middle of the first of them down. */
    readonly y: number;
}

/** A row drawn as a line across the scales, or several that lie on the same pixels (ADR-0949). */
export interface PlacedProfile {
    /** The series. */
    readonly seriesId: string;
    /** The row's place among the series' own. */
    readonly point: number;
    /** How many rows the line stands for. */
    readonly count: number;
    /** The band of its colour's scale, or `null` for the series' own colour, and for a row that has no value to colour it by. */
    readonly band: number | null;
    /** Whether its series takes its colour from a column and this row has no value there. */
    readonly uncoloured: boolean;
    /** Its height at each scale, or `null` where it has no value. */
    readonly heights: readonly (number | null)[];
}

/** What the colours of a series' rows run over: the values of every series coloured by the same column (ADR-0949). */
export interface ProfileColours {
    /** The series. */
    readonly seriesId: string;
    /** The value the lowest band begins at. */
    readonly from: number;
    /** The value the highest band ends at. */
    readonly to: number;
}

/** A chart of Profiles, laid out (ADR-0949). */
export interface PlacedProfiles {
    /** The form. */
    readonly as: ProfileShape;
    /** The columns' scales, in the order of the axis' names. */
    readonly scales: readonly ProfileScale[];
    /** The scales as drawn: one a column as lines; as a matrix, those that stand at its left and then those that lie at its foot. None where they do not fit. */
    readonly placed: readonly PlacedScale[];
    /** The columns' names. */
    readonly titles: readonly ProfileTitle[];
    /** What the colours of each series coloured from a column run over. */
    readonly colours: readonly ProfileColours[];
    /** The rows as lines, in drawing order; none in a matrix, whose rows are its panels' markers. */
    readonly lines: readonly PlacedProfile[];
    /** The columns each panel of a matrix reads: across, and up. None for lines. */
    readonly pairs: readonly (readonly [across: number, up: number])[];
}

/** How far along a scale a value stands, from 0 at its start to 1 at its end. */
export const shareOn = ({ from, to }: Pick<ProfileScale, 'from' | 'to'>, value: number): number => (value - from) / (to - from);

/** The rows of a series. */
export const profilesOf = (s: ChartSeries): readonly ChartProfile[] => defined(s.profiles, `the rows of '${s.id}'`);

/** What a series is coloured by, with the values of every series coloured by the same column: one colour is then one value, whichever series a row is of. */
export function wholeColour({ colourBy }: ChartSeries, all: readonly ChartSeries[]): PointColour | undefined {
    return colourBy === undefined ? undefined
        : { ...colourBy, values: all.flatMap(s => (s.colourBy !== undefined && s.colourBy.title === colourBy.title && s.colourBy.centre === colourBy.centre ? s.colourBy.values : [])) };
}

/** What the colours of every series run over that takes them from a column: one scale for all that read the same. */
export const coloursOf = (all: readonly ChartSeries[]): readonly ProfileColours[] => Object.freeze(all.flatMap(s => {
    const whole = wholeColour(s, all);
    if (whole === undefined) {
        return [];
    }
    const [from, to] = colourRun(whole);
    return [Object.freeze({ seriesId: s.id, from, to })];
}));

/** The band of the colour each row of a series has (ADR-0320): `undefined` where it is the series' own, and `null` where the row has no value to colour it by. */
export function bandsOf({ colours }: Pick<PlacedProfiles, 'colours'>, { id, colourBy }: ChartSeries): (point: number) => number | null | undefined {
    const own = colours.find(c => c.seriesId === id);
    if (colourBy === undefined || own === undefined) {
        return () => undefined;
    }
    const run = [own.from, own.to] as const;
    return point => {
        const value = elementAt(colourBy.values, point);
        return value === null ? null : colourBand(colourBy, run, toNumber(value));
    };
}

/** Where a row stands in a plot of a matrix, or `null` where it lacks either value. */
export function dotAt({ scales, pairs }: PlacedProfiles, panel: number, plot: Box, { values }: ChartProfile): { readonly x: number; readonly y: number } | null {
    const [across, up] = elementAt(pairs, panel);
    const [a, b] = [elementAt(values, across), elementAt(values, up)];
    return a === null || b === null ? null
        : { x: plot.x + shareOn(elementAt(scales, across), toNumber(a)) * plot.width, y: plot.y + (1 - shareOn(elementAt(scales, up), toNumber(b))) * plot.height };
}

/** How high a row stands on each scale, or `null` where it has no value. */
export const heightsOf = ({ scales, placed }: Pick<PlacedProfiles, 'scales' | 'placed'>, { values }: ChartProfile): readonly (number | null)[] => Object.freeze(values.map((v, i) => {
    const { start, end } = elementAt(placed, i);
    return v === null ? null : start + shareOn(elementAt(scales, i), toNumber(v)) * (end - start);
}));

export const onPixels = (heights: readonly (number | null)[], dpr: number): string => heights.map(y => (y === null ? '' : String(Math.floor(y * dpr)))).join(',');

/** The device pixels a row's line is on at the scales: rows alike in this are drawn as one. */
export const linePlace = (profiles: PlacedProfiles, row: ChartProfile, dpr: number): string => onPixels(heightsOf(profiles, row), dpr);

// How far a pixel is from a line between two places, or from a place alone.
function distanceTo(x: number, y: number, x1: number, y1: number, x2: number, y2: number): number {
    const length = (x2 - x1) ** 2 + (y2 - y1) ** 2;
    const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / length));
    return Math.hypot(x1 + t * (x2 - x1) - x, y1 + t * (y2 - y1) - y);
}

/** The index of the line nearest a pixel and within `reach` of it, or -1. */
export function lineAt({ lines, placed }: PlacedProfiles, x: number, y: number, reach: number): number {
    const xs = placed.map(s => s.at);
    // Only the two scales the pixel is between have a part of a line near it.
    const after = xs.findIndex(at => at >= x);
    const [a, b] = after < 0 ? [xs.length - 1, xs.length - 1] : [Math.max(0, after - 1), after];
    let [best, nearest] = [-1, reach];
    lines.forEach(({ heights }, i) => {
        const [one, other] = [elementAt(heights, a), elementAt(heights, b)];
        const [xa, xb] = [elementAt(xs, a), elementAt(xs, b)];
        const away = one !== null && other !== null ? distanceTo(x, y, xa, one, xb, other)
            : one !== null ? Math.hypot(xa - x, one - y) : other !== null ? Math.hypot(xb - x, other - y) : Infinity;
        // The last of those alike lies over the others.
        if (away <= nearest) {
            [best, nearest] = [i, away];
        }
    });
    return best;
}

/** A stretch of the lines' plot, in CSS pixels. */
export interface ProfileBox {
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly foot: number;
}

// What a value on a scale's end may stand off it by the arithmetic that placed it.
const onEdge = 1e-6;

/** Whether a row at `heights` is in a box over the scales (ADR-0949): its value on every one the box covers is; or its line passes through a box that covers none. */
export function isInBox(xs: readonly number[], heights: readonly (number | null)[], { left, right, top, foot }: ProfileBox): boolean {
    const inside = (y: number | null | undefined): boolean => y !== null && y !== undefined && y >= top - onEdge && y <= foot + onEdge;
    const covered = xs.flatMap((x, i) => (x >= left - onEdge && x <= right + onEdge ? [i] : []));
    if (covered.length > 0) {
        return covered.every(i => inside(heights[i]));
    }
    const after = xs.findIndex(x => x > right);
    const [one, other] = [heights[after - 1], heights[after]];
    if (after < 1 || one === undefined || one === null || other === undefined || other === null) {
        return false;
    }
    const [x1, x2] = [elementAt(xs, after - 1), elementAt(xs, after)];
    const at = (x: number): number => one + (other - one) * (x - x1) / (x2 - x1);
    const [a, b] = [at(left), at(right)];
    return Math.min(a, b) <= foot && Math.max(a, b) >= top;
}

/** The columns of a chart of Profiles and what each holds, as the summary says them. */
export function columnsSaid({ scales }: PlacedProfiles, { columns }: Required<ProfileDrawing>, visible: readonly ChartSeries[]): readonly string[] {
    const rows = visible.flatMap(profilesOf);
    return scales.map(({ name }, i) => {
        const column = elementAt(columns, i);
        const held = rows.flatMap(p => { const v = elementAt(p.values, i); return v === null ? [] : [v]; });
        if (held.length === 0) {
            return `${name} has no value.`;
        }
        const [low, high] = [firstBy(held, toNumber, (a, b) => a < b), firstBy(held, toNumber, (a, b) => a > b)];
        const lacking = rows.length - held.length;
        const [from, to] = [writeColumn(column, low), writeColumn(column, high)];
        return `${name} ${from === to ? from : `${from} to ${to}`}${lacking === 0 ? '' : `, ${String(lacking)} without a value`}.`;
    });
}

/** The colour of a row said with its value, as a scatter's mark says its own (ADR-0320), or `null`. */
export function colourSaid({ colourBy }: ChartSeries, point: number): string | null {
    if (colourBy === undefined) {
        return null;
    }
    const value = elementAt(colourBy.values, point);
    return `${colourBy.title} ${value === null ? 'has no value' : invariantText(value)}`;
}
