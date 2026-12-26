// A surface drawn flat (ADR-0948): its x values across and its y values up, the bands between round values and the lines that part them, each line with its value
// written along it, and a mark at every value the data holds. The contours say where the lines lie; this places them in the box, writes them as SVG markup, and says
// where each point and each of the grid's lines is, as the turned surface's drawing does, so that the pointer reads both alike.
import { areasAbove, colourLevels, contourLevels, contourRuns, type ContourLevels, type FloorArea, type FloorPoint } from '../contours';
import { defined, elementAt } from '../must';
import { greatest } from '../numbers';
import { toNumber } from '../values';
import type { SurfaceDefinition } from '../surface';
import { comparedHeights, measuredQuotes, type MeasuredQuote, type SurfaceMesh } from '../surface-mesh';
import { quoteRadius } from './surface-beside';
import {
    barRoom, colourBar, emptyDrawing, f1, guided, labelClass, labelOf, levelsOf, line, linesThrough, nearest, overlap, quoteReach, sliceClass, text, titleClass,
    type DrawnSlice, type DrawnSurfacePoint, type Label, type Screen, type SurfaceDrawing, type SurfaceFont,
} from './surface-drawing';
import { element, escapeText } from './svg-markup';

/** A surface's contours: its lines and the runs of each, and its colours and where each band lies at its foot or above. */
export interface Contours {
    readonly levels: ContourLevels;
    readonly runs: readonly FloorArea[];
    readonly colours: ContourLevels;
    readonly areas: readonly FloorArea[];
    /** Where it lies at all, for the faces that have no value to be coloured by; `null` where it is coloured by its height. */
    readonly ground: FloorArea | null;
    /** What the colours say where that is not the height (ADR-0967). */
    readonly colourTitle: string | null;
    /** The same lines of the surface it is compared with, the points it is held against, and the runs of each value it is read against (ADR-0968). */
    readonly compared: readonly FloorArea[];
    readonly quotes: readonly MeasuredQuote[];
    readonly held: readonly { readonly name: string; readonly cls: string; readonly runs: FloorArea }[];
}

/** The contours of `definition`, whose mesh is `mesh`. */
export function contoursOf(definition: SurfaceDefinition, mesh: SurfaceMesh): Contours {
    const levels = contourLevels(definition);
    const colours = colourLevels(definition);
    const { colour } = definition;
    const heights = comparedHeights(definition);
    const coloured = colour === undefined ? mesh : colouredMesh(definition, mesh);
    return {
        levels, colours, runs: contourRuns(mesh, levels.lines.map(l => l.value)), ground: colour === undefined ? null : elementAt(areasAbove(mesh, [-Infinity]), 0),
        colourTitle: colour === undefined ? null : colour.title,
        compared: heights === null ? [] : contourRuns(standing(mesh, heights), levels.lines.map(l => l.value)), quotes: measuredQuotes(definition, mesh),
        held: levelsOf(definition).map(({ name, cls, height }) => ({ name, cls, runs: elementAt(contourRuns(mesh, [height]), 0) })),
        // The lowest band lies wherever there is a value, those below its foot too.
        areas: areasAbove(coloured, colours.bands.map((b, i) => (i === 0 ? -Infinity : b.from))),
    };
}

// The mesh with what its points are coloured by in place of their heights, and no face where one of its corners has none.
function colouredMesh(definition: SurfaceDefinition, mesh: SurfaceMesh): SurfaceMesh {
    return standing(mesh, mesh.nodes.map((n, k) => {
        const value = n.z === null ? null : definition.colourOf(k);
        return value === null ? null : toNumber(value);
    }));
}

// The mesh with its points at other heights.
function standing(mesh: SurfaceMesh, heights: readonly (number | null)[]): SurfaceMesh {
    const nodes = mesh.nodes.map((n, k) => ({ ...n, z: elementAt(heights, k) }));
    return { ...mesh, nodes, faces: mesh.faces.filter(f => f.corners.every(k => elementAt(nodes, k).z !== null)) };
}

/** Draws `mesh` flat in a box `width` by `height`, with `slices` drawn on it. */
export function drawContours(mesh: SurfaceMesh, { levels, areas, runs, colours, ground: bare, colourTitle, compared, quotes, held }: Contours, slices: readonly DrawnSlice[],
    width: number, height: number, font: SurfaceFont): SurfaceDrawing {
    const em = font.fontSizePx;
    const written = mesh.yLines.flatMap(t => (t.label === null ? [] : [font.textWidthPx(t.label)]));
    const left = Math.min(greatest([0, ...written]) + 12, width * 0.4);
    const barWide = barRoom(colours.ticks, font);
    const [right, top, bottom] = [width - barWide, em * 1.9, height - em * 3.1];
    if (mesh.nodes.length === 0 || right <= left || bottom <= top) {
        return emptyDrawing;
    }
    const [wide, high] = [right - left, bottom - top];
    const at = ({ x, y }: FloorPoint): Screen => [left + x * wide, bottom - y * high];
    const heat = mesh.bar.diverging ? 'ex-chart-diverge-' : 'ex-chart-heat-';

    // What shows where the surface has a hole: the plot's ground and a line at each of its values.
    let ground = element('rect', [['x', f1(left)], ['y', f1(top)], ['width', f1(wide)], ['height', f1(high)], ['class', 'ex-chart-surface-wall']]);
    for (const { value } of mesh.xLines) {
        ground += line(at({ x: value, y: 0 }), at({ x: value, y: 1 }), 'ex-chart-surface-grid');
    }
    for (const { value } of mesh.yLines) {
        ground += line(at({ x: 0, y: value }), at({ x: 1, y: value }), 'ex-chart-surface-grid');
    }
    let markup = element('g', [['class', 'ex-chart-surface-walls']], ground);

    // Each band over the one below it, so that nothing shows between two.
    const filled = (area: FloorArea, cls: string): string => (area.length === 0 ? '' : element('path', [['d', area.map(run => `${pathOf(run.map(at))}Z`).join('')], ['class', cls]]));
    markup += element('g', [['class', 'ex-chart-contour-bands']],
        (bare === null ? '' : filled(bare, 'ex-chart-surface-bare')) + areas.map((area, i) => filled(area, `${heat}${String(elementAt(colours.bands, i).band)}`)).join(''));

    const drawnRuns = runs.map(of => of.map(run => run.map(at)));
    markup += element('g', [['class', 'ex-chart-contour-lines']], drawnRuns.map((of, i) => (of.length === 0 ? ''
        : element('path', [['d', of.map(pathOf).join('')],
            ['class', elementAt(levels.lines, i).value === levels.centre ? 'ex-chart-contour ex-chart-contour-centre' : 'ex-chart-contour']]))).join(''));
    // The other surface's lines broken, and over them all the values it is read against.
    const pathed = (area: FloorArea, cls: string): string => (area.length === 0 ? '' : element('path', [['d', area.map(run => pathOf(run.map(at))).join('')], ['class', cls]]));
    if (compared.length > 0) {
        markup += element('g', [['class', 'ex-chart-contour-lines']], compared.map(area => pathed(area, 'ex-chart-contour ex-chart-contour-compared')).join(''));
    }
    if (held.length > 0) {
        markup += element('g', [['class', 'ex-chart-contour-lines']], held.map(l => pathed(l.runs, 'ex-chart-surface-level-edge') + pathed(l.runs, l.cls)).join(''));
    }

    // A mark at each value the data holds, as large as they do not touch, and none where it would be no mark.
    const [nx, ny] = [mesh.columns.length, mesh.rows.length];
    const apart = nx > 1 && ny > 1 ? Math.min(wide / (nx - 1), high / (ny - 1)) : Math.sqrt(wide * high / mesh.nodes.length);
    const r = Math.min(2.4, apart / 4);
    const points: DrawnSurfacePoint[] = [];
    const placed = new Map<number, Screen>();
    let marks = '';
    let quoted = 0;
    mesh.nodes.forEach((q, k) => {
        if (q.z === null) {
            return;
        }
        const p = at(q);
        placed.set(k, p);
        points.push({ k, x: p[0], y: p[1] });
        if (!q.interpolated) {
            quoted++;
            marks += element('circle', [['cx', f1(p[0])], ['cy', f1(p[1])], ['r', f1(r)], ['class', 'ex-chart-surface-point'], ['data-ex-node', String(k)]]);
        }
    });
    const crowded = quoted > 0 && r < 0.8;
    markup += element('g', [['class', 'ex-chart-surface-points']], crowded ? '' : marks);
    const quotePlaces = quotes.map((q, i): DrawnSurfacePoint => ({ k: mesh.nodes.length + i, x: at(q)[0], y: at(q)[1] }));
    if (quotes.length > 0) {
        markup += element('g', [['class', 'ex-chart-surface-quotes']], quotes.map(({ z, surface }, i) => {
            const { x, y } = elementAt(quotePlaces, i);
            return element('circle', [['cx', f1(x)], ['cy', f1(y)], ['r', f1(quoteRadius)], ['class', surface === null || z >= surface ? 'ex-chart-surface-quote' : 'ex-chart-surface-quote ex-chart-surface-quote-below']]);
        }).join(''));
    }
    for (const { runs: drawn, colour } of slices.filter(s => s.runs.length > 0)) {
        markup += element('g', [['class', sliceClass(colour)]],
            drawn.map(run => {
                // Broken, so that it is no contour line, over an edge that shows it on every band.
                const along = run.map(q => at(q).map(f1).join(',')).join(' ');
                return `${element('polyline', [['points', along], ['class', 'ex-chart-contour-slice-edge']])}${element('polyline', [['points', along], ['stroke-dasharray', '7 3']])}`;
            }).join(''));
    }
    markup += element('g', [['class', 'ex-chart-contour-labels']], alongLines([...held.map(l => l.runs.map(run => run.map(at))), ...drawnRuns], [...held.map(l => l.name), ...levels.lines.map(l => labelOf(l.label))], { left, right, top, bottom }, font));

    // The axes' values, each with a tick, one that would lie on the one before it left out; and the titles.
    let marked = element('rect', [['x', f1(left)], ['y', f1(top)], ['width', f1(wide)], ['height', f1(high)], ['class', 'ex-chart-surface-bar-frame']]);
    const labels: Label[] = [];
    const place = (l: Label, from: Screen, to: Screen): void => {
        if (labels.every(o => !overlap(l, o, font))) {
            labels.push(l);
            marked += line(from, to, 'ex-chart-surface-bar-tick');
        }
    };
    for (const { value, label } of mesh.xLines) {
        if (label !== null) {
            const x = left + value * wide;
            place({ x, y: bottom + 4 + em * 0.7, anchor: 'middle', cls: labelClass, content: label }, [x, bottom], [x, bottom + 4]);
        }
    }
    for (const { value, label } of mesh.yLines) {
        if (label !== null) {
            const y = bottom - value * high;
            place({ x: left - 7, y, anchor: 'end', cls: labelClass, content: label }, [left - 4, y], [left, y]);
        }
    }
    const titled = (l: Omit<Label, 'cls'>): void => {
        if (l.content !== '') {
            labels.push({ ...l, cls: titleClass });
        }
    };
    titled({ x: (left + right) / 2, y: height - em * 0.75, anchor: 'middle', content: mesh.xTitle });
    titled({ x: 2, y: em * 0.75, anchor: 'start', content: mesh.yTitle });
    titled({ x: width - 2, y: em * 0.75, anchor: 'end', content: colourTitle === null ? mesh.zTitle : colourTitle });
    markup += element('g', [['class', 'ex-chart-surface-labels']], marked + labels.map(l => text(l.x, l.y + 4, l.anchor, l.cls, l.content)).join(''));

    markup += colourBar(colours, null, heat, width, barWide, top, bottom, font);

    const through = (ks: readonly number[]): readonly Screen[] => ks.flatMap(k => {
        const p = placed.get(k);
        return p === undefined ? [] : [p];
    });
    return {
        ...emptyDrawing, under: markup, points, pick: (x, y, reach) => { const quote = nearest(quotePlaces, x, y, quoteReach); return quote === null ? nearest(points, x, y, reach) : quote; }, crowded,
        rows: mesh.rows.map(through), columns: mesh.columns.map(through), steps: { x: [wide / 10, 0], y: [0, -high / 10] }, centre: [(left + right) / 2, (top + bottom) / 2],
        // Seen from above, a point's two lines are its guides: they lead to the values on the axes.
        guides: k => {
            const here: Screen = k < mesh.nodes.length ? defined(placed.get(k), 'the point read') : at(elementAt(quotes, k - mesh.nodes.length));
            return guided(k < mesh.nodes.length ? linesThrough(mesh, k, placed) : [], here, [[here[0], bottom], [left, here[1]]]);
        },
    };
}

// A run as a path, two places drawn on one tenth of a pixel said once.
function pathOf(run: readonly Screen[]): string {
    let [path, before] = ['', ''];
    for (const p of run) {
        const here = p.map(f1).join(',');
        if (here !== before) {
            path += `${path === '' ? 'M' : 'L'}${here}`;
            before = here;
        }
    }
    return path;
}

// Where a line's value is written along it: its middle, its turn in degrees, and how straight the line runs under it.
interface Along {
    readonly at: Screen;
    readonly turn: number;
    readonly straight: number;
}

/** How straight a line runs under its value: at less, the value would stand beside its line and not on it. */
const straightEnough = 0.94;

// The lines' values, each written along its line where that runs straightest, inside the plot and clear of the others; a run too short or too bent for one has none.
function alongLines(lines: readonly (readonly (readonly Screen[])[])[], values: readonly string[], plot: { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number },
    font: SurfaceFont): string {
    const em = font.fontSizePx;
    const taken: Screen[] = [];
    let markup = '';
    lines.forEach((runs, i) => {
        const value = elementAt(values, i);
        const half = font.textWidthPx(value) / 2 + 2;
        // What a value covers, as places half a line apart along it.
        const covered = ({ at, turn }: Along): Screen[] => {
            const [dx, dy] = [Math.cos(turn * Math.PI / 180), Math.sin(turn * Math.PI / 180)];
            const count = Math.ceil(4 * half / em);
            return Array.from({ length: count + 1 }, (_, k): Screen => [at[0] + dx * half * (2 * k / count - 1), at[1] + dy * half * (2 * k / count - 1)]);
        };
        for (const run of runs) {
            const places = candidates(run, half).filter(c => c.straight >= straightEnough && covered(c).every(p =>
                p[0] >= plot.left + em / 2 && p[0] <= plot.right - em / 2 && p[1] >= plot.top + em / 2 && p[1] <= plot.bottom - em / 2
                && taken.every(q => Math.hypot(p[0] - q[0], p[1] - q[1]) >= em * 1.3)));
            const best = places.reduce<Along | undefined>((m, c) => (m === undefined || c.straight > m.straight + 1e-6 ? c : m), undefined);
            if (best !== undefined) {
                taken.push(...covered(best));
                markup += element('text', [['transform', `translate(${best.at.map(f1).join(' ')}) rotate(${f1(best.turn)})`], ['y', f1(em * 0.35)], ['text-anchor', 'middle'], ['class', 'ex-chart-contour-label']], escapeText(value));
            }
        }
    });
    return markup;
}

// The places along a run a value could be written at, from its middle outwards, on a chord from half the value's width before each to as far after it.
function candidates(run: readonly Screen[], half: number): readonly Along[] {
    const lengths = [0];
    run.forEach((p, i) => {
        if (i > 0) {
            const q = elementAt(run, i - 1);
            lengths.push(elementAt(lengths, i - 1) + Math.hypot(p[0] - q[0], p[1] - q[1]));
        }
    });
    const whole = elementAt(lengths, lengths.length - 1);
    if (whole < 4 * half) {
        return [];
    }
    const on = (length: number): Screen => {
        const i = Math.max(1, lengths.findIndex(l => l >= length));
        const [a, b, from, to] = [elementAt(run, i - 1), elementAt(run, i), elementAt(lengths, i - 1), elementAt(lengths, i)];
        const t = to > from ? (length - from) / (to - from) : 0;
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    };
    const step = Math.max(4, whole / 60);
    const count = Math.floor((whole / 2 - half) / step);
    return Array.from({ length: 2 * count + 1 }, (_, k): Along => {
        const middle = whole / 2 + (k % 2 === 1 ? (k + 1) / 2 : -k / 2) * step;
        const [a, m, b] = [on(middle - half), on(middle), on(middle + half)];
        const turn = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
        // Between the chord and the line, so that the value stands on its line where that bends a little.
        const at: Screen = [(a[0] + b[0]) / 4 + m[0] / 2, (a[1] + b[1]) / 4 + m[1] / 2];
        return { at, turn: turn >= 90 ? turn - 180 : turn < -90 ? turn + 180 : turn, straight: Math.hypot(b[0] - a[0], b[1] - a[1]) / (2 * half) };
    });
}
