// Where the Nodes of a network stand (ADR-0954): the places at which the distance between any two comes nearest to the number of Edges on the shortest way between them,
// found by stress majorization (Gansner, Koren and North, 2004) from a start that is computed too, so that one table is one picture. Addition, multiplication, division
// and square roots alone, which every processor rounds alike. The port of the C# engine's `NetworkLayout`, held to it by the shared cases under tests/cases/chart/.
import type { Box } from './metrics';
import type { ChartValue, NodeDrawing } from './model';
import { elementAt } from './must';
import {
    edgesDrawn, isWithin, roomOf, Taken, unwrittenNote, type LaidNodes, type NodePlace, type NodeRoom, type NodeText, type PlacedNode, type PlacedNodeEdge,
} from './node-layout';
import { hasValues, joinedTo, nodeNotes, piecesOf, valueOf, type NodeGraph } from './nodes';
import { greatest } from './numbers';
import { maxRadius, sizeShare } from './point-scales';
import { toNumber } from './values';

/** The most Nodes a network is laid out for: its work grows with the square of them. */
const mostNodes = 1000;

/** The most rounds a piece is laid out in, and the most distances looked at in all of them, which leaves a large one with fewer. */
const mostRounds = 300;
const mostWork = 20_000_000;

/** What no Node moves by any more when a piece has come to rest, where an Edge is about 1 long. */
const atRest = 0.001;

/** The most Nodes the others' distances to are what a piece begins from, and how many times the two directions it reaches farthest in are sought. */
const mostPivots = 40;
const turnsToWay = 50;

/** How far each Node is moved from where it would begin, where an Edge is about 1 long. */
const apartAtFirst = 0.03;

/** The cosine and the sine of the golden angle: each is moved that far round from the one before, so that no two go the same way. */
const turnAcross = -0.737_368_878_078_319_7;
const turnDown = 0.675_490_294_261_523_8;

/** How far apart the pieces of a network stand, where an Edge is about 1 long. */
const betweenPieces = 1;

/** A dot's radius where no Node has a value, and the least of one that has, in lines. */
const dot = 0.35;
const leastDot = 0.12;

/** The most of the way from one Node to the next a dot's radius is where no Node has a value, and the least it is, in CSS pixels. */
const ofTheWay = 0.3;
const leastPlain = 1.5;

/** What is kept free around the dots on either side, and between a dot and its name, in lines. */
const around = 1.1;
const besideDot = 0.25;

/** How long an arrow is and half how wide, in lines. */
const arrowLong = 0.55;
const arrowHalf = 0.22;

type Places = readonly NodePlace[];

/** Lays a network out in the room there is. */
export function layNetwork(room: NodeRoom): LaidNodes {
    const { drawing, visible, all: series, graph, box, metrics: { lineHeight: lh } } = room;
    const { as, title, directed } = drawing;
    const bare = { as, title, directed, across: false };
    const none = Object.freeze([]);
    if (graph.nodes.length > mostNodes) {
        return {
            nodes: Object.freeze({ ...bare, nodes: none, edges: none, texts: none }),
            notes: [`${String(graph.nodes.length)} names are too many for a network, which is drawn for ${String(mostNodes)} at the most: show those that matter.`],
        };
    }
    const shown = new Set(visible.map(s => s.id));
    const sized = hasValues(series);
    const values = graph.nodes.map(n => valueOf(n.node));
    const largest = greatest([0, ...values.flatMap(v => (v === null ? [] : [toNumber(v)]))]);
    const radiusOf = (value: ChartValue | null): number => (!sized ? plain : value === null || value < 0 ? dot * lh : Math.max(leastDot * lh, maxRadius(lh) * sizeShare(largest, toNumber(value))));
    const { places: middles, apart } = inRoom(placesOf(drawing, graph), box, (sized ? maxRadius(lh) : dot * lh) + around * lh, longestEdge * lh);
    // Where they stand close, dots of one size are smaller, so that they do not run into one another; those whose size is a value keep the scale the key gives.
    const plain = Math.max(leastPlain, Math.min(dot * lh, ofTheWay * apart));
    const all = graph.nodes.map(({ series: { id }, point }, node): PlacedNode => {
        const value = elementAt(values, node);
        return { seriesId: id, point, node, box: null, middle: elementAt(middles, node), radius: radiusOf(value), hollow: sized && (value === null || value < 0), texts: [] };
    });
    const nodes = all.filter(n => shown.has(n.seriesId));
    const drawn = edgesDrawn(graph, nodes);
    const edges = drawn.map(({ ends: [from, to], text }): PlacedNodeEdge => {
        const { line, arrow } = between(elementAt(nodes, from), elementAt(nodes, to), directed, lh);
        return Object.freeze({ from, to, text, line, arrow });
    });
    const { named, said, unwritten } = written(room, all, nodes, edges);
    const unsaid = edges.filter(e => e.text !== null).length - said.length;
    return {
        nodes: Object.freeze({ ...bare, nodes: named, edges: Object.freeze(edges), texts: said }),
        notes: [
            ...nodeNotes({ as }, series, visible), ...unwrittenNote(unwritten),
            ...(unsaid === 0 ? [] : [`What ${String(unsaid)} ${unsaid === 1 ? 'edge says has' : 'edges say has'} no room: point at ${unsaid === 1 ? 'it' : 'one'} to read it.`]),
        ],
    };
}

// ---- Where everything stands, an Edge about 1 long ----

// A network's places are the same whatever its size on the page, and are found once for a chart, which has a drawing of its own.
const found = new WeakMap<Required<NodeDrawing>, Places>();

function placesOf(drawing: Required<NodeDrawing>, graph: NodeGraph): Places {
    const known = found.get(drawing);
    if (known !== undefined) {
        return known;
    }
    const joined = joinedTo(graph);
    const pieces = piecesOf(joined);
    const places: NodePlace[] = graph.nodes.map(() => ({ x: 0, y: 0 }));
    // The largest piece first; the others beside one another under it, as a page is filled.
    const laid = pieces.map(piece => ({ piece, at: layPiece(piece, joined) })).toSorted((a, b) => b.piece.length - a.piece.length);
    const sizes = laid.map(({ at }) => ({ width: greatest(at.map(p => p.x)), height: greatest(at.map(p => p.y)) }));
    const area = sizes.reduce((sum, { width, height }) => sum + (width + betweenPieces) * (height + betweenPieces), 0);
    const line = Math.max(...sizes.map(s => s.width), pieces.length === 1 ? 0 : 1.25 * Math.sqrt(area));
    let [x, y, high] = [0, 0, 0];
    laid.forEach(({ piece, at }, i) => {
        const { width, height } = elementAt(sizes, i);
        if (x > 0 && x + width > line) {
            [x, y, high] = [0, y + high + betweenPieces, 0];
        }
        piece.forEach((node, n) => { const p = elementAt(at, n); places[node] = { x: x + p.x, y: y + p.y }; });
        x += width + betweenPieces;
        high = Math.max(high, height);
    });
    found.set(drawing, places);
    return places;
}

// One piece: its Nodes' places in its own order, turned so that its longer way lies across, and from 0 both ways.
function layPiece(piece: readonly number[], joined: readonly (readonly number[])[]): Places {
    const placeIn = new Map(piece.map((node, i) => [node, i] as const));
    const beside = piece.map(node => elementAt(joined, node).map(to => { const at = placeIn.get(to); if (at === undefined) { throw new Error('Internal: an Edge leaves its piece.'); } return at; }));
    // How many Edges lie on the shortest way from each to each.
    const steps = beside.map((_, from) => stepsFrom(from, beside));
    const { x, y } = startOf(steps, beside);
    settle(x, y, steps);
    return turned(x, y);
}

// Where each Node begins: where its distances to a few dozen of them, spread over the piece, would have it (pivot MDS, Brandes and Pich, 2007), which opens the piece out
// before a round is run. Two alike in all of those distances would begin at one place and stay there, so each is moved a little, every one another way.
function startOf(steps: readonly Int32Array[], beside: readonly (readonly number[])[]): { readonly x: Float64Array; readonly y: Float64Array } {
    const count = steps.length;
    const squares = pivotsOf(steps, beside).map(pivot => Float64Array.from(elementAt(steps, pivot), far => far * far));
    // Centred on the mean of its rows and of its columns, a table of squared distances is one of products of places.
    const ofPivot = squares.map(own => own.reduce((sum, v) => sum + v, 0) / count);
    const all = ofPivot.reduce((sum, v) => sum + v, 0) / squares.length;
    const ofNode = Float64Array.from(steps, (_, i) => squares.reduce((sum, own) => sum + Number(own[i]), 0) / squares.length);
    const centred = squares.map((own, p) => own.map((v, i) => (elementAt(ofPivot, p) + Number(ofNode[i]) - all - v) / 2));
    const products = centred.map(a => Float64Array.from(centred, b => a.reduce((sum, v, i) => sum + v * Number(b[i]), 0)));
    const first = strongest(products, []);
    const second = strongest(products, [first]);
    const along = (way: Float64Array): Float64Array => Float64Array.from(steps, (_, i) => centred.reduce((sum, own, p) => sum + Number(own[i]) * Number(way[p]), 0));
    const [x, y] = [along(first), along(second)];
    // Made as large as the distances say.
    let [asked, drawn] = [0, 0];
    for (const pivot of pivotsOf(steps, beside)) {
        const own = elementAt(steps, pivot);
        for (let i = 0; i < count; i++) {
            const [dx, dy] = [Number(x[i]) - Number(x[pivot]), Number(y[i]) - Number(y[pivot])];
            asked += Number(own[i]);
            drawn += Math.sqrt(dx * dx + dy * dy);
        }
    }
    const scale = drawn > 0 ? asked / drawn : 0;
    let [across, down] = [apartAtFirst, 0];
    for (let i = 0; i < count; i++) {
        x[i] = Number(x[i]) * scale + across;
        y[i] = Number(y[i]) * scale + down;
        [across, down] = [across * turnAcross - down * turnDown, across * turnDown + down * turnAcross];
    }
    return { x, y };
}

// The Node with the most Edges, and then each time the one farthest from all those taken.
function pivotsOf(steps: readonly Int32Array[], beside: readonly (readonly number[])[]): readonly number[] {
    const pivots = [beside.reduce((best, own, i) => (own.length > elementAt(beside, best).length ? i : best), 0)];
    const near = Float64Array.from(elementAt(steps, elementAt(pivots, 0)));
    while (pivots.length < Math.min(mostPivots, steps.length)) {
        const next = near.reduce((best, far, i) => (far > Number(near[best]) ? i : best), 0);
        pivots.push(next);
        elementAt(steps, next).forEach((far, i) => { near[i] = Math.min(Number(near[i]), far); });
    }
    return pivots;
}

// The product of two rows of numbers.
const productOf = (a: Float64Array, b: Float64Array): number => a.reduce((sum, v, i) => sum + v * Number(b[i]), 0);

// The direction a table of products reaches farthest in, at right angles to those `before` it.
function strongest(products: readonly Float64Array[], before: readonly Float64Array[]): Float64Array {
    let [across, down] = [1, 0];
    let way = Float64Array.from(products, () => { const own = across; [across, down] = [across * turnAcross - down * turnDown, across * turnDown + down * turnAcross]; return own; });
    for (let round = 0; round < turnsToWay; round++) {
        const next = Float64Array.from(products, own => productOf(own, way));
        for (const other of before) {
            const share = productOf(next, other);
            next.forEach((v, i) => { next[i] = v - share * Number(other[i]); });
        }
        const long = Math.sqrt(productOf(next, next));
        if (long === 0) {
            return next;
        }
        way = next.map(v => v / long);
    }
    return way;
}

function stepsFrom(from: number, beside: readonly (readonly number[])[]): Int32Array {
    const steps = new Int32Array(beside.length).fill(-1);
    steps[from] = 0;
    const reached = [from];
    for (let i = 0; i < reached.length; i++) {
        const at = elementAt(reached, i);
        for (const to of elementAt(beside, at)) {
            if (Number(steps[to]) < 0) {
                steps[to] = Number(steps[at]) + 1;
                reached.push(to);
            }
        }
    }
    return steps;
}

// Each Node in turn goes to the mean of where every other one would have it, the nearer ones counting for more, until none moves.
function settle(x: Float64Array, y: Float64Array, steps: readonly Int32Array[]): void {
    const count = steps.length;
    const rounds = Math.min(mostRounds, Math.max(1, Math.floor(mostWork / (count * count))));
    for (let round = 0; round < rounds; round++) {
        let moved = 0;
        for (let i = 0; i < count; i++) {
            const own = elementAt(steps, i);
            const ownX = Number(x[i]);
            const ownY = Number(y[i]);
            let sumX = 0;
            let sumY = 0;
            let weights = 0;
            for (let j = 0; j < count; j++) {
                if (j === i) {
                    continue;
                }
                const far = Number(own[j]);
                const weight = 1 / (far * far);
                const otherX = Number(x[j]);
                const otherY = Number(y[j]);
                const dx = ownX - otherX;
                const dy = ownY - otherY;
                const long = Math.sqrt(dx * dx + dy * dy);
                const share = long === 0 ? 0 : far / long;
                sumX += weight * (otherX + dx * share);
                sumY += weight * (otherY + dy * share);
                weights += weight;
            }
            if (weights > 0) {
                const toX = sumX / weights;
                const toY = sumY / weights;
                moved = Math.max(moved, Math.abs(toX - ownX), Math.abs(toY - ownY));
                x[i] = toX;
                y[i] = toY;
            }
        }
        if (moved < atRest) {
            return;
        }
    }
}

// Turned about its middle so that the way it is longest lies across, the first Node of it on the left and at the top, and moved to begin at 0.
function turned(x: Float64Array, y: Float64Array): Places {
    const count = x.length;
    const mean = (list: Float64Array): number => list.reduce((sum, v) => sum + v, 0) / count;
    const [mx, my] = [mean(x), mean(y)];
    let [xx, xy, yy] = [0, 0, 0];
    x.forEach((v, i) => {
        const [dx, dy] = [v - mx, Number(y[i]) - my];
        xx += dx * dx;
        xy += dx * dy;
        yy += dy * dy;
    });
    // The longer axis of the spread, as a direction one long.
    const half = (xx - yy) / 2;
    const root = Math.sqrt(half * half + xy * xy);
    const [ax, ay] = half >= 0 ? [half + root, xy] : [xy, root - half];
    const long = Math.sqrt(ax * ax + ay * ay);
    const [c, s] = long === 0 ? [1, 0] : [ax / long, ay / long];
    const rotated = Array.from(x, (v, i): NodePlace => { const [dx, dy] = [v - mx, Number(y[i]) - my]; return { x: dx * c + dy * s, y: dy * c - dx * s }; });
    const first = elementAt(rotated, 0);
    const [flipX, flipY] = [first.x > 0 ? -1 : 1, first.y > 0 ? -1 : 1];
    const flipped = rotated.map(p => ({ x: p.x * flipX, y: p.y * flipY }));
    const [left, top] = [-greatest(flipped.map(p => -p.x)), -greatest(flipped.map(p => -p.y))];
    return flipped.map(p => ({ x: p.x - left, y: p.y - top }));
}

// ---- On the page ----

/** The longest an Edge is drawn, where there are few of them, in lines. */
const longestEdge = 9;

// The places scaled alike both ways to the room there is, `inset` from its sides and an Edge about `longest` at the most, and turned to stand where the room is higher than it is wide; and
// about how far it is there from one to the next, along an Edge or as they fill the room, whichever is nearer.
function inRoom(places: Places, box: Box, inset: number, longest: number): { readonly places: Places; readonly apart: number } {
    if (places.length === 0) {
        return { places, apart: longest };
    }
    const upright = box.height > box.width;
    const own = upright ? places.map(({ x, y }) => ({ x: y, y: x })) : places;
    const [wide, high] = [greatest(own.map(p => p.x)), greatest(own.map(p => p.y))];
    const [roomX, roomY] = [Math.max(1, box.width - 2 * inset), Math.max(1, box.height - 2 * inset)];
    const scale = Math.min(wide > 0 ? roomX / wide : Infinity, high > 0 ? roomY / high : Infinity, longest);
    const [left, top] = [box.x + (box.width - wide * scale) / 2, box.y + (box.height - high * scale) / 2];
    return { places: own.map(p => Object.freeze({ x: left + p.x * scale, y: top + p.y * scale })), apart: scale * Math.min(1, Math.sqrt((wide + 1) * (high + 1) / own.length)) };
}

// The line between two dots from the rim of the one to the rim of the other, and the arrow at its end.
function between(a: PlacedNode, b: PlacedNode, directed: boolean, lh: number): Pick<PlacedNodeEdge, 'line' | 'arrow'> {
    const [dx, dy] = [b.middle.x - a.middle.x, b.middle.y - a.middle.y];
    const long = Math.sqrt(dx * dx + dy * dy);
    const [ra, rb] = [Number(a.radius), Number(b.radius)];
    // Dots that touch have no line between them.
    if (long <= ra + rb) {
        const at = Object.freeze({ x: a.middle.x + dx / 2, y: a.middle.y + dy / 2 });
        return { line: Object.freeze([at, at]), arrow: Object.freeze([]) };
    }
    const [ux, uy] = [dx / long, dy / long];
    const point = (far: number, aside: number): NodePlace => Object.freeze({ x: a.middle.x + ux * far - uy * aside, y: a.middle.y + uy * far + ux * aside });
    const tip = long - rb;
    const head = Math.min(arrowLong * lh, (tip - ra) / 2);
    const half = head * arrowHalf / arrowLong;
    return directed ? { line: Object.freeze([point(ra, 0), point(tip - head, 0)]), arrow: Object.freeze([point(tip, 0), point(tip - head, half), point(tip - head, -half)]) }
        : { line: Object.freeze([point(ra, 0), point(tip, 0)]), arrow: Object.freeze([]) };
}

// The names beside their dots, those with the most Edges first, each on the side the fewest Edges come into; and then what the Edges say, in the middle of each.
// Neither is written where it would touch a dot or another text. A name stands where it does among `all` the Nodes, so that hiding a series moves none; one that has no
// room there is written where what is hidden leaves it some.
function written({ graph, box, metrics: { lineHeight: lh, textWidth } }: NodeRoom, all: readonly PlacedNode[], nodes: readonly PlacedNode[], edges: readonly PlacedNodeEdge[]): {
    readonly named: readonly PlacedNode[]; readonly said: readonly NodeText[]; readonly unwritten: number;
} {
    const takenBy = (dots: readonly PlacedNode[]): Taken => {
        const own = new Taken(lh);
        for (const { middle: { x, y }, radius } of dots) {
            const r = Number(radius);
            own.add({ x: x - r, y: y - r, width: 2 * r, height: 2 * r });
        }
        return own;
    };
    const lines = graph.edges.map(({ from, to }) => [elementAt(all, from).middle, elementAt(all, to).middle] as const);
    const joins = joinedTo(graph).map(own => own.length);
    const write = (dots: readonly PlacedNode[], among: Taken, into: Map<number, NodeText>): void => {
        for (const { middle: { x, y }, radius, node } of dots.toSorted((a, b) => elementAt(joins, b.node) - elementAt(joins, a.node))) {
            const text = elementAt(graph.nodes, node).node.name;
            const [r, width] = [Number(radius), textWidth(text)];
            const ways: readonly NodeText[] = [
                { text, x: x + r + besideDot * lh, y, anchor: 'start', says: 'name' }, { text, x: x - r - besideDot * lh, y, anchor: 'end', says: 'name' },
                { text, x, y: y + r + 0.6 * lh, anchor: 'middle', says: 'name' }, { text, x, y: y - r - 0.6 * lh, anchor: 'middle', says: 'name' },
            ];
            const free = ways.map(way => ({ way, room: roomOf(way, width, lh) })).filter(({ room }) => isWithin(room, box) && among.isFree(room));
            const crossed = free.map(({ room }) => lines.filter(([a, b]) => crosses(a, b, room)).length);
            const chosen = free[crossed.reduce((at, n, k) => (n < elementAt(crossed, at) ? k : at), 0)];
            if (chosen !== undefined) {
                among.add(chosen.room);
                into.set(node, Object.freeze(chosen.way));
            }
        }
    };
    let [taken, names] = [takenBy(all), new Map<number, NodeText>()];
    write(all, taken, names);
    if (nodes.length < all.length) {
        const ofAll = names;
        [taken, names] = [takenBy(nodes), new Map<number, NodeText>()];
        for (const { node } of nodes) {
            const text = ofAll.get(node);
            if (text !== undefined) {
                taken.add(roomOf(text, textWidth(text.text), lh));
                names.set(node, text);
            }
        }
        write(nodes.filter(({ node }) => !ofAll.has(node)), taken, names);
    }
    const said = edges.flatMap(({ text, line }): readonly NodeText[] => {
        if (text === null) {
            return [];
        }
        const [a, b] = [elementAt(line, 0), elementAt(line, 1)];
        const at: NodeText = { text, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, anchor: 'middle', says: 'edge' };
        const room = roomOf(at, textWidth(text), lh);
        if (!isWithin(room, box) || !taken.isFree(room)) {
            return [];
        }
        taken.add(room);
        return [Object.freeze(at)];
    });
    return {
        named: Object.freeze(nodes.map(n => { const text = names.get(n.node); return Object.freeze({ ...n, texts: Object.freeze(text === undefined ? [] : [text]) }); })),
        said: Object.freeze(said), unwritten: nodes.length - names.size,
    };
}

// Whether a stretch of a line comes into a box.
function crosses(a: NodePlace, b: NodePlace, { x, y, width, height }: Box): boolean {
    // Nearly every line is wholly to one side.
    if ((a.x <= x && b.x <= x) || (a.x >= x + width && b.x >= x + width) || (a.y <= y && b.y <= y) || (a.y >= y + height && b.y >= y + height)) {
        return false;
    }
    let [from, to] = [0, 1];
    for (const [start, way, low, high] of [[a.x, b.x - a.x, x, x + width], [a.y, b.y - a.y, y, y + height]] as const) {
        if (way === 0) {
            if (start <= low || start >= high) {
                return false;
            }
        } else {
            const [one, other] = [(low - start) / way, (high - start) / way];
            [from, to] = [Math.max(from, Math.min(one, other)), Math.min(to, Math.max(one, other))];
        }
    }
    return from < to;
}
