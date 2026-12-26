// The lines a chart's values are read against (ADR-0814): what may be one, what each says, where its axis must reach to,
// and where its label stands. The port of the C# engine's `ReferenceLines`, held to it by the shared cases under
// tests/cases/chart/.
import type { Box } from './metrics';
import type { ChartAxis, ChartSeries, ReferenceAxis, ReferenceLine, ReferenceTone } from './model';
import { elementAt } from './must';
import { labelHeight, overlaps, type DrawnColumns, type Rect } from './point-labels';
import { digitsOfTick, writeTick, writeWithin } from './tick-writing';
import { ChartRefusedError, invariantText, toNumber, writePlace } from './values';

/** A Reference Line's ends as numbers, both the same for a line at one value; an end it has not is `undefined`. */
interface Ends {
    readonly from: number | undefined;
    readonly to: number | undefined;
}

/** The ends of `line`, both the same for a line at one value. */
export function endsOf(line: ReferenceLine): Ends {
    if (line.at !== undefined) {
        const at = toNumber(line.at);
        return { from: at, to: at };
    }
    return { from: line.from === undefined ? undefined : toNumber(line.from), to: line.to === undefined ? undefined : toNumber(line.to) };
}

/** Why a chart of `series` cannot draw `line`, or `undefined`. */
export function referenceRefusal(line: ReferenceLine, series: readonly ChartSeries[]): string | undefined {
    if (line.name.trim() === '') {
        return 'A Reference Line does not say what it is: name it ("Limit", "Target", "Average").';
    }
    const { at, from, to, axis, panel } = line;
    if (at === undefined && from === undefined && to === undefined) {
        return `'${line.name}' has no value: a line stands at one, and a band runs from one, to one, or between two.`;
    }
    if (at !== undefined && (from !== undefined || to !== undefined)) {
        return `'${line.name}' stands at a value and has a band's ends too: it is a line or a band.`;
    }
    if (from !== undefined && to !== undefined && !(toNumber(from) < toNumber(to))) {
        return `'${line.name}' is a band that ends before it starts, or where it does: a line stands at one value.`;
    }
    if (axis === 'positions') {
        return panel === undefined || series.some(s => s.panel === panel) ? undefined : `'${line.name}' stands in the panel '${panel}', which no series is drawn in.`;
    }
    const own = series.filter(s => s.panel === panel && s.axis === axis);
    if (own.length === 0) {
        const others = [...new Set(series.filter(s => s.axis === axis).map(s => s.panel))];
        const named = others.filter(p => p !== '').map(p => `'${p}'`).join(' or ');
        const instead = others.length === 0 ? '' : !others.includes('') ? `: name its panel, ${named}` : `: leave its panel out${named === '' ? '' : `, or name ${named}`}`;
        return `'${line.name}' stands on the ${String(axis)} axis${panel === undefined || panel === '' ? '' : ` of the panel '${panel}'`}, which no series reads on${instead}.`;
    }
    const mirrored = own.find(s => s.mirrored);
    if (mirrored !== undefined) {
        return `'${line.name}' stands at a value, on bars that stand back to back, as '${mirrored.name}' is mirrored: it does not say on which side.`;
    }
    const share = own.find(s => s.share);
    const beyond = share === undefined ? undefined : [at, from, to].find(v => v !== undefined && !(toNumber(v) >= 0 && toNumber(v) <= 1));
    if (share !== undefined && beyond !== undefined) {
        return `'${line.name}' stands at ${invariantText(beyond)} on the axis of the shares of '${String(share.stack)}', which run from 0 to 1: 0.25 is 25%.`;
    }
    const amount = own.find(s => s.kind === 'amountPerPeriod');
    return amount === undefined ? undefined
        : `'${line.name}' stands on the axis of '${amount.name}', an Amount per period, which is drawn as an amount a year: no amount of its data stands at its own height there.`;
}

/** The value of a series' points a helper answers a line at, and how it was made. */
function computedLine(series: ChartSeries, name: string, what: string, compute: (sorted: readonly number[], given: readonly number[]) => number): ReferenceLine {
    const where = `The ${what} of '${series.name}'`;
    if (series.kind === 'priceRange') {
        throw new ChartRefusedError(`${where} is not one value: each of its candles holds four prices.`);
    }
    if (series.kind === 'distribution') {
        throw new ChartRefusedError(`${where} is of values the chart does not hold: each of its boxes stands for many. Compute it from them.`);
    }
    if (series.kind === 'span') {
        throw new ChartRefusedError(`${where} is not one value: each of its spans has two.`);
    }
    if (series.kind === 'change') {
        throw new ChartRefusedError(`${where} is no height its walk comes to: its values are the steps between them, and its totals.`);
    }
    if (series.stack !== undefined) {
        throw new ChartRefusedError(`${where} is no height of the Stack '${series.stack}', where its ${series.kind === 'level' ? 'area stands' : 'bars stand'} on the others'.`);
    }
    if (series.kind !== 'level' && series.kind !== 'observation' && series.kind !== 'amount') {
        throw new ChartRefusedError(`${where} would count each value once, and its values stand for intervals, which may differ in length.`);
    }
    if (series.sampler !== undefined) {
        throw new ChartRefusedError(`${where} would be of the samples it is drawn from: it is a function, which has no values of its own.`);
    }
    if (series.thinned.length > 0) {
        throw new ChartRefusedError(`${where} would be of the points its Chart Source kept, and not of its values.`);
    }
    const values = series.points.flatMap(p => (p.y === null ? [] : [toNumber(p.y)]));
    if (values.length === 0) {
        throw new ChartRefusedError(`${where} is of no values: every one is missing.`);
    }
    return Object.freeze({
        name, at: compute(values.toSorted((a, b) => a - b), values), axis: series.axis, panel: series.panel,
        method: `the ${what} of the ${String(values.length)} ${values.length === 1 ? 'value' : 'values'} of ${series.name}`,
    });
}

/** The line at the mean of a Level's, an Amount's or an Observation's values, every one the series holds, saying so in the Notes (ADR-0814). */
export function meanOfSeries(series: ChartSeries, name: string): ReferenceLine {
    return computedLine(series, name, 'mean', (_, given) => given.reduce((sum, v) => sum + v, 0) / given.length);
}

/** The line at the median of a Level's, an Amount's or an Observation's values: the middle one, or the mean of the two in the middle. */
export function medianOfSeries(series: ChartSeries, name: string): ReferenceLine {
    return computedLine(series, name, 'median', sorted => {
        const half = Math.floor(sorted.length / 2);
        return sorted.length % 2 === 1 ? elementAt(sorted, half) : (elementAt(sorted, half - 1) + elementAt(sorted, half)) / 2;
    });
}

/** A value as a Reference Line's label writes it: with every digit it has, or as the axis' ends are written where it was computed. */
export function writeReference(line: ReferenceLine, value: number, span: number, code: string | undefined): string {
    return line.method === undefined ? writeTick(value, digitsOfTick(value), code) : writeWithin(value, span, code);
}

/** What a Reference Line says: its name, and where it stands as `write` writes it. */
export function sayReference(line: ReferenceLine, write: (value: number) => string): string {
    const { from, to } = endsOf(line);
    const [after, before] = line.axis === 'positions' ? ['from', 'to'] : ['above', 'below'];
    if (from === undefined) {
        return to === undefined ? line.name : `${line.name}: ${before} ${write(to)}`;
    }
    return `${line.name}: ${line.at !== undefined ? write(from) : to === undefined ? `${after} ${write(from)}` : `${write(from)} to ${write(to)}`}`;
}

/** What a Reference Line on the axis of the positions says. */
export function sayPosition(line: ReferenceLine, axis: ChartAxis): string {
    return sayReference(line, x => writePlace(axis, x));
}

/** A Reference Line's label as written on the chart, in pixels. */
export interface ReferenceLabel {
    /** What it says. */
    readonly text: string;
    /** Where the text starts or ends, as `anchor` says. */
    readonly x: number;
    /** The middle of the text's height. */
    readonly y: number;
    /** Which part of the text stands at `x`. */
    readonly anchor: 'start' | 'end';
}

/** A line from one place to another, in pixels. */
export interface ReferenceStroke {
    /** Its start across. */
    readonly x1: number;
    /** Its start's height. */
    readonly y1: number;
    /** Its end across. */
    readonly x2: number;
    /** Its end's height. */
    readonly y2: number;
}

/** A Reference Line as one panel draws it (ADR-0814), in pixels, cut to the plot. */
export interface PlacedReferenceLine {
    /** The axis it stands on. */
    readonly axis: ReferenceAxis;
    /** Its name, and where it stands, as the summary says it. */
    readonly says: string;
    /** Its tone, or `null`. */
    readonly tone: ReferenceTone | null;
    /** A band's box, or `null` for a line at one value. */
    readonly band: Box | null;
    /** The line, or a band's ends that the plot shows. */
    readonly lines: readonly ReferenceStroke[];
    /** Its label, or `null` where it found no place, or stands in a panel above. */
    readonly label: ReferenceLabel | null;
}

/** A Reference Line inside the plot, its label yet to be placed. */
export interface ReferencePiece {
    readonly line: ReferenceLine;
    /** What it says, name and value. */
    readonly says: string;
    /** What its label says, or `null` where this panel writes none. */
    readonly text: string | null;
    /** Whether it runs from the plot's head to its foot, and not from side to side. */
    readonly standing: boolean;
    readonly band: Box | null;
    readonly lines: readonly ReferenceStroke[];
}

/** The Reference Lines as placed, and the boxes of their labels. */
export interface PlacedReferences {
    readonly placed: readonly PlacedReferenceLine[];
    readonly boxes: readonly Rect[];
    /** What those say whose label found no place. */
    readonly left: readonly string[];
}

/** What the labels are placed in: the plot, what is drawn in it, and the marks no label covers. */
export interface ReferenceRoom {
    readonly plot: Box;
    readonly drawn: DrawnColumns;
    readonly marks: DrawnColumns;
    /** The boxes of the labels already there. */
    readonly taken: readonly Rect[];
    readonly lineHeight: number;
    readonly textWidth: (text: string) => number;
}

interface Spot {
    readonly rect: Rect;
    readonly x: number;
    readonly y: number;
    readonly anchor: ReferenceLabel['anchor'];
}

// How far a letter's tail, a comma's and a dollar sign's reach below the line they are written on: a label above its own line stands
// clear of it by that much more, or the halo of the g in `Target` bites a piece out of the line.
const tail = (lh: number): number => lh / 5;

const spot = (left: number, y: number, width: number, lh: number, anchor: ReferenceLabel['anchor']): Spot =>
    ({ rect: { left, top: y - labelHeight(lh) / 2, right: left + width, bottom: y + labelHeight(lh) / 2 + tail(lh) }, x: anchor === 'start' ? left : left + width, y, anchor });

// Along a line that lies: at its right end, at its left, then every place between, above it before below; inside a band
// where it is high enough.
function alongLying(piece: ReferencePiece, plot: Box, width: number, lh: number): Spot[] {
    const [gap, below] = [lh / 4, labelHeight(lh) / 2 + lh / 8];
    const above = below + tail(lh);
    const [top, bottom] = piece.band === null ? [elementAt(piece.lines, 0).y1, elementAt(piece.lines, 0).y1] : [piece.band.y, piece.band.y + piece.band.height];
    const inside = bottom - top >= below + above ? [top + below, bottom - above] : [];
    const right = plot.x + plot.width - gap - width;
    const lefts: (readonly [number, ReferenceLabel['anchor']])[] = [[right, 'end'], [plot.x + gap, 'start']];
    for (let x = right - width; x > plot.x + gap; x -= width) {
        lefts.push([x, 'start']);
    }
    return lefts.flatMap(([left, anchor]) => [...inside, top - above, bottom + below].map(y => spot(left, y, width, lh, anchor)));
}

// Along one that stands: at the plot's head, at its foot, then every line of text between, right of it before left; inside a
// band where it is wide enough.
function alongStanding(piece: ReferencePiece, plot: Box, width: number, lh: number): Spot[] {
    const height = labelHeight(lh);
    const [gap, off] = [lh / 4, height / 2 + lh / 8];
    const [first, last] = piece.band === null ? [elementAt(piece.lines, 0).x1, elementAt(piece.lines, 0).x1] : [piece.band.x, piece.band.x + piece.band.width];
    const lefts: (readonly [number, ReferenceLabel['anchor']])[] = last - first >= width + 2 * gap ? [[first + gap, 'start'], [last - gap - width, 'end']]
        : [[last + gap, 'start'], [first - gap - width, 'end']];
    const [head, foot] = [plot.y + off, plot.y + plot.height - off - tail(lh)];
    const ys = [head, foot];
    for (let y = head + lh; y < foot - height; y += lh) {
        ys.push(y);
    }
    return ys.flatMap(y => lefts.map(([left, anchor]) => spot(left, y, width, lh, anchor)));
}

/** A Reference Line drawn with no label of its own here. */
export function unlabelled({ line, says, band, lines }: ReferencePiece): PlacedReferenceLine {
    const { axis = 'left', tone = null } = line;
    return Object.freeze({ axis, says, tone, band, lines: Object.freeze(lines), label: null });
}

// Whether another line of the same axis runs through a label, or no farther from it than twice what its own line does.
function nearerAnother(rect: Rect, own: ReferencePiece, pieces: readonly ReferencePiece[], lh: number): boolean {
    const { standing } = own;
    const [first, last, near] = standing ? [rect.left, rect.right, lh / 2] : [rect.top, rect.bottom, lh / 4];
    const heights = (p: ReferencePiece): number[] => p.lines.map(l => (standing ? l.x1 : l.y1));
    // One at the same place as its own is the same line to the eye, and either name is right.
    return pieces.some(p => p !== own && p.standing === standing
        && heights(p).some(at => at > first - near && at < last + near && !heights(own).some(o => Math.abs(o - at) < 1)));
}

/**
 * Places the labels of a panel's Reference Lines, each along its own line where it covers no mark and no label placed
 * before it, is nearest its own line, and crosses the least of what is drawn.
 */
export function placeReferences(pieces: readonly ReferencePiece[], room: ReferenceRoom): PlacedReferences {
    const { plot, drawn, marks, lineHeight: lh, textWidth } = room;
    const boxes: Rect[] = [];
    const left: string[] = [];
    const placed = pieces.map((piece): PlacedReferenceLine => {
        const { says, text, standing } = piece;
        let label: ReferenceLabel | null = null;
        if (text !== null) {
            const width = textWidth(text);
            let best: Spot | undefined;
            let fewest = Infinity;
            for (const s of (standing ? alongStanding : alongLying)(piece, plot, width, lh)) {
                const { rect } = s;
                if (rect.left < plot.x || rect.right > plot.x + plot.width || rect.top < plot.y || rect.bottom > plot.y + plot.height
                    || marks.crossed(rect, 0) > 0 || [...room.taken, ...boxes].some(r => overlaps(r, rect, lh / 4)) || nearerAnother(rect, piece, pieces, lh)) {
                    continue;
                }
                const crossed = drawn.crossed(rect, lh / 8);
                if (crossed < fewest) {
                    [best, fewest] = [s, crossed];
                }
            }
            if (best === undefined) {
                left.push(says);
            } else {
                boxes.push(best.rect);
                label = Object.freeze({ text, x: best.x, y: best.y, anchor: best.anchor });
            }
        }
        return Object.freeze({ ...unlabelled(piece), label });
    });
    return { placed, boxes, left };
}

/** What the Notes say of a chart's Reference Lines: those not shown, those shown with no room for their label, and how each computed one was made. */
export function referenceNotes(outside: readonly string[], unnamed: readonly string[], lines: readonly ReferenceLine[]): string[] {
    return [
        ...(outside.length === 0 ? [] : [`Not shown, being outside the range drawn: ${outside.join(', ')}.`]),
        ...(unnamed.length === 0 ? [] : [`Drawn with no room for a label: ${unnamed.join(', ')}.`]),
        ...lines.flatMap(l => (l.method === undefined ? [] : [`${l.name}: ${l.method}.`])),
    ];
}
