// The outlines and the places of a map (ADR-0961): read from GeoJSON (RFC 7946), checked once, and held so that a chart drawn anew from the same ones checks them no more.
// The port of the C# engine's `MapOutlines`, held to it by the shared cases under tests/cases/chart/.
import type { MapOutline, MapPlace } from './model';
import { elementAt } from './must';
import { ChartRefusedError } from './values';

/** How far past the end of the globe a latitude may lie, in degrees: files write 90.00000000000001. */
const slack = 1e-6;

const checked = new WeakSet<readonly MapOutline[]>();

/** The outlines, checked and frozen; the same list where they were before. */
export function heldOutlines(outlines: readonly MapOutline[]): readonly MapOutline[] {
    if (checked.has(outlines)) {
        return outlines;
    }
    const names = new Set<string>();
    const held = Object.freeze(outlines.map(({ name, rings }) => {
        if (name !== '' && names.has(name)) {
            throw new ChartRefusedError(`Two outlines of the map are named '${name}', and a value stands on one. Leave the name out where a region has none of its own.`);
        }
        names.add(name);
        const called = name === '' ? 'An outline without a name' : `The outline of '${name}'`;
        if (rings.length === 0) {
            throw new ChartRefusedError(`${called} has no ring.`);
        }
        const own = Object.freeze(rings.flatMap(ring => cutAtTheEnd(ringOf(ring, called))));
        if (own.length === 0) {
            throw new ChartRefusedError(`${called} has no area.`);
        }
        if (shareOf(own) > 0.5) {
            throw new ChartRefusedError(`${called} takes up more than half the globe: an outline is a region's, and the sea is what lies between them.`);
        }
        return Object.freeze({ name, rings: own });
    }));
    checked.add(held);
    return held;
}

// A ring without the position that closes it, which is the first again.
function ringOf(ring: readonly number[], called: string): readonly number[] {
    if (ring.length % 2 !== 0) {
        throw new ChartRefusedError(`${called} has a ring of ${String(ring.length)} numbers: a longitude and a latitude for each position are an even number.`);
    }
    for (let i = 0; i < ring.length; i += 2) {
        checkPosition(elementAt(ring, i), elementAt(ring, i + 1), called);
    }
    const closed = ring.length >= 4 && ring[0] === ring[ring.length - 2] && ring[1] === ring[ring.length - 1];
    const own = closed ? ring.slice(0, -2) : ring;
    if (own.length < 6) {
        throw new ChartRefusedError(`${called} has a ring of fewer than three positions.`);
    }
    return own;
}

function checkPosition(longitude: number, latitude: number, called: string): void {
    if (!(Math.abs(longitude) <= 360 && Math.abs(latitude) <= 90 + slack)) {
        throw new ChartRefusedError(`${called} has the position ${String(longitude)}, ${String(latitude)}: a latitude is from -90 to 90 degrees, and a longitude from -180 to 180 or a turn past it. A file in metres is to be written in degrees first (WGS 84).`);
    }
}

// The rings a ring is between the two ends of the globe, longitudes of -180 and 180. RFC 7946 has a file cut a region there, and many do not: they go on past 180, or from 179 to -179, which
// is two degrees and not 358. Along a pole, where every longitude is one place, an edge is as long as it says.
function cutAtTheEnd(ring: readonly number[]): readonly (readonly number[])[] {
    const whole: number[] = [];
    let turn = 0;
    for (let i = 0; i <= ring.length; i += 2) {
        const at = i % ring.length;
        const [longitude, latitude] = [elementAt(ring, at), Math.max(-90, Math.min(90, elementAt(ring, at + 1)))];
        if (i > 0) {
            const [before, beside] = [elementAt(ring, i - 2), elementAt(ring, i - 1)];
            const isAlongPole = Math.abs(latitude) >= 90 && Math.abs(beside) >= 90;
            turn += isAlongPole || Math.abs(longitude - before) <= 180 ? 0 : longitude > before ? -360 : 360;
        }
        // 180 and then -180 are one place, and one corner.
        if (i === 0 || longitude + turn !== whole.at(-2) || latitude !== whole.at(-1)) {
            whole.push(longitude + turn, latitude);
        }
    }
    // All the way around, a ring has a pole within it, and is closed along that.
    if (turn !== 0) {
        const pole = whole.reduce((sum, v, i) => (i % 2 === 0 ? sum : sum + v), 0) < 0 ? -90 : 90;
        whole.push(elementAt(whole, whole.length - 2), pole, elementAt(whole, 0), pole);
    } else {
        whole.length -= 2;
    }
    let [west, east] = [Infinity, -Infinity];
    for (let i = 0; i < whole.length; i += 2) {
        [west, east] = [Math.min(west, elementAt(whole, i)), Math.max(east, elementAt(whole, i))];
    }
    const rings: (readonly number[])[] = [];
    for (let end = 360 * Math.floor((west + 180) / 360) - 180; end < east; end += 360) {
        const own = west >= end && east <= end + 360 ? whole : beyond(beyond(whole, end, 1), end + 360, -1);
        if (own.length >= 6) {
            const shifted = end + 180;
            rings.push(Object.freeze(shifted === 0 ? [...own] : own.map((v, i) => (i % 2 === 0 ? v - shifted : v))));
        }
    }
    return rings;
}

// What of a ring lies on one side of a meridian (Sutherland and Hodgman): east of it where `side` is 1, and west where it is −1.
function beyond(ring: readonly number[], meridian: number, side: 1 | -1): readonly number[] {
    const own: number[] = [];
    for (let i = 0; i < ring.length; i += 2) {
        const last = i === 0 ? ring.length - 2 : i - 2;
        const [ax, ay, bx, by] = [elementAt(ring, last), elementAt(ring, last + 1), elementAt(ring, i), elementAt(ring, i + 1)];
        const [from, to] = [(ax - meridian) * side, (bx - meridian) * side];
        // A corner on the meridian itself is the ring's own, and no crossing of it.
        if (from * to < 0) {
            own.push(meridian, ay + (by - ay) * from / (from - to));
        }
        if (to >= 0) {
            own.push(bx, by);
        }
    }
    return own;
}

// The share of the globe the largest of the rings takes up. On the longitude against the sine of the latitude every area is true.
function shareOf(rings: readonly (readonly number[])[]): number {
    let most = 0;
    for (const ring of rings) {
        most = Math.max(most, Math.abs(turnOf(ring)));
    }
    return most;
}

/** The share of the globe a ring takes up, below zero where it runs clockwise. */
export function turnOf(ring: readonly number[]): number {
    let twice = 0;
    let [x, y] = [Number(ring.at(-2)), sine(Number(ring.at(-1)))];
    for (let i = 0; i < ring.length; i += 2) {
        const [nextX, nextY] = [elementAt(ring, i), sine(elementAt(ring, i + 1))];
        twice += x * nextY - nextX * y;
        [x, y] = [nextX, nextY];
    }
    return twice / 1440;
}

const sine = (degrees: number): number => Math.sin(degrees * Math.PI / 180);

/** The places, checked and frozen. */
export function heldPlaces(places: readonly MapPlace[]): readonly MapPlace[] {
    const names = new Set<string>();
    return Object.freeze(places.map(({ name, longitude, latitude }) => {
        if (names.has(name)) {
            throw new ChartRefusedError(`Two places of the map are named '${name}', and a value stands at one.`);
        }
        names.add(name);
        checkPosition(longitude, latitude, `The place '${name}'`);
        return Object.freeze({ name, longitude: Math.abs(longitude) <= 180 ? longitude : longitude - Math.sign(longitude) * 360, latitude });
    }));
}

type Json = Readonly<Record<string, unknown>>;

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);

const typeOf = (value: unknown): string => (isObject(value) && typeof value['type'] === 'string' ? `a ${value['type']}` : 'no GeoJSON object');

/**
 * The outlines in a GeoJSON file (RFC 7946), its text or what `JSON.parse` made of it: a FeatureCollection whose features are Polygons and MultiPolygons, each under what its property
 * `name` says. A feature that says nothing there is ground on every map; one that has no geometry is left out (ADR-0961).
 */
export function mapOutlines(geoJson: string | object, name = 'name'): readonly MapOutline[] {
    const root = typeof geoJson === 'string' ? parsed(geoJson, 'The outlines of a map are') : geoJson;
    if (!isObject(root) || root['type'] !== 'FeatureCollection' || !Array.isArray(root['features'])) {
        throw new ChartRefusedError(`The outlines of a map are read from a GeoJSON FeatureCollection, and this is ${typeOf(root)}.${isObject(root) && root['type'] === 'Topology' ? ' TopoJSON is made GeoJSON by its own feature().' : ''}`);
    }
    const features: readonly unknown[] = root['features'];
    let named = features.length === 0;
    const properties = new Set<string>();
    const outlines = features.flatMap((feature, i): readonly MapOutline[] => {
        const which = `Feature ${String(i + 1)}`;
        if (!isObject(feature)) {
            throw new ChartRefusedError(`${which} of the map's outlines is no GeoJSON object.`);
        }
        const own = isObject(feature['properties']) ? feature['properties'] : {};
        Object.keys(own).forEach(key => properties.add(key));
        const said = own[name];
        const text = typeof said === 'string' ? said : typeof said === 'number' ? String(said) : '';
        named ||= text !== '';
        const { geometry } = feature;
        return geometry === null || geometry === undefined ? [] : [{ name: text, rings: ringsOf(geometry, text === '' ? which : `${which}, '${text}',`) }];
    });
    if (!named) {
        throw new ChartRefusedError(`No feature of the map's outlines has a name in the property '${name}'.${properties.size === 0 ? '' : ` Their properties are ${[...properties].map(key => `'${key}'`).join(', ')}.`}`);
    }
    return heldOutlines(outlines);
}

/** What `text` holds as JSON; `what` says of what it is, in a refusal. */
function parsed(text: string, what: string): unknown {
    try {
        return JSON.parse(text);
    } catch (error) { // A text that is no JSON is the Consumer's data, refused by name.
        if (!(error instanceof SyntaxError)) {
            throw error;
        }
        throw new ChartRefusedError(`${what} GeoJSON, and this text is no JSON.`);
    }
}

/** The rings of the GeoJSON geometry in `text`; `which` names it in a refusal. */
export const ringsInText = (text: string, which: string): readonly (readonly number[])[] => ringsOf(parsed(text, `${which} is a region's outline in`), which);

/** The rings of a Polygon or a MultiPolygon; `which` names it in a refusal. */
function ringsOf(geometry: unknown, which: string): readonly (readonly number[])[] {
    const type = isObject(geometry) ? geometry['type'] : undefined;
    const coordinates = isObject(geometry) ? geometry['coordinates'] : undefined;
    if ((type !== 'Polygon' && type !== 'MultiPolygon') || !Array.isArray(coordinates)) {
        throw new ChartRefusedError(`${which} is ${typeOf(geometry)}, and an outline is a Polygon or a MultiPolygon.`);
    }
    const polygons: readonly unknown[] = type === 'Polygon' ? [coordinates] : coordinates;
    return polygons.flatMap(polygon => listIn(polygon, which).map(ring => listIn(ring, which).flatMap(position => {
        const [longitude, latitude] = listIn(position, which);
        if (typeof longitude !== 'number' || typeof latitude !== 'number') {
            throw new ChartRefusedError(`${which} has a position that is no longitude and latitude.`);
        }
        return [longitude, latitude];
    })));
}

function listIn(value: unknown, which: string): readonly unknown[] {
    if (!Array.isArray(value)) {
        throw new ChartRefusedError(`${which} has no list where GeoJSON has its polygons, its rings and its positions.`);
    }
    return value;
}
