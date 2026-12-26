// A Stack of shares drawn round (ADR-0902): a circle at each position, a slice for each series. Where the circles stand, how large they are, where their
// labels and their totals stand, and which slice a point is over. The port of the C# engine's `Round`, held to it by the shared cases under
// tests/cases/chart/.
import { stackAt, type Stack } from './bars';
import type { Box } from './metrics';
import type { ChartAxis, ChartSeries, EventMark, ReferenceLine, RoundShape, SeriesLook } from './model';
import { elementAt } from './must';
import { labelHeight, spread, type PlacedLabel } from './point-labels';
import { withoutShares } from './shares';
import { toNumber } from './values';

/** A slice of a circle (ADR-0902): one series' share of its Stack at the circle's position. */
export interface PlacedSlice {
    /** The series' identity. */
    readonly seriesId: string;
    /** Its look, which fills it. */
    readonly look: SeriesLook;
    /** Where it starts, in turns clockwise from the top. */
    readonly from: number;
    /** Where it ends: `to - from` is its share. */
    readonly to: number;
    /** Whether its value is a forecast (ADR-0812). */
    readonly forecast: boolean;
}

/** A circle: the Stack at one position of the axis (ADR-0902). */
export interface PlacedCircle {
    /** The position. */
    readonly position: number;
    /** Its name as written over it, or `null` where it has none, or it does not fit. */
    readonly name: string | null;
    /** Its centre across, in pixels. */
    readonly x: number;
    /** Its centre down. */
    readonly y: number;
    /** Where the middle of its name stands, down. */
    readonly nameY: number;
    /** Its radius. */
    readonly radius: number;
    /** The radius of a donut's hole; 0 for a pie. */
    readonly hole: number;
    /** Its slices, clockwise; none where the Stack has no shares there, which an empty ring says. */
    readonly slices: readonly PlacedSlice[];
    /** Whether the Stack has shares there. */
    readonly whole: boolean;
}

// A donut's hole, of its radius.
const holeShare = 0.6;

// Where a label may stand in a pie's slice, of its radius: further out than the middle, where the slice is wider, and nearer the centre where the
// circle's edge would cut it.
const labelShares = [0.65, 0.55, 0.45] as const;

// The least a circle is drawn with, in lines of text.
const leastRadius = 1.5;

/** Under how many pixels along its edge a slice is said to be too thin to see: the line between two slices takes one. */
const thinnest = 2;

/** Why a chart cannot be drawn round, or `undefined` (ADR-0902). */
export function roundRefusal(shape: RoundShape, axis: ChartAxis, series: readonly ChartSeries[], lines: readonly ReferenceLine[], marks: readonly EventMark[]): string | undefined {
    const a = `A ${shape}`;
    if (axis.values !== 'labels') {
        return `${a} stands for each name of a labels axis, and this chart's positions are ${axis.values}.`;
    }
    if (axis.down) {
        return `${a} has no axis to run down.`;
    }
    if (axis.opens.length > 0) {
        return `${a}'s positions do not open: a slice is a series, and a circle is every slice of it.`;
    }
    const value = series.find(s => !s.share);
    if (value !== undefined) {
        return `${a} is drawn of shares, and '${value.name}' is none: name the stack it is a part of and draw it as its share.`;
    }
    const mirrored = series.find(s => s.mirrored);
    if (mirrored !== undefined) {
        return `'${mirrored.name}' is mirrored, and ${a.toLowerCase()} has no other side.`;
    }
    const [first] = series;
    const other = series.find(s => first !== undefined && (s.stack !== first.stack || s.panel !== first.panel));
    if (first !== undefined && other !== undefined) {
        return other.stack === first.stack ? `${a} is one panel's, and '${other.name}' is in another than '${first.name}'.`
            : `${a} is of one stack, and this chart has '${String(first.stack)}' and '${String(other.stack)}'.`;
    }
    const [line] = lines;
    if (line !== undefined) {
        return `${a} has no axis for '${line.name}' to stand on.`;
    }
    const [mark] = marks;
    return mark === undefined ? undefined : `${a} has no axis for '${mark.name}' to stand on.`;
}

/** A slice before it is placed, with what its label says, or `null`. */
export interface AskedSlice extends PlacedSlice {
    /** The index of the series' point. */
    readonly point: number;
    /** What its label says. */
    readonly label: string | null;
}

/** A circle before it is placed. */
export interface AskedCircle {
    readonly position: number;
    readonly name: string;
    readonly slices: readonly AskedSlice[];
    readonly whole: boolean;
    /** The total as `stackLabels` writes it, or `null`. */
    readonly total: string | null;
}

/** The slices of `visible` at `x`, each where it stands among every series of the Stack, the hidden ones included (ADR-0901); `undefined` where the Stack has no shares there. */
export function slicesAt(all: Stack, x: number, visible: ReadonlySet<string>): readonly { readonly series: ChartSeries; readonly point: number; readonly from: number; readonly to: number }[] | undefined {
    const at = stackAt(all, x);
    if (at === undefined || withoutShares(at) !== undefined) {
        return undefined;
    }
    const values = all.members.map(s => {
        const point = s.points.findIndex(p => p.x === x);
        const y = s.points[point]?.y;
        return { series: s, point, value: y === undefined || y === null ? 0 : Math.abs(toNumber(y)) };
    });
    const whole = values.reduce((sum, v) => sum + v.value, 0);
    let reached = 0;
    return values.map(({ series, point, value }) => {
        const from = reached / whole;
        reached += value;
        return { series, point, from, to: reached / whole };
    }).filter(s => visible.has(s.series.id));
}

/** The circles of a chart where they stand, with what is written in and beside them. */
export interface PlacedCircles {
    /** The circles, in the order of their positions; none where they do not fit. */
    readonly circles: readonly PlacedCircle[];
    /** The labels of their slices, and their totals. */
    readonly labels: readonly PlacedLabel[];
    /** How many labels each series asked for and how many found no place. */
    readonly counts: ReadonlyMap<string, { readonly asked: number; readonly left: number }>;
    /** How many slices are too thin to see. */
    readonly thin: number;
    /** How many names do not fit over their circles. */
    readonly unnamed: number;
}

interface Grid {
    readonly columns: number;
    readonly rows: number;
    readonly radius: number;
}

const middleOf = (s: Pick<PlacedSlice, 'from' | 'to'>): number => (s.from + s.to) / 2;

/** The point `radius` away from a circle's centre, `turn` turns clockwise from its top. */
export function onCircle({ x, y }: { readonly x: number; readonly y: number }, radius: number, turn: number): readonly [x: number, y: number] {
    return [x + radius * Math.sin(2 * Math.PI * turn), y - radius * Math.cos(2 * Math.PI * turn)];
}

/** Where a point stands around a centre, in turns clockwise from the top. */
export function turnOf(dx: number, dy: number): number {
    const turn = Math.atan2(dx, -dy) / (2 * Math.PI);
    return turn < 0 ? turn + 1 : turn;
}

const isInSlice = (s: Pick<PlacedSlice, 'from' | 'to'>, dx: number, dy: number): boolean => {
    const turn = turnOf(dx, dy);
    return s.to - s.from >= 1 || (turn >= s.from && turn <= s.to);
};

// The middle of a donut's ring, or the places in a pie's slice, the outermost first.
const labelRadii = (radius: number, hole: number): readonly number[] => (hole === 0 ? labelShares.map(s => radius * s) : [(radius + hole) / 2]);

// How far from the centre a box about a slice's middle lies in it whole, its corners and its nearest point to the centre past the hole, or `undefined`.
const placeInside = (s: Pick<PlacedSlice, 'from' | 'to'>, radius: number, hole: number, width: number, height: number): number | undefined =>
    labelRadii(radius, hole).find(away => {
        const [x, y] = onCircle({ x: 0, y: 0 }, away, middleOf(s));
        const near = Math.hypot(Math.max(0, Math.abs(x) - width / 2), Math.max(0, Math.abs(y) - height / 2));
        return near >= hole && [-1, 1].every(i => [-1, 1].every(j => {
            const [dx, dy] = [x + i * width / 2, y + j * height / 2];
            return Math.hypot(dx, dy) <= radius && isInSlice(s, dx, dy);
        }));
    });

/** Places the circles of `asked`, of the Stack `stack`, in `box`, all of one size, the largest at which every one fits (ADR-0902). */
export function placeCircles(stack: string, asked: readonly AskedCircle[], shape: RoundShape, box: Box, lineHeight: number, textWidth: (text: string) => number): PlacedCircles {
    const lh = lineHeight;
    const share = shape === 'donut' ? holeShare : 0;
    const written = asked.flatMap(c => c.slices.flatMap(s => (s.label === null || s.to <= s.from ? [] : [{ slice: s, width: textWidth(s.label) }])));
    const inside = (radius: number, { slice, width }: { readonly slice: AskedSlice; readonly width: number }): number | undefined =>
        placeInside(slice, radius, radius * share, width + lh / 3, labelHeight(lh));
    // The most columns first, so that circles as large in one row as in two stand in one.
    const grid = (head: number, side: number, pole: number): Grid => {
        let best: Grid = { columns: 1, rows: asked.length, radius: -Infinity };
        for (let columns = asked.length; columns > 0; columns--) {
            const rows = Math.ceil(asked.length / columns);
            const width = (box.width - lh * (columns - 1)) / columns;
            const height = (box.height - lh * (rows - 1)) / rows - head;
            const radius = Math.min(width / 2 - side, height / 2 - pole);
            if (radius > best.radius) {
                best = { columns, rows, radius };
            }
        }
        return best;
    };
    const names = asked.some(c => c.name.trim() !== '') ? lh * 1.25 : 0;
    const totals = asked.filter(c => c.total !== null);
    const least = leastRadius * lh;
    // How many labels find a place in circles of a size with room beside them for the labels up to a width.
    const placed = (radius: number, widest: number): number => written.filter(l => l.width <= widest || inside(radius, l) !== undefined).length;
    // The circles with room beside them for the labels up to one width, the one that places the most of them; the larger circles where two place as many.
    // For labels the circles give way by no more than half their size.
    const layOut = (head: number): { readonly grid: Grid; readonly side: number; readonly pole: number } => {
        const bare = grid(head, 0, 0);
        let best = { grid: bare, side: 0, pole: 0 };
        let most = placed(bare.radius, -Infinity);
        for (const widest of new Set(written.map(l => l.width))) {
            const laid = grid(head, widest + lh, lh);
            const count = laid.radius < Math.max(least, bare.radius / 2) ? -1 : placed(laid.radius, widest);
            if (count > most || (count === most && laid.radius > best.grid.radius)) {
                best = { grid: laid, side: widest + lh, pole: lh };
                most = count;
            }
        }
        return best;
    };
    // A total stands in the hole where every one of the chart's fits there, and under the names otherwise.
    const holesHold = (radius: number): boolean => share > 0 && totals.every(c => Math.hypot((c.total === null ? 0 : textWidth(c.total)) / 2, lh / 2) + lh / 4 <= radius * share);
    let head = names;
    let laid = layOut(head);
    const under = totals.length > 0 && !holesHold(laid.grid.radius);
    if (under) {
        head += lh;
        laid = layOut(head);
    }
    const { grid: { columns, rows, radius }, side, pole } = laid;
    const counts = new Map<string, { asked: number; left: number }>();
    if (radius < least) {
        return Object.freeze({ circles: Object.freeze([]), labels: Object.freeze([]), counts, thin: 0, unnamed: 0 });
    }
    const width = (box.width - lh * (columns - 1)) / columns;
    const height = (box.height - lh * (rows - 1)) / rows;
    const hole = radius * share;
    const labels: PlacedLabel[] = [];
    let thin = 0;
    let unnamed = 0;
    const count = (id: string, left: number): void => {
        const { asked: so, left: gone } = counts.get(id) ?? { asked: 0, left: 0 };
        counts.set(id, { asked: so + 1, left: gone + left });
    };
    const circles = asked.map((c, i): PlacedCircle => {
        const column = i % columns;
        const x = box.x + column * (width + lh) + width / 2;
        // Circles that leave height over stand in the middle of it.
        const top = box.y + Math.floor(i / columns) * (height + lh) + (height - head - 2 * (radius + pole)) / 2;
        const y = top + head + pole + radius;
        const nameY = top + lh / 2;
        const fits = textWidth(c.name) <= width;
        unnamed += c.name.trim() !== '' && !fits ? 1 : 0;
        if (c.total !== null) {
            labels.push(Object.freeze({ seriesId: null, stack, point: -1, text: c.total, x, y: under ? top + names + lh / 2 : y, anchor: 'middle', leader: null, tag: null }));
        }
        const beside: { readonly slice: AskedSlice; readonly text: string; readonly at: number }[] = [];
        for (const s of c.slices) {
            const length = 2 * Math.PI * radius * (s.to - s.from);
            thin += length > 0 && length < thinnest ? 1 : 0;
            if (s.label === null || s.to <= s.from) {
                continue;
            }
            const own = textWidth(s.label) + lh / 3;
            const away = inside(radius, { slice: s, width: own - lh / 3 });
            if (away !== undefined) {
                const [px, py] = onCircle({ x, y }, away, middleOf(s));
                labels.push(Object.freeze({ seriesId: s.seriesId, stack: null, point: s.point, text: s.label, x: px, y: py, anchor: 'middle', leader: null,
                    tag: Object.freeze({ x: px - own / 2, y: py - labelHeight(lh) / 2, width: own, height: labelHeight(lh) }) }));
                count(s.seriesId, 0);
            } else if (textWidth(s.label) + lh <= side) {
                beside.push({ slice: s, text: s.label, at: onCircle({ x, y }, radius + lh / 2, middleOf(s))[1] });
            } else {
                count(s.seriesId, 1);
            }
        }
        for (const right of [true, false]) {
            const own = beside.filter(b => middleOf(b.slice) < 0.5 === right);
            // Where there is no height for all of them the largest shares keep theirs.
            const kept = new Set(own.toSorted((a, b) => (b.slice.to - b.slice.from) - (a.slice.to - a.slice.from)).slice(0, Math.floor(2 * radius / lh) + 2));
            own.filter(b => !kept.has(b)).forEach(b => { count(b.slice.seriesId, 1); });
            const shown = own.filter(b => kept.has(b));
            const heights = spread(shown.map(b => b.at), lh, y - radius - lh / 2, y + radius + lh / 2);
            shown.forEach(({ slice, text }, k) => {
                const at = elementAt(heights, k);
                const [x1, y1] = onCircle({ x, y }, radius, middleOf(slice));
                const edge = right ? x + radius + lh * 0.75 : x - radius - lh * 0.75;
                labels.push(Object.freeze({ seriesId: slice.seriesId, stack: null, point: slice.point, text, x: edge, y: at, anchor: right ? 'start' : 'end',
                    leader: Object.freeze({ x1, y1, x2: right ? edge - lh / 8 : edge + lh / 8, y2: at }), tag: null }));
                count(slice.seriesId, 0);
            });
        }
        return Object.freeze({
            position: c.position, name: c.name.trim() === '' || !fits ? null : c.name, x, y, nameY, radius, hole, whole: c.whole,
            slices: Object.freeze(c.slices.map(({ seriesId, look, from, to, forecast }) => Object.freeze({ seriesId, look, from, to, forecast }))),
        });
    });
    return Object.freeze({ circles: Object.freeze(circles), labels: Object.freeze(labels), counts, thin, unnamed });
}

/** What the pointer can be over: each circle's slices, and a circle that has none as a whole. */
export interface PointedSlice {
    /** The circle's index. */
    readonly circle: number;
    /** The slice's index in it, or `null` for a ring with no shares. */
    readonly slice: number | null;
}

/** Everything the pointer can be over, in the circles' order. */
export const pointedSlices = (circles: readonly PlacedCircle[]): readonly PointedSlice[] => circles.flatMap((c, circle): PointedSlice[] =>
    (c.whole ? c.slices.map((_, slice) => ({ circle, slice })) : [{ circle, slice: null }]));

/** The index in {@link pointedSlices} of what the pixel `x`, `y` is over, or -1. */
export function sliceAt(circles: readonly PlacedCircle[], x: number, y: number): number {
    return pointedSlices(circles).findIndex(({ circle, slice }) => {
        const c = elementAt(circles, circle);
        const [dx, dy] = [x - c.x, y - c.y];
        const away = Math.hypot(dx, dy);
        return away <= c.radius && away >= c.hole && (slice === null || isInSlice(elementAt(c.slices, slice), dx, dy));
    });
}

/** Where the tooltip of a slice stands: the middle of it, or of the ring that has none. */
export function pointedAt(circles: readonly PlacedCircle[], { circle, slice }: PointedSlice): readonly [x: number, y: number] {
    const c = elementAt(circles, circle);
    return slice === null ? [c.x, c.y] : onCircle(c, elementAt(labelRadii(c.radius, c.hole), 0), middleOf(elementAt(c.slices, slice)));
}
