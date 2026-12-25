// Layer 1 (ADR-0948): where a surface's contour lines and its bands lie on the floor. The values they are drawn at are both engines' (tests/cases/chart/contours.json);
// where they lie is the Script Core's alone, as its projection is.
import { describe, expect, it } from 'vitest';
import { areasAbove, contourRuns, type FloorArea, type FloorPoint } from '../src/contours';
import { elementAt } from '../src/must';
import { SurfaceDefinition, type SurfaceAxisOptions } from '../src/surface';
import { surfaceMesh, type SurfaceMesh } from '../src/surface-mesh';

const axis = (title: string, count: number): SurfaceAxisOptions => ({ title, values: Array.from({ length: count }, (_, i) => i), scale: 'proportional' });

// A grid whose values stand evenly from 0 to 1 each way, a row at a time from the lowest y.
function meshOf(z: readonly (readonly (number | null)[])[]): SurfaceMesh {
    return surfaceMesh(SurfaceDefinition.grid({ x: axis('x', elementAt(z, 0).length), y: axis('y', z.length), z, zTitle: 'z' }));
}

const runsAt = (mesh: SurfaceMesh, level: number): FloorArea => elementAt(contourRuns(mesh, [level]), 0);
const above = (mesh: SurfaceMesh, level: number): FloorArea => elementAt(areasAbove(mesh, [level]), 0);

// The area of some polygons, by the shoelace formula, all taken as positive.
const sizeOf = (area: FloorArea): number => area.reduce((sum, run) => sum + Math.abs(run.reduce((s, p, i) => {
    const q = elementAt(run, (i + 1) % run.length);
    return s + p.x * q.y - q.x * p.y;
}, 0)) / 2, 0);

const near = (a: FloorPoint, b: FloorPoint): boolean => Math.hypot(a.x - b.x, a.y - b.y) < 1e-12;
const ends = (run: readonly FloorPoint[]): readonly [FloorPoint, FloorPoint] => [elementAt(run, 0), elementAt(run, run.length - 1)];

describe('contourRuns', () => {
    it('ADR-0948: on a plane a line is one straight run from edge to edge, at the place its value has between the points', () => {
        const runs = runsAt(meshOf([[0, 10, 20], [0, 10, 20], [0, 10, 20]]), 5);
        expect(runs).toHaveLength(1);
        const run = elementAt(runs, 0);
        expect(run.every(p => Math.abs(p.x - 0.25) < 1e-12)).toBe(true);
        expect(ends(run).map(p => p.y).toSorted((a, b) => a - b)).toEqual([0, 1]);
    });

    it('ADR-0948: round a peak a line closes on itself', () => {
        const runs = runsAt(meshOf([[0, 0, 0], [0, 8, 0], [0, 0, 0]]), 4);
        expect(runs).toHaveLength(1);
        const [first, last] = ends(elementAt(runs, 0));
        expect(near(first, last)).toBe(true);
    });

    it('ADR-0948: where the higher corners of a cell face one another, the mean of the four says which are joined', () => {
        // The middle stands at 5: below it the two higher corners are joined, above it the two lower.
        const saddle = meshOf([[10, 0], [0, 10]]);
        const cutsOff = (level: number, corner: FloorPoint): boolean => runsAt(saddle, level).some(run => {
            const reach = Math.max(...run.map(p => Math.hypot(p.x - corner.x, p.y - corner.y)));
            return reach < 0.75;
        });
        expect(runsAt(saddle, 4)).toHaveLength(2);
        expect([cutsOff(4, { x: 1, y: 0 }), cutsOff(4, { x: 0, y: 1 })]).toEqual([true, true]);
        expect(runsAt(saddle, 6)).toHaveLength(2);
        expect([cutsOff(6, { x: 0, y: 0 }), cutsOff(6, { x: 1, y: 1 })]).toEqual([true, true]);
    });

    it('ADR-0948, ADR-0274: a line ends at a hole, and is not led across it', () => {
        const runs = runsAt(meshOf([[0, 0, 0, 0, 0], [10, 10, 10, 10, 10], [20, 20, null, 20, 20]]), 15);
        expect(runs).toHaveLength(2);
        const across = runs.flatMap(run => run.map(p => p.x));
        // The hole stands at 0.5, and the cells on either side of it are not drawn.
        expect(across.some(x => x > 0.25 + 1e-12 && x < 0.75 - 1e-12)).toBe(false);
    });

    it('ADR-0948, ADR-0311: on a mesh a line runs across the Consumer\'s own triangles', () => {
        const mesh = surfaceMesh(SurfaceDefinition.fromTriangles({
            nodes: [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 1 }, { x: 0, y: 1, z: 1 }, { x: 1, y: 1, z: 2 }],
            triangles: [{ a: 0, b: 1, c: 3 }, { a: 0, b: 3, c: 2 }], xTitle: 'x', yTitle: 'y', zTitle: 'u',
        }));
        const runs = runsAt(mesh, 0.5);
        expect(runs).toHaveLength(1);
        // x + y is 0.5 along it, across the edge the two triangles share.
        expect(elementAt(runs, 0).every(p => Math.abs(p.x + p.y - 0.5) < 1e-12)).toBe(true);
        expect(elementAt(runs, 0)).toHaveLength(3);
    });

    it('ADR-0948: a line at a value the points hold is drawn through them once', () => {
        const runs = runsAt(meshOf([[0, 5, 10], [0, 5, 10], [0, 5, 10]]), 5);
        expect(runs).toHaveLength(1);
        expect(elementAt(runs, 0).every(p => Math.abs(p.x - 0.5) < 1e-12)).toBe(true);
    });
});

describe('areasAbove', () => {
    it('ADR-0948: a band covers what lies at its foot or above, whole cells and parts of them alike', () => {
        const plane = meshOf([[0, 10, 20], [0, 10, 20], [0, 10, 20]]);
        expect(sizeOf(above(plane, -Infinity))).toBeCloseTo(1, 12);
        expect(sizeOf(above(plane, 5))).toBeCloseTo(0.75, 12);
        expect(sizeOf(above(plane, 15))).toBeCloseTo(0.25, 12);
        expect(above(plane, 25)).toEqual([]);
    });

    it('ADR-0948: cells side by side that lie whole in a band are one polygon, so that a large surface is no large drawing', () => {
        const wide = meshOf([Array.from({ length: 50 }, () => 1), Array.from({ length: 50 }, () => 1)]);
        expect(above(wide, 0)).toHaveLength(1);
    });

    it('ADR-0948, ADR-0274: no band covers a hole, nor the cells round it', () => {
        const holed = meshOf([[1, 1, 1, 1], [1, null, 1, 1], [1, 1, 1, 1]]);
        // Of six cells the four round the hole are not drawn.
        expect(sizeOf(above(holed, -Infinity))).toBeCloseTo(2 / 6, 12);
    });
});
