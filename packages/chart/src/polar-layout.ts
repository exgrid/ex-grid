// Where a polar chart draws its names and its values (ADR-0960): a spoke for each name, clockwise from the top, the rings of the one scale they share, and on them the
// shapes of Levels or the bars of Amounts. The port of the C# engine's `PolarLayout`, held to it by the shared cases under tests/cases/chart/.
import type { BareScale } from './bare-scale';
import { placesOf } from './bars';
import type { Box, ChartMetricsResolved } from './metrics';
import type { ChartAxis, ChartSeries, ChartValue, PolarDrawing, ReferenceLine, ReferenceTone } from './model';
import { defined, elementAt } from './must';
import { greatest, least } from './numbers';
import { nameLines, namesAround, radiusWithin } from './names-around';
import { polarNotes, polarReadings, polarScale, readingsOf, type PolarReadings, type PolarShape } from './polars';
import { onCircle, turnOf } from './round';
import type { StageCorner } from './stage-layout';

/** How far a name stands from the outermost ring, in lines of text. */
const nameGap = 0.55;

/** How far a ring's number stands from the spoke it is written beside, in lines of text. */
const numberGap = 0.35;

/** How far within the ring the bars stand on its number is, in lines of text. */
const withinLines = 0.75;

/** The least between two rings, in lines of text, for each to have its number, and the most steps the scale is read in. */
const ringLines = 1.3;
const mostSteps = 5;

/** The ring the bars stand on, of the outermost one's radius. */
const holeShare = 0.3;

/** What the bars at one name take of the ring they stand on, and one of them of its own place there. */
const nameShare = 0.8;
const barShare = 0.92;

/** The widest a bar is, of the outermost ring's radius, and the narrowest, in CSS pixels. */
const widestShare = 0.14;
const narrowest = 1;

/** How far past the outermost ring the pointer still reads a name, in lines of text. */
const reachLines = 1.5;

/** A text of a polar chart: a name, or a number of its scale (ADR-0960). */
export interface PolarText {
    /** The text, whole. */
    readonly text: string;
    /** Where it is written across, in CSS pixels: its start, its middle or its end. */
    readonly x: number;
    /** The middle of it down. */
    readonly y: number;
    /** What stands at `x`. */
    readonly anchor: 'start' | 'middle' | 'end';
    /** What it says. */
    readonly says: 'name' | 'scale';
}

/** A ring of the scale. */
export interface PolarRing {
    /** The value it says. */
    readonly value: number;
    /** How far from the middle it is, in CSS pixels. */
    readonly radius: number;
}

/** A Reference Line of values, as a ring, or a band between two. */
export interface PlacedPolarLine {
    /** Its name, and where it stands, as the Notes say it. */
    readonly says: string;
    /** Its tone, or `null`. */
    readonly tone: ReferenceTone | null;
    /** Whether it is a band. */
    readonly band: boolean;
    /** How far from the middle it begins, and where it is no band stands. */
    readonly from: number;
    /** How far out it ends. */
    readonly to: number;
}

/** What a series is at a name, drawn: a Level's point, or an Amount's bar. */
export interface PlacedPolarPiece {
    /** The series' identity. */
    readonly seriesId: string;
    /** The name, as its place on the axis. */
    readonly position: number;
    /** The place of its point among the series', or `null` where the series has none there. */
    readonly point: number | null;
    /** Its value, or `null` where it is missing. */
    readonly value: ChartValue | null;
    /** Where around the middle it stands, in turns clockwise from the top: its name's spoke, or beside it where bars stand side by side. */
    readonly turn: number;
    /** How far from the middle a bar begins, in CSS pixels; a point's own place; `null` where the value is missing. */
    readonly from: number | null;
    /** How far out it ends. */
    readonly to: number | null;
    /** Where its reading stands. */
    readonly middle: StageCorner;
}

/** The shape of a series of Levels: a line through its values, or several where one is missing. */
export interface PlacedPolarShape {
    /** The series' identity. */
    readonly seriesId: string;
    /** Its lines, each from corner to corner. */
    readonly lines: readonly (readonly StageCorner[])[];
    /** Whether its one line closes, every name having a value and there being three or more. */
    readonly closed: boolean;
}

/** A polar chart as it is drawn (ADR-0960), in CSS pixels. */
export interface PlacedPolar {
    /** Whether it draws Levels as shapes or Amounts as bars. */
    readonly as: PolarShape;
    /** The middle. */
    readonly centre: StageCorner;
    /** How far from it the outermost ring is. */
    readonly radius: number;
    /** How far from it the scale begins: at the middle for shapes, on a ring for bars. */
    readonly hole: number;
    /** Where each name's spoke is, in turns clockwise from the top. */
    readonly spokes: readonly number[];
    /** Whether the rings run straight from spoke to spoke, as the shapes' lines do. */
    readonly straight: boolean;
    /** How wide each bar is; 0 for shapes. */
    readonly width: number;
    /** What the scale begins at and what it ends at, as written; empty where nothing is shown. */
    readonly scale: readonly [begins: string, ends: string];
    /** The rings of the scale, from the innermost. */
    readonly rings: readonly PolarRing[];
    /** The Reference Lines on them. */
    readonly lines: readonly PlacedPolarLine[];
    /** The names and the numbers of the rings. */
    readonly texts: readonly PolarText[];
    /** How many of the names have no room. */
    readonly unnamed: number;
    /** What every series shown is at each name: those of the first name, in the series' order, then those of the next. */
    readonly pieces: readonly PlacedPolarPiece[];
    /** The shapes, in the series' order; none for bars. */
    readonly shapes: readonly PlacedPolarShape[];
    /** Whether the closed shapes are filled. */
    readonly fill: boolean;
}

/** What a polar chart is laid out from. */
export interface PolarRoom {
    readonly axis: ChartAxis;
    readonly drawing: PolarDrawing;
    readonly all: readonly ChartSeries[];
    readonly visible: readonly ChartSeries[];
    readonly lines: readonly ReferenceLine[];
    readonly box: Box;
    readonly metrics: Pick<ChartMetricsResolved, 'lineHeight' | 'textWidth'>;
    /** The series on whose scale they are drawn, where that is not their own: those they are on their way to (ADR-0963). */
    readonly scaledAs?: readonly ChartSeries[] | undefined;
}

/** Lays the names of a chart out around a middle, and what its series are at them. */
export function layPolar({ axis, drawing, all, visible, lines, box, metrics: { lineHeight: lh, textWidth }, scaledAs }: PolarRoom): { readonly polar: PlacedPolar; readonly notes: readonly string[] } {
    const as: PolarShape = all.some(s => s.kind === 'amount') ? 'bars' : 'shapes';
    const count = axis.labels.length;
    const centre: StageCorner = Object.freeze({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
    const none = Object.freeze([]);
    const nothing: PlacedPolar = Object.freeze({
        as, centre, radius: 0, hole: 0, spokes: none, straight: as === 'shapes', width: 0, scale: ['', ''] as const, rings: none, lines: none, texts: none, unnamed: 0, pieces: none, shapes: none, fill: false,
    });
    if (visible.length === 0 || count === 0) {
        return { polar: nothing, notes: none };
    }
    const readings = polarReadings(axis, visible, all);
    const scaling = scaledAs === undefined ? readings : polarReadings(axis, scaledAs, all);
    const spokes = axis.labels.map((_, i) => i / count);
    const names = axis.labels.map((name, i) => ({ turn: elementAt(spokes, i), weight: 1, ...nameLines(name, box.width, textWidth) }));
    const radius = radiusWithin(names, box, lh, nameGap * lh);
    const hole = as === 'bars' ? radius * holeShare : 0;
    const lanes = lanesOf(visible, count, radius, hole);
    const awayOn = ({ from, to }: BareScale, value: number): number => hole + (value - from) / (to - from) * (radius - hole);
    // In as many steps as leave room for a number at each ring.
    const scaleIn = (steps: number): BareScale => polarScale(axis, all, scaling, drawing, lines, steps);
    // A ring's number stands beside the first spoke, on which the first of every shape's corners stands, or between the bars of the last name and of the first, that of the ring they stand on
    // clear of their feet; inside the chart.
    const numbersOf = (own: BareScale): readonly PolarText[] => own.ticks.map(({ value, text }, i) => {
        const [x, y] = onCircle(centre, as === 'bars' && i === 0 ? Math.max(0, hole - withinLines * lh) : awayOn(own, value), as === 'bars' ? -0.5 / count : 0);
        const wide = textWidth(text);
        return Object.freeze(as === 'bars' ? { text, x: Math.max(box.x + wide / 2, x), y, anchor: 'middle', says: 'scale' } : { text, x: Math.max(box.x + wide, x - numberGap * lh), y, anchor: 'end', says: 'scale' });
    });
    const isRoomy = (own: BareScale): boolean => numbersOf(own).every(({ text, x, y }, i, numbers) => {
        const before = numbers[i - 1];
        return before === undefined || Math.abs(y - before.y) >= ringLines * lh || (as === 'bars' && Math.abs(x - before.x) >= (textWidth(text) + textWidth(before.text) + lh) / 2);
    });
    let steps = mostSteps;
    while (steps > 1 && !isRoomy(scaleIn(steps))) {
        steps--;
    }
    const scale = scaleIn(steps);
    const { ticks } = scale;
    // On their own scale every value has a place, and on another's one beyond it is at its end.
    const awayAt = (value: number): number => awayOn(scale, scaledAs === undefined ? value : Math.min(Math.max(value, scale.from), scale.to));
    const said = [...polarNotes(axis, visible, as, readings, scale), ...scale.notes];
    const ends = [elementAt(ticks, 0).text, elementAt(ticks, ticks.length - 1).text] as const;
    if (radius < 2 * lh || (as === 'bars' && lanes.width < narrowest)) {
        return { polar: Object.freeze({ ...nothing, scale: ends }), notes: [...said, `${as === 'bars' ? 'The bars do' : 'The chart does'} not fit around a middle; make the chart larger.`] };
    }
    const zero = scale.from < 0 && scale.to > 0 && ticks.every(t => t.value !== 0) ? [{ value: 0, radius: awayAt(0) }] : [];
    const rings = [...ticks.map(({ value }) => ({ value, radius: awayAt(value) })), ...zero].filter(r => r.radius > 0).toSorted((a, b) => a.radius - b.radius);
    const written = numbersOf(scale);
    const taken = written.map(({ text, x, y, anchor }): Box => ({ x: x - textWidth(text) / (anchor === 'middle' ? 2 : 1), y: y - lh / 2, width: textWidth(text), height: lh }));
    const named = namesAround(names, centre, radius, box, lh, nameGap * lh, taken);
    const unnamed = axis.labels.filter((name, i) => name.trim() !== '' && elementAt(named, i).length === 0).length;
    const pieces = piecesOf({ visible, readings, spokes, laneOf: lanes.laneOf, awayAt, centre, resting: (hole + radius) / 2 });
    return {
        polar: Object.freeze({
            as, centre, radius, hole, spokes: Object.freeze(spokes), straight: as === 'shapes' && count > 2, width: lanes.width, scale: ends, rings: Object.freeze(rings.map(r => Object.freeze(r))),
            lines: Object.freeze(scale.lines.map(({ line: { tone = null, at }, says, from, to }): PlacedPolarLine => Object.freeze({ says, tone, band: at === undefined, from: awayAt(from), to: awayAt(to) }))),
            texts: Object.freeze([...written, ...named.flat().map((own): PolarText => Object.freeze({ ...own, says: 'name' }))]),
            unnamed, pieces: Object.freeze(pieces), shapes: Object.freeze(as === 'bars' ? [] : visible.map((s, i) => shapeOf(s.id, pieces.filter((_, at) => at % visible.length === i)))), fill: drawing.fill === true,
        }),
        notes: [...said, ...(unnamed === 0 ? [] : [`${unnamed === 1 ? '1 name has' : `${String(unnamed)} names have`} no room: point at ${unnamed === 1 ? 'its spoke' : 'a spoke'} to read it.`])],
    };
}

interface Lanes {
    /** How wide a bar is; 0 for shapes. */
    readonly width: number;
    /** How far beside its name's spoke a series stands, in turns. */
    readonly laneOf: (s: ChartSeries) => number;
}

// The places the bars of one name have side by side on the ring they stand on, each turned to its own place, so that every one is as long as the rings say.
function lanesOf(visible: readonly ChartSeries[], names: number, radius: number, hole: number): Lanes {
    if (hole === 0) {
        return { width: 0, laneOf: () => 0 };
    }
    const { places, count } = placesOf(visible);
    const around = 2 * Math.PI * hole;
    const lane = least([nameShare / names / count, widestShare * radius / around]);
    return { width: lane * around * (count === 1 ? 1 : barShare), laneOf: ({ id }) => (defined(places.get(id), `the place of '${id}'`) - (count - 1) / 2) * lane };
}

interface PieceRoom {
    readonly visible: readonly ChartSeries[];
    readonly readings: PolarReadings;
    readonly spokes: readonly number[];
    readonly laneOf: Lanes['laneOf'];
    readonly awayAt: (value: number) => number;
    readonly centre: StageCorner;
    /** Where the reading stands of a name that has no value. */
    readonly resting: number;
}

const piecesOf = ({ visible, readings, spokes, laneOf, awayAt, centre, resting }: PieceRoom): readonly PlacedPolarPiece[] => spokes.flatMap((spoke, position) => visible.map((s): PlacedPolarPiece => {
    const { point, value, base, end } = elementAt(readingsOf(readings, s), position);
    const turn = spoke + laneOf(s);
    const [from, to] = [base === null ? null : awayAt(base), end === null ? null : awayAt(end)];
    const [x, y] = onCircle(centre, from === null || to === null ? resting : (from + to) / 2, turn);
    return Object.freeze({ seriesId: s.id, position, point, value, turn, from, to, middle: Object.freeze({ x, y }) });
}));

// A line from each value to the next one around, and from the last to the first; where one is missing, it stops on either side of it.
function shapeOf(seriesId: string, own: readonly PlacedPolarPiece[]): PlacedPolarShape {
    const missing = own.findIndex(p => p.to === null);
    const closed = missing < 0 && own.length > 2;
    if (missing < 0) {
        return Object.freeze({ seriesId, lines: Object.freeze(own.length < 2 ? [] : [Object.freeze(own.map(p => p.middle))]), closed });
    }
    const lines: StageCorner[][] = [[]];
    for (const { to, middle } of [...own.slice(missing), ...own.slice(0, missing)]) {
        if (to === null) {
            lines.push([]);
        } else {
            elementAt(lines, lines.length - 1).push(middle);
        }
    }
    return Object.freeze({ seriesId, lines: Object.freeze(lines.filter(l => l.length > 1).map(l => Object.freeze(l))), closed });
}

/** How far a place of the plot is from a piece: from a point's middle, or from a bar's edge and nothing within it. */
export function awayFromPiece({ centre, width }: PlacedPolar, { turn, from, to }: PlacedPolarPiece, x: number, y: number): number {
    if (from === null || to === null) {
        return Infinity;
    }
    const [dx, dy] = [x - centre.x, y - centre.y];
    // Along the piece and across it.
    const own = 2 * Math.PI * (turnOf(dx, dy) - turn);
    const [along, across] = [Math.hypot(dx, dy) * Math.cos(own), Math.hypot(dx, dy) * Math.sin(own)];
    return Math.hypot(Math.max(0, least([from, to]) - along, along - greatest([from, to])), Math.max(0, Math.abs(across) - width / 2));
}

/** The piece at a place of the plot: of the name whose spoke is nearest, the point or the bar nearest to it; −1 away from the chart. */
export function polarAt(polar: PlacedPolar, x: number, y: number, lineHeight: number): number {
    const { centre, radius, spokes, pieces } = polar;
    const [dx, dy] = [x - centre.x, y - centre.y];
    const away = Math.hypot(dx, dy);
    if (spokes.length === 0 || away > radius + reachLines * lineHeight) {
        return -1;
    }
    const position = Math.round(turnOf(dx, dy) * spokes.length) % spokes.length;
    const count = pieces.length / spokes.length;
    const own = pieces.slice(position * count, (position + 1) * count).map(piece => awayFromPiece(polar, piece, x, y));
    return position * count + own.indexOf(least(own));
}

/** Where a value `away` from the middle lies along each spoke, one after the other. */
export const cornersAt = ({ centre, spokes }: PlacedPolar, away: number): readonly StageCorner[] => spokes.map(turn => {
    const [x, y] = onCircle(centre, away, turn);
    return { x, y };
});
