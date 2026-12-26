// A 3D surface projected and drawn (ADR-0255, ADR-0274, ADR-0967). Where each point lies on the floor and on the vertical scale is the mesh's (ADR-0312),
// where its colours change and its contour lines run is its shape's; this turns, projects, orders and paints them, and says where it drew each point, each
// grid line through them, and how a step along x and along y is drawn, which the pointer is read against. A hole is a hole: a face with a hole at a corner is
// not drawn, the hole has no point, and the lines through it break there.
import { colourLevels, contourLevels, contourRuns, type ContourLevels } from '../contours';
import { defined, elementAt } from '../must';
import { greatest } from '../numbers';
import { surfaceBandCount, type SurfaceDefinition, type SurfaceView } from '../surface';
import { comparedHeights, heightOf, measuredQuotes, type SurfaceMesh, type SurfaceMeshPoint, type SurfaceTick } from '../surface-mesh';
import { surfaceShape, type ShapeFace, type ShapeLine, type ShapePart, type SurfaceShape } from '../surface-shape';
import { toNumber } from '../values';
import { besidePainting, besidePosition, surfaceBeside, type BesidePainting, type SurfaceBeside } from './surface-beside';
import type { SurfacePen } from './surface-pens';
import { element, escapeText } from './svg-markup';

/** A point as it was drawn: its node, a quoted point's count after the nodes', and where on the box. */
export interface DrawnSurfacePoint {
    readonly k: number;
    readonly x: number;
    readonly y: number;
}

/** A place in the drawing, in pixels. */
export type Screen = readonly [x: number, y: number];

// A drawn point, with its depth or without it.
type Drawn = readonly [x: number, y: number, ...rest: number[]];

/** What a drawing is, and what it says of itself for the pointer. */
export interface SurfaceDrawing {
    /** What stands behind the surface: the walls and the floor; the whole of a surface seen flat. */
    readonly under: string;
    /** What stands over it: the slices, the labels and the colour bar. */
    readonly over: string;
    /** Paints the surface itself, the farthest of it first; `null` where nothing of it stands between the two. */
    readonly paint: ((pen: SurfacePen) => void) | null;
    /** Whether its points stand too close together to be marked. */
    readonly crowded: boolean;
    /** Where each place of the surface is drawn, two numbers each. */
    readonly xy: Float64Array;
    readonly points: readonly DrawnSurfacePoint[];
    /** The point the pointer at a place reads: the nearest of the face it is on, or, where it is on none, the nearest no farther than `reach` pixels from it. */
    readonly pick: (x: number, y: number, reach: number) => DrawnSurfacePoint | null;
    /** A grid's lines along x and along y as drawn, each broken where a point is a hole; empty for a mesh. */
    readonly rows: readonly (readonly Screen[])[];
    readonly columns: readonly (readonly Screen[])[];
    /** How a step along x and along y is drawn at the floor's centre, for a click on a mesh; `null` when nothing is drawn. */
    readonly steps: { readonly x: Screen; readonly y: Screen } | null;
    /** Where the middle of what is drawn stands, which a zoom leaves where it is. */
    readonly centre: Screen;
    /** The lines that lead from a point read to the floor and the walls, and the surface's own two lines through it, as markup (ADR-0969). */
    readonly guides: (k: number) => string;
}

/** A slice as it is drawn on the surface: its runs, and the colour slot its line has beside others in the slices' chart, or `null` where it is the only one. */
export interface DrawnSlice {
    readonly runs: readonly (readonly SurfaceMeshPoint[])[];
    readonly colour: number | null;
}

/** The class of a slice's group: beside others it is drawn in the colour of its line in their chart (ADR-0969). */
export const sliceClass = (colour: number | null): string => (colour === null ? 'ex-chart-surface-slice' : `ex-chart-surface-slice ex-chart-surface-slice-of ex-chart-colour-${String(colour)}`);

/** The nearest of `points` to a place, or `null` where none is within `reach`. */
export function nearest(points: readonly DrawnSurfacePoint[], x: number, y: number, reach: number): DrawnSurfacePoint | null {
    let [best, far]: [DrawnSurfacePoint | null, number] = [null, reach * reach];
    for (const p of points) {
        const d = (p.x - x) ** 2 + (p.y - y) ** 2;
        if (d <= far) {
            [best, far] = [p, d];
        }
    }
    return best;
}

/** How far a label beside the vertical's edge stands from it. */
const labelGap = 8;

/** The least width of the strip at the right of a surface's drawing that holds its colour bar (ADR-0310). */
export const surfaceBarWidth = 80;

/** The width of that strip, wide enough for the longest value beside the bar. */
export function barRoom(ticks: readonly SurfaceTick[], font: SurfaceFont): number {
    return Math.max(surfaceBarWidth, 32 + greatest([0, ...ticks.map(t => (t.label === null ? 0 : font.textWidthPx(t.label)))]));
}

/** A surface with all that its 3D form is drawn from, whichever way it is turned. */
export interface SurfaceModel {
    readonly mesh: SurfaceMesh;
    readonly shape: SurfaceShape;
    /** The places drawn: the shape's, then those of the lines on the floor and the feet of the stems, three numbers each. */
    readonly places: Float64Array;
    readonly colours: ContourLevels;
    /** What the colours say where that is not the height. */
    readonly colourTitle: string | null;
    readonly wireframe: boolean;
    /** The contour lines on the floor: each one's runs of places. */
    readonly floor: readonly { readonly centre: boolean; readonly runs: readonly (readonly number[])[] }[];
    /** The points that stand on no face, each with the place under it on the floor. */
    readonly stems: readonly { readonly node: number; readonly foot: number }[];
    /** The surface it is compared with and the points it is held against (ADR-0968). */
    readonly beside: SurfaceBeside;
    /** The values it is read against: how high each stands, what it is, and its line's class; their lines are the shape's after its `contourCount` first. */
    readonly levels: readonly { readonly height: number; readonly name: string; readonly cls: string }[];
    readonly contourCount: number;
    /** A grid's cells row by row, each with the count of its face, or -1 where it has none; `null` for a mesh. */
    readonly cells: Int32Array | null;
    /** Every how many of a grid's lines one is drawn: all of them where they are few enough to be told apart. */
    readonly stride: { readonly x: number; readonly y: number };
}

// The most lines across a surface that are told apart; of more, every so many is drawn.
const mostLines = 60;

const strideOf = (lines: number): number => Math.max(1, Math.ceil((lines - 1) / mostLines));

/** Prepares `definition`, whose mesh is `mesh`, to be drawn. */
export function surfaceModel(definition: SurfaceDefinition, mesh: SurfaceMesh): SurfaceModel {
    const heights = contourLevels(definition);
    const colours = colourLevels(definition);
    const { wireframe, colour } = definition;
    const [nx, ny] = [mesh.columns.length, mesh.rows.length];
    const stride = { x: strideOf(nx), y: strideOf(ny) };
    const levels = levelsOf(definition);
    const contours = wireframe ? [] : heights.lines.map(l => l.value);
    const shape = surfaceShape({
        nodes: mesh.nodes, faces: mesh.faces.map(f => f.corners), bands: colours.bands, lines: [...contours, ...levels.map(l => l.height)],
        colours: colour === undefined ? undefined : mesh.nodes.map((n, k) => {
            const value = n.z === null ? null : definition.colourOf(k);
            return value === null ? null : toNumber(value);
        }),
        edges: wireframe ? edgesOf(mesh, stride) : [],
    });
    const added: number[] = [];
    let count = shape.places.length / 3;
    const add = (x: number, y: number, z: number): number => {
        added.push(x, y, z);
        return count++;
    };
    const floor = definition.floorContours
        ? contourRuns(mesh, heights.lines.map(l => l.value)).map((runs, i) => ({
            centre: elementAt(heights.lines, i).value === heights.centre, runs: runs.map(run => run.map(p => add(p.x, p.y, mesh.zMin))),
        }))
        : [];
    const stems = shape.loose.map(node => {
        const { x, y } = elementAt(mesh.nodes, node);
        return { node, foot: add(x, y, mesh.zMin) };
    });
    const beside = surfaceBeside(mesh, comparedHeights(definition), measuredQuotes(definition, mesh), stride, add);
    const places = new Float64Array(3 * count);
    places.set(shape.places);
    places.set(added, shape.places.length);
    let cells: Int32Array | null = null;
    if (nx > 0) {
        cells = new Int32Array((nx - 1) * (ny - 1)).fill(-1);
        for (const [k, { corners }] of mesh.faces.entries()) {
            const corner = elementAt(corners, 0);
            cells[Math.trunc(corner / nx) * (nx - 1) + corner % nx] = k;
        }
    }
    return { mesh, shape, places, colours, colourTitle: colour === undefined ? null : colour.title, wireframe, floor, stems, beside, levels, contourCount: contours.length, cells, stride };
}

/** The values a surface is read against, each at its height, with its name and the class of its line. */
export function levelsOf(definition: SurfaceDefinition): SurfaceModel['levels'] {
    return definition.levels.map(({ value, name, tone }) => ({
        height: heightOf(definition, toNumber(value)), name, cls: tone === undefined ? 'ex-chart-surface-level' : `ex-chart-surface-level ex-chart-surface-level-${tone}`,
    }));
}

// The edges of the faces, each once: a mesh's all, and a grid's along the lines that are drawn.
function edgesOf(mesh: SurfaceMesh, stride: { readonly x: number; readonly y: number }): readonly (readonly [number, number])[] {
    const seen = new Map<string, readonly [number, number]>();
    for (const { corners } of mesh.faces) {
        corners.forEach((p, i) => {
            const q = elementAt(corners, (i + 1) % corners.length);
            if (isLined(mesh, stride, p, q)) {
                const edge: readonly [number, number] = p < q ? [p, q] : [q, p];
                seen.set(edge.join(' '), edge);
            }
        });
    }
    return [...seen.values()];
}

// Whether a line is drawn between two corners of a face.
function isLined(mesh: SurfaceMesh, stride: { readonly x: number; readonly y: number }, p: number, q: number): boolean {
    const nx = mesh.columns.length;
    if (nx === 0) {
        return true;
    }
    const [i, j, along] = [p % nx, Math.trunc(p / nx), q === p + 1 || q === p - 1];
    return along ? j % stride.y === 0 || j === mesh.rows.length - 1 : i % stride.x === 0 || i === nx - 1;
}

type Projected = readonly [x: number, y: number, depth: number];

/** A number of the drawing: to a tenth of a pixel. */
export const f1 = (v: number): string => v.toFixed(1);

// A step beyond the floor's front edge, outward.
const out = (front: number, by: number): number => front + (front === 0 ? -by : by);

const pointsText = (pts: readonly Drawn[]): string => pts.map(p => `${f1(p[0])},${f1(p[1])}`).join(' ');

const poly = (pts: readonly Drawn[], cls: string): string => element('polygon', [['points', pointsText(pts)], ['class', cls]]);

/** A line from one place to another. */
export const line = (p: Drawn, q: Drawn, cls: string): string =>
    element('line', [['x1', f1(p[0])], ['y1', f1(p[1])], ['x2', f1(q[0])], ['y2', f1(q[1])], ['class', cls]]);

/** Where a text stands: about `x` by its anchor, its middle at `y`. */
export interface Label {
    readonly x: number;
    readonly y: number;
    readonly anchor: 'start' | 'middle' | 'end';
    readonly cls: string;
    readonly content: string;
}

/** The class of a label. */
export const labelClass = 'ex-chart-surface-label';
/** The class of a title. */
export const titleClass = `${labelClass} ex-chart-surface-title`;

/** A text, its foot at `y`. */
export const text = (x: number, y: number, anchor: string | null, cls: string, content: string): string =>
    element('text', [['x', f1(x)], ['y', f1(y)], ...(anchor === null ? [] : [['text-anchor', anchor] as const]), ['class', cls]], escapeText(content));

/** A surface's font: its size, and how wide it writes a text. */
export interface SurfaceFont {
    readonly fontSizePx: number;
    readonly textWidthPx: (text: string) => number;
}

/** A drawing of nothing, in a box with no room for one. */
export const emptyDrawing: SurfaceDrawing = { under: '', over: '', paint: null, crowded: false, xy: new Float64Array(), points: [], pick: () => null, rows: [], columns: [], steps: null, centre: [0, 0], guides: () => '' };

/** Draws `model` as seen from `view` in a box `width` by `height`, with `slices` drawn on it; `font` is what its labels are estimated by (ADR-0021). */
export function drawSurface(model: SurfaceModel, view: SurfaceView, slices: readonly DrawnSlice[],
    width: number, height: number, font: SurfaceFont): SurfaceDrawing {
    const { mesh, shape, places, colours } = model;
    const nodes = mesh.nodes;
    const barWide = barRoom(colours.ticks, font);
    if (nodes.length === 0 || width <= barWide || height <= 0) {
        return emptyDrawing;
    }
    const { zMin, zMax } = mesh;
    const plotW = width - barWide;
    const a = (view.yaw * Math.PI) / 180;
    const b = (view.pitch * Math.PI) / 180;
    // World: x across the floor, y along it, z up; each within [-0.5, 0.5], z squashed.
    // A flat surface stands at the middle of its box.
    const zSpan = zMax - zMin === 0 ? 1 : zMax - zMin;
    const world = (x: number, y: number, z: number): Projected => [x - 0.5, y - 0.5, ((z - zMin) / zSpan - 0.5) * 0.6];
    // Turned by the yaw about the vertical, then seen from the front (−y) and above by the pitch, or below
    // where it is negative: screen x, screen y down, and depth, larger farther. The axes stay right-handed,
    // x to y counterclockwise seen from above, so the picture is never a mirror.
    const raw = ([x, y, z]: Projected): Projected => {
        const x1 = x * Math.cos(a) - y * Math.sin(a);
        const y1 = x * Math.sin(a) + y * Math.cos(a);
        return [x1, -(y1 * Math.sin(b) + z * Math.cos(b)), y1 * Math.cos(b) - z * Math.sin(b)];
    };
    // Fitted to the box at every angle by the projected corners of the box the surface stands in, with room
    // round it for the labels; then zoomed about the centre and panned.
    const corners: Projected[] = [];
    for (const cx of [-0.5, 0.5]) {
        for (const cy of [-0.5, 0.5]) {
            for (const cz of [-0.3, 0.3]) {
                corners.push(raw([cx, cy, cz]));
            }
        }
    }
    const minX = Math.min(...corners.map(c => c[0]));
    const maxX = Math.max(...corners.map(c => c[0]));
    const minY = Math.min(...corners.map(c => c[1]));
    const maxY = Math.max(...corners.map(c => c[1]));
    // The vertical's values stand at the left of it, however it is turned: they are whole inside the drawing, whose files end there, and it is moved to
    // the right, and no smaller than it has to be, where they need the room.
    const labelRoom = Math.max(0, ...mesh.zTicks.map(t => font.textWidthPx(labelOf(t.label)))) + labelGap;
    const fitted = Math.max(1, Math.min(Math.min(plotW * 0.78, plotW * 0.89 - labelRoom) / (maxX - minX), (height * 0.8) / (maxY - minY)));
    const s = fitted * view.zoom;
    const centreX = plotW / 2 + Math.max(0, labelRoom - (plotW - fitted * (maxX - minX)) / 2) + view.panX * width;
    // Seen from above, the floor's whole edge stands at the bottom, its values and its title under it, and nothing over the top: it stands a line higher.
    const centreY = height / 2 + view.panY * height - font.fontSizePx * clamp((Math.abs(view.pitch) - 60) / 30, 0, 1);
    const project = (p: Projected): Projected => {
        const [x, y, depth] = raw(p);
        return [centreX + (x - (minX + maxX) / 2) * s, centreY + (y - (minY + maxY) / 2) * s, depth];
    };
    const at = (x: number, y: number, z: number): Projected => project(world(x, y, z));
    const heat = mesh.bar.diverging ? 'ex-chart-diverge-' : 'ex-chart-heat-';
    const xy = new Float64Array(places.length / 3 * 2);
    for (let k = 0; 3 * k < places.length; k++) {
        const [x, y] = at(elementAt(places, 3 * k), elementAt(places, 3 * k + 1), elementAt(places, 3 * k + 2));
        xy[2 * k] = x;
        xy[2 * k + 1] = y;
    }

    // The floor and the two walls behind the surface, each with its grid; which walls are behind depends on
    // where the viewer stands. Seen from below, the box's top is behind it instead of its floor. The grid's x
    // and y lines run up the walls too, so a value is read across to them.
    const backX = Math.sin(a) > 0 ? 1 : 0;
    const backY = Math.cos(a) > 0 ? 1 : 0;
    // The walls' outer ends, at the left and at the right: the vertical's values stand along the first, a level's name at the second.
    const oneEnd = (z: number): Projected => at(backX, 1 - backY, z);
    const otherEnd = (z: number): Projected => at(1 - backX, backY, z);
    const [leftEnd, rightEnd] = oneEnd(zMin)[0] <= otherEnd(zMin)[0] ? [oneEnd, otherEnd] : [otherEnd, oneEnd];
    const zBack = view.pitch >= 0 ? zMin : zMax;
    let walls = poly([at(0, 0, zBack), at(1, 0, zBack), at(1, 1, zBack), at(0, 1, zBack)], 'ex-chart-surface-wall');
    const upright = Math.abs(view.pitch) < 89;
    if (upright) {
        walls += poly([at(0, backY, zMin), at(1, backY, zMin), at(1, backY, zMax), at(0, backY, zMax)], 'ex-chart-surface-wall');
        walls += poly([at(backX, 0, zMin), at(backX, 1, zMin), at(backX, 1, zMax), at(backX, 0, zMax)], 'ex-chart-surface-wall');
        for (const t of mesh.xLines) {
            walls += line(at(t.value, backY, zMin), at(t.value, backY, zMax), 'ex-chart-surface-grid');
        }
        for (const t of mesh.yLines) {
            walls += line(at(backX, t.value, zMin), at(backX, t.value, zMax), 'ex-chart-surface-grid');
        }
        for (const tick of mesh.zTicks) {
            walls += line(at(0, backY, tick.value), at(1, backY, tick.value), 'ex-chart-surface-grid');
            walls += line(at(backX, 0, tick.value), at(backX, 1, tick.value), 'ex-chart-surface-grid');
        }
        for (const { height: z, cls } of model.levels) {
            walls += line(at(0, backY, z), at(1, backY, z), cls) + line(at(backX, 0, z), at(backX, 1, z), cls);
        }
    }
    for (const t of mesh.xLines) {
        walls += line(at(t.value, 0, zBack), at(t.value, 1, zBack), 'ex-chart-surface-grid');
    }
    for (const t of mesh.yLines) {
        walls += line(at(0, t.value, zBack), at(1, t.value, zBack), 'ex-chart-surface-grid');
    }
    const under = element('g', [['class', 'ex-chart-surface-walls']], walls);

    const points: DrawnSurfacePoint[] = [];
    const projected = new Map<number, Screen>();
    nodes.forEach((q, k) => {
        if (q.z !== null) {
            const [x, y] = [elementAt(xy, 2 * k), elementAt(xy, 2 * k + 1)];
            projected.set(k, [x, y]);
            points.push({ k, x, y });
        }
    });
    const through = (ks: readonly number[]): readonly Screen[] => ks.flatMap(k => {
        const p = projected.get(k);
        return p === undefined ? [] : [p];
    });
    const rows = mesh.rows.map(through);
    const columns = mesh.columns.map(through);

    // The slices drawn on the surface, so that each line of the 2D chart beside it is seen to be one of these.
    let over = '';
    for (const { runs, colour } of slices) {
        if (runs.length > 0) {
            over += element('g', [['class', sliceClass(colour)]], runs.map(run => {
                const along = pointsText(run.map(q => at(q.x, q.y, q.z)));
                return (colour === null ? '' : element('polyline', [['points', along], ['class', 'ex-chart-surface-slice-edge']])) + element('polyline', [['points', along]]);
            }).join(''));
        }
    }

    // The labels, those of the floor along its front edges. Turned, one may come to lie on another, and is then left out: its line says where it
    // is, and its neighbours what lies on either side of it.
    const frontY = 1 - backY;
    const frontX = 1 - backX;
    let placed: Label[] = [];
    const free = (l: Label): boolean => placed.every(o => !overlap(l, o, font));
    const placeWhereFree = (l: Label): void => {
        if (free(l)) {
            placed.push(l);
        }
    };
    // Seen level, the floor is a line: what would stand on it stands under it.
    const outside = (edge: Projected, p: Projected, lines: number): Projected => {
        const least = font.fontSizePx * lines;
        return Math.hypot(p[0] - edge[0], p[1] - edge[1]) >= least ? p : [edge[0], edge[1] + least, p[2]];
    };
    // An axis that runs away from the viewer is a point, with nowhere to read its values at.
    const isSeen = (from: Projected, to: Projected): boolean => Math.hypot(to[0] - from[0], to[1] - from[1]) >= 2 * font.fontSizePx;
    const [seesX, seesY] = [isSeen(at(0, frontY, zMin), at(1, frontY, zMin)), isSeen(at(frontX, 0, zMin), at(frontX, 1, zMin))];
    for (const t of seesX ? mesh.xLines : []) {
        if (t.label !== null) {
            const p = outside(at(t.value, frontY, zMin), at(t.value, out(frontY, 0.08), zMin), 1.1);
            placeWhereFree({ x: p[0], y: p[1], anchor: 'middle', cls: labelClass, content: t.label });
        }
    }
    for (const t of seesY ? mesh.yLines : []) {
        if (t.label !== null) {
            const p = outside(at(frontX, t.value, zMin), at(out(frontX, 0.08), t.value, zMin), 1.1);
            placeWhereFree({ x: p[0], y: p[1], anchor: 'middle', cls: labelClass, content: t.label });
        }
    }
    // A title is always written. The floor's give way to its ticks, outward, down or up, as far as there is room; where there is none, and for the
    // vertical's, the ticks under it are left out.
    const placeTitle = (l: Label): void => {
        placed = placed.filter(o => !overlap(l, o, font));
        placed.push(l);
    };
    const floorTitle = (edge: Projected, p: Projected, content: string): void => {
        if (content === '') {
            return;
        }
        const half = font.textWidthPx(content) / 2;
        // It is kept whole inside the drawing, unless the edge it names is itself out of it.
        const inX = edge[0] >= 0 && edge[0] <= plotW;
        const inY = edge[1] >= 0 && edge[1] <= height;
        const by = Math.hypot(p[0] - edge[0], p[1] - edge[1]);
        const outward: Screen = by < 1 ? [0, 1] : [(p[0] - edge[0]) / by, (p[1] - edge[1]) / by];
        const moved = ([dx, dy]: Screen, far: number): Label =>
            ({ x: inX ? clamp(p[0] + dx * far, half, plotW - half) : p[0] + dx * far, y: p[1] + dy * far, anchor: 'middle', cls: titleClass, content });
        for (let far = 0; far <= 5 * font.fontSizePx; far += 2) {
            const place = ([outward, [0, 1], [0, -1]] as const).map(way => moved(way, far))
                .find(l => free(l) && (!inY || (l.y >= font.fontSizePx / 2 && l.y <= height - font.fontSizePx / 2)));
            if (place !== undefined) {
                placed.push(place);
                return;
            }
        }
        placeTitle(moved(outward, 0));
    };
    if (seesX) {
        const edge = at(0.5, frontY, zMin);
        floorTitle(edge, outside(edge, at(0.5, out(frontY, 0.22), zMin), 2.5), mesh.xTitle);
    }
    if (seesY) {
        const edge = at(frontX, 0.5, zMin);
        floorTitle(edge, outside(edge, at(out(frontX, 0.26), 0.5, zMin), 2.5), mesh.yTitle);
    }
    if (upright) {
        if (mesh.zTitle !== '') {
            const p = leftEnd(zMax + (zMax - zMin) * 0.12);
            // Moved in where it would run past the drawing's side, unless the edge it names stands past that side itself.
            const wide = font.textWidthPx(mesh.zTitle);
            const x = p[0] < 0 || p[0] > plotW ? p[0] - labelGap : Math.max(p[0] - labelGap, wide);
            // Seen flat, it still stands a line above the vertical's top.
            const top = leftEnd(zMax)[1] - font.fontSizePx;
            placeTitle({ x, y: Math.min(p[1], top), anchor: 'end', cls: titleClass, content: mesh.zTitle });
        }
        for (const t of mesh.zTicks) {
            const p = leftEnd(t.value);
            placeWhereFree({ x: p[0] - labelGap, y: p[1], anchor: 'end', cls: labelClass, content: labelOf(t.label) });
        }
    }
    if (upright) {
        // A level's name stands at the walls' other end, outside them, and is always written.
        for (const { height: z, name } of model.levels) {
            const p = rightEnd(z);
            const x = Math.min(p[0] + labelGap, plotW - font.textWidthPx(name));
            placeTitle({ x, y: p[1], anchor: 'start', cls: titleClass, content: name });
        }
    }
    over += element('g', [['class', 'ex-chart-surface-labels']], placed.map(l => text(l.x, l.y + 4, l.anchor, l.cls, l.content)).join(''));

    over += colourBar(colours, model.colourTitle, heat, width, barWide, height * 0.1, height * 0.9, font);

    // How a step along x and along y is drawn at a point, for a click on a mesh, which has no grid line.
    const o = at(0.5, 0.5, zMin);
    const ox = at(0.6, 0.5, zMin);
    const oy = at(0.5, 0.6, zMin);
    const steps = { x: [ox[0] - o[0], ox[1] - o[1]] as const, y: [oy[0] - o[0], oy[1] - o[1]] as const };

    // A dot at each point, as large as they do not touch, and none where it would be no mark (ADR-0967).
    const [nx, ny] = [mesh.columns.length, mesh.rows.length];
    const apart = s / (nx > 1 && ny > 1 ? Math.max(nx, ny) - 1 : Math.sqrt(nodes.length));
    const r = Math.min(dotRadius, apart / 5);
    const crowded = r < leastDot && nodes.some(q => q.z !== null && !q.interpolated);
    const order = paintOrder(model, Math.sin(a), Math.cos(a));
    const positionOf = positionsOf(model, order, Math.sin(a), Math.cos(a));
    const last = order.length - 1;
    const seen = { positionOf, last, isFromAbove: (cell: number) => isSeenFromAbove(shape, xy, elementAt(order, positionOf(cell))) };
    const beside = besidePainting(model.beside, seen);
    const quotes = model.beside.quotes.map(({ at: k, cells, isOver }, i) => {
        const { position, isBefore } = besidePosition(cells, isOver, seen);
        return { k: nodes.length + i, x: elementAt(xy, 2 * k), y: elementAt(xy, 2 * k + 1), position: isBefore ? position - 1 : position };
    });
    const behind = (k: number): number => elementAt(places, 3 * k) * Math.sin(a) + elementAt(places, 3 * k + 1) * Math.cos(a);
    const guides = (k: number): string => {
        const quote = k < nodes.length ? null : elementAt(model.beside.quotes, k - nodes.length);
        const from = 3 * (quote === null ? k : quote.at);
        const [x, y, z] = [elementAt(places, from), elementAt(places, from + 1), elementAt(places, from + 2)];
        const here = at(x, y, z);
        // To the floor, to the wall that says its y and to the one that says its x: the walls as they stand behind the surface now.
        const ends = [at(x, y, zBack), at(backX, y, z), at(x, backY, z)];
        return guided(quote === null ? linesThrough(mesh, k, projected) : [], here, ends);
    };
    return {
        under, over, crowded, xy, points, rows, columns, steps, centre: [centreX, centreY], guides,
        paint: pen => { paintSurface(pen, model, order, beside, xy, heat, behind, r); },
        pick: (x, y, reach) => {
            // The face nearest the viewer under the pointer is the one it is read on, so that a point behind the surface is not read through it.
            const position = order.findLastIndex(k => k >= 0 && holds(xy, elementAt(shape.faces, k).outline, x, y));
            const on = position < 0 ? undefined : elementAt(shape.faces, elementAt(order, position));
            const quoted = nearest(quotes.filter(q => model.wireframe || q.position >= position), x, y, quoteReach);
            if (quoted !== null) {
                return quoted;
            }
            if (on === undefined || model.wireframe) {
                return nearest(points, x, y, reach);
            }
            // On a face, one of its corners is always read, however large it is drawn: its guides show which.
            return nearest(on.outline.map(k => {
                const [px, py] = defined(projected.get(k), 'a face\'s corner');
                return { k, x: px, y: py };
            }), x, y, Infinity);
        },
    };
}

/** The two lines of a grid through one of its points as they are drawn, each broken where it has a hole; none on a mesh. */
export function linesThrough(mesh: SurfaceMesh, k: number, placed: ReadonlyMap<number, Screen>): readonly (readonly Screen[])[] {
    const wide = mesh.columns.length;
    if (wide === 0) {
        return [];
    }
    return [elementAt(mesh.rows, Math.trunc(k / wide)), elementAt(mesh.columns, k % wide)].flatMap(nodes => {
        const runs: Screen[][] = [[]];
        for (const node of nodes) {
            const p = placed.get(node);
            if (p === undefined) {
                runs.push([]);
            } else {
                elementAt(runs, runs.length - 1).push(p);
            }
        }
        return runs.filter(run => run.length > 1);
    });
}

/** The guides of the point drawn at `here` (ADR-0969): `lines` through it, a line to each of `ends`, and a mark where each begins and ends. */
export function guided(lines: readonly (readonly Screen[])[], here: Drawn, ends: readonly Drawn[]): string {
    const through = lines.map(run => element('polyline', [['points', pointsText(run)], ['class', 'ex-chart-surface-through-edge']]) + element('polyline', [['points', pointsText(run)], ['class', 'ex-chart-surface-through']])).join('');
    // Seen along a guide, there is nothing to draw of it.
    const led = ends.filter(end => Math.hypot(end[0] - here[0], end[1] - here[1]) >= 1);
    return through + led.map(end => line(here, end, 'ex-chart-surface-guide-edge') + line(here, end, 'ex-chart-surface-guide')).join('')
        + led.map(end => element('circle', [['cx', f1(end[0])], ['cy', f1(end[1])], ['r', '2.2'], ['class', 'ex-chart-surface-guide-end']])).join('')
        + element('circle', [['cx', f1(here[0])], ['cy', f1(here[1])], ['r', '4.5'], ['class', 'ex-chart-surface-read']]);
}

/** The colour bar at a drawing's right (ADR-0310), which does not turn with the surface: each band as high as the values it holds, what they lie between, and
 * what they are where that is not the height. */
export function colourBar(levels: ContourLevels, title: string | null, heat: string, width: number, room: number, top: number, bottom: number, font: SurfaceFont): string {
    const em = font.fontSizePx;
    const [from, to] = [elementAt(levels.bands, 0).from, elementAt(levels.bands, levels.bands.length - 1).to];
    const left = width - room + 8;
    const up = (v: number): number => bottom - (v - from) / (to - from) * (bottom - top);
    let bar = levels.bands.map(b => element('rect', [['x', f1(left)], ['y', f1(up(b.to))], ['width', '12'], ['height', f1(up(b.from) - up(b.to))],
        ['class', `ex-chart-surface-bar-band ${heat}${String(b.band)}`]])).join('');
    bar += element('rect', [['x', f1(left)], ['y', f1(top)], ['width', '12'], ['height', f1(bottom - top)], ['class', 'ex-chart-surface-bar-frame']]);
    const said: number[] = [];
    // The centre's is written whatever stands beside it.
    for (const t of levels.ticks.toSorted((p, q) => Number(q.value === levels.centre) - Number(p.value === levels.centre))) {
        const y = up(t.value);
        bar += line([left + 12, y], [left + 16, y], 'ex-chart-surface-bar-tick');
        if (said.every(o => Math.abs(o - y) >= em * 0.9)) {
            said.push(y);
            bar += text(left + 19, y + 4, null, labelClass, labelOf(t.label));
        }
    }
    if (title !== null) {
        bar += text(width - 2, top - em * 0.7, 'end', titleClass, title);
    }
    return element('g', [['class', 'ex-chart-surface-bar']], bar);
}

// The faces from the farthest to the nearest, by their count, and -1 for a cell of a grid that has none, so that what stands in it has its place. A
// surface has one height at a place, so what lies behind what is settled on the floor: by a grid's rows and columns, or by how far a triangle's middle is.
function paintOrder({ mesh, cells }: SurfaceModel, sin: number, cos: number): Int32Array {
    if (cells === null) {
        const far = mesh.faces.map(({ corners }) => corners.reduce((sum, k) => {
            const { x, y } = elementAt(mesh.nodes, k);
            return sum + x * sin + y * cos;
        }, 0) / corners.length);
        return Int32Array.from(far.keys()).toSorted((p, q) => elementAt(far, q) - elementAt(far, p));
    }
    const [wide, deep] = [mesh.columns.length - 1, mesh.rows.length - 1];
    const order = new Int32Array(cells.length);
    for (let at = 0; at < order.length; at++) {
        const [i, j] = [at % wide, Math.trunc(at / wide)];
        order[at] = elementAt(cells, (cos > 0 ? deep - 1 - j : j) * wide + (sin > 0 ? wide - 1 - i : i));
    }
    return order;
}

// Where a cell of a grid, or a face of a mesh, stands in the order.
function positionsOf({ mesh, cells }: SurfaceModel, order: Int32Array, sin: number, cos: number): (cell: number) => number {
    if (cells === null) {
        const positions = new Int32Array(order.length);
        order.forEach((k, at) => { positions[k] = at; });
        return k => elementAt(positions, k);
    }
    const [wide, deep] = [mesh.columns.length - 1, mesh.rows.length - 1];
    return cell => {
        const [i, j] = [cell % wide, Math.trunc(cell / wide)];
        return (cos > 0 ? deep - 1 - j : j) * wide + (sin > 0 ? wide - 1 - i : i);
    };
}

/** How near, in pixels, the pointer reads a quoted point before the surface's own. */
export const quoteReach = 9;

// Whether a face's upper side is the one seen: its corners then go round the screen as they go round the floor, whose y runs away from the viewer and the
// screen's down. A cell with a hole in it has no face and hides nothing.
function isSeenFromAbove({ faces, places }: SurfaceShape, xy: Float64Array, face: number): boolean {
    if (face < 0) {
        return true;
    }
    const { outline } = elementAt(faces, face);
    const area = (at: (k: number) => readonly [number, number]): number => outline.reduce((sum, p, i) => {
        const [[px, py], [qx, qy]] = [at(p), at(elementAt(outline, (i + 1) % outline.length))];
        return sum + px * qy - qx * py;
    }, 0);
    return area(k => [elementAt(places, 3 * k), elementAt(places, 3 * k + 1)]) * area(k => [elementAt(xy, 2 * k), elementAt(xy, 2 * k + 1)]) <= 0;
}

// Whether a place lies in an outline as it is drawn.
function holds(xy: Float64Array, outline: readonly number[], x: number, y: number): boolean {
    let inside = false;
    outline.forEach((p, i) => {
        const q = elementAt(outline, (i + 1) % outline.length);
        const [px, py, qx, qy] = [elementAt(xy, 2 * p), elementAt(xy, 2 * p + 1), elementAt(xy, 2 * q), elementAt(xy, 2 * q + 1)];
        if (py > y !== qy > y && x < (qx - px) * (y - py) / (qy - py) + px) {
            inside = !inside;
        }
    });
    return inside;
}

/** The most faces drawn as elements, each its own: more turn too slowly so, and are painted on a canvas (ADR-0967). */
export const mostElements = 400;

/** The radius of a point's dot, and the least that is still a mark. */
const [dotRadius, leastDot] = [2.4, 0.8];

// What a surface's faces are painted by.
interface Painting {
    readonly pen: SurfacePen;
    readonly xy: Float64Array;
    /** The classes of each band's colour, by its count, and of a face without one. */
    readonly colour: (band: number | null) => string;
    readonly isLined: (p: number, q: number) => boolean;
    /** Whether some of the lines are left out, so that a face may lie beside another with none between them. */
    readonly thinned: boolean;
    /** How far behind a place is. */
    readonly behind: (k: number) => number;
    readonly levels: SurfaceModel['levels'];
    readonly contourCount: number;
}

function paintSurface(pen: SurfacePen, model: SurfaceModel, order: Int32Array, beside: BesidePainting, xy: Float64Array, heat: string, behind: (k: number) => number, r: number): void {
    const { mesh, shape, floor, stride, wireframe, levels, contourCount } = model;
    for (const { centre, runs } of floor) {
        if (runs.length > 0) {
            pen.line(centre ? 'ex-chart-surface-floor-line ex-chart-surface-floor-centre' : 'ex-chart-surface-floor-line', runs);
        }
    }
    const names = Array.from({ length: surfaceBandCount }, (_, band) => `${heat}${String(band)}`);
    const painting: Painting = {
        pen, xy, behind, colour: band => (band === null ? 'ex-chart-surface-bare' : elementAt(names, band)),
        isLined: (p, q) => isLined(mesh, stride, p, q), thinned: stride.x > 1 || stride.y > 1, levels, contourCount,
    };
    const after = marksAfter(model, order, r >= leastDot);
    const mark = (at: number): void => {
        after.get(at)?.forEach(({ node, foot }) => {
            if (foot !== null) {
                pen.line('ex-chart-surface-stem', [[node, foot]]);
            }
            if (r >= leastDot && !elementAt(mesh.nodes, node).interpolated) {
                pen.dot('ex-chart-surface-point', node, r, node);
            }
        });
        beside.after.get(at)?.forEach(paint => { paint(pen); });
    };
    const ahead = (at: number): void => { beside.before.get(at)?.forEach(paint => { paint(pen); }); };
    if (wireframe) {
        order.forEach((_, at) => { ahead(at); });
        paintWires(painting, shape.edges);
        paintLines(painting, shape.faces.flatMap(f => f.lines));
        order.forEach((_, at) => { mark(at); });
        return;
    }
    // Of many faces, those of one colour beside one another in a row are painted as one strip.
    let strip: Strip | null = null;
    const isMany = model.cells !== null && mesh.faces.length > mostElements;
    const flush = (): void => {
        if (strip !== null) {
            for (let at = strip.from; at < strip.from + strip.one.length - 1; at++) {
                ahead(at);
            }
            paintStrip(painting, strip);
            for (let at = strip.from; at < strip.from + strip.one.length - 1; at++) {
                mark(at);
            }
            strip = null;
        }
    };
    order.forEach((k, at) => {
        const face = k < 0 ? null : elementAt(shape.faces, k);
        const next: Strip | null = face === null || !isMany || face.above.length > 0 || face.lines.length > 0 ? null : joinedTo(strip, face, at, xy);
        if (next === null || next !== strip) {
            flush();
        }
        strip = next;
        if (next === null) {
            ahead(at);
            if (face !== null) {
                paintFace(painting, face);
            }
            mark(at);
        }
    });
    flush();
}

// The marks at a surface's points, by the count in the order of the last face each lies on: painted then, a point is hidden by what is nearer still.
function marksAfter({ mesh, shape, stems }: SurfaceModel, order: Int32Array, dotted: boolean): ReadonlyMap<number, readonly { readonly node: number; readonly foot: number | null }[]> {
    const after = new Map<number, { readonly node: number; readonly foot: number | null }[]>();
    if (!dotted && stems.length === 0) {
        return after;
    }
    const last = new Int32Array(mesh.nodes.length).fill(order.length - 1);
    order.forEach((k, at) => {
        if (k >= 0) {
            elementAt(shape.faces, k).outline.forEach(node => { last[node] = at; });
        }
    });
    const footOf = new Map(stems.map(s => [s.node, s.foot]));
    mesh.nodes.forEach((n, node) => {
        const held = footOf.get(node);
        const foot = held === undefined ? null : held;
        if (n.z === null || (foot === null && (!dotted || n.interpolated))) {
            return;
        }
        const at = elementAt(last, node);
        const beside = after.get(at);
        if (beside === undefined) {
            after.set(at, [{ node, foot }]);
        } else {
            beside.push({ node, foot });
        }
    });
    return after;
}

function paintWires({ pen, colour }: Painting, edges: SurfaceShape['edges']): void {
    const byBand = new Map<string, (readonly number[])[]>();
    for (const { band, from, to } of edges) {
        const cls = `ex-chart-surface-wire ${colour(band)}`;
        const known = byBand.get(cls);
        if (known === undefined) {
            byBand.set(cls, [[from, to]]);
        } else {
            known.push([from, to]);
        }
    }
    byBand.forEach((runs, cls) => { pen.line(cls, runs); });
}

// Faces of one colour beside one another in a grid's row: the nodes along one of its sides and along the other, how they are turned, and the count of the first.
interface Strip {
    readonly low: number | null;
    readonly turn: number;
    readonly from: number;
    readonly one: number[];
    readonly other: number[];
}

// `strip` with `face` at its end, or a strip begun by it where it does not go on from it.
function joinedTo(strip: Strip | null, face: ShapeFace, at: number, xy: Float64Array): Strip {
    const [a, b, c, d] = face.outline;
    if (a === undefined || b === undefined || c === undefined || d === undefined) {
        throw new Error('Internal: a grid\'s face has four corners.');
    }
    // One folded over itself or turned the other way lies over its neighbour, and hides its lines.
    const [first, second] = [turnOf(xy, [a, b, c]), turnOf(xy, [a, c, d])];
    const turn = first > 0 && second > 0 ? 1 : first < 0 && second < 0 ? -1 : 0;
    if (strip !== null && turn !== 0 && strip.turn === turn && strip.low === face.low && at === strip.from + strip.one.length - 1) {
        // Rows go one way or the other, which a strip's second face says: the first is turned to it.
        if (strip.one.length === 2 && strip.one[0] === b) {
            strip.one.reverse();
            strip.other.reverse();
        }
        const end = elementAt(strip.one, strip.one.length - 1);
        if (end === a || end === b) {
            strip.one.push(end === a ? b : a);
            strip.other.push(end === a ? c : d);
            return strip;
        }
    }
    return { low: face.low, turn, from: at, one: [a, b], other: [d, c] };
}

function paintStrip({ pen, colour, isLined: isLinedAlong }: Painting, { low, one, other }: Strip): void {
    pen.strip(`ex-chart-surface-area ${colour(low)}`, one, other);
    const lined = (side: readonly number[]): readonly (readonly number[])[] => (isLinedAlong(elementAt(side, 0), elementAt(side, 1)) ? [side] : []);
    const rim = [...lined(one), ...lined(other), ...one.flatMap((p, i): readonly (readonly number[])[] => {
        const q = elementAt(other, i);
        return isLinedAlong(p, q) ? [[p, q]] : [];
    })];
    if (rim.length > 0) {
        pen.line('ex-chart-surface-rim', rim);
    }
}

// The contour lines among a face's, thin, and the levels' over them, each on an edge that parts it from the colours.
function paintLines({ pen, levels, contourCount }: Painting, lines: readonly ShapeLine[]): void {
    const contours = lines.filter(l => l.line < contourCount);
    if (contours.length > 0) {
        pen.line('ex-chart-surface-contour', contours.map(l => [l.from, l.to]));
    }
    levels.forEach(({ cls }, i) => {
        const own = lines.filter(l => l.line === contourCount + i).map(l => [l.from, l.to]);
        if (own.length > 0) {
            pen.line('ex-chart-surface-level-edge', own);
            pen.line(cls, own);
        }
    });
}

function paintFace(painting: Painting, face: ShapeFace): void {
    const { pen, xy, behind, colour, isLined: isLinedAlong, thinned } = painting;
    const { outline, above, parts } = face;
    const lined = !thinned || outline.every((p, i) => isLinedAlong(p, elementAt(outline, (i + 1) % outline.length)));
    if (above.length === 0 && face.lines.length === 0 && lined) {
        pen.face(`ex-chart-surface-face ${colour(face.low)}`, outline, false);
        return;
    }
    // Turned so that its four triangles lie over one another, a cell is painted a triangle at a time, the farther first; elsewhere at once, so that nothing
    // shows where they meet.
    const pieces: readonly ShapePart[] = parts.length > 0 && isFolded(xy, parts)
        ? parts.toSorted((p, q) => q.outline.reduce((s, k) => s + behind(k), 0) - p.outline.reduce((s, k) => s + behind(k), 0)) : [face];
    pen.face(`ex-chart-surface-face ex-chart-surface-face-cut ${colour(face.low)}`, outline, !lined);
    for (const piece of pieces) {
        if (piece !== face) {
            pen.area(`ex-chart-surface-area ${colour(piece.low)}`, [piece.outline], true);
        }
        for (const { band, loops } of piece.above) {
            pen.area(`ex-chart-surface-area ${colour(band)}`, loops, !lined || piece !== face);
        }
        paintLines(painting, piece.lines);
    }
    const rim = outline.flatMap((p, i): readonly (readonly number[])[] => {
        const q = elementAt(outline, (i + 1) % outline.length);
        return isLinedAlong(p, q) ? [[p, q]] : [];
    });
    if (rim.length > 0) {
        pen.line('ex-chart-surface-rim', rim);
    }
}

// Which way round a triangle is drawn: its area, signed.
function turnOf(xy: Float64Array, outline: readonly number[]): number {
    const [a, b, c] = outline.map((k): Screen => [elementAt(xy, 2 * k), elementAt(xy, 2 * k + 1)]);
    if (a === undefined || b === undefined || c === undefined) {
        throw new Error('Internal: a triangle has three corners.');
    }
    return (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
}

function isFolded(xy: Float64Array, parts: readonly ShapePart[]): boolean {
    const turns = parts.map(p => turnOf(xy, p.outline));
    return turns.some(t => t > 0) && turns.some(t => t < 0);
}

/** Whether two labels would be read as one: closer than two pixels side by side, or one above the other with no room between them, which a title
 * has a little more of. */
export function overlap(a: Label, b: Label, font: SurfaceFont): boolean {
    const left = (l: Label): number => {
        const width = font.textWidthPx(l.content);
        return l.anchor === 'start' ? l.x : l.anchor === 'end' ? l.x - width : l.x - width / 2;
    };
    const right = (l: Label): number => left(l) + font.textWidthPx(l.content);
    const row = font.fontSizePx * (a.cls === titleClass || b.cls === titleClass ? 1 : 0.8);
    return Math.abs(a.y - b.y) < row && left(a) < right(b) + 2 && left(b) < right(a) + 2;
}

/** The label of a tick that has one: the vertical scale's ticks and the colour bar's each do. */
export function labelOf(label: string | null): string {
    if (label === null) {
        throw new Error('Internal: a tick of the surface\'s vertical scale or colour bar has no label.');
    }
    return label;
}

/** `v` held within `lo` to `hi`. */
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** The distance from (x, y) to a drawn line, or `Infinity` for a line with no point. */
export function distanceToLine(drawn: readonly Screen[] | undefined, x: number, y: number): number {
    if (drawn === undefined || drawn.length === 0) {
        return Infinity;
    }
    let best = Infinity;
    drawn.forEach((p, k) => {
        const q = drawn[k + 1];
        if (q === undefined) {
            best = Math.min(best, Math.hypot(p[0] - x, p[1] - y));
            return;
        }
        const dx = q[0] - p[0];
        const dy = q[1] - p[1];
        const length = dx * dx + dy * dy;
        const t = length === 0 ? 0 : clamp(((x - p[0]) * dx + (y - p[1]) * dy) / length, 0, 1);
        best = Math.min(best, Math.hypot(p[0] + t * dx - x, p[1] + t * dy - y));
    });
    return best;
}

/**
 * The line a click on a drawn point fell on, as the axis held fixed by the slice it draws. A grid point
 * lies on two lines, a tenor's and a strike's; the one nearer the pointer is the one it fell on. A tenor's
 * line runs along x, so a click on it slices that tenor (y held fixed). A mesh's node has no grid line
 * through it: the lines are those a step along x and along y draws through it, and the slice cuts its
 * triangles (ADR-0311).
 */
export function sliceAxisAt(drawing: SurfaceDrawing, point: DrawnSurfacePoint, x: number, y: number): 'x' | 'y' {
    const nx = drawing.columns.length;
    if (nx > 0) {
        const row = distanceToLine(drawing.rows[Math.floor(point.k / nx)], x, y);
        const column = distanceToLine(drawing.columns[point.k % nx], x, y);
        return column < row ? 'x' : 'y';
    }
    const steps = drawing.steps;
    if (steps === null) {
        throw new Error('Internal: a point was read on a surface with nothing drawn.');
    }
    // A step drawn as no length at all (seen edge-on) is measured as it stands.
    const off = (d: Screen): number => Math.abs((x - point.x) * d[1] - (y - point.y) * d[0]) / (Math.hypot(d[0], d[1]) === 0 ? 1 : Math.hypot(d[0], d[1]));
    return off(steps.y) < off(steps.x) ? 'x' : 'y';
}
