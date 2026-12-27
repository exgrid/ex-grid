// Values around a middle as they are placed (ADR-0960), and which of them a place on the chart is of. polar-layout.ts places them.
import type { ChartValue, ReferenceTone } from './model';
import { greatest, least } from './numbers';
import type { StageCorner } from './placed-stages';
import type { PolarShape } from './polars';
import { turnOf } from './round';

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
