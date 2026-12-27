// Parts within one another as they are placed (ADR-0950), and which of them a place on the chart is of. part-layout.ts places them.
import type { Box } from './metrics';
import type { ChartValue, PartShape } from './model';
import type { PartWhole } from './parts';
import type { ProfileColours } from './profiles';

/** A text of a Part: a line of its name, or what it comes to (ADR-0950). */
export interface PartText {
    /** The text, whole. */
    readonly text: string;
    /** Where it is written across, in CSS pixels: its start in a rectangle, its end for what a strip comes to, its middle in an arc. */
    readonly x: number;
    /** The middle of it down. */
    readonly y: number;
    /** What stands at `x`. */
    readonly anchor: 'start' | 'middle' | 'end';
    /** How far it is turned about that place, in degrees clockwise. */
    readonly angle: number;
    /** Whether it is of the name, or the total in the hole of the rings, which stands out as one. */
    readonly isName: boolean;
}

/** An arc of a ring: a part of a sunburst (ADR-0950), or a name of a chord diagram (ADR-0953). */
export interface PartArc {
    /** Where it begins, in turns clockwise from the top. */
    readonly from: number;
    /** Where it ends. */
    readonly to: number;
    /** Its inner radius, in CSS pixels. */
    readonly inner: number;
    /** Its outer radius. */
    readonly outer: number;
}

/** A Part as drawn, or a branch of them (ADR-0950). */
export interface PlacedPart {
    /** The series it is in. */
    readonly seriesId: string;
    /** Its names, its series' first. */
    readonly path: readonly string[];
    /** Its place among the parts of its series, or `null` for a branch. */
    readonly point: number | null;
    /** The places of the parts in it; its own for a part. */
    readonly points: readonly number[];
    /** What it comes to; `null` where a part in it has no value. */
    readonly total: ChartValue | null;
    /** How many parts in it have no value. */
    readonly lacking: number;
    /** How large it is, against the whole's own `size`. */
    readonly size: number;
    /** The band of its colour's scale, or `null` for its series' own colour, for a branch, and for a part that has no value to colour it by. */
    readonly band: number | null;
    /** Whether its series takes its colours from a column and it has none: a branch, or a part with no value there. */
    readonly uncoloured: boolean;
    /** Its rectangle in a treemap; `null` in a sunburst. */
    readonly box: Box | null;
    /** The strip with a branch's name at the top of its rectangle, or `null` where it has none. */
    readonly strip: Box | null;
    /** Its arc in a sunburst; `null` in a treemap. */
    readonly arc: PartArc | null;
    /** What is written in it: its name, and what it comes to. */
    readonly texts: readonly PartText[];
}

/** A chart of Parts, laid out (ADR-0950). */
export interface PlacedParts {
    /** The form. */
    readonly as: PartShape;
    /** The levels' names, outermost first. */
    readonly levels: readonly string[];
    /** What the values are. */
    readonly title: string;
    /** What the whole comes to, the hidden series included. */
    readonly whole: PartWhole;
    /** The branches and the parts drawn, each branch before what is in it. */
    readonly nodes: readonly PlacedPart[];
    /** What the colours of each series coloured from a column run over. */
    readonly colours: readonly ProfileColours[];
    /** The middle of the rings, or `null` in a treemap and where none is drawn. */
    readonly centre: { readonly x: number; readonly y: number } | null;
    /** What is written in the hole of the rings: what the values are and what they come to. */
    readonly texts: readonly PartText[];
}

export const isWholeRing = ({ from, to }: PartArc): boolean => to - from >= 1 - 1e-9;

export const isWithin = (from: number, to: number, turn: number): boolean => turn >= from && turn <= to;

// Where a place stands around the middle of the rings, in turns clockwise from the top.
export function turnOf(dx: number, dy: number): number {
    const turn = Math.atan2(dx, -dy) / (2 * Math.PI);
    return turn < 0 ? turn + 1 : turn;
}

/** Whether a place, given from the middle of the rings, is on an arc. */
export function isOnArc(arc: PartArc, dx: number, dy: number): boolean {
    const away = Math.hypot(dx, dy);
    return away >= arc.inner && away < arc.outer && (isWholeRing(arc) || isWithin(arc.from, arc.to, turnOf(dx, dy)));
}

/** The middle of an arc of a ring about `centre`. */
export function middleOfArc(centre: { readonly x: number; readonly y: number }, arc: PartArc): { readonly x: number; readonly y: number } {
    const [turn, away] = [isWholeRing(arc) ? 0 : (arc.from + arc.to) / 2, (arc.inner + arc.outer) / 2];
    return { x: centre.x + away * Math.sin(2 * Math.PI * turn), y: centre.y - away * Math.cos(2 * Math.PI * turn) };
}

/** The branch or the part at a pixel, by its place among those drawn, or -1: over a part its own, and over a branch's strip or its arc the branch's. */
export function partAt({ nodes, centre }: PlacedParts, x: number, y: number): number {
    // What is in a branch comes after it.
    return nodes.findLastIndex(({ box, arc }) => {
        if (box !== null) {
            return x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height;
        }
        return arc !== null && centre !== null && isOnArc(arc, x - centre.x, y - centre.y);
    });
}

/** Where a tooltip about a branch or a part stands: the middle of its strip, of its rectangle, or of its arc. */
export function middleOfPart({ centre }: Pick<PlacedParts, 'centre'>, { box, strip, arc }: Pick<PlacedPart, 'box' | 'strip' | 'arc'>): { readonly x: number; readonly y: number } {
    const about = strip ?? box;
    if (about !== null) {
        return { x: about.x + about.width / 2, y: about.y + about.height / 2 };
    }
    if (arc === null || centre === null) {
        throw new Error('Internal: a part was drawn with neither a rectangle nor an arc.');
    }
    return middleOfArc(centre, arc);
}
