// The labels a series writes beside its points (ADR-0813): which points it names, what each label says, where each
// stands so that none lies over another, and what the Notes say of those left out. The port of the C# engine's
// `PointLabelling`, held to it by the shared cases under tests/cases/chart/.
import type { Box } from './metrics';
import type { ChartAxis, ChartPoint, ChartSeries, ChartValue, LabelAt } from './model';
import { defined, elementAt, unreachable } from './must';
import { grouped } from './invariant-text';
import { firstBy, greatest } from './numbers';
import type { DrawnCandle } from './price-ranges';
import { stepHeight, stepInterval, type DrawnPoint } from './series-drawing';
import { toNumber, writeObject, writePosition, writeValue } from './values';

/** Why a series cannot carry the labels it asks for, or `undefined`. */
export function pointLabelsRefusal(s: ChartSeries, axis: ChartAxis): string | undefined {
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
    if (s.kind === 'amount' || s.kind === 'change') {
        return `'${s.name}' asks for Point Labels, and is drawn as bars, which carry none yet: the tooltip and the table say each value.`;
    }
    if (axis.down) {
        return `'${s.name}' asks for Point Labels, and the axis runs down, where none are placed yet: the tooltip and the table say each value.`;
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

/** What the tooltip's heading and a label call a point: its name, a node's key, or its position as the axis writes it (ADR-0290, ADR-0321). */
export function pointName(s: ChartSeries, axis: ChartAxis, p: ChartPoint): string {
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
    /** The index of the series' point, or -1 for a candle's price. */
    readonly point: number;
    /** What the label says. */
    readonly text: string;
    /** The side it is tried at first. */
    readonly side: LabelSide;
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
}

/**
 * The points of `s` that carry a label, in the order they are placed: among those drawn from `from` to `to` whose
 * height is `shown`, so narrowing the chart moves its labels with it. A point named twice carries one label.
 */
export function labelledPoints(s: ChartSeries, axis: ChartAxis, candles: readonly DrawnCandle[], from: number, to: number,
    shown: (height: number) => boolean): LabelledPoint[] {
    const labels = s.pointLabels;
    if (labels === undefined) {
        return [];
    }
    const asked = placing.filter(at => labels.at.includes(at));
    const found: (readonly [at: LabelAt, value: DrawnValue, side: LabelSide])[] = [];
    if (s.kind === 'priceRange') {
        const inside = candles.filter(c => c.from >= from && c.to <= to);
        const price = (c: DrawnCandle, value: number): DrawnValue => ({
            height: value, from: c.from, to: c.to, point: -1, value,
            name: c.from === c.to ? writePosition(axis, c.from) : `${writePosition(axis, c.from)} – ${writePosition(axis, c.to)}`,
        });
        for (const at of inside.length === 0 ? [] : asked) {
            if (at === 'highest') {
                const c = firstBy(inside, k => k.high, (a, b) => a > b);
                found.push([at, price(c, c.high), 'above']);
            } else if (at === 'lowest') {
                const c = firstBy(inside, k => k.low, (a, b) => a < b);
                found.push([at, price(c, c.low), 'below']);
            } else {
                const c = elementAt(inside, at === 'first' ? 0 : inside.length - 1);
                found.push([at, price(c, c.close), at === 'first' ? 'left' : 'right']);
            }
        }
        return found.filter(([, d]) => shown(d.height)).flatMap(([at, d, side]) => saying(s, at, d, side));
    }

    const drawn = drawnValues(s, axis, from, to).filter(d => shown(d.height));
    if (drawn.length === 0) {
        return [];
    }
    for (const at of asked) {
        switch (at) {
            case 'first':
                found.push([at, elementAt(drawn, 0), sideOf(s, drawn, 0)]);
                break;
            case 'last':
                found.push([at, elementAt(drawn, drawn.length - 1), s.kind === 'level' ? 'right' : sideOf(s, drawn, drawn.length - 1)]);
                break;
            case 'highest':
                found.push([at, firstBy(drawn, d => d.height, (a, b) => a > b), 'above']);
                break;
            case 'lowest':
                found.push([at, firstBy(drawn, d => d.height, (a, b) => a < b), 'below']);
                break;
            case 'all':
                found.push(...drawn.map((d, i) => [at, d, sideOf(s, drawn, i)] as const));
                break;
            default:
                return unreachable(at);
        }
    }
    const taken = new Set<number>();
    return found.flatMap(([at, d, side]) => {
        if (taken.has(d.point)) {
            return [];
        }
        taken.add(d.point);
        return saying(s, at, d, side);
    });
}

// The label at `d`: the series' name and the point's own, then its value; none where that comes to nothing, as a name that is empty does.
function saying(s: ChartSeries, at: LabelAt, d: DrawnValue, side: LabelSide): LabelledPoint[] {
    const says = defined(s.pointLabels, `the labels of '${s.id}'`).text;
    const names = [...(says.includes('series') ? [s.name] : []), ...(says.includes('name') ? [d.name] : [])].filter(n => n !== '').join(', ');
    const value = says.includes('value') ? writeValue(s, d.value) : '';
    const text = names === '' ? value : value === '' ? names : `${names}: ${value}`;
    return text === '' ? [] : [Object.freeze({ at, height: d.height, from: d.from, to: d.to, point: d.point, text, side })];
}

// Outside the bend of a line, where it runs through neither side; an amount or a rate on its zero's far side.
function sideOf(s: ChartSeries, drawn: readonly DrawnValue[], i: number): LabelSide {
    const { height } = elementAt(drawn, i);
    if (s.kind !== 'level') {
        return s.kind !== 'observation' && height < 0 ? 'below' : 'above';
    }
    const beside = [drawn[i - 1], drawn[i + 1]].flatMap(o => (o === undefined ? [] : [o.height]));
    return beside.some(h => h > height) && beside.every(h => h >= height) ? 'below' : 'above';
}

// The values drawn from `from` to `to`: a point where it stands, a step over its interval where the whole of it is drawn.
function drawnValues(s: ChartSeries, axis: ChartAxis, from: number, to: number): DrawnValue[] {
    const stepped = s.kind === 'rateOverInterval' || s.kind === 'amountPerPeriod';
    return s.points.flatMap((p, i): DrawnValue[] => {
        if (p.y === null) {
            return [];
        }
        // A step at the data's edge has no interval and is a mark of its own.
        const [a, b] = stepped && (s.step === 'preceding' ? i > 0 : i < s.points.length - 1) ? stepInterval(s, i) : [p.x, p.x];
        return a >= from && b <= to
            ? [{ height: a === b ? toNumber(p.y) : stepHeight(s, axis, i), from: a, to: b, point: i, value: p.y, name: pointName(s, axis, p) }] : [];
    });
}

/** A label to place, in pixels. */
export interface LabelToPlace {
    /** The point it stands beside. */
    readonly label: LabelledPoint;
    /** The point's place across. */
    readonly x: number;
    /** Its height. */
    readonly y: number;
    /** How far what is drawn at the point reaches up and down from it. */
    readonly reach: number;
    /** How far it reaches to each side. */
    readonly across: number;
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

/** A label written beside a point of a series (ADR-0813), in pixels. */
export interface PlacedLabel {
    /** The series' identity. */
    readonly seriesId: string;
    /** The index of the series' point, or -1 for a candle's price. */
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
}

/** The labels a series asks for in one panel, ready to place. */
export interface SeriesLabels {
    /** The series. */
    readonly series: ChartSeries;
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

/** How a series' labels fared. */
export interface LabelCount {
    /** The series. */
    readonly series: ChartSeries;
    /** How many it asked for, without its `all` where none of that is drawn. */
    readonly asked: number;
    /** How many of those found no place. */
    readonly left: number;
    /** Whether its `all` did not fit, and none of it is drawn. */
    readonly none: boolean;
}

/** What the Notes say of a chart's labels: those left out, those not drawn at all, and what an amount's label is beside its height. */
export function labelNotes(counts: readonly LabelCount[]): string[] {
    const notes: string[] = [];
    const left = counts.filter(c => c.left > 0);
    if (left.length > 0) {
        notes.push(`Labels left out, which would lie over another label or a mark: ${left.map(c => `${c.series.name} ${grouped(c.left)} of ${grouped(c.asked)}`).join(', ')}.`);
    }
    const none = counts.filter(c => c.none);
    if (none.length > 0) {
        notes.push(`Labels at all points do not fit and are not drawn: ${none.map(c => c.series.name).join(', ')}. Narrow the range or widen the chart.`);
    }
    // Its height is divided by its interval (ADR-0253), and its label is not.
    const amounts = counts.filter(c => c.series.kind === 'amountPerPeriod' && c.asked > c.left && defined(c.series.pointLabels, 'the labels').text.includes('value'));
    if (amounts.length > 0) {
        notes.push(`${amounts.map(c => c.series.name).join(', ')}: a label is the amount, and its height the amount a year.`);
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
        : { rect, clear: upright ? 0 : gap, x: upright ? left + width / 2 : side === 'right' ? left : rect.right, y, anchor: upright ? 'middle' : side === 'right' ? 'start' : 'end' };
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
 * that finds no place is left out and counted; less than half of an `all` is none of it.
 */
export function placeLabels(asked: readonly SeriesLabels[], room: LabelRoom): PlacedLabels {
    const { plot, drawn, lineHeight: lh, textWidth } = room;
    const gap = lh / 4;
    const right = plot.x + plot.width;
    const rects: Rect[] = [];
    const labels = new Map<LabelToPlace, PlacedLabel>();
    const all = asked.flatMap(a => a.labels.map(l => ({ series: a.series, l, width: textWidth(l.label.text) })));
    // The last values that have no room beside their points inside the plot: all of them at its right, or none.
    const outside = all.filter(({ l, width }) => l.label.at === 'last' && l.label.side === 'right' && !room.beside && l.x + l.across + gap + width > right);
    const widest = lh + greatest([0, ...outside.map(e => e.width)]);
    const atEnd = widest <= (plot.width + room.end) * widestEnd ? outside : [];
    const end = atEnd.length === 0 ? 0 : widest;
    const ends = atEnd.filter(e => lh + e.width <= room.end).slice(0, Math.floor(plot.height / lh) + 1);
    const heights = spread(ends.map(e => e.l.y), lh, plot.y, plot.y + plot.height);
    const away = (l: LabelToPlace, y: number): boolean => Math.abs(y - l.y) > lh / 2;
    // Room for a leader's slope, where one is drawn.
    const x = right + (ends.some((e, i) => away(e.l, elementAt(heights, i))) ? lh : lh / 2);
    heights.forEach((y, i) => {
        const { series, l } = elementAt(ends, i);
        const start = l.x + l.across;
        const leader = away(l, y) || x - start > lh ? Object.freeze({ x1: start, y1: l.y, x2: x - lh / 8, y2: y }) : null;
        labels.set(l, Object.freeze({ seriesId: series.id, point: l.label.point, text: l.label.text, x, y, anchor: 'start', leader }));
    });

    const place = (series: ChartSeries, l: LabelToPlace, width: number): boolean => {
        const best = sides[l.label.side].map(side => besidePoint(l, side, width, plot, labelHeight(lh), gap))
            .filter(c => c !== undefined)
            .filter(c => room.marks.crossed(cleared(c), 0) === 0 && !rects.some(r => overlaps(r, c.rect, gap)))
            .map(c => ({ ...c, crossed: drawn.crossed(c.rect, lh / 8) }));
        const [first] = best;
        if (first === undefined) {
            return false;
        }
        const chosen = best.reduce((a, b) => (b.crossed < a.crossed ? b : a), first);
        rects.push(chosen.rect);
        labels.set(l, Object.freeze({ seriesId: series.id, point: l.label.point, text: l.label.text, x: chosen.x, y: chosen.y, anchor: chosen.anchor, leader: null }));
        return true;
    };
    const counts: LabelCount[] = [];
    // Where the plot's height holds no more ends, the rest are left out and not written over the lines.
    const named = all.filter(e => e.l.label.at !== 'all' && !labels.has(e.l) && !(ends.length > 0 && atEnd.includes(e)));
    for (const at of placing) {
        for (const { series, l, width } of named.filter(e => e.l.label.at === at)) {
            place(series, l, width);
        }
    }
    rects.push(...room.between(rects));
    for (const { series, labels: own } of asked) {
        const every = all.filter(e => e.series === series && e.l.label.at === 'all');
        // More labels than the plot could hold of one digit each are not tried one by one.
        const fits = series.thinned.length === 0 && every.length <= 4 * plot.width * plot.height / (lh * lh);
        const before = rects.length;
        const placed = every.filter(e => fits && place(series, e.l, e.width));
        const none = every.length > 0 && placed.length * 2 < every.length;
        if (none) {
            rects.length = before;
            placed.forEach(e => labels.delete(e.l));
        }
        const counted = own.filter(l => !none || l.label.at !== 'all');
        counts.push(Object.freeze({ series, asked: counted.length, left: counted.filter(l => !labels.has(l)).length, none }));
    }
    return Object.freeze({ labels: Object.freeze(all.flatMap(({ l }) => { const p = labels.get(l); return p === undefined ? [] : [p]; })), end, counts: Object.freeze(counts) });
}
