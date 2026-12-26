// A surface read flat (ADR-0948): the values its contour lines are drawn at, the bands between them and their colours, and where the lines and the bands
// lie on the floor. ExChart.Engine's `Contours` chooses the values alike (tests/cases/chart/contours.json); where they lie is the browser's alone. Between
// the points the surface is what its faces are: linear on a mesh's triangles, and on the four triangles a grid's cell has about its middle.
import { elementAt } from './must';
import { greatest, least, roundToDigits } from './numbers';
import { surfaceBandCount, type SurfaceDefinition } from './surface';
import type { SurfaceMesh, SurfaceTick } from './surface-mesh';
import { toNumber } from './values';

/** The stretch of values between two contour lines, and its colour. */
export interface ContourBand {
    /** Where it begins, on the vertical scale. */
    readonly from: number;
    /** Where it ends. */
    readonly to: number;
    /** Its colour, 0 to `surfaceBandCount` - 1. */
    readonly band: number;
}

/** What a surface is drawn by when it is read flat. */
export interface ContourLevels {
    /** The values lines are drawn at, those between the lowest and the highest value, from the lowest: on the vertical scale, and as written. */
    readonly lines: readonly SurfaceTick[];
    /** The bands between them, from the lowest; the first and the last reach the next level out where there is one. */
    readonly bands: readonly ContourBand[];
    /** What the colour bar beside them labels: every level it holds. */
    readonly ticks: readonly SurfaceTick[];
    /** The value the colours part at, on the vertical scale, where it is one of the lines. */
    readonly centre: number | null;
    /** Whether two bands beside one another have one colour, so that only their line parts them. */
    readonly shared: boolean;
}

const eps = 1e-9;

// How far apart round levels stand (ADR-0948), and the ratios from one to the next about a centre on a logarithmic scale.
const [roundSteps, mostAside] = [[1, 2, 2.5, 5, 10, 20], Math.trunc(surfaceBandCount / 2)];

// `k` of 10 to the power of `e`: divided where the power is below one, so that a decimal is the number nearest to it and no sum's.
const tens = (k: number, e: number): number => (e < 0 ? k / 10 ** -e : k * 10 ** e);

// The k-th of the least round steps at which `count` says there are no more than `most` bands.
function roundStep(span: number, most: number, count: (step: number) => number): (k: number) => number {
    const e = Math.floor(Math.log10(span / most) - eps);
    const f = roundSteps.find(s => count(tens(s, e)) <= most);
    if (f === undefined) {
        throw new Error(`Internal: no round step parts ${String(span)} into ${String(most)} bands.`);
    }
    return k => tens(k * f, e);
}

// Without what a sum or a power adds far below `size`.
function tidy(value: number, size: number): number {
    const digits = Math.max(0, 10 - Math.floor(Math.log10(size)));
    return digits > 15 ? value : roundToDigits(value, digits);
}

const runOf = (from: number, to: number, at: (k: number) => number): number[] => Array.from({ length: to - from + 1 }, (_, i) => at(from + i) + 0);

// The levels between and about two values as they are, not on their scale.
function roundLevels(lo: number, hi: number, centre: number | undefined, logarithmic: boolean): readonly number[] {
    if (logarithmic) {
        if (centre !== undefined) {
            const reach = Math.max(Math.abs(Math.log10(hi / centre)), Math.abs(Math.log10(lo / centre)));
            const asideAt = (r: number): number => Math.ceil(reach / Math.log10(r) - eps);
            const found = [1.25, 2, 5, 10].find(r => asideAt(r) <= mostAside);
            let ratio = found === undefined ? 100 : found;
            while (asideAt(ratio) > mostAside) {
                ratio *= 10;
            }
            const aside = Math.max(1, asideAt(ratio));
            return runOf(-aside, aside, k => {
                const at = k < 0 ? centre / ratio ** -k : centre * ratio ** k;
                return k === 0 ? centre : tidy(at, at);
            });
        }
        if (hi / lo > 10) {
            const first = Math.floor(Math.log10(lo) + eps);
            const last = Math.ceil(Math.log10(hi) - eps);
            const fine = runOf(first, last, k => k).flatMap(k => [tens(1, k), tens(2, k), tens(5, k)]);
            const from = fine.findLastIndex(v => v <= lo * (1 + eps));
            const to = fine.findIndex(v => v >= hi * (1 - eps));
            if (to - from <= surfaceBandCount) {
                return fine.slice(from, to + 1);
            }
            const by = Math.ceil((last - first) / surfaceBandCount);
            return runOf(0, Math.ceil((last - first) / by), k => tens(1, first + k * by));
        }
    }
    if (centre !== undefined) {
        const reach = Math.max(Math.abs(hi - centre), Math.abs(lo - centre));
        const span = reach > 0 ? reach : centre === 0 ? 1 : Math.abs(centre) / 10;
        const aside = (step: number): number => Math.ceil(span / step - eps);
        const step = roundStep(span, mostAside, aside);
        return runOf(-aside(step(1)), aside(step(1)), k => (k === 0 ? centre : tidy(centre + step(k), step(1))));
    }
    const first = (step: number): number => Math.floor(lo / step + eps);
    const last = (step: number): number => Math.ceil(hi / step - eps);
    const step = roundStep(hi - lo, surfaceBandCount, s => last(s) - first(s));
    return runOf(first(step(1)), last(step(1)), step);
}

/** The values a surface's contour lines are drawn at, and its bands (ADR-0948): the Consumer's `contours`, or round ones, nine bands at most. */
export function contourLevels(definition: SurfaceDefinition): ContourLevels {
    return levelsOf(definition.present().map(toNumber), definition.effectiveZScale === 'logarithmic', definition.contours, definition.centre, v => definition.writeZTick(v));
}

/** The bands a surface's faces are coloured by (ADR-0967): its contour lines' own, or, coloured by another value, round ones of that value's. */
export function colourLevels(definition: SurfaceDefinition): ContourLevels {
    const { colour } = definition;
    return colour === undefined ? contourLevels(definition)
        : levelsOf(heldColours(definition), false, undefined, colour.centre, v => definition.writeColourTick(v));
}

// The values the points that have a height are coloured by.
function heldColours(definition: SurfaceDefinition): readonly number[] {
    return Array.from({ length: definition.nodeCount }, (_, k) => (definition.node(k)[2] === null ? null : definition.colourOf(k))).filter(v => v !== null).map(toNumber);
}

function levelsOf(present: readonly number[], logarithmic: boolean, asked: readonly number[] | undefined, centre: number | undefined, write: (value: number) => string): ContourLevels {
    const [lo, hi] = [least(present), greatest(present)];
    const scale = (v: number): number => (logarithmic ? Math.log10(v) : v);
    // Values all alike have no line between them, and one band.
    const all = asked !== undefined ? asked.filter(v => !logarithmic || v > 0) : lo === hi && centre === undefined ? [] : roundLevels(lo, hi, centre, logarithmic);

    // About a centre round levels reach as far to either side, whatever side the values lie on; the bar then says so (ADR-0310).
    const whole = asked === undefined && centre !== undefined;
    const below = whole ? all[0] : all.findLast(v => v <= lo);
    const above = whole ? all.at(-1) : all.find(v => v >= hi);
    const away = (v: number): number => (logarithmic ? v / 2 : v === 0 ? 1 : Math.abs(v) / 10);
    const [first, last] = [below === undefined ? lo : below, above === undefined ? hi : above];
    // Values all at one level, or alike with none asked for, are a band about them.
    const [from, to] = last > first ? [first, last] : [first - away(first), last + away(last)];
    const inside = all.filter(v => v > from && v < to);
    const bands = colours([from, ...inside, to].map(scale), centre === undefined ? undefined : scale(centre));
    const tick = (v: number): SurfaceTick => Object.freeze({ value: scale(v), label: write(v) });
    const lines = inside.filter(v => v > lo && v < hi);
    const labelled = [...(below === undefined ? [] : [below]), ...inside, ...(above === undefined || above === below ? [] : [above])];
    return Object.freeze({
        lines: Object.freeze(lines.map(tick)), bands: Object.freeze(bands), ticks: Object.freeze((labelled.length > 0 ? labelled : [lo]).map(tick)),
        centre: centre !== undefined && lines.includes(centre) ? scale(centre) : null,
        shared: bands.some((b, i) => i > 0 && b.band === elementAt(bands, i - 1).band),
    });
}

// From the lowest band to the highest through all the colours there are, or by how far a band reaches from the centre, alike on both sides of it.
function colours(edges: readonly number[], centre: number | undefined): readonly ContourBand[] {
    const count = edges.length - 1;
    const most = surfaceBandCount - 1;
    const reach = centre === undefined ? 0 : Math.max(Math.abs(elementAt(edges, 0) - centre), Math.abs(elementAt(edges, count) - centre));
    return Array.from({ length: count }, (_, i): ContourBand => {
        const [from, to] = [elementAt(edges, i), elementAt(edges, i + 1)];
        if (centre === undefined) {
            return Object.freeze({ from, to, band: count === 1 ? most / 2 : count > surfaceBandCount ? Math.floor(i * surfaceBandCount / count) : Math.floor(i * most / (count - 1) + 0.5) });
        }
        if (from < centre && to > centre) {
            return Object.freeze({ from, to, band: mostAside });
        }
        const depth = Math.max(1, Math.floor(mostAside * Math.max(Math.abs(from - centre), Math.abs(to - centre)) / reach + 0.5 + eps));
        return Object.freeze({ from, to, band: from >= centre ? mostAside + depth : mostAside - depth });
    });
}

/** What a flat surface says under it besides its definition's Notes (ADR-0948): how it is read between its points, and what its colours or its levels leave unsaid. */
export function contourNotes(definition: SurfaceDefinition): readonly string[] {
    const { lines, shared } = contourLevels(definition);
    return [
        definition.isMesh ? 'Between the nodes the lines and the colours are linear on the Consumer\'s triangles (P1).' : 'Between the points the lines and the colours are linear in each cell.',
        ...(lines.length === 0 && definition.contours !== undefined ? ['No line is drawn: the values lie between two of the contours asked for.'] : []),
        ...(shared ? ['Some bands beside one another have one colour; the line between them parts them.'] : []),
    ];
}

/** A place on the floor, 0 to 1 across and along. */
export interface FloorPoint {
    /** Its place across the floor. */
    readonly x: number;
    /** Its place along it. */
    readonly y: number;
}

/** Runs of places on the floor: the corners of polygons, which meet and do not overlap, or the places along a line. */
export type FloorArea = readonly (readonly FloorPoint[])[];

interface Corner extends FloorPoint {
    readonly key: number;
    readonly z: number;
}

// The triangles of a surface's faces, and its cells whole, in their order.
interface Facet {
    readonly corners: readonly Corner[];
    readonly triangles: readonly (readonly [Corner, Corner, Corner])[];
}

function facets(mesh: SurfaceMesh): readonly Facet[] {
    const corner = (key: number): Corner => {
        const { x, y, z } = elementAt(mesh.nodes, key);
        if (z === null) {
            throw new Error(`Internal: a face names node ${String(key)}, which holds no value.`);
        }
        return { key, x, y, z };
    };
    return mesh.faces.map((face, i) => {
        const corners = face.corners.map(corner);
        const [a, b, c, d] = corners;
        if (a === undefined || b === undefined || c === undefined) {
            throw new Error('Internal: a face has three corners at least.');
        }
        if (d === undefined) {
            return { corners, triangles: [[a, b, c]] };
        }
        // A cell whose two higher corners face one another could be joined either way: its middle, the mean of the four, says which.
        const mean = (of: (p: Corner) => number): number => (of(a) + of(b) + of(c) + of(d)) / 4;
        const middle: Corner = { key: mesh.nodes.length + i, x: mean(p => p.x), y: mean(p => p.y), z: mean(p => p.z) };
        return { corners, triangles: [[a, b, middle], [b, c, middle], [c, d, middle], [d, a, middle]] };
    });
}

// Where an edge crosses a level, counted from its corner of the lesser key, so that the two triangles that share it find one place.
function crossing(p: Corner, q: Corner, level: number): FloorPoint {
    const [a, b] = p.key < q.key ? [p, q] : [q, p];
    const t = (level - a.z) / (b.z - a.z);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** Where the surface lies at each of some levels or above: drawn one over another from the lowest, they are its bands. */
export function areasAbove(mesh: SurfaceMesh, levels: readonly number[]): readonly FloorArea[] {
    const all = facets(mesh);
    return levels.map((level): FloorArea => {
        const area: (readonly FloorPoint[])[] = [];
        // Cells of a row that lie whole above the level, joined into one: its first corners and its last.
        let run: { readonly start: readonly [Corner, Corner]; end: readonly [Corner, Corner] } | undefined;
        const close = (): void => {
            if (run !== undefined) {
                area.push([run.start[0], run.end[0], run.end[1], run.start[1]]);
                run = undefined;
            }
        };
        for (const { corners, triangles } of all) {
            const [a, b, c, d] = corners;
            if (corners.every(p => p.z < level)) {
                continue;
            }
            if (corners.every(p => p.z >= level)) {
                if (a === undefined || b === undefined || c === undefined || d === undefined) {
                    area.push(corners);
                    continue;
                }
                if (run === undefined || run.end[0].key !== a.key || run.end[1].key !== d.key) {
                    close();
                    run = { start: [a, d], end: [b, c] };
                } else {
                    run.end = [b, c];
                }
                continue;
            }
            for (const triangle of triangles) {
                const piece = triangle.flatMap((p, i): readonly FloorPoint[] => {
                    const q = elementAt(triangle, (i + 1) % 3);
                    return [...(p.z >= level ? [p] : []), ...(p.z >= level !== q.z >= level ? [crossing(p, q, level)] : [])];
                });
                if (piece.length > 2) {
                    area.push(piece);
                }
            }
        }
        close();
        return area;
    });
}

/** The lines of some values across a surface: the runs of each, closed where one comes back to its start. */
export function contourRuns(mesh: SurfaceMesh, levels: readonly number[]): readonly FloorArea[] {
    const all = facets(mesh);
    return levels.map(level => runsAt(all, mesh.nodes.length + mesh.faces.length, level));
}

function runsAt(all: readonly Facet[], count: number, level: number): FloorArea {
    // Each crossed edge, where it is crossed, and the edges a triangle joins it to.
    const crossed = new Map<number, { readonly at: FloorPoint; readonly joined: number[] }>();
    for (const { corners, triangles } of all) {
        if (corners.every(p => p.z >= level) || corners.every(p => p.z < level)) {
            continue;
        }
        for (const triangle of triangles) {
            const ends = triangle.flatMap((p, i) => {
                const q = elementAt(triangle, (i + 1) % 3);
                if (p.z >= level === q.z >= level) {
                    return [];
                }
                const key = Math.min(p.key, q.key) * count + Math.max(p.key, q.key);
                const seen = crossed.get(key);
                const edge = seen === undefined ? { at: crossing(p, q, level), joined: [] } : seen;
                crossed.set(key, edge);
                return [{ key, edge }];
            });
            const [from, to] = ends;
            if (from !== undefined && to !== undefined) {
                from.edge.joined.push(to.key);
                to.edge.joined.push(from.key);
            }
        }
    }
    const runs: FloorPoint[][] = [];
    const follow = (start: number): void => {
        const run: FloorPoint[] = [];
        let at: number | undefined = start;
        while (at !== undefined) {
            const edge = crossed.get(at);
            if (edge === undefined) {
                throw new Error('Internal: a contour line runs to an edge it does not cross.');
            }
            run.push(edge.at);
            const next = edge.joined.shift();
            if (next !== undefined) {
                const back = crossed.get(next)?.joined;
                back?.splice(back.indexOf(at), 1);
            }
            at = next;
        }
        runs.push(run);
    };
    // From the ends of the surface first, so that a line that has them is one run; what is left goes round.
    for (const [key, { joined }] of crossed) {
        if (joined.length === 1) {
            follow(key);
        }
    }
    for (const [key, { joined }] of crossed) {
        while (joined.length > 0) {
            follow(key);
        }
    }
    return runs;
}
