// Layer 1: how a surface's faces are cut by the bands of its colours and by its contour lines (ADR-0967). Only the Script Core draws, so these are
// its own.
import { describe, expect, it } from 'vitest';
import type { ContourBand } from '../src/contours';
import { elementAt } from '../src/must';
import { bandAt, surfaceShape, type ShapeCuts, type SurfaceShape } from '../src/surface-shape';

const bands: readonly ContourBand[] = [{ from: 0, to: 1, band: 0 }, { from: 1, to: 2, band: 4 }, { from: 2, to: 3, band: 8 }];

const cell = (z: readonly (number | null)[], over: Partial<ShapeCuts> = {}): SurfaceShape => surfaceShape({
    nodes: z.map((h, k) => ({ x: k === 1 || k === 2 ? 1 : 0, y: k > 1 ? 1 : 0, z: h })), faces: [[0, 1, 2, 3]], bands, lines: [1, 2], edges: [], ...over,
});

const place = (shape: SurfaceShape, k: number): readonly number[] => Array.from(shape.places.subarray(3 * k, 3 * k + 3));

describe('surfaceShape', () => {
    it('ADR-0967: a face whose corners lie in one band is painted whole, and no line crosses it', () => {
        const [face] = cell([0.2, 0.4, 0.6, 0.4]).faces;
        expect(face).toEqual({ outline: [0, 1, 2, 3], low: 0, above: [], lines: [], parts: [] });
    });

    it('ADR-0967: a cell that slopes across a border is cut exactly along it, and its contour line lies on the cut', () => {
        const shape = cell([0, 2, 2, 0]);
        const face = elementAt(shape.faces, 0);
        expect([face.low, face.above.map(a => a.band)]).toEqual([0, [4, 8]]);
        const line = face.lines.filter(l => l.line === 0);
        expect(line.length).toBeGreaterThan(0);
        for (const { from, to } of line) {
            for (const end of [from, to]) {
                const [x, , z] = place(shape, end);
                expect([x, z]).toEqual([0.5, 1]);
            }
        }
        // Everything painted in the band above stands at the border or over it.
        for (const loop of elementAt(face.above, 0).loops) {
            expect(Math.min(...loop.map(k => elementAt(place(shape, k), 2)))).toBeGreaterThanOrEqual(1);
        }
    });

    it('ADR-0967, ADR-0948: a cell whose higher corners face one another is cut about its middle, the mean of the four', () => {
        const shape = cell([3, 0, 3, 0]);
        const face = elementAt(shape.faces, 0);
        expect(face.parts).toHaveLength(4);
        expect(place(shape, elementAt(elementAt(face.parts, 0).outline, 2))).toEqual([0.5, 0.5, 1.5]);
    });

    it('ADR-0967: coloured by another value, the colours part at that value\'s borders and the lines stay the height\'s', () => {
        const shape = cell([0, 2, 2, 0], { colours: [0, 0, 2, 2] });
        const face = elementAt(shape.faces, 0);
        const [x] = place(shape, elementAt(face.lines, 0).from);
        expect(x).toBe(0.5);
        const above = elementAt(face.above, 0).loops.flat().map(k => elementAt(place(shape, k), 1));
        expect(Math.min(...above)).toBe(0.5);
    });

    it('ADR-0967: a face with a corner that has nothing to be coloured by has no colour, and its lines all the same', () => {
        const face = elementAt(cell([0, 2, 2, 0], { colours: [0, null, 2, 2] }).faces, 0);
        expect([face.low, face.above]).toEqual([null, []]);
        expect(face.lines.length).toBeGreaterThan(0);
    });

    it('ADR-0967: a point that holds a value and lies on no face is a loose one, and a hole is none', () => {
        expect(cell([1, null, 2, 3], { faces: [] }).loose).toEqual([0, 2, 3]);
        expect(cell([1, 1, 1, 1]).loose).toEqual([]);
    });

    it('ADR-0967: an edge asked for is in pieces, each in the colour of the band it passes', () => {
        const shape = cell([0, 3, 3, 0], { edges: [[0, 1], [2, 1]] });
        expect(shape.edges.map(e => e.band)).toEqual([0, 4, 8, 8]);
        expect(shape.edges.slice(0, 3).map(e => elementAt(place(shape, e.to), 2))).toEqual([1, 2, 3]);
    });

    it('ADR-0967: a value on a border is in the band above it, and one below every band in the lowest', () => {
        expect([-1, 0, 1, 1.5, 2, 9].map(v => bandAt(bands, v))).toEqual([0, 0, 1, 1, 2, 2]);
    });
});
