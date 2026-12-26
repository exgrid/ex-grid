// What is drawn on a Board's chart (ADR-0966): the Sketches the Board writes, what the user changed of them or took off, and the user's own. One the Board writes is
// known by its place in the spec's list, `s1` being the first, and the user's by the numbers a chart gives them, so neither has the other's identity.

import { checkSketches, type Sketch, type SketchEnd } from '@ex-grid/chart';
import { BoardRefusedError, isJsonArray, isJsonObject, jsonDoubleText, jsonMember, jsonRawText, jsonStringText, readJsonText, writeJsonText, type JsonValue } from '@ex-grid/data';
import { members } from './json-members';
import { count } from './words';

/** What the user did to what is drawn on a chart: their own Sketches and the Board's as they changed them, and the identities of the Board's they took off. */
export interface SketchesChange {
    /** The Board's they changed, in its order, then their own, in the order drawn. */
    readonly sketches: readonly Sketch[];
    /** The identities of the Board's they took off, in its order. */
    readonly removed: readonly string[];
}

const sketchKeys = ['id', 'kind', 'panel', 'axis', 'from', 'to', 'text', 'tone'];
const endKeys = ['at', 'name', 'value'];

// The place in the Board's list of the Sketch `id` names, from 1; undefined for one of the user's own.
function placeOf(id: string): number | undefined {
    const place = /^s([1-9]\d{0,8})$/u.exec(id)?.[1];
    return place === undefined ? undefined : Number(place);
}

const idAt = (place: number): string => `s${String(place)}`;

/** How many of `sketches` are the user's own. */
export const ownSketches = (sketches: readonly Sketch[]): number => sketches.filter(({ id }) => placeOf(id) === undefined).length;

// Where a Sketch stands in a change: at its place among the Board's, and one of the user's own after them all.
function orderOf(id: string): number {
    const place = placeOf(id);
    return place === undefined ? Infinity : place;
}

const inOrder = (a: string, b: string): number => { const [one, other] = [orderOf(a), orderOf(b)]; return one === other ? 0 : one - other; };

/** What a Chart Spec says of drawing. */
export interface WrittenSketches {
    /** Whether it holds `sketches`, an empty list among them, so that the user may draw. */
    readonly isDrawnOn: boolean;
    /** The Sketches it writes, each as its text. */
    readonly texts: readonly string[];
}

/** The Sketches a Chart Spec writes, and whether it says anything of drawing. */
export function writtenSketches(spec: string): WrittenSketches {
    const root = readJsonText(spec);
    const list = isJsonObject(root) ? jsonMember(root, 'sketches') : undefined;
    return isJsonArray(list) ? { isDrawnOn: true, texts: list.map(writeJsonText) } : { isDrawnOn: false, texts: [] };
}

/** A change with the Board's Sketches in its order, each once, before the user's own. */
export function orderedSketches(sketches: Iterable<Sketch>, removed: Iterable<string>): SketchesChange {
    return Object.freeze({
        // Two of the user's own are level, and a sort that keeps the order of equals keeps theirs.
        sketches: Object.freeze([...sketches].toSorted((a, b) => inOrder(a.id, b.id))),
        removed: Object.freeze([...new Set(removed)].toSorted(inOrder)),
    });
}

/** What is drawn on the chart: of the `length` the Board writes, `written` holds those the data has a place for. One of the user's own that is one of the Board's to the letter is drawn once. */
export function sketchesOver(length: number, written: readonly Sketch[], change: SketchesChange): readonly Sketch[] {
    const [read, changed] = [byId(written), byId(change.sketches)];
    const gone = new Set(change.removed);
    const boards = Array.from({ length }, (_, i) => idAt(i + 1)).flatMap(id => {
        const sketch = gone.has(id) ? undefined : changed.has(id) ? changed.get(id) : read.get(id);
        return sketch === undefined ? [] : [sketch];
    });
    const drawn = new Set(boards.map(marks));
    return Object.freeze([...boards, ...change.sketches.filter(sketch => placeOf(sketch.id) === undefined && !drawn.has(marks(sketch)))]);
}

/** What the user has done when the chart they drew on, which showed `shown` under `before`, hands over `raised`. */
export function sketchesChanged(length: number, written: readonly Sketch[], shown: readonly Sketch[], before: SketchesChange, raised: readonly Sketch[]): SketchesChange {
    const [read, stood, now] = [byId(written), byId(shown), byId(raised)];
    const changed: Sketch[] = [];
    // One the data has no place for was not shown, so that the chart hands none over is no word of the user's.
    const removed = before.removed.filter(id => !now.has(id));
    for (let place = 1; place <= length; place++) {
        const id = idAt(place);
        const [sketch, was] = [now.get(id), read.get(id)];
        if (sketch === undefined) {
            if (stood.has(id)) removed.push(id);
        } else if (was === undefined || sketchText(was) !== sketchText(sketch)) changed.push(sketch);
    }
    return orderedSketches([...changed, ...raised.filter(({ id }) => placeOf(id) === undefined)], removed);
}

/**
 * A change made on a Board that writes the Sketches `was`, laid on one that writes `now` (ADR-0722): a Sketch both write is known by where it stands now, and what the user
 * changed of one the Board writes otherwise, or no longer, is dropped and counted. The user's own stay.
 */
export function sketchesSince(change: SketchesChange, was: readonly string[], now: readonly string[]): { readonly change: SketchesChange; readonly dropped: number } {
    const places = new Map<string, string>();
    const taken = new Set<number>();
    was.forEach((text, i) => {
        const at = now.findIndex((other, k) => other === text && !taken.has(k));
        if (at < 0) return;
        taken.add(at);
        places.set(idAt(i + 1), idAt(at + 1));
    });
    let dropped = 0;
    const placed = (id: string): string | undefined => {
        const at = placeOf(id) === undefined ? id : places.get(id);
        if (at === undefined) dropped += 1;
        return at;
    };
    const sketches = change.sketches.flatMap(sketch => { const id = placed(sketch.id); return id === undefined ? [] : [{ ...sketch, id }]; });
    // One the user took off and the Board writes no longer is gone, as they had it.
    const removed = change.removed.flatMap(id => { const at = places.get(id); return at === undefined ? [] : [at]; });
    return { change: orderedSketches(sketches, removed), dropped };
}

/** A change without what it says of Sketches past the `length` the Board writes, and how many of those the user had changed. */
export function sketchesWithin(change: SketchesChange, length: number): { readonly change: SketchesChange; readonly dropped: number } {
    const within = (id: string): boolean => { const place = placeOf(id); return place === undefined || place <= length; };
    const sketches = change.sketches.filter(({ id }) => within(id));
    return { change: orderedSketches(sketches, change.removed.filter(within)), dropped: change.sketches.length - sketches.length };
}

/** What the Board says of `dropped` Sketches of its own that the user had changed and it writes otherwise now, or no longer. */
export const sayDroppedSketches = (dropped: number): string =>
    `the Board writes ${dropped === 1 ? 'one of its drawings' : `${count(dropped, 'drawing')} of its own`} otherwise now, or no longer, so how the user had changed ${dropped === 1 ? 'it' : 'them'} is dropped.`;

/** What the user did to what is drawn, among what the Board keeps of theirs (ADR-0722): the figures name each. */
export function saySketchesChange({ sketches, removed }: SketchesChange): readonly string[] {
    const own = ownSketches(sketches);
    const changed = sketches.length - own;
    return [
        ...(own === 0 ? [] : [`with ${count(own, 'drawing')} by the user (named last)`]),
        ...(changed === 0 ? [] : [`with ${count(changed, 'drawing')} of the Board's changed`]),
        ...(removed.length === 0 ? [] : [`with ${count(removed.length, 'drawing')} of the Board's taken off`]),
    ];
}

/** The Sketches as a Diff holds them: what C#'s `ChartSketches.ToJson` writes. */
export const sketchesJson = (sketches: readonly Sketch[]): string => `[${sketches.map(sketchText).join(',')}]`;

/** The Sketches a Diff holds at `path`. */
export function readSketches(node: JsonValue | undefined, path: string): readonly Sketch[] {
    if (node === undefined || node === null) return [];
    const what = "A chart's 'sketches' are what the user drew on it, as the chart hands them over";
    if (!isJsonArray(node)) throw new BoardRefusedError(path, `${what}: a list.`);
    node.forEach((sketch, i) => {
        if (!isJsonObject(sketch)) return;
        members(sketch, sketchKeys, `${path}[${String(i)}]`, 'A drawing on a chart');
        for (const key of ['from', 'to']) {
            const end = jsonMember(sketch, key);
            if (isJsonObject(end)) members(end, endKeys, `${path}[${String(i)}].${key}`, 'An end of a drawing');
        }
    });
    const sketches: unknown = JSON.parse(jsonRawText(node));
    try {
        checkSketches(sketches);
    } catch (error) {
        if (!(error instanceof TypeError)) throw error;
        throw new BoardRefusedError(path, `${what}: each with an id of its own, a kind, its ends, and a text where it is a note.`, { cause: error });
    }
    return sketches;
}

const byId = (sketches: readonly Sketch[]): ReadonlyMap<string, Sketch> => new Map(sketches.map(sketch => [sketch.id, sketch]));

const sketchText = (sketch: Sketch): string => `{"id":${jsonStringText(sketch.id)},${marks(sketch)}}`;

// All of a Sketch but its identity.
function marks({ kind, panel, axis, from, to, text, tone }: Sketch): string {
    return [`"kind":${jsonStringText(kind)}`,
        ...(panel === undefined || panel === '' ? [] : [`"panel":${jsonStringText(panel)}`]), ...(axis === 'right' ? ['"axis":"right"'] : []),
        `"from":${endText(from)}`, ...(to === undefined ? [] : [`"to":${endText(to)}`]),
        ...(text === undefined ? [] : [`"text":${jsonStringText(text)}`]), ...(tone === undefined ? [] : [`"tone":${jsonStringText(tone)}`])].join(',');
}

const endText = ({ at, name, value }: SketchEnd): string => `{${[...(at === undefined ? [] : [`"at":${jsonDoubleText(at)}`]),
    ...(name === undefined ? [] : [`"name":${jsonStringText(name)}`]), ...(value === undefined ? [] : [`"value":${jsonDoubleText(value)}`])].join(',')}}`;
