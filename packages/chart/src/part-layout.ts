// Where the Parts of a chart stand (ADR-0950): rectangles within rectangles whose areas are their values whatever stands around them, or arcs in a ring for each
// level. The port of the C# engine's `PartLayout`, held to it by the shared cases under tests/cases/chart/.
import type { Box, ChartMetricsResolved } from './metrics';
import type { ChartAxis, ChartSeries, PartDrawing } from './model';
import { elementAt, present } from './must';
import { firstBy, greatest } from './numbers';
import { bandsOf, coloursOf } from './profiles';
import { treeNotes, treeOf, uncolouredNotes, wholeOf, writeWhole, type PartNode, type PartWhole } from './parts';
import { isWholeRing, isWithin, turnOf, type PartArc, type PartText, type PlacedPart, type PlacedParts } from './placed-parts';
import { labelName, writeValue } from './values';
import { wholeWords } from './wrapped-text';

/** The least a branch is high and wide, in lines of text, for a strip with its name. */
const leastStripped = 4;

/** The gap between a branch and what is in it, in CSS pixels. */
const branchGap = 2;

/** How often the sizes in the rows are solved for: what is left to gain falls by a third or more each time. */
const passes = 24;

/** The hole of a sunburst, as a share of the ring's width. */
const holeRings = 0.9;

/** The least a ring is wide, in lines of text. */
const leastRing = 1;

/** The least a part drawn is wide and high, or an arc long, in CSS pixels: a smaller one is said to be too small to see. */
const leastSeen = 1;

/** What Parts are laid out from. */
export interface PartRoom {
    readonly axis: ChartAxis;
    readonly drawing: Required<PartDrawing>;
    /** Every series, which the sizes are of. */
    readonly all: readonly ChartSeries[];
    /** Those drawn. */
    readonly visible: readonly ChartSeries[];
    readonly box: Box;
    readonly metrics: ChartMetricsResolved;
}

/** Parts laid out, with what the Notes say of them. */
export interface LaidParts {
    readonly parts: PlacedParts;
    readonly notes: readonly string[];
}

/** Lays Parts out as they are asked for. */
export function layParts(room: PartRoom): LaidParts {
    const { axis, drawing: { as, title }, all, visible } = room;
    const tree = treeOf(all);
    const whole = wholeOf(tree, all);
    const notes = [...treeNotes(whole, visible)];
    const colours = coloursOf(all);
    const laid = whole.undrawn !== undefined ? { shapes: [], centre: null, note: undefined } : as === 'treemap' ? { shapes: rectangles(tree, room), centre: null, note: undefined } : rings(tree, whole, room);
    if (laid.note !== undefined) {
        notes.push(laid.note);
    }
    const shown = new Set(visible.map(s => s.id));
    const drawn = laid.shapes.filter(s => shown.has(s.node.series.id));
    const nodes: PlacedPart[] = [];
    let small = 0;
    const unnamed = { parts: 0, branches: 0 };
    for (const { node, box, strip, arc } of drawn) {
        const isSeen = box !== null ? Math.min(box.width, box.height) >= leastSeen : arc !== null && Math.PI * (arc.inner + arc.outer) * (arc.to - arc.from) >= leastSeen;
        if (!isSeen) {
            small += node.point === null ? 0 : 1;
            continue;
        }
        const texts = box !== null ? textsInBox(node, box, strip, room.metrics) : textsInArc(node, present(arc, 'an arc'), present(laid.centre, 'the middle of the rings'), room.metrics);
        if (texts.length === 0) {
            unnamed[node.point === null ? 'branches' : 'parts'] += 1;
        }
        const band = node.point === null ? undefined : bandsOf({ colours }, node.series)(node.point);
        nodes.push(Object.freeze({
            seriesId: node.series.id, path: node.path, point: node.point, points: node.points, total: node.total, lacking: node.lacking, size: node.size,
            band: band === undefined ? null : band, uncoloured: node.series.colourBy !== undefined && (band === undefined || band === null), box, strip, arc, texts: Object.freeze(texts),
        }));
    }
    if (small > 0) {
        notes.push(`${small === 1 ? '1 part is' : `${String(small)} parts are`} too small to see.`);
    }
    if (unnamed.parts + unnamed.branches > 0) {
        const one = unnamed.parts + unnamed.branches === 1;
        const said = [...(unnamed.parts === 0 ? [] : [counted(unnamed.parts, 'part', 'parts')]), ...(unnamed.branches === 0 ? [] : [counted(unnamed.branches, 'branch', 'branches')])];
        notes.push(`${said.join(' and ')} ${one ? 'has' : 'have'} no room for ${one ? 'its name: point at it' : 'their names: point at one'} to read it.`);
    }
    if (nodes.length > 0) {
        notes.push(...uncolouredNotes(visible));
    }
    return {
        parts: Object.freeze({
            as, title, levels: Object.freeze(axis.labels.map((_, i) => labelName(axis, i))), whole, nodes: Object.freeze(nodes), colours, centre: laid.centre,
            texts: Object.freeze(laid.centre === null ? [] : textsInHole(laid.centre, room, whole, tree)),
        }),
        notes,
    };
}

const counted = (count: number, one: string, more: string): string => `${String(count)} ${count === 1 ? one : more}`;

interface Shape {
    readonly node: PartNode;
    readonly box: Box | null;
    readonly strip: Box | null;
    readonly arc: PartArc | null;
}

// A node of the treemap while it is laid out: its rows are chosen once, and its weight is solved for.
interface Tile {
    readonly node: PartNode;
    readonly tiles: readonly Tile[];
    rows: readonly Row[];
    isStripped: boolean;
    weight: number;
    box: Box;
    /** The area in it that is no part's: its strip and its gaps. */
    beside: number;
}

// Some of a branch's tiles, one after another along the shorter side of the room that was left for them.
interface Row {
    readonly isColumn: boolean;
    readonly tiles: readonly Tile[];
}

const emptyBox: Box = Object.freeze({ x: 0, y: 0, width: 0, height: 0 });

function tileOf(node: PartNode): Tile {
    // The largest first, those alike in the order they were handed in.
    const tiles = node.children.filter(c => c.size > 0).toSorted((a, b) => b.size - a.size).map(tileOf);
    return { node, tiles, rows: [], isStripped: false, weight: node.size, box: emptyBox, beside: 0 };
}

function rectangles(tree: readonly PartNode[], { box, metrics: { lineHeight, devicePixelRatio: dpr } }: PartRoom): readonly Shape[] {
    const top = tree.filter(n => n.size > 0).toSorted((a, b) => b.size - a.size).map(tileOf);
    const size = top.reduce((sum, t) => sum + t.node.size, 0);
    const area = box.width * box.height;
    const rows = rowsOf(top, box);
    layRows(rows, box);
    top.forEach(t => { chooseRows(t, lineHeight); });
    // The strips and the gaps are room beside the parts: with them taken off, each part has the area of its value.
    for (let pass = 0; pass < passes; pass++) {
        const each = Math.max(0, area - top.reduce((sum, t) => sum + besideIn(t), 0)) / size;
        top.forEach(t => { weigh(t, each); });
        layRows(rows, box);
        top.forEach(t => { layWithin(t, lineHeight); });
    }
    const snapped = (v: number): number => Math.floor(v * dpr + 0.5) / dpr;
    const onPixels = ({ x, y, width, height }: Box): Box => {
        const [left, over] = [snapped(x), snapped(y)];
        return Object.freeze({ x: left, y: over, width: snapped(x + width) - left, height: snapped(y + height) - over });
    };
    const shapes = (t: Tile): readonly Shape[] => {
        const own = onPixels(t.box);
        return [
            { node: t.node, box: own, strip: t.isStripped ? Object.freeze({ ...own, height: snapped(t.box.y + stripHeight(lineHeight)) - own.y }) : null, arc: null },
            ...t.rows.flatMap(r => r.tiles.flatMap(shapes)),
        ];
    };
    return rows.flatMap(r => r.tiles.flatMap(shapes));
}

const stripHeight = (lineHeight: number): number => lineHeight * 1.25;

const besideIn = (t: Tile): number => t.tiles.reduce((sum, c) => sum + besideIn(c), t.beside);

// Gives each part the area `each` a unit of its size, and a branch what its parts have with what stands beside them.
function weigh(t: Tile, each: number): void {
    t.tiles.forEach(c => { weigh(c, each); });
    t.weight = t.node.point === null ? t.tiles.reduce((sum, c) => sum + c.weight, t.beside) : t.node.size * each;
}

function inside({ box: { x, y, width, height }, isStripped }: Tile, lineHeight: number): Box {
    return !isStripped ? { x, y, width, height }
        : { x: x + branchGap, y: y + stripHeight(lineHeight), width: Math.max(0, width - 2 * branchGap), height: Math.max(0, height - stripHeight(lineHeight) - branchGap) };
}

function chooseRows(t: Tile, lineHeight: number): void {
    if (t.node.point !== null) {
        return;
    }
    t.isStripped = Math.min(t.box.width, t.box.height) >= leastStripped * lineHeight;
    t.rows = rowsOf(t.tiles, inside(t, lineHeight));
    layWithin(t, lineHeight, false);
    t.tiles.forEach(c => { chooseRows(c, lineHeight); });
}

function layWithin(t: Tile, lineHeight: number, deep = true): void {
    if (t.node.point !== null) {
        return;
    }
    const room = inside(t, lineHeight);
    layRows(t.rows, room);
    t.beside = t.box.width * t.box.height - room.width * room.height;
    if (deep) {
        t.tiles.forEach(c => { layWithin(c, lineHeight); });
    }
}

// The rows of a squarified treemap: along the shorter side of what is left, each taking tiles while the worst of them comes nearer to a square.
function rowsOf(tiles: readonly Tile[], { width, height }: Box): readonly Row[] {
    const rows: Row[] = [];
    let left = tiles.reduce((sum, t) => sum + t.weight, 0);
    let [w, h] = [width, height];
    for (let at = 0; at < tiles.length;) {
        const isColumn = w >= h;
        const [side, other] = isColumn ? [h, w] : [w, h];
        const scale = left > 0 ? side * other / left : 0;
        const row: Tile[] = [];
        let [sum, worst] = [0, Infinity];
        for (let i = at; i < tiles.length; i++) {
            const t = elementAt(tiles, i);
            const more = sum + t.weight;
            // The row's largest is its first, being the largest left, and its smallest is this one.
            const thick = more * scale / side;
            const ratio = Math.max(worstOf(elementAt(tiles, at).weight * scale / thick, thick), worstOf(t.weight * scale / thick, thick));
            if (ratio > worst) {
                break;
            }
            row.push(t);
            [sum, worst] = [more, ratio];
        }
        if (row.length === 0) {
            row.push(elementAt(tiles, at));
            sum = elementAt(tiles, at).weight;
        }
        rows.push({ isColumn, tiles: row });
        const gone = left > 0 ? other * sum / left : 0;
        [w, h] = isColumn ? [w - gone, h] : [w, h - gone];
        left -= sum;
        at += row.length;
    }
    return rows;
}

const worstOf = (a: number, b: number): number => (a > b ? a / b : b / a);

function layRows(rows: readonly Row[], { x, y, width, height }: Box): void {
    const sums = rows.map(r => r.tiles.reduce((sum, t) => sum + t.weight, 0));
    let left = sums.reduce((sum, s) => sum + s, 0);
    let [atX, atY, w, h] = [x, y, width, height];
    rows.forEach(({ isColumn, tiles }, i) => {
        const sum = elementAt(sums, i);
        const thick = left > 0 ? (isColumn ? w : h) * Math.min(1, sum / left) : 0;
        let along = isColumn ? atY : atX;
        for (const t of tiles) {
            const length = sum > 0 ? (isColumn ? h : w) * t.weight / sum : 0;
            t.box = isColumn ? { x: atX, y: along, width: thick, height: length } : { x: along, y: atY, width: length, height: thick };
            along += length;
        }
        [atX, atY, w, h] = isColumn ? [atX + thick, atY, w - thick, h] : [atX, atY + thick, w, h - thick];
        left -= sum;
    });
}

function rings(tree: readonly PartNode[], whole: PartWhole, { axis, box, metrics: { lineHeight: lh } }: PartRoom): { readonly shapes: readonly Shape[]; readonly centre: PlacedParts['centre']; readonly note: string | undefined } {
    const count = axis.labels.length;
    const ring = Math.min(box.width, box.height) / 2 / (count + holeRings);
    if (ring < leastRing * lh) {
        return { shapes: [], centre: null, note: `The rings of ${count === 1 ? 'the level' : `${String(count)} levels`} do not fit; make the chart larger.` };
    }
    const shapes: Shape[] = [];
    const lay = (nodes: readonly PartNode[], from: number): void => {
        let at = from;
        for (const node of nodes) {
            const to = at + node.size / whole.size;
            const inner = ring * (holeRings + node.path.length - 1);
            if (node.size > 0) {
                shapes.push({ node, box: null, strip: null, arc: Object.freeze({ from: at, to, inner, outer: inner + ring }) });
                lay(node.children, at);
            }
            at = to;
        }
    };
    lay(tree, 0);
    return { shapes, centre: Object.freeze({ x: box.x + box.width / 2, y: box.y + box.height / 2 }), note: undefined };
}

const text = (written: string, x: number, y: number, anchor: PartText['anchor'], isName: boolean, angle = 0): PartText => Object.freeze({ text: written, x, y, anchor, angle, isName });

const nameOf = ({ path }: PartNode): string => elementAt(path, path.length - 1);

const written = ({ series, total }: PartNode): string | null => (total === null ? null : writeValue(series, total));

// A name at the top left of its rectangle, in as many lines as its words take, with its value under it, or a branch's at both ends of its strip.
function textsInBox(node: PartNode, box: Box, strip: Box | null, { lineHeight: lh, textWidth }: ChartMetricsResolved): readonly PartText[] {
    const [name, value] = [nameOf(node), written(node)];
    const pad = lh / 4;
    if (strip !== null) {
        const [room, y] = [strip.width - 2 * pad, strip.y + strip.height / 2];
        return textWidth(name) > room ? []
            : [text(name, strip.x + pad, y, 'start', true), ...(value === null || textWidth(name) + lh + textWidth(value) > room ? [] : [text(value, strip.x + strip.width - pad, y, 'end', false)])];
    }
    const room = box.width - 2 * pad;
    const lines = node.point === null ? null : wholeWords(name, room, textWidth);
    if (lines === null || box.height < (lines.length + 0.25) * lh) {
        return [];
    }
    const line = (own: string, i: number, isName: boolean): PartText => text(own, box.x + pad, box.y + pad / 2 + lh * (i + 0.5), 'start', isName);
    return [
        ...lines.map((own, i) => line(own, i, true)),
        ...(value === null || textWidth(value) > room || box.height < (lines.length + 1.25) * lh ? [] : [line(value, lines.length, false)]),
    ];
}

// A name across the middle of its arc, in two lines where one is too wide, with its value under it where both fit; or in one line along the radius; or as across,
// turned to lie along the ring, which is how a wide branch of a thin ring is named.
function textsInArc(node: PartNode, arc: PartArc, centre: { readonly x: number; readonly y: number }, { lineHeight: lh, textWidth }: ChartMetricsResolved): readonly PartText[] {
    const [name, value] = [nameOf(node), written(node)];
    const [turn, middle] = [isWholeRing(arc) ? 0 : (arc.from + arc.to) / 2, (arc.inner + arc.outer) / 2];
    const at = (away: number): readonly [number, number] => [away * Math.sin(2 * Math.PI * turn), -away * Math.cos(2 * Math.PI * turn)];
    const pad = lh / 4;
    const two = inTwoLines(name, textWidth);
    const values = value === null ? [] : [value];
    const ways = ([[[name], values], [two, values], [[name], []], [two, []]] as const).filter(([names]) => names.length > 0)
        .map(([names, under]) => ({ lines: [...names, ...under], names: names.length }));
    const [dx, dy] = at(middle);
    for (const { lines, names } of ways) {
        if (isInArc(arc, dx, dy, greatest(lines.map(textWidth)) + pad, lh * lines.length)) {
            return lines.map((own, i) => text(own, centre.x + dx, centre.y + dy + lh * (i - (lines.length - 1) / 2), 'middle', i < names));
        }
    }
    // Along the radius it stands no nearer to the middle than where the arc is a line wide.
    const half = textWidth(name) / 2 + pad;
    const along = Math.max(middle, Math.max(arc.inner, lh / (2 * Math.sin(Math.PI * Math.min(0.5, arc.to - arc.from)))) + half);
    if (along + half <= arc.outer) {
        const [x, y] = at(along);
        // Read from the middle outward on the right, and inward on the left, so that none stands on its head.
        return [text(name, centre.x + x, centre.y + y, 'middle', true, turn * 360 - (turn < 0.5 ? 90 : 270))];
    }
    const isUpright = turn <= 0.25 || turn >= 0.75;
    for (const { lines, names } of ways) {
        const [wide, high] = [greatest(lines.map(textWidth)) / 2 + pad, lh * lines.length / 2];
        // As near to the middle of the ring as its outer corners let it stand.
        const away = Math.min(middle, Math.sqrt(Math.max(0, arc.outer ** 2 - wide ** 2)) - high);
        if (away - high >= arc.inner && Math.atan2(wide, away - high) <= Math.PI * (arc.to - arc.from)) {
            return lines.map((own, i) => {
                const [x, y] = at(away + lh * (i - (lines.length - 1) / 2) * (isUpright ? -1 : 1));
                return text(own, centre.x + x, centre.y + y, 'middle', i < names, turn * 360 - (turn <= 0.25 ? 0 : isUpright ? 360 : 180));
            });
        }
    }
    return [];
}

// A name of several words in the two lines whose wider one is the narrowest; nothing for one word.
function inTwoLines(name: string, textWidth: (text: string) => number): readonly string[] {
    const words = name.split(/\s+/u);
    const ways = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
    return ways.length === 0 ? [] : firstBy(ways, lines => greatest(lines.map(textWidth)), (a, b) => a < b);
}

// Whether a box about a place, given from the middle of the rings, lies in the arc whole: its corners, and its nearest point to the middle.
function isInArc({ from, to, inner, outer }: PartArc, x: number, y: number, width: number, height: number): boolean {
    const near = Math.hypot(Math.max(0, Math.abs(x) - width / 2), Math.max(0, Math.abs(y) - height / 2));
    return near >= inner && [-1, 1].every(i => [-1, 1].every(j => {
        const [dx, dy] = [x + i * width / 2, y + j * height / 2];
        return Math.hypot(dx, dy) <= outer && (isWholeRing({ from, to, inner, outer }) || isWithin(from, to, turnOf(dx, dy)));
    }));
}

function textsInHole(centre: { readonly x: number; readonly y: number }, { all, box, axis, drawing: { title }, metrics: { lineHeight: lh, textWidth } }: PartRoom, { total }: PartWhole, tree: readonly PartNode[]): readonly PartText[] {
    if (total === null || tree.length === 0) {
        return [];
    }
    const hole = Math.min(box.width, box.height) / 2 / (axis.labels.length + holeRings) * holeRings;
    const value = writeWhole(all, total);
    const fits = (width: number, height: number): boolean => Math.hypot(width / 2, height / 2) <= hole - lh / 8;
    return fits(Math.max(textWidth(title), textWidth(value)), lh * 2) ? [text(title, centre.x, centre.y - lh / 2, 'middle', false), text(value, centre.x, centre.y + lh / 2, 'middle', true)]
        : fits(textWidth(value), lh) ? [text(value, centre.x, centre.y, 'middle', true)] : [];
}
