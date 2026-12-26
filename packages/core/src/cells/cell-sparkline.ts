// A small chart in one cell, made of a Consumer's numbers (ADR-0956, section 2): a function the grid never calls. What it
// answers is a drawing, and the rules it is drawn by are held on both engines by tests/cases/cells/cell-sparkline.json.

import { defined, elementAt, unreachable } from '../must';
import type { CellIconPath, CellSparkline } from './cell-drawing';

/** What a Cell Sparkline draws (ADR-0956): a line through the numbers, a column a number from zero, or a column of one height up or
 * down by each number's sign. */
export type CellSparklineKind = 'line' | 'columns' | 'winLoss';

/** The colours of the numbers that stand out, each as `0xRRGGBB` (ADR-0956): a dot on a line, a column in that colour otherwise. */
export interface CellSparklineMarks {
    /** The first number's. */
    readonly first?: number;
    /** The last number's. */
    readonly last?: number;
    /** The lowest number's, the first of them where several are. */
    readonly lowest?: number;
    /** The highest number's, the first of them where several are. */
    readonly highest?: number;
}

/** How `cellSparkline` draws (ADR-0956). */
export interface CellSparklineOptions {
    /** What it draws; a line unless given. */
    readonly kind?: CellSparklineKind;
    /** What it says, in the Consumer's words: a reader is told it after the cell's value. Never empty. */
    readonly label: string;
    /** The colour of its line or its columns, as `0xRRGGBB`. */
    readonly colour: number;
    /** The colour of a column below zero; `colour` unless given. A line has none. */
    readonly negativeColour?: number;
    /** The number at the cell's bottom; the lowest of the numbers unless given, and never above zero for columns. Give it, and
     * `high`, to compare one row's drawing with another's. */
    readonly low?: number;
    /** The number at the cell's top; the highest of the numbers unless given, and never below zero for columns. */
    readonly high?: number;
    /** The colours of the numbers that stand out; none unless given. */
    readonly marks?: CellSparklineMarks;
    /** The colour of a line at zero, drawn where zero lies within the scale; none unless given. */
    readonly axisColour?: number;
    /** How thick a line is, in CSS pixels; 1.5 unless given. */
    readonly lineWidth?: number;
    /** Its width in CSS pixels, which the cell's text keeps out of; the whole cell, behind the text, unless given. */
    readonly widthPx?: number;
}

/** The most numbers a cell draws one by one (ADR-0956): more than its pixels cannot be told apart. */
const most = 200;
const side = 100;

// Hundredths of the box's units, as both engines write them.
const place = (value: number): number => Math.floor(value * 100 + 0.5) / 100;

interface Point {
    readonly at: number;
    readonly value: number;
}

/**
 * A Cell Sparkline of `values` (ADR-0956), in their order from left to right, `null` where one is missing: a gap, never a
 * zero and never joined over. Undefined where there is no number at all.
 *
 * A line lies between its own lowest and highest number unless `low` and `high` are given, so two rows drawn without them
 * show their shapes and are not to be compared by height. Columns stand on zero, whatever ends are given. A number that is not
 * finite, one outside the ends given, and more than 200 columns are refused.
 */
export function cellSparkline(values: readonly (number | null)[], options: CellSparklineOptions): CellSparkline | undefined {
    const { kind = 'line', label, widthPx } = options;
    const points: Point[] = [];
    values.forEach((value, at) => {
        if (value === null) return;
        if (typeof value !== 'number' || !Number.isFinite(value)) throw new RangeError(`A Cell Sparkline is drawn of finite numbers, null where one is missing, and number ${at} is ${String(value)} (ADR-0956).`);
        points.push({ at, value });
    });
    if (points.length === 0) return undefined;
    const paths = kind === 'line' ? line(values.length, points, options) : columns(kind, values.length, points, options);
    return { label, paths, ...(widthPx === undefined ? {} : { widthPx }) };
}

interface Scale {
    readonly low: number;
    readonly high: number;
}

function scaleOf(points: readonly Point[], { low, high }: CellSparklineOptions, holdsZero: boolean): Scale {
    for (const end of [low, high]) if (end !== undefined && !Number.isFinite(end)) throw new RangeError('The ends of a Cell Sparkline\'s scale are finite numbers (ADR-0956).');
    let [least, greatest] = [Infinity, -Infinity];
    for (const { value } of points) {
        least = Math.min(least, value);
        greatest = Math.max(greatest, value);
    }
    if ((low !== undefined && least < low) || (high !== undefined && greatest > high)) {
        throw new RangeError(`A Cell Sparkline's numbers run from ${least} to ${greatest}, outside the ends given: it would draw a number where it does not stand (ADR-0956).`);
    }
    const bottom = low === undefined ? least : low;
    const top = high === undefined ? greatest : high;
    return holdsZero ? { low: Math.min(0, bottom), high: Math.max(0, top) } : { low: bottom, high: top };
}

// The lowest number at the bottom of the box and the highest at its top; numbers that are all one lie in its middle.
function heightOf({ low, high }: Scale): (value: number) => number {
    return low === high ? () => side / 2 : value => place((1 - (value / 2 - low / 2) / (high / 2 - low / 2)) * side);
}

function lowestOf(points: readonly Point[]): Point {
    return points.reduce((held, point) => (point.value < held.value ? point : held));
}

function highestOf(points: readonly Point[]): Point {
    return points.reduce((held, point) => (point.value > held.value ? point : held));
}

// The points that are marked and their colours: where two marks fall on one number the later named stands, the first and the last
// number giving way to the lowest and the highest.
function marked(points: readonly Point[], marks: CellSparklineMarks | undefined): ReadonlyMap<number, number> {
    const colours = new Map<number, number>();
    if (marks === undefined) return colours;
    const { first, last, lowest, highest } = marks;
    if (first !== undefined) colours.set(elementAt(points, 0).at, first);
    if (last !== undefined) colours.set(elementAt(points, points.length - 1).at, last);
    if (lowest !== undefined) colours.set(lowestOf(points).at, lowest);
    if (highest !== undefined) colours.set(highestOf(points).at, highest);
    return colours;
}

function axisOf(scale: Scale, colour: number | undefined): readonly CellIconPath[] {
    if (colour === undefined || scale.low > 0 || scale.high < 0) return [];
    const y = scale.low === scale.high ? side : heightOf(scale)(0);
    return [{ d: `M0 ${y}H${side}`, stroke: colour, strokeWidth: 1 }];
}

// The numbers a line is drawn through: all of them, or of each hundredth of its length the lowest and the highest, in their order, so
// that no spike is lost.
function thinned(count: number, points: readonly Point[]): readonly Point[] {
    if (count <= most) return points;
    const parts = new Map<number, Point[]>();
    for (const point of points) {
        const part = Math.floor(point.at * (most / 2) / count);
        const held = parts.get(part);
        if (held === undefined) parts.set(part, [point]);
        else held.push(point);
    }
    return [...parts.values()].flatMap(held => {
        const ends = [lowestOf(held), highestOf(held)].toSorted((a, b) => a.at - b.at);
        return ends[0] === ends[1] ? [elementAt(ends, 0)] : ends;
    });
}

function line(count: number, points: readonly Point[], options: CellSparklineOptions): readonly CellIconPath[] {
    const { colour, negativeColour, lineWidth = 1.5, marks, axisColour } = options;
    if (negativeColour !== undefined) throw new RangeError('A line of a Cell Sparkline has one colour: negativeColour is for columns (ADR-0956).');
    const scale = scaleOf(points, options, false);
    const y = heightOf(scale);
    const x = (at: number): number => (count === 1 ? side / 2 : place(at / (count - 1) * side));
    // Where a number is missing the line breaks: the runs are of all the numbers, and only then thinned.
    const runs = new Map<number, number>();
    points.forEach((point, i) => runs.set(point.at, i > 0 && elementAt(points, i - 1).at === point.at - 1 ? defined(runs.get(point.at - 1), 'the run before') : point.at));
    let before: number | undefined;
    let d = '';
    for (const { at, value } of thinned(count, points)) {
        const run = runs.get(at);
        d += run === before ? `L${x(at)} ${y(value)}` : `M${x(at)} ${y(value)}h0`;
        before = run;
    }
    const colours = marked(points, marks);
    const dots = points.filter(({ at }) => colours.has(at))
        .map(({ at, value }): CellIconPath => ({ d: `M${x(at)} ${y(value)}h0`, stroke: defined(colours.get(at), 'a mark\'s colour'), strokeWidth: lineWidth * 3 }));
    return [...axisOf(scale, axisColour), { d, stroke: colour, strokeWidth: lineWidth }, ...dots];
}

function columns(kind: 'columns' | 'winLoss', count: number, points: readonly Point[], options: CellSparklineOptions): readonly CellIconPath[] {
    const { colour, negativeColour = colour, marks, axisColour, low, high, lineWidth } = options;
    if (count > most) throw new RangeError(`A Cell Sparkline draws ${most} columns at the most, and ${count} numbers have no pixel each: draw a line (ADR-0956).`);
    if (lineWidth !== undefined) throw new RangeError('The columns of a Cell Sparkline have no line: lineWidth is a line\'s (ADR-0956).');
    if (kind === 'winLoss' && (low !== undefined || high !== undefined)) throw new RangeError('A win or a loss is of one height, so its Cell Sparkline takes no ends of a scale (ADR-0956).');
    const scale = kind === 'winLoss' ? { low: -1, high: 1 } : scaleOf(points, options, true);
    const y = scale.low === scale.high ? () => side : heightOf(scale);
    const zero = y(0);
    const colours = marked(points, marks);
    const drawn = new Map<number, string>();
    for (const { at, value } of points) {
        const top = y(heightDrawn(kind, value));
        if (top === zero) continue;
        const own = colours.get(at);
        const paint = own !== undefined ? own : value < 0 ? negativeColour : colour;
        const before = drawn.get(paint);
        const column = `M${place((at + 0.1) / count * side)} ${zero}V${top}H${place((at + 0.9) / count * side)}V${zero}Z`;
        drawn.set(paint, before === undefined ? column : before + column);
    }
    // Numbers that are all zero have a column nowhere, and are told by the line they stand on.
    const paths = [...axisOf(scale, axisColour), ...[...drawn].map(([fill, d]): CellIconPath => ({ d, fill }))];
    return paths.length > 0 ? paths : [{ d: `M0 ${zero}H${side}`, stroke: colour, strokeWidth: 1 }];
}

function heightDrawn(kind: 'columns' | 'winLoss', value: number): number {
    switch (kind) {
        case 'columns': return value;
        case 'winLoss': return Math.sign(value);
        default: return unreachable(kind);
    }
}
