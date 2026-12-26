// What a surface's drawing is made of (ADR-0967): each face with its colours cut where one band ends and the next begins, and the pieces of the contour lines
// that cross it. The cuts lie on the surface, so they are the same however it is turned, and are made once; the drawing projects their places and paints
// them. Between its points a grid's cell is four triangles about its middle, as the contour map reads it (ADR-0948), so the two forms part their colours
// at the same places.
import type { ContourBand } from './contours';
import { elementAt } from './must';

/** Where the colours of a stretch change: what lies in a band or above it, over what lies below. */
export interface ShapeBand {
    readonly band: number;
    /** The corners of polygons, as indices of the places. */
    readonly loops: readonly (readonly number[])[];
}

/** A piece of a contour line across a face. */
export interface ShapeLine {
    /** Which of the lines asked for it is a piece of. */
    readonly line: number;
    readonly from: number;
    readonly to: number;
}

/** A stretch of the surface painted at once: its outline in the colour of its lowest value, the bands above it, and the lines across it. */
export interface ShapePart {
    readonly outline: readonly number[];
    /** The colour under the others, or `null` where a corner has no value to be coloured by. */
    readonly low: number | null;
    readonly above: readonly ShapeBand[];
    readonly lines: readonly ShapeLine[];
}

/** A face: whole, and as the triangles it is where it is cut, for a turn that folds it over itself. */
export interface ShapeFace extends ShapePart {
    readonly parts: readonly ShapePart[];
}

/** An edge of the faces, or the piece of one that lies in one band. */
export interface ShapeEdge {
    readonly band: number | null;
    readonly from: number;
    readonly to: number;
}

/** A surface ready to be turned and painted. */
export interface SurfaceShape {
    /** Three numbers a place, x and y on the floor and z on the vertical scale: the nodes' first, in their order, then the cuts'. */
    readonly places: Float64Array;
    readonly faces: readonly ShapeFace[];
    /** The nodes that hold a value and lie on no face, beside a hole. */
    readonly loose: readonly number[];
    /** The edges asked for, each in pieces where its colour changes. */
    readonly edges: readonly ShapeEdge[];
}

/** What a surface's faces are cut by. */
export interface ShapeCuts {
    /** Each node's place, `null` at a hole. */
    readonly nodes: readonly { readonly x: number; readonly y: number; readonly z: number | null }[];
    /** Each face's corners. */
    readonly faces: readonly (readonly number[])[];
    /** The value each node is coloured by, `null` where it has none; the height itself where this is not given. */
    readonly colours?: readonly (number | null)[] | undefined;
    /** The colour's bands, from the lowest. */
    readonly bands: readonly ContourBand[];
    /** The heights lines are drawn at. */
    readonly lines: readonly number[];
    /** The edges a surface drawn as its lines is drawn as, by the nodes they join. */
    readonly edges: readonly (readonly [number, number])[];
}

// Places counted as they are made: the nodes, then each cell's middle and each crossing.
class Places {
    readonly #at: number[] = [];
    readonly #colour: (number | null)[] = [];

    add(x: number, y: number, z: number, colour: number | null): number {
        this.#at.push(x, y, z);
        return this.#colour.push(colour) - 1;
    }

    z(k: number): number {
        return elementAt(this.#at, 3 * k + 2);
    }

    colour(k: number): number | null {
        return elementAt(this.#colour, k);
    }

    // Between two places, `t` of the way from the first, counted from the one of the lesser key, so that two faces that share an edge cut it at one place.
    between(p: number, q: number, of: (k: number) => number, value: number): number {
        const [a, b] = p < q ? [p, q] : [q, p];
        const t = (value - of(a)) / (of(b) - of(a));
        const mix = (from: number, to: number): number => from + (to - from) * t;
        const on = (axis: number): number => mix(elementAt(this.#at, 3 * a + axis), elementAt(this.#at, 3 * b + axis));
        const [ca, cb] = [this.colour(a), this.colour(b)];
        return this.add(on(0), on(1), on(2), ca === null || cb === null ? null : mix(ca, cb));
    }

    middle(corners: readonly number[]): number {
        const mean = (of: (k: number) => number): number => corners.reduce((sum, k) => sum + of(k), 0) / corners.length;
        const colours = corners.map(k => this.colour(k));
        const known = colours.filter(c => c !== null);
        return this.add(mean(k => elementAt(this.#at, 3 * k)), mean(k => elementAt(this.#at, 3 * k + 1)), mean(k => this.z(k)),
            known.length < colours.length ? null : known.reduce((sum, c) => sum + c, 0) / known.length);
    }

    done(): Float64Array {
        return Float64Array.from(this.#at);
    }
}

/** The band a value lies in: the last that begins at it or below it, and the first for a value below them all. */
export function bandAt(bands: readonly ContourBand[], value: number): number {
    let at = 0;
    while (at + 1 < bands.length && value >= elementAt(bands, at + 1).from) {
        at++;
    }
    return at;
}

/** Cuts a surface's faces. */
export function surfaceShape({ nodes, faces, colours, bands, lines, edges }: ShapeCuts): SurfaceShape {
    const places = new Places();
    nodes.forEach(({ x, y, z }, k) => {
        // A hole keeps its count, and no face names it.
        places.add(x, y, z === null ? Number.NaN : z, colours === undefined ? z : elementAt(colours, k));
    });
    const heightOf = (k: number): number => places.z(k);
    const colourOf = (k: number): number => {
        const colour = places.colour(k);
        if (colour === null) {
            throw new Error(`Internal: a face without a colour is cut by it at place ${String(k)}.`);
        }
        return colour;
    };
    const held = new Set<number>();

    const cut = (triangle: readonly number[], coloured: boolean): ShapePart => {
        const above: ShapeBand[] = [];
        let low: number | null = null;
        if (coloured) {
            const values = triangle.map(colourOf);
            const [first, last] = [bandAt(bands, Math.min(...values)), bandAt(bands, Math.max(...values))];
            low = elementAt(bands, first).band;
            for (let k = first + 1; k <= last; k++) {
                const { from, band } = elementAt(bands, k);
                const loop = triangle.flatMap((p, i) => {
                    const q = elementAt(triangle, (i + 1) % 3);
                    const [inside, next] = [colourOf(p) >= from, colourOf(q) >= from];
                    return [...(inside ? [p] : []), ...(inside === next ? [] : [places.between(p, q, colourOf, from)])];
                });
                if (loop.length > 2) {
                    above.push({ band, loops: [loop] });
                }
            }
        }
        const drawn = lines.flatMap((level, line): readonly ShapeLine[] => {
            const ends = triangle.flatMap((p, i) => {
                const q = elementAt(triangle, (i + 1) % 3);
                return heightOf(p) >= level === heightOf(q) >= level ? [] : [places.between(p, q, heightOf, level)];
            });
            const [from, to] = ends;
            return from === undefined || to === undefined ? [] : [{ line, from, to }];
        });
        return { outline: triangle, low, above, lines: drawn };
    };

    const shaped = faces.map((outline): ShapeFace => {
        outline.forEach(k => { held.add(k); });
        const coloured = outline.every(k => places.colour(k) !== null);
        const heights = outline.map(heightOf);
        const [lowest, highest] = [Math.min(...heights), Math.max(...heights)];
        const values = coloured ? outline.map(colourOf) : [];
        const [first, last] = coloured ? [bandAt(bands, Math.min(...values)), bandAt(bands, Math.max(...values))] : [0, 0];
        if (first === last && !lines.some(level => lowest < level && highest >= level)) {
            return { outline, low: coloured ? elementAt(bands, first).band : null, above: [], lines: [], parts: [] };
        }
        const [a, b, c, d] = outline;
        if (a === undefined || b === undefined || c === undefined) {
            throw new Error('Internal: a face has three corners at least.');
        }
        if (d === undefined) {
            return { ...cut([a, b, c], coloured), parts: [] };
        }
        // A cell whose two higher corners face one another could be joined either way: its middle, the mean of the four, says which.
        const middle = places.middle(outline);
        const parts = [[a, b, middle], [b, c, middle], [c, d, middle], [d, a, middle]].map(t => cut(t, coloured));
        return { ...joined(outline, parts, coloured ? elementAt(bands, first).band : null), parts };
    });
    const loose = nodes.flatMap(({ z }, k) => (z === null || held.has(k) ? [] : [k]));
    const drawn = edges.flatMap(([p, q]): readonly ShapeEdge[] => {
        if (places.colour(p) === null || places.colour(q) === null) {
            return [{ band: null, from: p, to: q }];
        }
        const [a, b] = colourOf(p) <= colourOf(q) ? [p, q] : [q, p];
        const [first, last] = [bandAt(bands, colourOf(a)), bandAt(bands, colourOf(b))];
        const cuts = Array.from({ length: last - first }, (_, k) => places.between(a, b, colourOf, elementAt(bands, first + k + 1).from));
        const at = [a, ...cuts, b];
        return cuts.length === 0 ? [{ band: elementAt(bands, first).band, from: a, to: b }]
            : at.slice(1).map((to, k) => ({ band: elementAt(bands, first + k).band, from: elementAt(at, k), to }));
    });
    return { places: places.done(), faces: shaped, loose, edges: drawn };
}

// A cell's four triangles painted at once: each band's loops together, a triangle that lies wholly in a band or above it whole.
function joined(outline: readonly number[], parts: readonly ShapePart[], low: number | null): ShapePart {
    const seen = new Map<number, (readonly number[])[]>();
    if (low !== null) {
        const order = [...new Set(parts.flatMap(p => [p.low, ...p.above.map(a => a.band)]))].filter(b => b !== null && b !== low).toSorted((p, q) => Number(p) - Number(q));
        for (const band of order) {
            if (band === null) {
                continue;
            }
            const loops = parts.flatMap(p => (p.low !== null && p.low >= band ? [p.outline] : p.above.filter(a => a.band === band).flatMap(a => a.loops)));
            seen.set(band, loops);
        }
    }
    return { outline, low, above: [...seen].map(([band, loops]) => ({ band, loops })), lines: parts.flatMap(p => p.lines) };
}
