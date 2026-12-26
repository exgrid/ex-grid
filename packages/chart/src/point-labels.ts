// The labels a series writes beside its points (ADR-0813), and a Stack past its end (ADR-0817): which points it names, what each label says, where each
// stands so that none lies over another, and what the Notes say of those left out. The port of the C# engine's
// `PointLabelling`, held to it by the shared cases under tests/cases/chart/.
import { isBars, stackedAt, type DrawnBar, type Stack } from './bars';
import type { Box } from './metrics';
import type { ChartAxis, ChartPoint, ChartSeries, ChartValue, LabelAt, PointLabels } from './model';
import { defined, elementAt, unreachable } from './must';
import { grouped } from './invariant-text';
import { firstBy, greatest } from './numbers';
import type { DrawnCandle } from './price-ranges';
import { writeShare } from './shares';
import { stepHeight, stepInterval, type DrawnPoint } from './series-drawing';
import type { StandingLevel } from './stacked-areas';
import { toNumber, writeObject, writePosition, writeValue } from './values';
import { walkOf } from './walks';

/** Why a series cannot carry the labels it asks for, or `undefined`. */
export function pointLabelsRefusal(s: ChartSeries): string | undefined {
    const labels = s.pointLabels;
    if (labels === undefined) {
        return undefined;
    }
    if (labels.at.length === 0) {
        return `'${s.name}' asks for Point Labels and says at which points: name them ("last", "highest", "all").`;
    }
    if (labels.text.length === 0) {
        return `'${s.name}' asks for Point Labels that say nothing: name what they say ("value", "series", "name").`;
    }
    if (s.kind === 'distribution') {
        return `'${s.name}' asks for Point Labels, but each of its boxes holds five values and those beyond: the tooltip says each.`;
    }
    if (s.kind === 'part') {
        return `'${s.name}' asks for Point Labels, but a Part's name and its value are written in it wherever they fit.`;
    }
    if (s.kind === 'flow') {
        return `'${s.name}' asks for Point Labels, but a Flow is read by pointing at it: the names it runs between and what they come to are written wherever they fit.`;
    }
    if (s.kind === 'node') {
        return `'${s.name}' asks for Point Labels, but a Node's name is written in its box or beside its dot wherever it fits.`;
    }
    if (s.kind === 'task') {
        return `'${s.name}' asks for Point Labels, but a task has a label of its own, written in its bar or beside it wherever it fits.`;
    }
    if (s.kind === 'stage') {
        return `'${s.name}' asks for Point Labels, but a Stage's value is written in its bar or beside it wherever it fits.`;
    }
    if (s.kind === 'span') {
        return `'${s.name}' asks for Point Labels, but each of its spans has two values: the tooltip says both.`;
    }
    if (s.kind === 'profile') {
        return `'${s.name}' asks for Point Labels, but each of its rows has a value on every column: the tooltip says each.`;
    }
    if (s.sampler !== undefined) {
        return `'${s.name}' asks for Point Labels, but it is a function, which has no points of its own to label.`;
    }
    if (s.kind === 'observation' && labels.at.some(a => a === 'first' || a === 'last')) {
        return `'${s.name}' asks for a label at its first or last point, but an Observation's points have no order: label all, the highest or the lowest.`;
    }
    if (s.kind === 'priceRange' && labels.at.includes('all')) {
        return `'${s.name}' asks for a label at all its points, but each candle holds four prices: label the first, the last, the highest or the lowest.`;
    }
    return undefined;
}

/** Why the Stacks of `series` cannot write their totals as asked (ADR-0817), or `undefined`. */
export function stackLabelsRefusal(labels: PointLabels, series: readonly ChartSeries[]): string | undefined {
    if (labels.at.length === 0) {
        return 'The chart asks its Stacks for their totals and says at which positions: name them ("all", "last", "highest").';
    }
    if (labels.text?.length === 0) {
        return 'The chart asks its Stacks for labels that say nothing: name what they say ("value", "series", "name").';
    }
    return series.some(s => s.stack !== undefined) ? undefined
        : 'The chart asks its Stacks for their totals, and none of its series is in a Stack: name one on the Amounts that add up.';
}

/** What a row of a Profile series is called: its name, its Row Key, or its place among the rows, from 1 (ADR-0949). */
export const profileName = (s: ChartSeries, { name, row, x }: ChartPoint): string => (name !== undefined ? name : row === undefined ? `Row ${String(x + 1)} of ${s.name}` : writeObject(row));

/** What the tooltip's heading and a label call a point: its name, a node's key, or its position as the axis writes it (ADR-0290, ADR-0321). */
export function pointName(s: ChartSeries, axis: ChartAxis, p: ChartPoint): string {
    if (s.kind === 'profile') {
        return profileName(s, p);
    }
    return p.name !== undefined ? p.name : s.edges.length > 0 ? writeObject(p.row) : writePosition(axis, p.x);
}

/** Where a label stands against its point. */
export type LabelSide = 'above' | 'below' | 'left' | 'right';

/** A point a series labels, in the axes' own units. */
export interface LabelledPoint {
    /** Which of the points asked for it is. */
    readonly at: LabelAt;
    /** Its height as drawn. */
    readonly height: number;
    /** Where it starts across: its position, or its step's or its candle's first. */
    readonly from: number;
    /** Where it ends. */
    readonly to: number;
    /** The index of the series' point, or -1 for a candle's price and a Stack's total. */
    readonly point: number;
    /** What the label says. */
    readonly text: string;
    /** The side it is tried at first, on an axis that runs across. */
    readonly side: LabelSide;
    /**
     * Where it stands at a bar (ADR-0817): past its `end` or inside at its end, `past` its end alone as a Stack's total does, or in the
     * `middle` of a Stack's part, a bar or an area (ADR-0900); `null` beside a point.
     */
    readonly atBar: 'end' | 'past' | 'middle' | null;
}

// The order labels are placed in, so the last value has its place before any series' `all`.
const placing: readonly LabelAt[] = ['last', 'highest', 'lowest', 'first', 'all'];

// A point as drawn, before anything is said of it.
interface DrawnValue {
    readonly height: number;
    readonly from: number;
    readonly to: number;
    readonly point: number;
    readonly value: ChartValue;
    readonly name: string;
    // What it is the highest or the lowest by, or `null` for a total among changes, which is neither (ADR-0817).
    readonly rank: number | null;
    readonly side: (at: LabelAt) => LabelSide;
    readonly atBar: (at: LabelAt) => LabelledPoint['atBar'];
}

// Who writes the labels: a series, or a Stack.
interface Writer {
    readonly name: string;
    readonly labels: Required<PointLabels>;
    readonly write: (value: ChartValue) => string;
}

/** What a series' labels are found among. */
export interface LabelledDrawing {
    /** A Price Range's candles. */
    readonly candles: readonly DrawnCandle[];
    /** An Amount's or a Change's bars. */
    readonly bars: readonly DrawnBar[];
    /** Whether other series of its Stack stand on it or under it. */
    readonly stacked: boolean;
    /** Where a Level of a Stack stands (ADR-0900); absent for any other series. */
    readonly standing: StandingLevel | undefined;
    /** Whether the last value stands inside the plot, and not at its right. */
    readonly inside: boolean;
    /** What the shares of its Stack are of, by position, where it is drawn in them (ADR-0901): its labels write its shares. */
    readonly wholes: ReadonlyMap<number, number> | undefined;
}

/**
 * The points of `s` that carry a label, in the order they are placed: among those drawn from `from` to `to` whose
 * height is `shown`, so narrowing the chart moves its labels with it. A point named twice carries one label.
 */
export function labelledPoints(s: ChartSeries, axis: ChartAxis, { candles, bars, stacked, standing, inside: endInside, wholes }: LabelledDrawing, from: number, to: number,
    shown: (height: number) => boolean): LabelledPoint[] {
    const labels = s.pointLabels;
    if (labels === undefined) {
        return [];
    }
    const writer: Writer = { name: s.name, labels, write: v => (wholes === undefined ? writeValue(s, v) : writeShare(toNumber(v))) };
    if (s.kind === 'priceRange') {
        const inside = candles.filter(c => c.from >= from && c.to <= to);
        const price = (c: DrawnCandle, value: number, side: LabelSide): DrawnValue => ({
            height: value, from: c.from, to: c.to, point: -1, value,
            name: c.from === c.to ? writePosition(axis, c.from) : `${writePosition(axis, c.from)} – ${writePosition(axis, c.to)}`,
            rank: null, side: () => side, atBar: () => null,
        });
        const found: (readonly [at: LabelAt, value: DrawnValue])[] = [];
        for (const at of inside.length === 0 ? [] : placing.filter(a => labels.at.includes(a))) {
            if (at === 'highest') {
                const c = firstBy(inside, k => k.high, (a, b) => a > b);
                found.push([at, price(c, c.high, 'above')]);
            } else if (at === 'lowest') {
                const c = firstBy(inside, k => k.low, (a, b) => a < b);
                found.push([at, price(c, c.low, 'below')]);
            } else {
                const c = elementAt(inside, at === 'first' ? 0 : inside.length - 1);
                found.push([at, price(c, c.close, at === 'first' ? 'left' : 'right')]);
            }
        }
        return found.filter(([, d]) => shown(d.height)).flatMap(([at, d]) => saying(writer, at, d));
    }
    if (standing !== undefined) {
        return named(writer, areaValues(s, axis, standing, endInside, wholes, from, to).filter(d => shown(d.height)));
    }
    return named(writer, isBars(s) ? barValues(s, axis, bars, stacked, wholes, from, to).filter(d => shown(d.height)) : drawnValues(s, axis, from, to, shown));
}

/**
 * The positions at which `stack` writes its total (ADR-0817), as {@link labelledPoints} finds a series': where its bars or its areas have reached
 * on the side of zero its total stands on, and none where one of its series has no value.
 */
export function labelledTotals(stack: Stack, labels: Required<PointLabels>, axis: ChartAxis, endsOf: (s: ChartSeries) => readonly Pick<DrawnBar, 'x' | 'end'>[],
    inside: boolean, from: number, to: number, shown: (height: number) => boolean): LabelledPoint[] {
    const first = elementAt(stack.members, 0);
    const reached = new Map<number, { up: number; down: number }>();
    for (const b of stack.members.flatMap(endsOf)) {
        const { up, down } = reached.get(b.x) ?? { up: 0, down: 0 };
        reached.set(b.x, { up: Math.max(up, b.end), down: Math.min(down, b.end) });
    }
    return named({ name: stack.name, labels, write: v => writeValue(first, v) }, stackedAt(stack).flatMap((a): DrawnValue[] => {
        if (a.total === null || a.x < from || a.x > to || stack.shares?.wholes.has(a.x) === false) {
            return [];
        }
        const total = toNumber(a.total);
        const { up, down } = defined(reached.get(a.x), `where '${stack.name}' stands`);
        const below = first.mirrored || (total < 0 && stack.shares === undefined);
        const side = below ? 'below' : 'above';
        return [{ height: below ? down : up, from: a.x, to: a.x, point: -1, value: a.total, name: writePosition(axis, a.x), rank: total,
            side: at => (at === 'last' && stack.kind === 'level' && !inside ? 'right' : side), atBar: () => (stack.kind === 'level' ? null : 'past') }];
    }).filter(d => shown(d.height)));
}

// The labels asked for among the values drawn, in the order of their positions.
function named(writer: Writer, drawn: readonly DrawnValue[]): LabelledPoint[] {
    const found: (readonly [at: LabelAt, value: DrawnValue])[] = [];
    const ranked = drawn.flatMap(d => (d.rank === null ? [] : [{ d, rank: d.rank }]));
    for (const at of drawn.length === 0 ? [] : placing.filter(a => writer.labels.at.includes(a))) {
        switch (at) {
            case 'first':
                found.push([at, elementAt(drawn, 0)]);
                break;
            case 'last':
                found.push([at, elementAt(drawn, drawn.length - 1)]);
                break;
            case 'highest':
            case 'lowest':
                if (ranked.length > 0) {
                    found.push([at, firstBy(ranked, r => r.rank, at === 'highest' ? (a, b) => a > b : (a, b) => a < b).d]);
                }
                break;
            case 'all':
                found.push(...drawn.map(d => [at, d] as const));
                break;
            default:
                return unreachable(at);
        }
    }
    const taken = new Set<DrawnValue>();
    return found.flatMap(([at, d]) => {
        if (taken.has(d)) {
            return [];
        }
        taken.add(d);
        return saying(writer, at, d);
    });
}

// The label at `d`: the writer's name and the point's own, then its value; none where that comes to nothing, as a name that is empty does.
function saying({ name, labels: { text: says }, write }: Writer, at: LabelAt, d: DrawnValue): LabelledPoint[] {
    const names = [...(says.includes('series') ? [name] : []), ...(says.includes('name') ? [d.name] : [])].filter(n => n !== '').join(', ');
    const value = says.includes('value') ? write(d.value) : '';
    const text = names === '' ? value : value === '' ? names : `${names}: ${value}`;
    return text === '' ? [] : [Object.freeze({ at, height: d.height, from: d.from, to: d.to, point: d.point, text, side: d.side(at), atBar: d.atBar(at) })];
}

// What a label of `value` at `x` is of: the value, or its share of the whole there.
const shareOf = (wholes: LabelledDrawing['wholes'], value: ChartValue, x: number): ChartValue =>
    (wholes === undefined ? value : toNumber(value) / defined(wholes.get(x), 'a whole where the stack stands') + 0);

// An Amount's or a Change's bars drawn from `from` to `to`, by position: each at its end, or at its middle in a Stack (ADR-0817).
function barValues(s: ChartSeries, axis: ChartAxis, bars: readonly DrawnBar[], stacked: boolean, wholes: LabelledDrawing['wholes'], from: number, to: number): DrawnValue[] {
    // A sum has no value of its own: it is what the walk came to.
    const steps = s.kind === 'change' ? new Map(walkOf(s).map(step => [step.point, step.value] as const)) : undefined;
    return bars.filter(b => b.x >= from && b.x <= to).toSorted((a, b) => a.x - b.x).map(b => {
        const p = elementAt(s.points, b.point);
        const own = steps === undefined ? p.y : steps.get(b.point);
        if (own === null || own === undefined) {
            throw new Error(`A bar of '${s.id}' has no value.`);
        }
        const value = shareOf(wholes, own, b.x);
        const side = s.mirrored || b.end < b.base ? 'below' : 'above';
        return {
            height: stacked ? (b.base + b.end) / 2 : b.end, from: b.x, to: b.x, point: b.point, value, name: pointName(s, axis, p),
            rank: b.role === 'total' ? null : toNumber(value), side: () => side, atBar: () => (stacked ? 'middle' : 'end'),
        };
    });
}

// A stacked Level's values where its Stack stands from `from` to `to`: each in the middle of its area, the last one at the plot's right where there is
// room for it (ADR-0900).
function areaValues(s: ChartSeries, axis: ChartAxis, { points }: StandingLevel, inside: boolean, wholes: LabelledDrawing['wholes'], from: number, to: number): DrawnValue[] {
    return points.filter(p => p.own && p.x >= from && p.x <= to).map(p => ({ ...p, value: shareOf(wholes, p.value, p.x) })).map(({ x, base, end, point, value }) => ({
        height: (base + end) / 2, from: x, to: x, point, value, name: pointName(s, axis, elementAt(s.points, point)), rank: toNumber(value),
        side: at => (at === 'last' && !inside ? 'right' : end < base ? 'below' : 'above'), atBar: at => (at === 'last' && !inside ? null : 'middle'),
    }));
}

// Outside the bend of a line, where it runs through neither side; an amount or a rate on its zero's far side.
function sideOf(s: ChartSeries, heights: readonly number[], i: number): LabelSide {
    const height = elementAt(heights, i);
    if (s.kind !== 'level') {
        return s.kind !== 'observation' && height < 0 ? 'below' : 'above';
    }
    const beside = [heights[i - 1], heights[i + 1]].filter(h => h !== undefined);
    return beside.some(h => h > height) && beside.every(h => h >= height) ? 'below' : 'above';
}

// The values drawn from `from` to `to` that are `shown`: a point where it stands, a step over its interval where the whole of it is drawn.
function drawnValues(s: ChartSeries, axis: ChartAxis, from: number, to: number, shown: (height: number) => boolean): DrawnValue[] {
    const stepped = s.kind === 'rateOverInterval' || s.kind === 'amountPerPeriod';
    const drawn = s.points.flatMap((p, i) => {
        if (p.y === null) {
            return [];
        }
        // A step at the data's edge has no interval and is a mark of its own.
        const [a, b] = stepped && (s.step === 'preceding' ? i > 0 : i < s.points.length - 1) ? stepInterval(s, i) : [p.x, p.x];
        const height = a === b ? toNumber(p.y) : stepHeight(s, axis, i);
        return a >= from && b <= to && shown(height) ? [{ height, from: a, to: b, point: i, value: p.y, name: pointName(s, axis, p) }] : [];
    });
    const heights = drawn.map(d => d.height);
    return drawn.map((d, i) => ({
        ...d, rank: d.height, atBar: () => null,
        side: at => {
            switch (at) {
                case 'highest':
                    return 'above';
                case 'lowest':
                    return 'below';
                case 'last':
                    // The end of a line that runs down is at the plot's foot, where the axis' figures are (ADR-0817).
                    return s.kind === 'level' && !axis.down ? 'right' : sideOf(s, heights, i);
                case 'first':
                case 'all':
                    return sideOf(s, heights, i);
                default:
                    return unreachable(at);
            }
        },
    }));
}

/** A label to place, in pixels. */
export interface LabelToPlace {
    /** The point it stands beside. */
    readonly label: LabelledPoint;
    /** The side it is tried at first: the point's own, turned where the axis runs down. */
    readonly side: LabelSide;
    /** The point's place across. */
    readonly x: number;
    /** Its height. */
    readonly y: number;
    /** How far what is drawn at the point reaches up and down from it. */
    readonly reach: number;
    /** How far it reaches to each side. */
    readonly across: number;
    /** The bar it stands at the end or in the middle of (ADR-0817), or `null`. */
    readonly bar: Rect | null;
}

/** A line from a point to its label, where the label had to stand away from it. */
export interface LabelLeader {
    /** Its start across, at the point. */
    readonly x1: number;
    /** Its start's height. */
    readonly y1: number;
    /** Its end across, at the label. */
    readonly x2: number;
    /** Its end's height. */
    readonly y2: number;
}

/** A label written beside a point of a series (ADR-0813), or past the end of a Stack (ADR-0817), in pixels. */
export interface PlacedLabel {
    /** The series' identity, or `null` for a Stack's total. */
    readonly seriesId: string | null;
    /** The Stack whose total it says, or `null` for a series' value. */
    readonly stack: string | null;
    /** The index of the series' point, or -1 for a candle's price and a Stack's total. */
    readonly point: number;
    /** What it says. */
    readonly text: string;
    /** Where the text starts, is centred or ends, as `anchor` says. */
    readonly x: number;
    /** The middle of the text's height. */
    readonly y: number;
    /** Which part of the text stands at `x`. */
    readonly anchor: 'start' | 'middle' | 'end';
    /** The line from its point, where it had to stand away from it, or `null`. */
    readonly leader: LabelLeader | null;
    /** The box of the chart's background it is written on where it stands inside a bar (ADR-0817), or `null`. */
    readonly tag: Box | null;
}

/** The labels a series, or a Stack, asks for in one panel, ready to place. */
export interface AskedLabels {
    /** The series' or the Stack's name. */
    readonly name: string;
    /** The series, or `null` for a Stack. */
    readonly series: ChartSeries | null;
    /** Its labels, in the order they are placed. */
    readonly labels: readonly LabelToPlace[];
}

/** What a panel's labels are placed in. */
export interface LabelRoom {
    /** The panel's plot. */
    readonly plot: Box;
    /** Everything its series draw, which a label crosses as little of as it can. */
    readonly drawn: DrawnColumns;
    /** Its series' marks and the points labelled, which no label covers. */
    readonly marks: DrawnColumns;
    /** Its bars, no longer one of which a bar's label stands over (ADR-0817). */
    readonly bars: DrawnColumns;
    /** Places other labels among those at the points a series names, before any series' `all`, and answers their boxes. */
    readonly between: (taken: readonly Rect[]) => readonly Rect[];
    /** The width at the plot's right that a last value may take; 0 where an axis or nothing stands there. */
    readonly end: number;
    /** Whether a last value stands beside its point even at the plot's right, as on categories. */
    readonly beside: boolean;
    /** A label's height. */
    readonly lineHeight: number;
    /** A label's estimated width. */
    readonly textWidth: (text: string) => number;
}

/** A panel's labels as placed. */
export interface PlacedLabels {
    /** The labels that found a place. */
    readonly labels: readonly PlacedLabel[];
    /** The width the last values would take at the plot's right, which the next layout gives them; 0 where none asks. */
    readonly end: number;
    /** How each series' labels fared, which the Notes say. */
    readonly counts: readonly LabelCount[];
}

/** How a series' or a Stack's labels fared. */
export interface LabelCount {
    /** The series' or the Stack's name. */
    readonly name: string;
    /** The series, or `null` for a Stack. */
    readonly series: ChartSeries | null;
    /** How many it asked for, without its `all` where none of that is drawn. */
    readonly asked: number;
    /** How many of those found no place. */
    readonly left: number;
    /** Whether its `all` did not fit, and none of it is drawn. */
    readonly none: boolean;
}

/**
 * What the Notes say of a chart's labels: those left out, and those not drawn at all. An Amount per period, of which `perPeriod` are the chart's, is drawn
 * by its amount a year, and the Notes say that of each, with what its label is beside it.
 */
export function labelNotes(counts: readonly LabelCount[], perPeriod: readonly ChartSeries[]): string[] {
    const notes: string[] = [];
    const left = counts.filter(c => c.left > 0);
    if (left.length > 0) {
        notes.push(`Labels left out, which would lie over another label or a mark: ${left.map(c => `${c.name} ${grouped(c.left)} of ${grouped(c.asked)}`).join(', ')}.`);
    }
    const none = counts.filter(c => c.none);
    if (none.length > 0) {
        notes.push(`Labels at all points do not fit and are not drawn: ${none.map(c => c.name).join(', ')}. Narrow the range or widen the chart.`);
    }
    // Its height is divided by its interval (ADR-0253), and its label is not.
    const labelled = new Set(counts.filter(c => c.asked > c.left && c.series?.pointLabels?.text.includes('value') === true).map(c => c.series));
    for (const [series, says] of [
        [perPeriod.filter(s => !labelled.has(s)), 'the height is the amount a year'],
        [perPeriod.filter(s => labelled.has(s)), 'a label is the amount, and its height the amount a year'],
    ] as const) {
        if (series.length > 0) {
            notes.push(`${series.map(s => s.name).join(', ')}: ${says}.`);
        }
    }
    return notes;
}

/** A box by its edges, in pixels. */
export interface Rect {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

interface Place {
    readonly rect: Rect;
    // How far it stands from its own point's mark.
    readonly clear: number;
    readonly x: number;
    readonly y: number;
    readonly anchor: PlacedLabel['anchor'];
    // Whether it is inside a bar, on a tag of its own.
    readonly tagged: boolean;
}

/** What is drawn in a panel, by the pixel column it is drawn in: its lines, which a label crosses as little as it can, or its marks, which it never covers. */
export class DrawnColumns {
    readonly #left: number;
    // Each column's strokes, as the top and the bottom of each in turn.
    readonly #columns: readonly number[][];

    /** The columns of `plot`, with nothing drawn in them. */
    constructor(plot: Box) {
        this.#left = plot.x;
        this.#columns = Array.from({ length: Math.max(1, Math.ceil(plot.width)) }, () => []);
    }

    #stroke(column: number, y0: number, y1: number): void {
        this.#columns[column]?.push(Math.min(y0, y1), Math.max(y0, y1));
    }

    /** A line through `points`. */
    line(points: readonly DrawnPoint[]): void {
        for (let i = 1; i < points.length; i++) {
            const [a, b] = [elementAt(points, i - 1), elementAt(points, i)];
            const [p, q] = a.x <= b.x ? [a, b] : [b, a];
            const at = (x: number): number => (q.x === p.x ? q.y : p.y + (q.y - p.y) * (x - p.x) / (q.x - p.x));
            for (let c = Math.floor(p.x - this.#left); c <= Math.floor(q.x - this.#left); c++) {
                this.#stroke(c, c <= p.x - this.#left ? p.y : at(this.#left + c), c + 1 >= q.x - this.#left ? q.y : at(this.#left + c + 1));
            }
        }
    }

    /** A box, as a marker's or a candle's body. */
    box(x0: number, y0: number, x1: number, y1: number): void {
        for (let c = Math.floor(x0 - this.#left); c <= Math.floor(x1 - this.#left); c++) {
            this.#stroke(c, y0, y1);
        }
    }

    /** How many strokes a box crosses, one a column, its top and its bottom drawn in by `inset`, where a line of text has no ink. */
    crossed(rect: Rect, inset: number): number {
        let count = 0;
        for (let c = Math.floor(rect.left - this.#left); c <= Math.floor(rect.right - this.#left); c++) {
            const strokes = this.#columns[c];
            if (strokes === undefined) {
                continue;
            }
            for (let i = 0; i < strokes.length; i += 2) {
                if (elementAt(strokes, i) < rect.bottom - inset && elementAt(strokes, i + 1) > rect.top + inset) {
                    count++;
                }
            }
        }
        return count;
    }
}

// What no other mark may stand in, so a label is read as its own point's: the label, and beside a point as far around it as that
// point is, and twice as far above and below, where a label is looked for first. Its own mark lies just outside.
const cleared = ({ rect, clear }: Place): Rect =>
    ({ left: rect.left - clear + 1, top: rect.top - 2 * clear + 0.5, right: rect.right + clear - 1, bottom: rect.bottom + 2 * clear - 0.5 });

// Where a label of `width` stands on a side of its point, or `undefined` where that is not inside the plot. Above and below it is
// moved in from the plot's edge, still over its point.
function besidePoint(l: LabelToPlace, side: LabelSide, width: number, plot: Box, height: number, gap: number): Place | undefined {
    const right = plot.x + plot.width;
    const upright = side === 'above' || side === 'below';
    const y = side === 'above' ? l.y - l.reach - height / 2 : side === 'below' ? l.y + l.reach + height / 2 : l.y;
    const left = side === 'right' ? l.x + l.across + gap : side === 'left' ? l.x - l.across - gap - width
        : Math.min(Math.max(l.x - width / 2, plot.x), right - width);
    const rect = { left, top: y - height / 2, right: left + width, bottom: y + height / 2 };
    // Not for a hundredth of a pixel the axis' room was rounded by.
    const slack = 0.01;
    return rect.left < plot.x - slack || rect.right > right + slack || rect.top < plot.y - slack || rect.bottom > plot.y + plot.height + slack ? undefined
        : { rect, clear: upright ? 0 : gap, x: upright ? left + width / 2 : side === 'right' ? left : rect.right, y, anchor: upright ? 'middle' : side === 'right' ? 'start' : 'end', tagged: false };
}

// Which way each side lies from a point, in pixels.
const towards: Readonly<Record<LabelSide, readonly [x: number, y: number]>> = { above: [0, -1], below: [0, 1], left: [-1, 0], right: [1, 0] };

// Where a bar's label stands (ADR-0817): past its end where no longer bar stands under it, else inside at its end; a Stack's total past its
// end alone, and a Stack's part's in its middle. `undefined` where none of them is free, or holds the whole of it.
function atBar(l: LabelToPlace, bar: Rect, width: number, { plot, bars, lineHeight }: LabelRoom, free: (place: Place) => boolean): Place | undefined {
    const height = labelHeight(lineHeight);
    // Inside a bar its tag reaches a little to each side of the text.
    const reaches = (tagged: boolean): number => (width + (tagged ? lineHeight / 3 : 0)) / 2;
    const centred = (x: number, y: number, tagged: boolean): Place => {
        const across = reaches(tagged);
        return { rect: { left: x - across, top: y - height / 2, right: x + across, bottom: y + height / 2 }, clear: 0, x, y, anchor: 'middle', tagged };
    };
    const [x, y] = [(bar.left + bar.right) / 2, (bar.top + bar.bottom) / 2];
    const [dx, dy] = towards[l.side];
    // The whole of it inside the bar, and a pixel from the bar's two ends, which are marks.
    const inBar = ({ rect: r }: Place): boolean => r.left >= bar.left + Math.abs(dx) && r.right <= bar.right - Math.abs(dx)
        && r.top >= bar.top + Math.abs(dy) && r.bottom <= bar.bottom - Math.abs(dy);
    if (l.label.atBar === 'middle') {
        const middle = centred(x, y, true);
        return inBar(middle) && free(middle) ? middle : undefined;
    }
    // The bar's own edges, so that the bar does not stand past its own end by a rounding.
    const [endX, endY] = [dx > 0 ? bar.right : dx < 0 ? bar.left : x, dy > 0 ? bar.bottom : dy < 0 ? bar.top : y];
    const away = (tagged: boolean): number => l.reach + (dx === 0 ? height / 2 : reaches(tagged));
    // At the plot's edge it is moved in, still over its bar.
    const past = dx === 0 ? centred(Math.min(Math.max(endX, plot.x + width / 2), plot.x + plot.width - width / 2), endY + dy * away(false), false)
        : centred(endX + dx * away(false), Math.min(Math.max(endY, plot.y + height / 2), plot.y + plot.height - height / 2), false);
    // From its far edge to the bar's end, a pixel beyond the bar's own last column.
    const { left, top, right, bottom } = past.rect;
    const over = { left: dx > 0 ? endX + 1 : left, top: dy > 0 ? endY : top, right: dx < 0 ? endX - 1 : right, bottom: dy < 0 ? endY : bottom };
    const slack = 0.01;
    const inPlot = left >= plot.x - slack && right <= plot.x + plot.width + slack && top >= plot.y - slack && bottom <= plot.y + plot.height + slack;
    if (inPlot && bars.crossed(over, 0) === 0 && free(past)) {
        return past;
    }
    const inside = centred(endX - dx * away(true), endY - dy * away(true), true);
    return l.label.atBar === 'end' && inBar(inside) && free(inside) ? inside : undefined;
}

/**
 * Heights moved apart to a `step` each, in their order and together as little as it takes, from `top` to `bottom`. Heights
 * that crowd are moved as one about their middle, so none is moved by where the others are listed.
 */
export function spread(heights: readonly number[], step: number, top: number, bottom: number): number[] {
    const ordered = heights.map((y, i) => ({ y, i })).toSorted((a, b) => (a.y === b.y ? a.i - b.i : a.y - b.y));
    const crowds: { sum: number; count: number }[] = [];
    ordered.forEach(({ y }, k) => {
        let crowd = { sum: y - k * step, count: 1 };
        for (let before = crowds.at(-1); before !== undefined && before.sum / before.count > crowd.sum / crowd.count; before = crowds.at(-1)) {
            crowds.pop();
            crowd = { sum: before.sum + crowd.sum, count: before.count + crowd.count };
        }
        crowds.push(crowd);
    });
    const most = Math.max(top, bottom - (heights.length - 1) * step);
    const moved = heights.map(() => 0);
    let k = 0;
    for (const crowd of crowds) {
        for (let n = 0; n < crowd.count; n++, k++) {
            moved[elementAt(ordered, k).i] = Math.min(Math.max(crowd.sum / crowd.count, top), most) + k * step;
        }
    }
    return moved;
}

const sides: Readonly<Record<LabelSide, readonly LabelSide[]>> = {
    above: ['above', 'below', 'right', 'left'],
    below: ['below', 'above', 'right', 'left'],
    right: ['right', 'above', 'below', 'left'],
    left: ['left', 'above', 'below', 'right'],
};

// The most the last values may take at the plot's right, of the width they share with it.
const widestEnd = 0.5;

/** Whether two labels' boxes lie over one another, or closer than `gap` beside one another. */
export const overlaps = (a: Rect, b: Rect, gap: number): boolean => a.right + gap > b.left && b.right + gap > a.left && a.bottom > b.top && b.bottom > a.top;

/** The height a label keeps free of others: a line of text without the space between lines. */
export const labelHeight = (lineHeight: number): number => lineHeight * 0.8;

/**
 * Places a panel's labels: the last values at the plot's right where there is room for them, and every other one
 * on the side of its point where it covers no mark and no label already placed, and crosses the fewest lines. A label
 * that finds no place is left out and counted; less than half of an `all` is none of it, but in a Stack.
 */
export function placeLabels(asked: readonly AskedLabels[], room: LabelRoom): PlacedLabels {
    const { plot, drawn, lineHeight: lh, textWidth } = room;
    const gap = lh / 4;
    const right = plot.x + plot.width;
    const rects: Rect[] = [];
    const labels = new Map<LabelToPlace, PlacedLabel>();
    const all = asked.flatMap(from => from.labels.map(l => ({ from, l, width: textWidth(l.label.text) })));
    const written = ({ name, series }: AskedLabels, { label }: LabelToPlace, at: Pick<PlacedLabel, 'x' | 'y' | 'anchor' | 'leader' | 'tag'>): PlacedLabel =>
        Object.freeze({ seriesId: series === null ? null : series.id, stack: series === null ? name : null, point: label.point, text: label.text, ...at });
    // The last values that have no room beside their points inside the plot: all of them at its right, or none.
    const outside = all.filter(({ l, width }) => l.label.at === 'last' && l.bar === null && l.side === 'right' && !room.beside && l.x + l.across + gap + width > right);
    const widest = lh + greatest([0, ...outside.map(e => e.width)]);
    const atEnd = widest <= (plot.width + room.end) * widestEnd ? outside : [];
    const end = atEnd.length === 0 ? 0 : widest;
    const ends = atEnd.filter(e => lh + e.width <= room.end).slice(0, Math.floor(plot.height / lh) + 1);
    const heights = spread(ends.map(e => e.l.y), lh, plot.y, plot.y + plot.height);
    const away = (l: LabelToPlace, y: number): boolean => Math.abs(y - l.y) > lh / 2;
    // Room for a leader's slope, where one is drawn.
    const x = right + (ends.some((e, i) => away(e.l, elementAt(heights, i))) ? lh : lh / 2);
    heights.forEach((y, i) => {
        const { from, l } = elementAt(ends, i);
        const start = l.x + l.across;
        const leader = away(l, y) || x - start > lh ? Object.freeze({ x1: start, y1: l.y, x2: x - lh / 8, y2: y }) : null;
        labels.set(l, written(from, l, { x, y, anchor: 'start', leader, tag: null }));
    });

    const free = (at: Place): boolean => room.marks.crossed(cleared(at), 0) === 0 && !rects.some(r => overlaps(r, at.rect, gap));
    // On the side of its point where it crosses the fewest lines.
    const beside = (l: LabelToPlace, width: number): Place | undefined => {
        const best = sides[l.side].map(side => besidePoint(l, side, width, plot, labelHeight(lh), gap))
            .filter(c => c !== undefined)
            .filter(free)
            .map(place => ({ place, crossed: drawn.crossed(place.rect, lh / 8) }));
        const [first] = best;
        return first === undefined ? undefined : best.reduce((a, b) => (b.crossed < a.crossed ? b : a), first).place;
    };
    const place = (from: AskedLabels, l: LabelToPlace, width: number): boolean => {
        const chosen = l.bar === null ? beside(l, width) : atBar(l, l.bar, width, room, free);
        if (chosen === undefined) {
            return false;
        }
        const { rect, x: at, y, anchor, tagged } = chosen;
        rects.push(rect);
        labels.set(l, written(from, l, {
            x: at, y, anchor, leader: null,
            tag: tagged ? Object.freeze({ x: rect.left, y: rect.top, width: rect.right - rect.left, height: rect.bottom - rect.top }) : null,
        }));
        return true;
    };
    const counts: LabelCount[] = [];
    // Where the plot's height holds no more ends, the rest are left out and not written over the lines.
    const asPoints = all.filter(e => e.l.label.at !== 'all' && !labels.has(e.l) && !(ends.length > 0 && atEnd.includes(e)));
    for (const at of placing) {
        for (const { from, l, width } of asPoints.filter(e => e.l.label.at === at)) {
            place(from, l, width);
        }
    }
    rects.push(...room.between(rects));
    for (const from of asked) {
        const { name, series, labels: own } = from;
        const every = all.filter(e => e.from === from && e.l.label.at === 'all');
        // More labels than the plot could hold of one digit each are not tried one by one.
        const fits = (series === null || series.thinned.length === 0) && every.length <= 4 * plot.width * plot.height / (lh * lh);
        const before = rects.length;
        const placed = every.filter(e => fits && place(from, e.l, e.width));
        // A Stack's parts without one are the thin ones, which the chart shows (ADR-0817).
        const none = placed.length < (every.some(e => e.l.label.atBar === 'middle') ? 1 : every.length / 2);
        if (none) {
            rects.length = before;
            placed.forEach(e => labels.delete(e.l));
        }
        const counted = own.filter(l => !none || l.label.at !== 'all');
        counts.push(Object.freeze({ name, series, asked: counted.length, left: counted.filter(l => !labels.has(l)).length, none }));
    }
    return Object.freeze({ labels: Object.freeze(all.flatMap(({ l }) => { const p = labels.get(l); return p === undefined ? [] : [p]; })), end, counts: Object.freeze(counts) });
}
