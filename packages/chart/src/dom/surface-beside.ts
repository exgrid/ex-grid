// What is drawn on a surface beside it (ADR-0968): the bare lines of the one it is compared with, and the points it is held against, each with a line to the
// surface where it stands. Whether a piece of them lies over the surface or under it is the surface's and does not turn with it, so it is settled once; drawn,
// each piece is painted among the faces, so that what stands nearer hides it as it hides another face.
import { elementAt } from '../must';
import type { MeasuredQuote, SurfaceMesh } from '../surface-mesh';
import type { SurfacePen } from './surface-pens';

/** Adds a place to a drawing's, and says its count. */
export type AddPlace = (x: number, y: number, z: number) => number;

// A piece of a bare line, on one side of the surface, along the cells beside it: their counts, row by row, or a mesh's faces'.
interface Piece {
    readonly from: number;
    readonly to: number;
    readonly isOver: boolean;
    readonly cells: readonly number[];
}

/** A quoted point as it is drawn. */
export interface QuoteMark {
    /** Its place, and the place its line runs to: on the surface, or on the floor where the surface is not. */
    readonly at: number;
    readonly foot: number;
    readonly isOver: boolean;
    readonly isMeasured: boolean;
    /** The cells it stands in or between. */
    readonly cells: readonly number[];
}

/** What is painted among a surface's faces. */
export interface SurfaceBeside {
    readonly pieces: readonly Piece[];
    readonly quotes: readonly QuoteMark[];
}

/** The radius of a quoted point. */
export const quoteRadius = 3.2;

/** Prepares what is drawn beside a surface; `heights` are the other surface's, a node each. */
export function surfaceBeside(mesh: SurfaceMesh, heights: readonly (number | null)[] | null, quotes: readonly MeasuredQuote[],
    stride: { readonly x: number; readonly y: number }, add: AddPlace): SurfaceBeside {
    return { pieces: heights === null ? [] : linePieces(mesh, heights, stride, add), quotes: quotes.map(q => quoteMark(mesh, q, add)) };
}

function linePieces(mesh: SurfaceMesh, heights: readonly (number | null)[], stride: { readonly x: number; readonly y: number }, add: AddPlace): readonly Piece[] {
    const places = heights.map((z, k) => {
        const { x, y } = elementAt(mesh.nodes, k);
        return z === null ? null : { z, at: add(x, y, z) };
    });
    // How far the other surface stands above this one at a node: nothing hides it where this one has a hole.
    const over = (k: number, z: number): number => {
        const own = elementAt(mesh.nodes, k).z;
        return own === null ? 0 : z - own;
    };
    return linesOf(mesh, stride).flatMap(({ p, q, cells }): readonly Piece[] => {
        const [a, b] = [elementAt(places, p), elementAt(places, q)];
        if (a === null || b === null) {
            return [];
        }
        const [da, db] = [over(p, a.z), over(q, b.z)];
        if (da * db >= 0) {
            return [{ from: a.at, to: b.at, isOver: da + db >= 0, cells }];
        }
        // The two surfaces cross here, at one place, both being straight along a line of the grid.
        const t = da / (da - db);
        const [m, n] = [elementAt(mesh.nodes, p), elementAt(mesh.nodes, q)];
        const cross = add(m.x + (n.x - m.x) * t, m.y + (n.y - m.y) * t, a.z + (b.z - a.z) * t);
        return [{ from: a.at, to: cross, isOver: da > 0, cells }, { from: cross, to: b.at, isOver: db > 0, cells }];
    });
}

// Whether a line of a grid is one of those drawn: every so many, and the last.
const drawn = (k: number, every: number, last: number): boolean => k % every === 0 || k === last;

// The lines of the grid that are drawn, a step at a time, or a mesh's edges, with the cells or the faces on their two sides.
function linesOf(mesh: SurfaceMesh, stride: { readonly x: number; readonly y: number }): readonly { readonly p: number; readonly q: number; readonly cells: readonly number[] }[] {
    const [nx, ny] = [mesh.columns.length, mesh.rows.length];
    if (nx === 0) {
        const edges = new Map<string, { readonly p: number; readonly q: number; readonly cells: number[] }>();
        mesh.faces.forEach(({ corners }, k) => {
            corners.forEach((p, i) => {
                const q = elementAt(corners, (i + 1) % corners.length);
                const key = p < q ? `${String(p)} ${String(q)}` : `${String(q)} ${String(p)}`;
                const known = edges.get(key);
                if (known === undefined) {
                    edges.set(key, { p, q, cells: [k] });
                } else {
                    known.cells.push(k);
                }
            });
        });
        return [...edges.values()];
    }
    const [wide, deep] = [nx - 1, ny - 1];
    const along = mesh.rows.flatMap((row, j) => (!drawn(j, stride.y, deep) ? [] : row.slice(0, -1).map((p, i) => ({
        p, q: elementAt(row, i + 1), cells: [...(j > 0 ? [(j - 1) * wide + i] : []), ...(j < deep ? [j * wide + i] : [])],
    }))));
    const across = mesh.columns.flatMap((column, i) => (!drawn(i, stride.x, wide) ? [] : column.slice(0, -1).map((p, j) => ({
        p, q: elementAt(column, j + 1), cells: [...(i > 0 ? [j * wide + i - 1] : []), ...(i < wide ? [j * wide + i] : [])],
    }))));
    return [...along, ...across];
}

function quoteMark(mesh: SurfaceMesh, { x, y, z, surface }: MeasuredQuote, add: AddPlace): QuoteMark {
    const near = 1e-9;
    const [nx, ny] = [mesh.columns.length, mesh.rows.length];
    const between = (ks: readonly number[], of: 'x' | 'y', at: number): readonly number[] => ks.slice(0, -1).flatMap((k, i) => {
        const [from, to] = [elementAt(mesh.nodes, k)[of], elementAt(mesh.nodes, elementAt(ks, i + 1))[of]];
        return at >= from - near && at <= to + near ? [i] : [];
    });
    const cells = nx > 0
        ? between(elementAt(mesh.columns, 0), 'y', y).flatMap(j => between(elementAt(mesh.rows, 0), 'x', x).map(i => j * (nx - 1) + i)).filter(c => c < (nx - 1) * (ny - 1))
        : mesh.faces.flatMap(({ corners }, k) => {
            const at = corners.map(c => elementAt(mesh.nodes, c));
            return x >= Math.min(...at.map(n => n.x)) - near && x <= Math.max(...at.map(n => n.x)) + near
                && y >= Math.min(...at.map(n => n.y)) - near && y <= Math.max(...at.map(n => n.y)) + near ? [k] : [];
        });
    return { at: add(x, y, z), foot: add(x, y, surface === null ? mesh.zMin : surface), isOver: surface === null || z >= surface, isMeasured: surface !== null, cells };
}

/** What is painted before a cell's face and what after it, by its count in the order the faces are painted in. */
export interface BesidePainting {
    readonly before: ReadonlyMap<number, readonly ((pen: SurfacePen) => void)[]>;
    readonly after: ReadonlyMap<number, readonly ((pen: SurfacePen) => void)[]>;
}

/** How a surface's cells are seen: where each stands in the order they are painted in, the last such place, and whether a cell's upper side is the one seen. */
export interface SeenCells {
    readonly positionOf: (cell: number) => number;
    readonly last: number;
    readonly isFromAbove: (cell: number) => boolean;
}

// Has something painted at a place in the order.
function put(to: Map<number, ((pen: SurfacePen) => void)[]>, at: number, paint: (pen: SurfacePen) => void): void {
    const known = to.get(at);
    if (known === undefined) {
        to.set(at, [paint]);
    } else {
        known.push(paint);
    }
}

/** Sorts what stands beside a surface into the order its faces are painted in. */
export function besidePainting({ pieces, quotes }: SurfaceBeside, seen: SeenCells): BesidePainting {
    const before = new Map<number, ((pen: SurfacePen) => void)[]>();
    const after = new Map<number, ((pen: SurfacePen) => void)[]>();
    const runs = { before: new Map<number, (readonly number[])[]>(), after: new Map<number, (readonly number[])[]>() };
    for (const { from, to, isOver, cells } of pieces) {
        const { position, isBefore } = besidePosition(cells, isOver, seen);
        const runsAt = isBefore ? runs.before : runs.after;
        const known = runsAt.get(position);
        if (known === undefined) {
            runsAt.set(position, [[from, to]]);
        } else {
            known.push([from, to]);
        }
    }
    runs.before.forEach((lines, k) => { put(before, k, pen => { pen.line('ex-chart-surface-compared', lines); }); });
    runs.after.forEach((lines, k) => { put(after, k, pen => { pen.line('ex-chart-surface-compared', lines); }); });
    for (const { at, foot, isOver, isMeasured, cells } of quotes) {
        const cls = isOver ? 'ex-chart-surface-quote' : 'ex-chart-surface-quote ex-chart-surface-quote-below';
        const { position, isBefore } = besidePosition(cells, isOver, seen);
        put(isBefore ? before : after, position, pen => {
            pen.line(isMeasured ? 'ex-chart-surface-gap' : 'ex-chart-surface-stem', [[at, foot]]);
            pen.dot(cls, at, quoteRadius, null);
        });
    }
    return { before, after };
}

/** Where among the faces something beside the surface is painted: over the last of the cells it stands by where it lies on the side of them that is seen, and
 * under the first of them where it lies on the other. A nearer face hides it either way, and nothing hides it where the surface is not. */
export function besidePosition(cells: readonly number[], isOver: boolean, { positionOf, last, isFromAbove }: SeenCells): { readonly position: number; readonly isBefore: boolean } {
    if (cells.length === 0) {
        return { position: last, isBefore: false };
    }
    const at = cells.map(positionOf);
    const [first, nearest] = [Math.min(...at), Math.max(...at)];
    const isBefore = isOver !== isFromAbove(elementAt(cells, at.indexOf(nearest)));
    return { position: isBefore ? first : nearest, isBefore };
}
