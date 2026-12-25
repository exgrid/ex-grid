// Where a map stands on the chart (ADR-0961): what it shows and on which projection, the regions and the ground around them, a disc or a dot at each name, and the names that have
// room. The port of the C# engine's `MapLayout`, held to it by the shared cases under tests/cases/chart/.
import { turnOf } from './map-outlines';
import { mapColour, mapNames, mapNotes, mapReadings, missingNotes, type HeldMap, type MapName, type MapReading } from './maps';
import type { Box, ChartMetricsResolved } from './metrics';
import type { ChartAxis, ChartSeries, MapExtent, MapOutline, MapPlace, PointColour } from './model';
import { elementAt } from './must';
import { crosses, isWithin, roomOf, Taken, type NodePlace, type NodeText } from './node-layout';
import { firstBy, greatest } from './numbers';
import { colourBand, colourRun, maxRadius, sizeShare } from './point-scales';
import { azimuthal, equalEarth, nearness, type Projection } from './projection';
import { labelName, toNumber } from './values';

/** A line on a map: the x and the y of a corner, then of the next, in CSS pixels. */
export type MapLine = readonly number[];

/** What an outline covers of a map. */
export interface MapShape {
    /** Its rings, each closed; a place is in it where it is in an odd number of them. */
    readonly rings: readonly MapLine[];
    /** Its borders, where they are not its rings: a region cut at the 180th meridian has none there. `null` where every ring is one. */
    readonly borders: readonly MapLine[] | null;
}

/** A disc whose area is a value, or a dot of a colour (ADR-0961). */
export interface PlacedMapDisc {
    /** Whose value it is. */
    readonly seriesId: string;
    /** Its middle across, in CSS pixels. */
    readonly x: number;
    /** Its middle down. */
    readonly y: number;
    /** Its radius. */
    readonly radius: number;
    /** The band of the Level's scale it is filled with, or `null` where it has its series' colour or is hollow. */
    readonly band: number | null;
    /** Whether it is hollow: the Level, which would be its colour, has no value there. */
    readonly hollow: boolean;
}

/** A name of the axis that stands on the map. */
export interface PlacedMapName {
    /** Its place on the axis. */
    readonly position: number;
    /** The points of the series shown that are there, the Level's first: it is what a click names. */
    readonly points: readonly { readonly seriesId: string; readonly point: number }[];
    /** Its region, or `null` where it is a place alone or its region is less than a pixel. */
    readonly shape: MapShape | null;
    /** How large the region is, in square pixels: the smaller of two that lie over one another is drawn over the other. */
    readonly area: number;
    /** The band of the scale its region is filled with, or `null`. */
    readonly band: number | null;
    /** Whether its region is hatched: the Level is shown and has no value there. */
    readonly missing: boolean;
    /** Its disc or its dot, or `null`. */
    readonly disc: PlacedMapDisc | null;
    /** Where its reading stands. */
    readonly middle: NodePlace;
    /** Its name as written, or `null` where it has no room. */
    readonly text: NodeText | null;
}

/** A chart whose names stand on a map, laid out (ADR-0961). */
export interface PlacedMap {
    /** What the map is drawn within, and cut at. */
    readonly box: Box;
    /** The outlines no name of the axis is, or every one where no series is shown. */
    readonly ground: readonly MapShape[];
    /** The names that stand on it, in the axis' order. */
    readonly names: readonly PlacedMapName[];
    /** Whether the colours diverge from a centre. */
    readonly diverging: boolean;
}

interface MapRoom {
    readonly axis: ChartAxis;
    readonly drawing: HeldMap;
    /** Every series; whether one is hidden moves nothing. */
    readonly all: readonly ChartSeries[];
    /** The series shown. */
    readonly visible: readonly ChartSeries[];
    readonly box: Box;
    readonly metrics: ChartMetricsResolved;
}

/** How long a stretch of an edge is drawn straight, in degrees. */
const straight = 2;

/** How far a corner lies from the last one drawn, in pixels, to be drawn itself. */
const leastStep = 0.5;

/** A region of fewer square pixels than this has a dot. */
const leastSeen = 16;

/** How far a dot is from its middle to its rim, in lines of text. */
const dotRadius = 0.2;

/** How far from a disc the pointer still takes it, in lines of text. */
const discReach = 0.3;

/** Places the map, and says what it leaves out. */
export function layMap({ axis, drawing, all, visible, box, metrics }: MapRoom): { readonly map: PlacedMap; readonly notes: readonly string[] } {
    const { lineHeight: lh, textWidth } = metrics;
    const names = mapNames(axis, drawing);
    const amounts = all.filter(s => s.kind === 'amount');
    const regions = names.some(n => n.outline !== null);
    const inset = Math.min(box.width / 4, box.height / 4, amounts.length > 0 ? maxRadius(lh) + 1 : regions || names.every(n => n.place === null) ? 2 : 2 * lh);
    const onMap = fitted(drawing, names, box, inset);
    const [level, amount] = [visible.find(s => s.kind === 'level'), visible.find(s => s.kind === 'amount')];
    const bandOf = level === undefined ? undefined : bandsOf(mapColour(drawing, level));
    const [levels, sizes] = [level, amount].map(s => (s === undefined ? undefined : mapReadings(axis, s)));
    const largest = greatest([0, ...amounts.flatMap(s => s.points.flatMap(p => (p.y === null ? [] : [toNumber(p.y)])))]);

    const shown = visible.length === 0 ? [] : names;
    const named = new Set(shown.flatMap(n => (n.outline === null ? [] : [n.outline])));
    const ground = drawing.outlines.flatMap(o => { const drawn = named.has(o) ? null : drawnOf(o, onMap, box).shape; return drawn === null ? [] : [drawn.shape]; });
    const outside: number[] = [];
    const placed = shown.flatMap((name): readonly Unnamed[] => {
        const { position, outline, place } = name;
        if (outline === null && place === null) {
            return [];
        }
        const own = outline === null ? null : drawnOf(outline, onMap, box);
        const region = own === null ? null : own.shape;
        const inside = own === null ? null : own.middle();
        const spot = place === null ? inside : onChart(place, onMap, box);
        const middle = spot ?? inside;
        if (spot === null) {
            outside.push(position);
        }
        if (middle === null) {
            return [];
        }
        const value = levels === undefined ? null : elementAt(levels, position).value;
        const band = bandOf === undefined || value === null ? null : bandOf(toNumber(value));
        const seen = region !== null && region.area >= leastSeen;
        const size = sizes === undefined ? null : elementAt(sizes, position).value;
        const disc = spot === null ? null : discAt(spot, { level, amount, band, seen, size: size === null ? null : toNumber(size), largest, lh });
        return [Object.freeze({
            position, points: pointsAt(position, [[level, levels], [amount, sizes]]), shape: region === null ? null : region.shape, area: region === null ? 0 : region.area,
            band, missing: level !== undefined && value === null, disc, middle,
        })];
    });
    const texts = written(axis, placed, box, lh, textWidth);
    return {
        map: Object.freeze({
            box, ground: Object.freeze(ground), diverging: drawing.centre !== undefined, names: Object.freeze(placed.map((n, i) => Object.freeze({ ...n, text: elementAt(texts, i) }))),
        }),
        notes: [...mapNotes(axis, names, outside), ...missingNotes(axis, visible, new Set(placed.map(n => n.position))), ...unwritten(placed.filter((n, i) => elementAt(texts, i) === null && (n.disc !== null || n.shape !== null)).length)],
    };
}

function bandsOf(colour: PointColour): (value: number) => number {
    const run = colourRun(colour);
    return value => colourBand(colour, run, value);
}

type Unnamed = Omit<PlacedMapName, 'text'>;

const unwritten = (count: number): readonly string[] =>
    (count === 0 ? [] : [`${count === 1 ? '1 name has' : `${String(count)} names have`} no room on the map: point at ${count === 1 ? 'it' : 'one'} to read it.`]);

const isIn = ({ x, y, width, height }: Box, at: NodePlace): boolean => at.x >= x && at.x <= x + width && at.y >= y && at.y <= y + height;

function pointsAt(position: number, series: readonly (readonly [s: ChartSeries | undefined, readings: readonly MapReading[] | undefined])[]): PlacedMapName['points'] {
    return Object.freeze(series.flatMap(([s, readings]) => {
        const point = readings === undefined ? null : elementAt(readings, position).point;
        return s === undefined || point === null ? [] : [Object.freeze({ seriesId: s.id, point })];
    }));
}

interface DiscAsked {
    readonly level: ChartSeries | undefined;
    readonly amount: ChartSeries | undefined;
    readonly band: number | null;
    /** Whether the name has a region large enough to be read by its colour. */
    readonly seen: boolean;
    readonly size: number | null;
    readonly largest: number;
    readonly lh: number;
}

// The disc of an Amount, in the Level's colour where no region shows it; or where there is none a dot of that colour.
function discAt(spot: NodePlace, { level, amount, band, seen, size, largest, lh }: DiscAsked): PlacedMapDisc | null {
    const coloured = level !== undefined && !seen;
    const disc = (s: ChartSeries, radius: number): PlacedMapDisc => Object.freeze({ seriesId: s.id, x: spot.x, y: spot.y, radius, band: coloured ? band : null, hollow: coloured && band === null });
    return amount !== undefined && size !== null ? disc(amount, Math.max(0.75, maxRadius(lh) * sizeShare(largest, size))) : coloured ? disc(level, dotRadius * lh) : null;
}

// ---- What it shows ----

/** A map on the chart: its projection, moved and scaled to its place. */
interface OnMap {
    readonly projection: Projection;
    /** Where a position stands, in CSS pixels. */
    readonly at: (longitude: number, latitude: number) => NodePlace;
    /** What the drawing of an outline depends on, in words: where the same are said it is the same. */
    readonly said: string;
}

// The projection that shows what is asked for, scaled alike both ways into the box. The globe is shown with every outline there is.
function fitted({ outlines, extent }: HeldMap, names: readonly MapName[], box: Box, inset: number): OnMap {
    const named = names.flatMap(n => (n.outline === null ? [] : mainRings(n.outline.rings)));
    const places = names.flatMap(n => (n.place === null ? [] : [[n.place.longitude, n.place.latitude] as const]));
    const asked = extent !== undefined ? [rim(extent)] : named.length + places.length > 0 ? [...named, ...places] : outlines.flatMap(o => mainRings(o.rings));
    const projection = projectionOf(asked, extent);
    const rings = extent === undefined && projection.middle === null ? [...outlines.flatMap(o => o.rings), ...places] : asked;
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const ring of rings) {
        eachStep(ring, (longitude, latitude) => {
            const [x, y] = projection.at(longitude, latitude);
            [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)];
        });
    }
    const [wide, high] = [right - left, bottom - top];
    // One place alone has a tenth of the globe's radius around it.
    const scale = wide > 0 || high > 0 ? Math.min(wide > 0 ? (box.width - 2 * inset) / wide : Infinity, high > 0 ? (box.height - 2 * inset) / high : Infinity) : Math.min(box.width, box.height) / 0.1;
    const [originX, originY] = rings.length === 0 ? [0, 0] : [box.x + box.width / 2 - scale * (left + right) / 2, box.y + box.height / 2 - scale * (top + bottom) / 2];
    return {
        projection,
        at: (longitude, latitude) => {
            const [x, y] = projection.at(longitude, latitude);
            return Object.freeze({ x: originX + scale * x, y: originY + scale * y });
        },
        said: [projection.middle === null ? 'globe' : projection.middle.join(), scale, originX, originY, box.x, box.y, box.width, box.height].join(' '),
    };
}

const rim = ({ west, south, east, north }: MapExtent): readonly number[] => {
    const end = west > east ? east + 360 : east;
    return [west, south, end, south, end, north, west, north];
};

// About the middle of what is shown where all of it is within sixty degrees of there, and the whole globe otherwise.
function projectionOf(rings: readonly (readonly number[])[], extent: MapExtent | undefined): Projection {
    if (rings.length === 0) {
        return equalEarth;
    }
    const boxes = rings.map(boxOf);
    const [west, east] = extent === undefined ? spanOf(boxes) : [extent.west, extent.west > extent.east ? extent.east + 360 : extent.east];
    const middle = [(west + east) / 2, (Math.min(...boxes.map(b => b.south)) + greatest(boxes.map(b => b.north))) / 2] as const;
    // Over the 180th meridian the globe, which is cut there, is not drawn whole.
    if (extent !== undefined && extent.west > extent.east) {
        return azimuthal(middle);
    }
    let isNear = true;
    for (const ring of rings) {
        for (let i = 0; isNear && i < ring.length; i += 2) {
            isNear = nearness(middle, elementAt(ring, i), elementAt(ring, i + 1)) >= 0.5;
        }
    }
    return isNear ? azimuthal(middle) : equalEarth;
}

function boxOf(ring: readonly number[]): MapExtent {
    let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < ring.length; i += 2) {
        const [x, y] = [elementAt(ring, i), elementAt(ring, i + 1)];
        [west, south, east, north] = [Math.min(west, x), Math.min(south, y), Math.max(east, x), Math.max(north, y)];
    }
    return { west, south, east, north };
}

// The shortest way around the globe that holds them all: all but the widest gap between them.
function spanOf(boxes: readonly MapExtent[]): readonly [west: number, east: number] {
    const own = boxes.toSorted((a, b) => a.west - b.west);
    let reach = elementAt(own, 0).east;
    let [gap, from] = [0, elementAt(own, 0).west];
    for (const { west, east } of own) {
        if (west - reach > gap) {
            [gap, from] = [west - reach, west];
        }
        reach = Math.max(reach, east);
    }
    const around = elementAt(own, 0).west + 360 - reach;
    return around >= gap ? [elementAt(own, 0).west, reach] : [from, from + 360 - gap];
}

// The rings of a region that a map of it shows: the largest, and those a quarter as large or a quarter of its width away.
function mainRings(rings: readonly (readonly number[])[]): readonly (readonly number[])[] {
    const all = rings.map(ring => ({ ring, share: Math.abs(turnOf(ring)), box: boxOf(ring) }));
    const largest = firstBy(all, r => r.share, (a, b) => a > b);
    const { west, south, east, north } = largest.box;
    const narrow = Math.cos((south + north) / 2 * Math.PI / 180);
    const [wide, high] = [(east - west) * narrow, north - south];
    const reach = Math.sqrt(wide * wide + high * high) / 4;
    return all.filter(({ share, box }) => {
        const across = Math.min(...[-360, 0, 360].map(turn => Math.max(0, box.west + turn - east, west - box.east - turn))) * narrow;
        const down = Math.max(0, box.south - north, south - box.north);
        return share >= largest.share / 4 || Math.sqrt(across * across + down * down) <= reach;
    }).map(r => r.ring);
}

// ---- Outlines on the chart ----

// The positions along a ring, those of its long edges among them: an edge is straight in degrees, and a curve on the map. `cut` says whether what follows a position runs along the end of the globe.
function eachStep(ring: readonly number[], visit: (longitude: number, latitude: number, cut: boolean) => void): void {
    for (let i = 0; i < ring.length; i += 2) {
        const next = i + 2 < ring.length ? i + 2 : 0;
        const [fromX, fromY, toX, toY] = [elementAt(ring, i), elementAt(ring, i + 1), elementAt(ring, next), elementAt(ring, next + 1)];
        const cut = (Math.abs(fromX) >= 180 && fromX === toX) || (Math.abs(fromY) >= 90 && fromY === toY);
        const steps = Math.max(1, Math.ceil(Math.max(Math.abs(toX - fromX), Math.abs(toY - fromY)) / straight));
        for (let step = 0; step < steps; step++) {
            visit(fromX + (toX - fromX) * step / steps, fromY + (toY - fromY) * step / steps, cut);
        }
    }
}

/** An outline on a map: what it covers, or `null` for less than a pixel, and where its middle is, or `null` where the map does not show it. */
interface DrawnOutline {
    readonly said: string;
    readonly shape: DrawnShape | null;
    readonly middle: () => NodePlace | null;
}

// Each outline as it was drawn last: a value that changes moves none of them, and there may be a hundred thousand corners.
const drawnLast = new WeakMap<MapOutline, DrawnOutline>();

function drawnOf(outline: MapOutline, onMap: OnMap, box: Box): DrawnOutline {
    const { said } = onMap;
    const last = drawnLast.get(outline);
    if (last !== undefined && last.said === said) {
        return last;
    }
    const shape = shapeOf(outline.rings, onMap, box);
    let middle: NodePlace | null | undefined;
    const drawn: DrawnOutline = Object.freeze({
        said, shape,
        middle: () => {
            if (middle === undefined) {
                middle = shape === null ? lostIn(outline.rings, onMap, box) : middleOf(shape, box);
            }
            return middle;
        },
    });
    drawnLast.set(outline, drawn);
    return drawn;
}

interface DrawnShape {
    readonly shape: MapShape;
    /** The square pixels in the largest of its rings. */
    readonly area: number;
}

// An outline as it lies on the map, or `null` where none of it does.
function shapeOf(rings: readonly (readonly number[])[], { projection: { middle }, at }: OnMap, box: Box): DrawnShape | null {
    const drawn: { readonly ring: MapLine; readonly area: number }[] = [];
    const borders: MapLine[] = [];
    let isCut = false;
    for (const ring of rings) {
        const far = middle === null ? 0 : behind(middle, ring);
        if (far === 1) {
            continue;
        }
        const { line, parts, cut } = lineOf(ring, at);
        if (line.length < 6) {
            continue;
        }
        const area = areaOf(line);
        // A ring around the point opposite the middle has the rest of the globe within it, as the plane shows it.
        const turned = far > 0 && Math.sign(area) === Math.sign(turnOf(ring));
        if (!turned && !meets(line, box)) {
            continue;
        }
        drawn.push({ ring: line, area: Math.abs(area) });
        if (turned) {
            const { x, y, width, height } = box;
            drawn.push({ ring: Object.freeze([x, y, x + width, y, x + width, y + height, x, y + height]), area: width * height });
        }
        isCut ||= cut || turned;
        borders.push(...(cut ? parts : [Object.freeze([...line, elementAt(line, 0), elementAt(line, 1)])]));
    }
    if (drawn.length === 0) {
        return null;
    }
    // The largest first, where a region's middle is.
    const inOrder = drawn.toSorted((a, b) => b.area - a.area);
    return { shape: Object.freeze({ rings: Object.freeze(inOrder.map(d => d.ring)), borders: isCut ? Object.freeze(borders) : null }), area: elementAt(inOrder, 0).area };
}

// The share of a ring's positions on the far half of the globe.
function behind(middle: readonly [longitude: number, latitude: number], ring: readonly number[]): number {
    let count = 0;
    for (let i = 0; i < ring.length; i += 2) {
        count += nearness(middle, elementAt(ring, i), elementAt(ring, i + 1)) < 0 ? 1 : 0;
    }
    return 2 * count / ring.length;
}

// A ring in pixels without the corners that lie on the one before, and what of it is a border.
function lineOf(ring: readonly number[], at: OnMap['at']): { readonly line: MapLine; readonly parts: readonly MapLine[]; readonly cut: boolean } {
    const line: number[] = [];
    const parts: number[][] = [[]];
    let [isCut, endsCut, lastX, lastY] = [false, false, Infinity, Infinity];
    eachStep(ring, (longitude, latitude, cut) => {
        const { x, y } = at(longitude, latitude);
        const part = elementAt(parts, parts.length - 1);
        if (Math.abs(x - lastX) >= leastStep || Math.abs(y - lastY) >= leastStep) {
            line.push(x, y);
            part.push(x, y);
            [lastX, lastY] = [x, y];
        }
        endsCut = cut;
        if (cut) {
            isCut = true;
            if (part.length > 0) {
                parts.push([]);
            }
        }
    });
    if (!endsCut && line.length > 0) {
        elementAt(parts, parts.length - 1).push(elementAt(line, 0), elementAt(line, 1));
    }
    return { line: Object.freeze(line), parts: Object.freeze(parts.filter(p => p.length > 2).map(p => Object.freeze(p))), cut: isCut };
}

// The square pixels in a ring, below zero where it runs the other way.
function areaOf(line: MapLine): number {
    let twice = 0;
    let [x, y] = [elementAt(line, line.length - 2), elementAt(line, line.length - 1)];
    for (let i = 0; i < line.length; i += 2) {
        const [nextX, nextY] = [elementAt(line, i), elementAt(line, i + 1)];
        twice += x * nextY - nextX * y;
        [x, y] = [nextX, nextY];
    }
    return twice / 2;
}

const boundsOf = (line: MapLine): Box => {
    const { west, south, east, north } = boxOf(line);
    return { x: west, y: south, width: east - west, height: north - south };
};

function meets(line: MapLine, { x, y, width, height }: Box): boolean {
    const own = boundsOf(line);
    return own.x < x + width && own.x + own.width > x && own.y < y + height && own.y + own.height > y;
}

/** Whether a place is in a shape's rings. */
export function isInShape(rings: readonly MapLine[], x: number, y: number): boolean {
    let isInside = false;
    for (const ring of rings) {
        let [ax, ay] = [elementAt(ring, ring.length - 2), elementAt(ring, ring.length - 1)];
        for (let i = 0; i < ring.length; i += 2) {
            const bx = Number(ring[i]);
            const by = Number(ring[i + 1]);
            if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) {
                isInside = !isInside;
            }
            ax = bx;
            ay = by;
        }
    }
    return isInside;
}

// ---- The middle of a region ----

// How far a place in the region is from its borders and from the edges of the map, below zero outside.
function depthAt(rings: readonly MapLine[], box: Box, x: number, y: number): number {
    let nearest = Infinity;
    let isInside = false;
    for (const ring of rings) {
        const count = ring.length;
        let [ax, ay] = [Number(ring[count - 2]), Number(ring[count - 1])];
        for (let i = 0; i < count; i += 2) {
            const bx = Number(ring[i]);
            const by = Number(ring[i + 1]);
            const dx = bx - ax;
            const dy = by - ay;
            const long = dx * dx + dy * dy;
            const t = long === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / long));
            const ox = x - ax - t * dx;
            const oy = y - ay - t * dy;
            nearest = Math.min(nearest, ox * ox + oy * oy);
            if (ay > y !== by > y && x < dx * (y - ay) / dy + ax) {
                isInside = !isInside;
            }
            ax = bx;
            ay = by;
        }
    }
    const away = Math.sqrt(nearest);
    return Math.min(isInside ? away : -away, x - box.x, box.x + box.width - x, y - box.y, box.y + box.height - y);
}

// The middle of the largest of a region's rings that the map shows some of.
function middleOf({ shape: { rings } }: DrawnShape, box: Box): NodePlace | null {
    for (const ring of rings) {
        // What lies in it is a hole, and an island beside it is no part of its middle.
        const bounds = boundsOf(ring);
        const own = deepestIn(rings.filter(r => r === ring || meets(r, bounds)), bounds, box);
        if (own !== null) {
            return own;
        }
    }
    return null;
}

// The place about farthest from every border, within the `bounds` of one of a region's rings and as far as the map shows it; `null` where it shows none of it. Squares that may hold a
// better one are quartered until none can hold one better by a tenth of how wide it is.
function deepestIn(rings: readonly MapLine[], bounds: Box, box: Box): NodePlace | null {
    const [left, top] = [Math.max(bounds.x, box.x), Math.max(bounds.y, box.y)];
    const [width, height] = [Math.min(bounds.x + bounds.width, box.x + box.width) - left, Math.min(bounds.y + bounds.height, box.y + box.height) - top];
    if (width <= 0 || height <= 0) {
        return null;
    }
    const size = Math.max(Math.min(width, height), Math.max(width, height) / 16);
    const [across, down] = [Math.ceil(width / size - 1e-9), Math.ceil(height / size - 1e-9)];
    let half = size / 2;
    let squares: readonly NodePlace[] = Array.from({ length: across * down }, (_, i) => ({ x: left + (i % across) * size + half, y: top + Math.floor(i / across) * size + half }));
    let [best, depth] = [{ x: left + width / 2, y: top + height / 2 }, depthAt(rings, box, left + width / 2, top + height / 2)];
    const enough = Math.max(0.5, Math.min(width, height) / 20);
    while (squares.length > 0) {
        const depths = squares.map(({ x, y }) => depthAt(rings, box, x, y));
        squares.forEach((square, i) => {
            const own = elementAt(depths, i);
            // By more than the last digits, which two engines need not have alike.
            if (own > depth + 1e-6) {
                [best, depth] = [square, own];
            }
        });
        const quarter = half / 2;
        const reach = half * Math.SQRT2;
        const deepest = depth;
        squares = squares.flatMap(({ x, y }, i) => (elementAt(depths, i) + reach <= deepest + enough ? []
            : [{ x: x - quarter, y: y - quarter }, { x: x + quarter, y: y - quarter }, { x: x - quarter, y: y + quarter }, { x: x + quarter, y: y + quarter }]));
        half = quarter;
    }
    return depth > 0 ? Object.freeze(best) : null;
}

// Where a region stands that is less than a pixel.
function lostIn(rings: readonly (readonly number[])[], onMap: OnMap, box: Box): NodePlace | null {
    const { west, south, east, north } = boxOf(firstBy(rings, ring => Math.abs(turnOf(ring)), (a, b) => a > b));
    return onChart({ longitude: (west + east) / 2, latitude: (south + north) / 2 }, onMap, box);
}

// Where a position stands on the chart, or `null` where the map does not show it.
function onChart({ longitude, latitude }: Pick<MapPlace, 'longitude' | 'latitude'>, { projection: { middle }, at }: OnMap, box: Box): NodePlace | null {
    const own = middle !== null && nearness(middle, longitude, latitude) < 0 ? null : at(longitude, latitude);
    return own !== null && isIn(box, own) ? own : null;
}

// ---- Names ----

/** How far a name begins from the rim of its disc, in lines of text; it is no nearer to any other, whose it could be then. */
const beside = 0.25;

/** Where a region's name is tried from its middle, in widths of it and in lines of text. */
const nudges = [0, -0.5, 0.5, -1, 1].flatMap(down => [0, -0.2, 0.2].map(across => [across, down] as const));

// The names that have room: a region's in its middle where it fits there whole, the largest first; then beside its disc, the largest first. A region's name is not written in another
// region of the chart, which would be read by it; one too small to be seen has its dot, and its name beside it, as a place has.
function written(axis: ChartAxis, names: readonly Unnamed[], box: Box, lh: number, textWidth: (text: string) => number): readonly (NodeText | null)[] {
    const taken = new Taken(lh);
    const texts = names.map((): NodeText | null => null);
    for (const { disc } of names) {
        if (disc !== null) {
            taken.add({ x: disc.x - disc.radius, y: disc.y - disc.radius, width: 2 * disc.radius, height: 2 * disc.radius });
        }
    }
    const order = names.map((name, i) => ({ name, i }));
    const write = (i: number, ways: readonly NodeText[], fits: (room: Box) => boolean): void => {
        const own = ways.map(way => ({ way, room: roomOf(way, textWidth(way.text), lh) })).find(({ room }) => isWithin(room, box) && taken.isFree(room) && fits(room));
        if (own !== undefined) {
            taken.add(own.room);
            texts[i] = Object.freeze(own.way);
        }
    };
    for (const { name: { position, shape, middle: { x, y } }, i } of order.filter(o => o.name.disc === null).toSorted((a, b) => b.name.area - a.name.area)) {
        const text = labelName(axis, position);
        const width = textWidth(text);
        // A little to a side where its middle, which is where a circle has the most room, has too little for a line of text.
        const ways = nudges.map(([across, down]): NodeText => ({ text, x: x + across * width, y: y + down * lh, anchor: 'middle', says: 'name' }));
        write(i, ways, room => shape !== null && isInShape(shape.rings, room.x + room.width / 2, room.y + room.height / 2) && !shape.rings.some(ring => entersRoom(ring, room)));
    }
    const seen = order.filter(o => o.name.area >= leastSeen);
    for (const { name: { position, disc, area }, i } of order.toSorted((a, b) => radiusOf(b.name) - radiusOf(a.name))) {
        if (disc !== null) {
            const isInAnother = (x: number, y: number): boolean => seen.some(({ name: { shape }, i: other }) => other !== i && shape !== null && isInShape(shape.rings, x, y));
            const { x, y, radius } = disc;
            const [text, off] = [labelName(axis, position), radius + beside * lh];
            write(i, [
                { text, x: x + off, y, anchor: 'start', says: 'name' }, { text, x: x - off, y, anchor: 'end', says: 'name' },
                { text, x, y: y + radius + 0.6 * lh, anchor: 'middle', says: 'name' }, { text, x, y: y - radius - 0.6 * lh, anchor: 'middle', says: 'name' },
            ], room => names.every((other, j) => j === i || other.disc === null || gapTo(other.disc, room) >= beside * lh)
                && (area < leastSeen || !isInAnother(room.x + room.width / 2, room.y + room.height / 2)));
        }
    }
    return texts;
}

// How far the rim of a disc is from a name.
function gapTo({ x, y, radius }: PlacedMapDisc, room: Box): number {
    const [dx, dy] = [Math.max(room.x - x, 0, x - room.x - room.width), Math.max(room.y - y, 0, y - room.y - room.height)];
    return Math.sqrt(dx * dx + dy * dy) - radius;
}

const radiusOf = ({ disc }: Unnamed): number => (disc === null ? 0 : disc.radius);

function entersRoom(ring: MapLine, room: Box): boolean {
    let from: NodePlace = { x: elementAt(ring, ring.length - 2), y: elementAt(ring, ring.length - 1) };
    for (let i = 0; i < ring.length; i += 2) {
        const to = { x: elementAt(ring, i), y: elementAt(ring, i + 1) };
        if (crosses(from, to, room)) {
            return true;
        }
        from = to;
    }
    return false;
}

// ---- What is where ----

/** The name whose disc a place of the chart is on or nearly on, or whose region it is in, by its place among those drawn, or −1. */
export function nameAt({ box, names }: PlacedMap, x: number, y: number, lineHeight: number): number {
    if (!isIn(box, { x, y })) {
        return -1;
    }
    let [at, away] = [-1, discReach * lineHeight];
    names.forEach(({ disc }, i) => {
        if (disc !== null) {
            const [dx, dy] = [x - disc.x, y - disc.y];
            // From the rim; within two discs, the one whose middle is nearer for its size.
            const own = Math.sqrt(dx * dx + dy * dy) - disc.radius;
            if (own <= away) {
                [at, away] = [i, own];
            }
        }
    });
    if (at >= 0) {
        return at;
    }
    names.forEach(({ shape, area }, i) => {
        if (shape !== null && (at < 0 || area <= elementAt(names, at).area) && isInShape(shape.rings, x, y)) {
            at = i;
        }
    });
    return at;
}
