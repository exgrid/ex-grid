// What a surface's 3D entry is handed to draw (ADR-0255): the points placed on the floor and the vertical
// scale, the faces with their colour bands, the floor's lines and the vertical scale's ticks, and the colour
// bar. The core decides all of it — where each value lies on each scale (ADR-0312) and how each face is
// coloured (ADR-0310) — and the entry only projects, orders and draws it. The port of the C# engine's
// `SurfaceMesh`, held to it by the shared cases under tests/cases/chart/ (ADR-0370).
import { colourLevels, contourLevels } from './contours';
import { defined, elementAt } from './must';
import { firstBy, greatest, least, roundToDigits } from './numbers';
import { isSpacedEvenly, lessThan, placeOnAxis, surfaceBandCount, type SurfaceAxis, type SurfaceDefinition, type SurfaceQuote, type SurfaceSlice, type SurfaceValue } from './surface';
import { bandAt } from './surface-shape';
import { decades, logSteps, nice, steps } from './ticks';
import type { ChartValue } from './model';
import { toNumber } from './values';

/** A labelled position on one of a surface's scales: its value there, and its label or `null` where labels would crowd. */
export interface SurfaceTick {
    /** A fraction of the floor for x and y; a value on the vertical scale for z and the colour bar. */
    readonly value: number;
    /** The label, or `null` for a line drawn unlabelled. */
    readonly label: string | null;
}

/** A point of a surface as the 3D entry places it. */
export interface SurfaceMeshNode {
    /** Its place across the floor, 0 to 1. */
    readonly x: number;
    /** Its place along the floor, 0 to 1. */
    readonly y: number;
    /** Its value on the vertical scale (its logarithm on a logarithmic one), or `null` at a hole. */
    readonly z: number | null;
    /** Whether its value is interpolated, so the entry draws it no dot (ADR-0257). */
    readonly interpolated: boolean;
}

/** A face the 3D entry draws: its corners, as indices of the nodes, and its colour band. */
export interface SurfaceFace {
    /** Four corners for a grid's cell, three for a mesh's triangle. */
    readonly corners: readonly number[];
    /** The colour its middle lies in, 0 to `surfaceBandCount` - 1; drawn, it is cut where one band ends and the next begins (ADR-0967). */
    readonly band: number;
}

/** The colour bar beside a surface (ADR-0310). */
export interface SurfaceColourBar {
    /** The value at the foot of the lowest band, on the vertical scale. */
    readonly from: number;
    /** The value at the head of the highest band. */
    readonly to: number;
    /** The labelled values along it. */
    readonly ticks: readonly SurfaceTick[];
    /** Whether the bands diverge from a centre. */
    readonly diverging: boolean;
    /** How many colours the bands are taken from: `surfaceBandCount`. */
    readonly bands: number;
}

/** A point of a slice's line on the surface, placed as a mesh node is. */
export interface SurfaceMeshPoint {
    /** Its place across the floor, 0 to 1. */
    readonly x: number;
    /** Its place along the floor, 0 to 1. */
    readonly y: number;
    /** Its value on the vertical scale. */
    readonly z: number;
}

/** What the 3D entry is handed to draw a surface (ADR-0255). */
export interface SurfaceMesh {
    /** The x axis' title. */
    readonly xTitle: string;
    /** The y axis' title. */
    readonly yTitle: string;
    /** The values' title. */
    readonly zTitle: string;
    /** The points, counted as the definition's `nodeCount` counts them. */
    readonly nodes: readonly SurfaceMeshNode[];
    /** The faces to draw; a face with a hole at a corner is no face. */
    readonly faces: readonly SurfaceFace[];
    /** A grid's lines along x, one per y value, as node indices; empty for a mesh. */
    readonly rows: readonly (readonly number[])[];
    /** A grid's lines along y, one per x value, as node indices; empty for a mesh. */
    readonly columns: readonly (readonly number[])[];
    /** The floor's lines across x. */
    readonly xLines: readonly SurfaceTick[];
    /** The floor's lines along y. */
    readonly yLines: readonly SurfaceTick[];
    /** The bottom of the vertical scale. */
    readonly zMin: number;
    /** The top of the vertical scale. */
    readonly zMax: number;
    /** The vertical scale's ticks. */
    readonly zTicks: readonly SurfaceTick[];
    /** The colour bar. */
    readonly bar: SurfaceColourBar;
    /** How many points are holes. */
    readonly holes: number;
}

const tick = (value: number, label: string | null): SurfaceTick => Object.freeze({ value, label });

const point = (x: number, y: number, z: number): SurfaceMeshPoint => Object.freeze({ x, y, z });

/** The mesh of `definition`. */
export function surfaceMesh(definition: SurfaceDefinition): SurfaceMesh {
    const frame = new Frame(definition);
    const nodes: SurfaceMeshNode[] = Array.from({ length: definition.nodeCount }, (_, k) => {
        const [x, y, z] = definition.node(k);
        return Object.freeze({ x: frame.atX(k, x), y: frame.atY(k, y), z: z === null ? null : frame.scale(toNumber(z)), interpolated: definition.isInterpolatedNode(k) });
    });
    // The vertical scale holds what stands beside the surface too: the one it is compared with, the points it is held against and its levels (ADR-0968).
    const { compared, levels } = definition;
    const present = [
        ...nodes.flatMap(n => (n.z === null ? [] : [n.z])),
        ...[...(compared === undefined ? [] : compared.values.flat()), ...quotesPlaced(definition).map(q => q.quote.z), ...levels.map(l => l.value)]
            .flatMap(v => (v === null ? [] : [frame.scale(toNumber(v))])),
    ];
    const lo = least(present);
    const hi = greatest(present);

    let zMin: number;
    let zMax: number;
    let zTicks: readonly number[];
    if (frame.logarithmic) {
        const [dMin, dMax] = decades(10 ** lo, 10 ** hi);
        zMin = Math.log10(dMin);
        zMax = Math.log10(dMax);
        zTicks = logSteps(dMin, dMax).map(Math.log10);
    } else {
        const n = nice(lo, hi);
        zMin = n.min;
        zMax = n.max;
        zTicks = steps(n.min, n.max, n.step);
    }

    // The colours are the contour map's, so that both forms read alike (ADR-0967): a face is in the band its middle lies in.
    const { bands, ticks } = colourLevels(definition);
    const own = definition.colour === undefined;
    const colours = nodes.map((n, k) => {
        const other = own || n.z === null ? null : definition.colourOf(k);
        return own ? n.z : other === null ? null : toNumber(other);
    });

    const nx = definition.isMesh ? 0 : definition.x.values.length;
    const ny = definition.isMesh ? 0 : definition.y.values.length;
    const triangles = definition.triangles;
    const cornerSets = triangles === undefined ? cells(nx, ny) : triangles.map(t => [t.a, t.b, t.c]);
    const faces: SurfaceFace[] = [];
    for (const corners of cornerSets) {
        if (corners.some(k => elementAt(nodes, k).z === null)) {
            continue;
        }
        // One with a corner that has no value to be coloured by is drawn without a colour; its other corners say which it would have.
        const values = corners.map(k => elementAt(colours, k)).filter(v => v !== null);
        const middle = values.reduce((total, v) => total + v, 0) / Math.max(1, values.length);
        faces.push(Object.freeze({ corners: Object.freeze(corners), band: elementAt(bands, bandAt(bands, middle)).band }));
    }

    const bar: SurfaceColourBar = Object.freeze({
        from: elementAt(bands, 0).from, to: elementAt(bands, bands.length - 1).to, ticks, diverging: (own ? definition.centre : definition.colour.centre) !== undefined, bands: surfaceBandCount,
    });

    const rows = Array.from({ length: ny }, (_, j) => Object.freeze(Array.from({ length: nx }, (__, i) => j * nx + i)));
    const columns = Array.from({ length: nx }, (_, i) => Object.freeze(Array.from({ length: ny }, (__, j) => j * nx + i)));

    return Object.freeze({
        xTitle: definition.x.title, yTitle: definition.y.title, zTitle: definition.zTitle,
        nodes: Object.freeze(nodes), faces: Object.freeze(faces), rows: Object.freeze(rows), columns: Object.freeze(columns),
        xLines: frame.floorLines(definition.x), yLines: frame.floorLines(definition.y), zMin, zMax,
        zTicks: Object.freeze(zTicks.map(v => tick(v, frame.label(v)))), bar, holes: nodes.filter(n => n.z === null).length,
    });
}

function cells(nx: number, ny: number): number[][] {
    const result: number[][] = [];
    for (let j = 0; j < ny - 1; j++) {
        for (let i = 0; i < nx - 1; i++) {
            result.push([j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i]);
        }
    }
    return result;
}

/**
 * The slice's line on the surface, placed as the mesh's points are, in runs broken at a hole: along a
 * grid's line, or across a mesh's triangles where the slice cuts them (ADR-0311). Empty when the slice is
 * not on this surface.
 */
export function surfaceSlicePath(definition: SurfaceDefinition, slice: SurfaceSlice): readonly (readonly SurfaceMeshPoint[])[] {
    const frame = new Frame(definition);
    const onX = slice.axis === 'x';
    const runs: (readonly SurfaceMeshPoint[])[] = [];
    if (definition.isMesh) {
        const cut = definition.cut(slice);
        if (cut === undefined || typeof slice.value !== 'number') {
            return runs;
        }
        const fixedAt = onX ? frame.placeX(slice.value) : frame.placeY(slice.value);
        for (const run of cut) {
            runs.push(Object.freeze(run.map(p => (onX
                ? point(fixedAt, frame.placeY(p.along), frame.scale(toNumber(p.z)))
                : point(frame.placeX(p.along), fixedAt, frame.scale(toNumber(p.z)))))));
        }
        return Object.freeze(runs);
    }

    const fixedAxis = onX ? definition.x : definition.y;
    const index = fixedAxis.indexOf(slice.value);
    if (index < 0) {
        return runs;
    }
    const nx = definition.x.values.length;
    const count = onX ? definition.y.values.length : nx;
    let current: SurfaceMeshPoint[] = [];
    for (let k = 0; k < count; k++) {
        const node = onX ? k * nx + index : index * nx + k;
        const [x, y, z] = definition.node(node);
        if (z === null) {
            if (current.length > 0) {
                runs.push(Object.freeze(current));
            }
            current = [];
            continue;
        }
        current.push(point(frame.atX(node, x), frame.atY(node, y), frame.scale(toNumber(z))));
    }
    if (current.length > 0) {
        runs.push(Object.freeze(current));
    }
    return Object.freeze(runs);
}

/** A quoted point as it is placed (ADR-0968). */
export interface PlacedQuote {
    readonly quote: SurfaceQuote;
    /** Its place across the floor, 0 to 1. */
    readonly x: number;
    /** Its place along it. */
    readonly y: number;
}

/** A quoted point on the vertical scale, with the surface's height where it stands, `null` where the surface has none there. */
export interface MeasuredQuote extends PlacedQuote {
    readonly z: number;
    readonly surface: number | null;
}

// The quoted points a surface has a place for.
function quotesPlaced(definition: SurfaceDefinition): readonly PlacedQuote[] {
    return definition.quotes.flatMap(quote => {
        const x = placeOnAxis(definition.x, quote.x, isSpacedEvenly(definition, definition.x));
        const y = placeOnAxis(definition.y, quote.y, isSpacedEvenly(definition, definition.y));
        return x === undefined || y === undefined ? [] : [{ quote, x, y }];
    });
}

/** The quoted points of `definition`, whose mesh is `mesh`, with the surface's height where each stands: linear on the faces as they are drawn (ADR-0968). */
export function measuredQuotes(definition: SurfaceDefinition, mesh: SurfaceMesh): readonly MeasuredQuote[] {
    const frame = new Frame(definition);
    return quotesPlaced(definition).map(q => ({ ...q, z: frame.scale(toNumber(q.quote.z)), surface: heightAt(mesh, q.x, q.y) }));
}

/** The heights of the surface `definition` is compared with, a node each on this one's vertical scale; `null` where it is compared with none. */
export function comparedHeights(definition: SurfaceDefinition): readonly (number | null)[] | null {
    const { compared } = definition;
    const frame = new Frame(definition);
    return compared === undefined ? null : compared.values.flat().map(v => (v === null ? null : frame.scale(toNumber(v))));
}

/** The value at a height of `definition`'s vertical scale. */
export function valueAt(definition: SurfaceDefinition, height: number): number {
    return definition.effectiveZScale === 'logarithmic' ? 10 ** height : height;
}

/** The height of `value` on `definition`'s vertical scale. */
export function heightOf(definition: SurfaceDefinition, value: number): number {
    return definition.effectiveZScale === 'logarithmic' ? Math.log10(value) : value;
}

// The surface's height at a place on its floor: on the face that holds it, a cell being four triangles about its middle; at a point that stands on no face, the
// point's own; `null` where there is none.
function heightAt(mesh: SurfaceMesh, x: number, y: number): number | null {
    const near = 1e-9;
    for (const { corners } of mesh.faces) {
        const at = corners.map(k => {
            const { x: u, y: v, z } = elementAt(mesh.nodes, k);
            if (z === null) {
                throw new Error('Internal: a face has a value at each of its corners.');
            }
            return [u, v, z] as const;
        });
        if (x < Math.min(...at.map(p => p[0])) - near || x > Math.max(...at.map(p => p[0])) + near || y < Math.min(...at.map(p => p[1])) - near || y > Math.max(...at.map(p => p[1])) + near) {
            continue;
        }
        const mean = (axis: 0 | 1 | 2): number => at.reduce((sum, p) => sum + p[axis], 0) / at.length;
        const middle = [mean(0), mean(1), mean(2)] as const;
        const triangles = at.length === 3 ? [at] : at.map((p, i) => [p, elementAt(at, (i + 1) % at.length), middle]);
        for (const [p, q, r] of triangles) {
            if (p === undefined || q === undefined || r === undefined) {
                throw new Error('Internal: a triangle has three corners.');
            }
            const area = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]);
            const ofQ = ((x - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (y - p[1])) / area;
            const ofR = ((q[0] - p[0]) * (y - p[1]) - (x - p[0]) * (q[1] - p[1])) / area;
            if (ofQ >= -near && ofR >= -near && ofQ + ofR <= 1 + near) {
                return p[2] + ofQ * (q[2] - p[2]) + ofR * (r[2] - p[2]);
            }
        }
    }
    const own = mesh.nodes.find(n => n.z !== null && Math.abs(n.x - x) <= near && Math.abs(n.y - y) <= near);
    return own === undefined ? null : own.z;
}

// The least distance, as a fraction of the floor, between two labels on an axis placed by value.
const mostLabelled = 12;
const labelRoom = 1 / mostLabelled;

/**
 * The surface said in words, for a screen reader (ADR-0275's shape): what it is of, its grid or its mesh,
 * the range of its values, its holes, and how it is coloured and scaled; then the Consumer's description. Seen flat, as its definition
 * says or as `flat` does, it says the values its lines are drawn at (ADR-0948).
 */
export function surfaceSummary(definition: SurfaceDefinition, title?: string, description?: string, flat = definition.flat): string {
    const present = definition.present();
    const lo = firstBy(present, toNumber, (a, b) => a < b);
    const hi = firstBy(present, toNumber, (a, b) => a > b);
    const holes = definition.nodeCount - present.length;
    const { x, y, nodes, triangles } = definition;
    const z = blank(definition.zTitle) ? 'Values' : definition.zTitle;
    const head = flat ? (blank(title) ? 'Contour map' : `${title}, a contour map`) : blank(title) ? '3D surface' : `${title}, a 3D surface`;
    const shape = nodes !== undefined && triangles !== undefined
        ? `a mesh of ${String(nodes.length)} nodes and ${String(triangles.length)} triangles`
        : `${String(x.values.length)} by ${String(y.values.length)} points`;
    const hole = definition.isMesh
        ? `${holes === 1 ? 'node' : 'nodes'} without a value`
        : `${holes === 1 ? 'hole' : 'holes'} where the data has no value`;
    const centre = definition.centre;
    const method = definition.method;
    const text = `${head} of ${z} over ${axisLabel(x, 'x')} from ${x.write(0)} to ${x.write(x.values.length - 1)} and ${axisLabel(y, 'y')} from ${y.write(0)} to ${y.write(y.values.length - 1)}`
        + `; ${shape}, from ${definition.writeZ(lo)} to ${definition.writeZ(hi)}`
        + (holes === 0 ? '.' : `, with ${String(holes)} ${hole}.`)
        + (flat ? ` ${linesSaid(contourLevels(definition).lines.map(l => (l.label === null ? '' : l.label)))}` : '')
        + (centre === undefined ? '' : ` Coloured by distance from ${definition.writeZTick(centre)}, below and above.`)
        + colourSaid(definition)
        + besideSaid(definition)
        + (definition.effectiveZScale === 'logarithmic' ? (flat ? ' The values are read on a logarithmic scale.' : ' The vertical scale is logarithmic.') : '')
        + (method === undefined ? '' : ` Interpolated by the Consumer: ${method}.`);
    return blank(description) ? text : `${text} ${description}`;
}

/**
 * Where a surface's least and its greatest value stand, in words, for an AI that drew it (ADR-0965): the first point that holds each, in the order of the data, and how many
 * more do. The counterpart of C#'s `SurfaceMesh.Figures`.
 */
export function surfaceFigures(definition: SurfaceDefinition): string {
    const points = Array.from({ length: definition.nodeCount }, (_, k) => definition.node(k));
    const standing = (isBeyond: (a: number, b: number) => boolean): string => {
        const value = firstBy(definition.present(), toNumber, isBeyond);
        const [first, ...others] = points.filter(([, , z]) => z !== null && toNumber(z) === toNumber(value));
        const [x, y] = defined(first, 'the point that holds the value');
        const more = others.length === 0 ? '' : ` and ${String(others.length)} more ${others.length === 1 ? 'point' : 'points'}`;
        return `${definition.writeZ(value)} at ${axisLabel(definition.x, 'x')} ${definition.x.writeValue(x)}, ${axisLabel(definition.y, 'y')} ${definition.y.writeValue(y)}${more}`;
    };
    return `Lowest ${standing((a, b) => a < b)}; highest ${standing((a, b) => a > b)}.`;
}

// What the faces are coloured by where that is not their height (ADR-0967).
function colourSaid(definition: SurfaceDefinition): string {
    const { colour } = definition;
    if (colour === undefined) {
        return '';
    }
    const held = Array.from({ length: definition.nodeCount }, (_, k) => (definition.node(k)[2] === null ? null : definition.colourOf(k))).filter(v => v !== null);
    const [lo, hi] = [firstBy(held, toNumber, (a, b) => a < b), firstBy(held, toNumber, (a, b) => a > b)];
    const from = colour.centre === undefined ? '' : `, by its distance from ${definition.writeColourTick(colour.centre)}`;
    return ` Coloured by ${colour.title}, from ${definition.writeColour(lo)} to ${definition.writeColour(hi)}${from}.`;
}

// How far the first of two values lies from the second.
const gapOf = ([own, other]: readonly [ChartValue, ChartValue]): number => toNumber(lessThan(own, other));

// What stands beside the surface and what it comes to (ADR-0968): how far it lies from the one it is compared with, the quoted point farthest off it, and how much of
// it lies above each of its levels.
function besideSaid(definition: SurfaceDefinition): string {
    const { compared, levels, x, y } = definition;
    let said = '';
    if (compared !== undefined) {
        const others = compared.values.flat();
        const pairs = Array.from({ length: definition.nodeCount }, (_, k) => [definition.node(k)[2], elementAt(others, k)] as const)
            .flatMap(([own, other]) => (own === null || other === null ? [] : [[own, other] as const]));
        const [lo, hi] = [firstBy(pairs, gapOf, (a, b) => a < b), firstBy(pairs, gapOf, (a, b) => a > b)];
        said += ` Its difference from ${compared.title} runs from ${definition.writeDifference(...lo)} to ${definition.writeDifference(...hi)}.`;
    }
    if (definition.quotes.length > 0) {
        const quotes = measuredQuotes(definition, surfaceMesh(definition));
        const off = quotes.flatMap(({ quote, surface }) => (surface === null ? [] : [{ quote, gap: [quote.z, roundToDigits(valueAt(definition, surface), 12)] as const }]));
        said += ` ${String(quotes.length)} quoted ${quotes.length === 1 ? 'point stands' : 'points stand'} beside it`;
        if (off.length === 0) {
            said += '.';
        } else {
            const { quote, gap } = firstBy(off, o => Math.abs(toNumber(lessThan(...o.gap))), (a, b) => a > b);
            const name = blank(quote.name) ? '' : `${quote.name}, `;
            said += `, the farthest off, ${name}at ${axisLabel(x, 'x')} ${x.writeValue(quote.x)} and ${axisLabel(y, 'y')} ${y.writeValue(quote.y)}, by ${definition.writeDifference(...gap)}.`;
        }
    }
    const present = definition.present();
    for (const { value, name } of levels) {
        const above = present.filter(v => v > value).length;
        said += ` ${String(above)} of ${String(present.length)} points ${above === 1 ? 'lies' : 'lie'} above ${name}, ${definition.writeZ(value)}.`;
    }
    return said;
}

// The most levels a sentence names one by one.
const mostNamed = 10;

function linesSaid(levels: readonly string[]): string {
    const [first, last] = [levels[0], levels.at(-1)];
    return first === undefined || last === undefined ? 'No line parts its values.' : levels.length === 1 ? `Its line is at ${first}.`
        : levels.length > mostNamed ? `Its ${String(levels.length)} lines run from ${first} to ${last}.` : `Its lines are at ${levels.slice(0, -1).join(', ')} and ${last}.`;
}

function blank(text: string | undefined): boolean {
    return text === undefined || text.trim() === '';
}

function axisLabel(axis: SurfaceAxis, fallback: string): string {
    return axis.title.trim() === '' ? fallback : axis.title;
}

// Where each value lies on each of the surface's scales (ADR-0312).
class Frame {
    readonly #definition: SurfaceDefinition;
    readonly logarithmic: boolean;

    constructor(definition: SurfaceDefinition) {
        this.#definition = definition;
        this.logarithmic = definition.effectiveZScale === 'logarithmic';
    }

    scale(value: number): number {
        return this.logarithmic ? Math.log10(value) : value;
    }

    atX(node: number, value: SurfaceValue): number {
        const d = this.#definition;
        const count = d.x.values.length;
        return d.x.scale === 'categories' && !d.isMesh && !d.isSampled ? even(node % count, count) : this.placeX(numberOf(value));
    }

    atY(node: number, value: SurfaceValue): number {
        const d = this.#definition;
        return d.y.scale === 'categories' && !d.isMesh && !d.isSampled
            ? even(Math.trunc(node / d.x.values.length), d.y.values.length)
            : this.placeY(numberOf(value));
    }

    placeX(value: number): number {
        return place(this.#definition.x, value);
    }

    placeY(value: number): number {
        return place(this.#definition.y, value);
    }

    // A grid has a line at each of its values: evenly spaced, labelled where twelve fit; placed by value,
    // labelled where a label does not crowd the last one. A mesh has no lines of its own, one ExChart
    // sampled only where it was sampled, and one placed by value more than can all be labelled, so their
    // floor's are at round numbers, as a 2D number axis' are (ADR-0312, ADR-0967).
    floorLines(axis: SurfaceAxis): readonly SurfaceTick[] {
        const n = axis.values.length;
        const mesh = this.#definition.isMesh || this.#definition.isSampled || (axis.scale !== 'categories' && n > mostLabelled);
        if (!mesh && axis.scale === 'categories') {
            const step = Math.ceil(n / mostLabelled);
            return Object.freeze(Array.from({ length: n }, (_, i) => tick(even(i, n), i % step === 0 ? axis.write(i) : null)));
        }
        if (!mesh) {
            const lines: SurfaceTick[] = [];
            let last = -Infinity;
            for (let i = 0; i < n; i++) {
                const at = place(axis, axis.number(i));
                const room = at - last >= labelRoom;
                lines.push(tick(at, room ? axis.write(i) : null));
                if (room) {
                    last = at;
                }
            }
            return Object.freeze(lines);
        }
        const min = axis.number(0);
        const max = axis.number(n - 1);
        if (!(max > min)) {
            return Object.freeze([tick(0.5, axis.writeTick(min))]);
        }
        const ticks = axis.scale === 'logarithmic' ? logSteps(min, max) : niceWithin(min, max);
        return Object.freeze(ticks.map(t => tick(place(axis, t), axis.writeTick(t))));
    }

    label(scaled: number): string {
        return this.#definition.writeZTick(this.logarithmic ? roundToDigits(10 ** scaled, 12) : scaled);
    }
}

function even(index: number, count: number): number {
    return index / (count - 1);
}

function place(axis: SurfaceAxis, value: number): number {
    const min = axis.number(0);
    const max = axis.number(axis.values.length - 1);
    if (!(max > min)) {
        return 0.5;
    }
    return axis.scale === 'logarithmic' ? Math.log(value / min) / Math.log(max / min) : (value - min) / (max - min);
}

// A position the definition placed by value, which it checked is a number.
function numberOf(value: SurfaceValue): number {
    if (typeof value !== 'number') {
        throw new Error(`Internal: ${value} is placed by value, and is not a number.`);
    }
    return value;
}

// Round-number ticks between min and max, never past them.
function niceWithin(min: number, max: number): readonly number[] {
    const n = nice(min, max);
    const slack = 1e-9 * Math.max(Math.abs(min), Math.abs(max));
    return steps(n.min, n.max, n.step).filter(t => t >= min - slack && t <= max + slack);
}
