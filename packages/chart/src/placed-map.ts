// Names on a map as they are placed (ADR-0961), and which of them a place on the chart is of. map-layout.ts places them.
import type { Box } from './metrics';
import { elementAt } from './must';
import type { NodePlace, NodeText } from './placed-nodes';

/** A line on a map: the x and the y of a corner, then of the next, in CSS pixels. */
export type MapLine = readonly number[];

/** What an outline covers of a map. */
export interface MapShape {
    /** Its rings, each closed; a place is in it where it is in an odd number of them. */
    readonly rings: readonly MapLine[];
    /** Its borders, where they are not its rings: a region cut at the 180th meridian has none there. `null` where every ring is one. */
    readonly borders: readonly MapLine[] | null;
}

/** A disc whose area is a value, or a dot of a colour (ADR-0961). */
export interface PlacedMapDisc {
    /** Whose value it is. */
    readonly seriesId: string;
    /** Its middle across, in CSS pixels. */
    readonly x: number;
    /** Its middle down. */
    readonly y: number;
    /** Its radius. */
    readonly radius: number;
    /** The band of the Level's scale it is filled with, or `null` where it has its series' colour or is hollow. */
    readonly band: number | null;
    /** Whether it is hollow: the Level, which would be its colour, has no value there. */
    readonly hollow: boolean;
}

/** A name of the axis that stands on the map. */
export interface PlacedMapName {
    /** Its place on the axis. */
    readonly position: number;
    /** The points of the series shown that are there, the Level's first: it is what a click names. */
    readonly points: readonly { readonly seriesId: string; readonly point: number }[];
    /** Its region, or `null` where it is a place alone or its region is less than a pixel. */
    readonly shape: MapShape | null;
    /** How large the region is, in square pixels: the smaller of two that lie over one another is drawn over the other. */
    readonly area: number;
    /** The band of the scale its region is filled with, or `null`. */
    readonly band: number | null;
    /** Whether its region is hatched: the Level is shown and has no value there. */
    readonly missing: boolean;
    /** Its disc or its dot, or `null`. */
    readonly disc: PlacedMapDisc | null;
    /** Where its reading stands. */
    readonly middle: NodePlace;
    /** Its name as written, or `null` where it has no room. */
    readonly text: NodeText | null;
}

/** A chart whose names stand on a map, laid out (ADR-0961). */
export interface PlacedMap {
    /** What the map is drawn within, and cut at. */
    readonly box: Box;
    /** The outlines no name of the axis is, or every one where no series is shown. */
    readonly ground: readonly MapShape[];
    /** The names that stand on it, in the axis' order. */
    readonly names: readonly PlacedMapName[];
    /** Whether the colours diverge from a centre. */
    readonly diverging: boolean;
}

/** How far from a disc the pointer still takes it, in lines of text. */
const discReach = 0.3;

export const isIn = ({ x, y, width, height }: Box, at: NodePlace): boolean => at.x >= x && at.x <= x + width && at.y >= y && at.y <= y + height;

/** Whether a place is in a shape's rings. */
export function isInShape(rings: readonly MapLine[], x: number, y: number): boolean {
    let isInside = false;
    for (const ring of rings) {
        let [ax, ay] = [elementAt(ring, ring.length - 2), elementAt(ring, ring.length - 1)];
        for (let i = 0; i < ring.length; i += 2) {
            const bx = Number(ring[i]);
            const by = Number(ring[i + 1]);
            if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) {
                isInside = !isInside;
            }
            ax = bx;
            ay = by;
        }
    }
    return isInside;
}

/** The name whose disc a place of the chart is on or nearly on, or whose region it is in, by its place among those drawn, or −1. */
export function nameAt({ box, names }: PlacedMap, x: number, y: number, lineHeight: number): number {
    if (!isIn(box, { x, y })) {
        return -1;
    }
    let [at, away] = [-1, discReach * lineHeight];
    names.forEach(({ disc }, i) => {
        if (disc !== null) {
            const [dx, dy] = [x - disc.x, y - disc.y];
            // From the rim; within two discs, the one whose middle is nearer for its size.
            const own = Math.sqrt(dx * dx + dy * dy) - disc.radius;
            if (own <= away) {
                [at, away] = [i, own];
            }
        }
    });
    if (at >= 0) {
        return at;
    }
    names.forEach(({ shape, area }, i) => {
        if (shape !== null && (at < 0 || area <= elementAt(names, at).area) && isInShape(shape.rings, x, y)) {
            at = i;
        }
    });
    return at;
}
