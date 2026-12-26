// The ribbons of a chord diagram (ADR-0953): from a stretch of the ring to an arrow on another, straight in and out of the ring, and which one a place is in.
import { elementAt } from './must';
import { onCircle } from './round';

/** A stretch of a ring, in turns clockwise from its top (ADR-0953). */
export interface RingStretch {
    /** Where it begins. */
    readonly from: number;
    /** Where it ends. */
    readonly to: number;
}

/** A flow as a chord diagram draws it (ADR-0953): a ribbon from the arc of the name it leaves to an arrow on the arc of the one it reaches. */
export interface FlowRibbon {
    /** The stretch of the ring it leaves, as long as its value. */
    readonly leaves: RingStretch;
    /** The stretch it reaches, as long. */
    readonly arrives: RingStretch;
    /** How far the ring's inner edge is from its middle, in CSS pixels. */
    readonly radius: number;
    /** How far short of the ring its arrow begins. */
    readonly head: number;
    /** How far from the middle its first side is drawn, from where `leaves` ends to where `arrives` begins: each goes straight in from the ring, and straight out to it. */
    readonly bendOut: number;
    /** How far from it the other is, from where `arrives` ends back to where `leaves` begins. */
    readonly bendBack: number;
}

/** A place in a chord diagram, in CSS pixels. */
export interface RingPlace {
    /** Across. */
    readonly x: number;
    /** Down. */
    readonly y: number;
}

const place = (centre: RingPlace, radius: number, turn: number): RingPlace => { const [x, y] = onCircle(centre, radius, turn); return Object.freeze({ x, y }); };

// A turn within the first.
const within = (turn: number): number => turn - Math.floor(turn);

/** How far in a side is drawn whose ends stand this share of the ring apart or more, as a share of the radius: a curve through the middle. */
const wholeBend = 2 / 3;
const bendShare = 0.2;

/** The arrow's length at most, as a share of the way between the middles of the two stretches, which keeps that of a short ribbon short. */
const headOfWay = 0.35;

/** A ribbon between two stretches of a ring. A side whose ends stand far apart goes by the ring's middle, and one whose ends are near less far in. */
export function ribbonOf(radius: number, head: number, leaves: RingStretch, arrives: RingStretch): FlowRibbon {
    const apart = within((arrives.from + arrives.to - leaves.from - leaves.to) / 2);
    // Both sides are taken the same way round, the shorter one between the middles.
    const isOnward = apart <= 0.5;
    const arrow = Math.min(head, headOfWay * 2 * radius * Math.sin(Math.PI * apart));
    // As far in as the arrow's foot at least, where the side begins: one that went less far would come back out before it went across.
    const bend = (from: number, to: number): number => Math.min(radius - arrow, radius * (1 - wholeBend * Math.min(1, within(isOnward ? to - from : from - to) / bendShare)));
    return Object.freeze({
        leaves: Object.freeze(leaves), arrives: Object.freeze(arrives), radius, head: arrow,
        bendOut: bend(leaves.to, arrives.from), bendBack: bend(leaves.from, arrives.to),
    });
}

/** Where a ribbon's sides begin and end and its arrow's tip, in the order its outline goes: along the ring from the first to the second. */
export function cornersOf(centre: RingPlace, { leaves, arrives, radius, head }: FlowRibbon): readonly [from: RingPlace, to: RingPlace, near: RingPlace, tip: RingPlace, far: RingPlace] {
    return [
        place(centre, radius, leaves.from), place(centre, radius, leaves.to),
        place(centre, radius - head, arrives.from), place(centre, radius, (arrives.from + arrives.to) / 2), place(centre, radius - head, arrives.to),
    ];
}

/** One side of a ribbon: a curve from one place by two others to the last. */
export type RibbonSide = readonly [from: RingPlace, out: RingPlace, into: RingPlace, to: RingPlace];

/** The two sides of a ribbon, in the order its outline goes. */
export function sidesOf(centre: RingPlace, ribbon: FlowRibbon): readonly [away: RibbonSide, back: RibbonSide] {
    const [from, to, near, , far] = cornersOf(centre, ribbon);
    const { leaves, arrives, bendOut, bendBack } = ribbon;
    return [
        [to, place(centre, bendOut, leaves.to), place(centre, bendOut, arrives.from), near],
        [far, place(centre, bendBack, arrives.to), place(centre, bendBack, leaves.from), from],
    ];
}

// Where a side is at a share of its way.
function along([a, b, c, d]: RibbonSide, t: number): RingPlace {
    const [p, q, r, s] = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t ** 2 * (1 - t), t ** 3];
    return { x: p * a.x + q * b.x + r * c.x + s * d.x, y: p * a.y + q * b.y + r * c.y + s * d.y };
}

/** The middle of a ribbon, half way along it. */
export function middleOfRibbon(centre: RingPlace, ribbon: FlowRibbon): RingPlace {
    const [away, back] = sidesOf(centre, ribbon);
    const [a, b] = [along(away, 0.5), along(back, 0.5)];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

// How many straight pieces a side, and a whole ring, is taken as to find what a place is in.
const sidePieces = 24;
const ringPieces = 180;

const piecesOf = (side: RibbonSide): readonly RingPlace[] => Array.from({ length: sidePieces }, (_, i) => along(side, i / sidePieces));

/** Whether a place is in a ribbon. */
export function isInRibbon(centre: RingPlace, ribbon: FlowRibbon, x: number, y: number): boolean {
    const [, , near, tip] = cornersOf(centre, ribbon);
    const [away, back] = sidesOf(centre, ribbon);
    const { leaves, radius } = ribbon;
    const pieces = Math.max(1, Math.ceil((leaves.to - leaves.from) * ringPieces));
    const edge = Array.from({ length: pieces }, (_, i) => place(centre, radius, leaves.from + (leaves.to - leaves.from) * i / pieces));
    const outline = [...edge, ...piecesOf(away), near, tip, ...piecesOf(back)];
    let isIn = false;
    outline.forEach((a, i) => {
        const b = elementAt(outline, (i + 1) % outline.length);
        if (a.y > y !== b.y > y && x < a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y)) {
            isIn = !isIn;
        }
    });
    return isIn;
}
