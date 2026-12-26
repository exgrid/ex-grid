// Where the user's Sketches stand on a scene (ADR-0942), and what a place on it is in the data's terms. All of it is worked out along the positions and along the
// values, and turned onto the screen last, so a chart whose positions run down is drawn on as any other is. No event is heard here.
import { writtenOn } from './back-to-back';
import { levelReading, multipleOf, positionReading, roundStep, type AxisReading } from './crosshair';
import { momentOf } from './day-numbers';
import type { ChartDefinition } from './definition';
import { upToPlaces } from './invariant-text';
import { resolveMetrics, type Box, type ChartMetrics, type ChartView } from './metrics';
import type { AxisSide, ChartAxis, ReferenceTone } from './model';
import { defined, elementAt } from './must';
import { greatest, lowerBound } from './numbers';
import { placesTaken, Slots } from './price-boxes';
import { linesAt } from './reading';
import type { ReferenceStroke } from './reference-lines';
import { axisOf, isOfPieces, pixelAt, pixelWorth, positionAt, valueAt, yOf, type ChartScene, type PanelScene, type VerticalAxis } from './scene';
import { hasTwoEnds, hasValue, standsAt, type Sketch, type SketchEnd, type SketchKind } from './sketches';
import { placesOf, powerOf, writeTick } from './tick-writing';
import { labelName, writePosition } from './values';
import { wrappedText } from './wrapped-text';

/** What a chart says of its Sketches, in the language of its page. */
export interface SketchWords {
    /** What a Sketch of a kind is called: `Line`. */
    readonly kinds: Readonly<Record<SketchKind, string>>;
    /** How far apart a measure's ends are: `over 23 days`. */
    readonly over: (distance: string) => string;
    readonly days: (count: string) => string;
    readonly hours: (count: string) => string;
    readonly minutes: (count: string) => string;
    readonly seconds: (count: string) => string;
    /** A Sketch at one end: `Note at 2026-03-02, 101.35`. */
    readonly at: (kind: string, end: string) => string;
    /** One between two: `Line from 2026-03-02, 101.35 to 2026-04-01, 110`. */
    readonly between: (kind: string, from: string, to: string) => string;
}

/** What Sketches are placed on: a chart as it is laid out. */
export interface SketchSpace {
    readonly definition: ChartDefinition;
    readonly scene: ChartScene;
    readonly metrics: ChartMetrics;
    /** The axis as the viewer switched it. */
    readonly axis: ChartAxis;
    /** The positions an end may stand at, in their order; `null` on an axis of numbers, where it may stand anywhere. */
    readonly stands: readonly number[] | null;
    /** The places they take where they are evenly spaced, a run of bricks one for each (ADR-0943); `null` on any other axis. */
    readonly slots: Slots | null;
}

/** A place on a scene in its own terms: along the positions, and along the values. */
export interface ScenePlace {
    readonly x: number;
    readonly y: number;
}

/** Which part of a Sketch is taken hold of. */
export type SketchPart = 'from' | 'to' | 'whole';

/** Where a part of a Sketch is taken hold of, on the screen. */
export interface SketchHandle {
    readonly part: SketchPart;
    readonly x: number;
    readonly y: number;
}

/** Lines of text on a Sketch, one under the other, on the screen: each centred on its height. */
export interface SketchText {
    readonly lines: readonly { readonly x: number; readonly y: number; readonly text: string }[];
    readonly anchor: 'start' | 'middle' | 'end';
    /** The box it stands in, where it has ground of its own. */
    readonly ground: Box | null;
}

/** A Sketch as a panel draws it, in pixels of the screen and cut to the plot. */
export interface PlacedSketch {
    readonly sketch: Sketch;
    readonly panel: number;
    readonly tone: ReferenceTone | null;
    /** Its strokes. */
    readonly lines: readonly ReferenceStroke[];
    /** Those that only join its ends, drawn thinner. */
    readonly thin: readonly ReferenceStroke[];
    /** What it fills, or `null`. */
    readonly fill: Box | null;
    /** The corners of its arrow's head, its point first; none without one. */
    readonly head: readonly (readonly [x: number, y: number])[];
    /** The point a note is about, or `null`. */
    readonly dot: { readonly x: number; readonly y: number } | null;
    readonly texts: readonly SketchText[];
    /** What it writes on the axes. */
    readonly readings: readonly AxisReading[];
    /** Where it is taken hold of; an end outside the plot is not. */
    readonly handles: readonly SketchHandle[];
    /** What a screen reader hears of it. */
    readonly says: string;
}

/** The Sketches a scene shows, in their order, and how many of them have no place on it. */
export interface PlacedSketches {
    readonly placed: readonly PlacedSketch[];
    readonly missing: number;
}

/** Whether a scene has plots to draw on: circles, a heat map, rows on columns, Parts, Flows, Stages, Nodes, dials and names around a middle have none. */
export const takesSketches = (scene: ChartScene): boolean => scene.round === null && scene.heatMap === null && scene.profiles === null && !isOfPieces(scene);

/** The space of a chart as it is laid out under `view`. */
export function sketchSpace(definition: ChartDefinition, scene: ChartScene, metrics: ChartMetrics, view: ChartView): SketchSpace {
    const axis = axisOf(definition, view);
    const stands = axis.values === 'labels' ? axis.labels.map((_, i) => i)
        : axis.effectiveScale === 'categories' ? axis.named.map(n => n[0]).toSorted(ascending)
            : axis.values === 'dates' ? [...new Set(definition.series.flatMap(s => s.points.map(p => p.x)))].toSorted(ascending) : null;
    const slots = stands === null || axis.effectiveScale !== 'categories' ? null : new Slots(stands, axis.packed ? placesTaken(definition.series) : () => 1);
    return { definition, scene, metrics, axis, stands, slots };
}

const ascending = (a: number, b: number): number => a - b;

// ---- From the data to the scene ----

// Where an end's position is on the axis: that of its name, wherever it has gone. One that several places share is where it was, or nowhere.
function positionOf({ axis }: SketchSpace, { at, name }: SketchEnd): number | undefined {
    if (axis.values !== 'labels') {
        return name === undefined ? at : undefined;
    }
    if (name === undefined) {
        return at !== undefined && Number.isInteger(at) && at >= 0 && at < axis.labels.length ? at : undefined;
    }
    const places = axis.labels.flatMap((_, i) => (labelName(axis, i) === name ? [i] : []));
    return at !== undefined && places.includes(at) ? at : places.length === 1 ? places[0] : undefined;
}

// Where a position stands along a scene, or `undefined` where nothing says: past the ends of an axis that spaces its positions evenly, and at or below zero on a logarithmic one.
function acrossOf(space: SketchSpace, at: number): number | undefined {
    const { scene, stands, slots } = space;
    if (slots === null || stands === null) {
        return scene.logarithmicX && at <= 0 ? undefined : pixelAt(scene, at);
    }
    const i = placeAmong(stands, at);
    if (i === undefined) {
        return undefined;
    }
    const middle = (of: number): number => {
        const [from, to] = roomAt(slots, stands, of);
        return (from + to) / 2;
    };
    // Between two positions, as far along as it lies between them.
    const before = Math.floor(i);
    const along = before === i ? middle(i) : middle(before) + (middle(before + 1) - middle(before)) * (i - before);
    const { plot } = elementAt(scene.panels, 0);
    const [start, length] = scene.down ? [plot.y, plot.height] : [plot.x, plot.width];
    const [first, last] = [lowerBound(stands, scene.xFrom), stands.findLastIndex(p => p <= scene.xTo)];
    const [from, to] = first > last ? [0, 1] : [roomAt(slots, stands, first)[0], roomAt(slots, stands, last)[1]];
    return start + (along - from) / (to - from) * length;
}

const roomAt = (slots: Slots, stands: readonly number[], i: number): readonly [from: number, to: number] => defined(slots.roomOf(elementAt(stands, i)), 'the place of a position');

// The place of a position in a list of them; between two, as far along as it lies between them.
function placeAmong(stands: readonly number[], at: number): number | undefined {
    const next = lowerBound(stands, at);
    if (stands[next] === at) {
        return next;
    }
    const [before, after] = [stands[next - 1], stands[next]];
    return before === undefined || after === undefined ? undefined : next - 1 + (at - before) / (after - before);
}

const axisFor = ({ left, right }: PanelScene, side: AxisSide): VerticalAxis | null => (side === 'right' ? right : left);

// The first place of a Sketch's end in the scene's terms; a level's is at the plot's start and an upright's at its foot, which neither is drawn by.
function placeOf(space: SketchSpace, panel: PanelScene, axis: VerticalAxis | null, kind: SketchKind, end: SketchEnd): ScenePlace | undefined {
    const at = standsAt(kind) ? positionOf(space, end) : 0;
    const x = !standsAt(kind) ? 0 : at === undefined ? undefined : acrossOf(space, at);
    const { value } = end;
    const y = !hasValue(kind) ? 0 : axis === null || value === undefined || (axis.logarithmic && value <= 0) ? undefined : yOf(axis, value, panel.plot);
    return x === undefined || y === undefined ? undefined : { x, y };
}

/** Where `sketches` stand on a scene. One that is outside what is shown is not drawn; one that has no place on it is counted. */
export function placeSketches(space: SketchSpace, sketches: readonly Sketch[], words: SketchWords): PlacedSketches {
    if (!takesSketches(space.scene)) {
        return { placed: [], missing: sketches.length };
    }
    let missing = 0;
    const placed = sketches.flatMap(sketch => {
        const at = placeSketch(space, sketch, words);
        missing += at === undefined ? 1 : 0;
        return at === undefined || at === null ? [] : [at];
    });
    return { placed, missing };
}

// `null` for one outside what is shown, `undefined` for one with no place on the chart.
function placeSketch(space: SketchSpace, sketch: Sketch, words: SketchWords): PlacedSketch | null | undefined {
    const { scene } = space;
    const { kind, panel: name = '', axis: side = 'left', from, to } = sketch;
    const index = scene.panels.findIndex(p => p.name === name);
    const panel = scene.panels[index];
    if (panel === undefined) {
        return undefined;
    }
    const axis = axisFor(panel, side);
    const ends = [from, ...(to === undefined ? [] : [to])].map(end => placeOf(space, panel, axis, kind, end));
    const [a, b] = ends;
    if (a === undefined || (hasTwoEnds(kind) && b === undefined)) {
        return undefined;
    }
    const made = new Placing(space, panel, axis, sketch, words).place(a, b ?? a);
    const { plot } = panel;
    const held = (part: SketchPart, x: number, y: number): SketchHandle[] => (isIn(plot, x, y, 0.75) ? [{ part, x, y }] : []);
    const turned = (p: ScenePlace): ScenePlace => (scene.down ? { x: p.y, y: p.x } : p);
    const [first, second] = [turned(a), turned(b ?? a)];
    const across = (kind === 'level') !== scene.down;
    const handles = hasTwoEnds(kind)
        ? [...held('from', first.x, first.y), ...held('to', second.x, second.y), ...held('whole', (first.x + second.x) / 2, (first.y + second.y) / 2)]
        : kind === 'note' ? held('whole', first.x, first.y)
            : across ? held('whole', plot.x + plot.width / 2, first.y) : held('whole', first.x, plot.y + plot.height / 2);
    const { text, tone } = sketch;
    return made.lines.length === 0 && made.thin.length === 0 && made.fill === null && made.dot === null ? null : {
        sketch, panel: index, tone: tone === undefined ? null : tone, ...made, handles, says: saysOf(space, axis, sketch, words) + (text === undefined || text === '' ? '' : `: ${text.replaceAll(/\s+/g, ' ')}`),
    };
}

type Drawn = Pick<PlacedSketch, 'lines' | 'thin' | 'fill' | 'head' | 'dot' | 'texts' | 'readings'>;

const nothing: Drawn = Object.freeze({ lines: [], thin: [], fill: null, head: [], dot: null, texts: [], readings: [] });

/** What of a move each line of a retracement stands at, back from its end. */
const levelsBack = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] as const;

// The widest a note's lines are, and the most of the plot it takes.
const noteWidth = 14;

/** One Sketch being laid out. */
class Placing {
    readonly #space: SketchSpace;
    readonly #axis: VerticalAxis | null;
    readonly #plot: Box;
    readonly #sketch: Sketch;
    readonly #words: SketchWords;
    readonly #line: number;
    readonly #widthOf: (text: string) => number;

    constructor(space: SketchSpace, { plot }: PanelScene, axis: VerticalAxis | null, sketch: Sketch, words: SketchWords) {
        this.#space = space;
        this.#axis = axis;
        this.#plot = plot;
        this.#sketch = sketch;
        this.#words = words;
        const { lineHeight, textWidth } = resolveMetrics(space.metrics);
        this.#line = lineHeight;
        this.#widthOf = textWidth;
    }

    place(a: ScenePlace, b: ScenePlace): Drawn {
        switch (this.#sketch.kind) {
            case 'line':
                return this.#straight(a, b, false);
            case 'arrow':
                return this.#straight(a, b, true);
            case 'level':
                return this.#through(a, true);
            case 'upright':
                return this.#through(a, false);
            case 'area':
                return this.#area(a, b);
            case 'measure':
                return this.#measure(a, b);
            case 'retracement':
                return this.#retracement(a, b);
            case 'note':
                return this.#note(a);
            default:
                throw new Error(`Internal: ${String(this.#sketch.kind satisfies never)} is no kind of Sketch.`);
        }
    }

    get #down(): boolean {
        return this.#space.scene.down;
    }

    // From one place to another on the screen, cut to the plot; none where they miss it.
    #stroke(a: ScenePlace, b: ScenePlace): readonly ReferenceStroke[] {
        const [p, q] = [a, b].map(({ x, y }) => (this.#down ? { x: y, y: x } : { x, y }));
        return p === undefined || q === undefined ? [] : cut({ x1: p.x, y1: p.y, x2: q.x, y2: q.y }, this.#plot);
    }

    #written(): readonly string[] {
        const { text = '' } = this.#sketch;
        return text.trim() === '' ? [] : text.trim().split(/\r?\n/);
    }

    // Lines of text from `top` down, held inside the plot.
    #block(texts: readonly string[], x: number, middle: number, anchor: SketchText['anchor'], pad = 0): SketchText {
        const [line, plot] = [this.#line, this.#plot];
        const wide = greatest(texts.map(this.#widthOf)) + 2 * pad;
        const high = texts.length * line + 2 * pad;
        const offsetOf = (side: SketchText['anchor']): number => (side === 'start' ? 0 : side === 'middle' ? wide / 2 : wide);
        const left = Math.max(plot.x, Math.min(plot.x + plot.width - wide, x - offsetOf(anchor)));
        const top = Math.max(plot.y, Math.min(plot.y + plot.height - high, middle - high / 2));
        // A ground is as wide as a text of these letters can be: one line stands in the middle of it, whatever it turns out to be.
        const side = pad > 0 && texts.length === 1 ? 'middle' : anchor;
        return {
            anchor: side, ground: pad === 0 ? null : { x: left, y: top, width: wide, height: high },
            lines: texts.map((text, i) => ({ x: left + offsetOf(side) + (side === 'start' ? pad : side === 'end' ? -pad : 0), y: top + pad + (i + 0.5) * line, text })),
        };
    }

    // A text beside a line on the screen: over the middle of one that lies, and beside that of one that stands.
    #beside({ x1, y1, x2, y2 }: ReferenceStroke): readonly SketchText[] {
        const texts = this.#written();
        const [x, y] = [(x1 + x2) / 2, (y1 + y2) / 2];
        const line = this.#line;
        return texts.length === 0 ? [] : [Math.abs(y2 - y1) > Math.abs(x2 - x1) ? this.#block(texts, x + line / 2, y, 'start') : this.#block(texts, x, y - line * (texts.length / 2 + 0.3), 'middle')];
    }

    #straight(a: ScenePlace, b: ScenePlace, points: boolean): Drawn {
        const lines = this.#stroke(a, b);
        const texts = lines.flatMap(line => this.#beside(line));
        return { ...nothing, lines, texts, head: points ? this.#head(a, b) : [] };
    }

    // The head of an arrow at `b`, where that is on the plot and the arrow is as long as its head.
    #head(a: ScenePlace, b: ScenePlace): PlacedSketch['head'] {
        const [p, q] = this.#down ? [{ x: a.y, y: a.x }, { x: b.y, y: b.x }] : [a, b];
        const long = Math.hypot(q.x - p.x, q.y - p.y);
        const size = Math.min(this.#line * 0.7, long);
        if (long < 1 || !isIn(this.#plot, q.x, q.y, 0.75)) {
            return [];
        }
        const [ux, uy] = [(q.x - p.x) / long, (q.y - p.y) / long];
        const [bx, by, half] = [q.x - ux * size, q.y - uy * size, size * 0.42];
        return [[q.x, q.y], [bx - uy * half, by + ux * half], [bx + uy * half, by - ux * half]];
    }

    // A line through the whole plot, at a value or at a position, which says it on the axis.
    #through(at: ScenePlace, level: boolean): Drawn {
        const plot = this.#plot;
        const { scene, metrics, axis } = this.#space;
        const [head, foot] = [{ x: plot.x, y: plot.y }, { x: plot.x + plot.width, y: plot.y + plot.height }];
        const [near, far] = this.#down ? [{ x: head.y, y: head.x }, { x: foot.y, y: foot.x }] : [head, foot];
        const lines = level ? this.#stroke({ x: near.x, y: at.y }, { x: far.x, y: at.y }) : this.#stroke({ x: at.x, y: near.y }, { x: at.x, y: far.y });
        const own = lines[0];
        if (own === undefined) {
            return nothing;
        }
        const { from } = this.#sketch;
        const readings = level ? (this.#axis === null || from.value === undefined ? [] : [levelReading(this.#axis, plot, metrics, writeOn(this.#axis, from.value), at.y)])
            : from.at === undefined || axis.values === 'labels' ? [] : [positionReading(scene, metrics, writePosition(axis, from.at), at.x)];
        const texts = this.#written();
        const line = this.#line;
        const over = own.y1 === own.y2;
        const roomAbove = own.y1 - plot.y > (texts.length + 0.4) * line;
        const isLeft = own.x1 + line / 3 + greatest([0, ...texts.map(this.#widthOf)]) <= plot.x + plot.width;
        const block = texts.length === 0 ? [] : [over ? this.#block(texts, own.x1 + line / 3, own.y1 + (roomAbove ? -1 : 1) * line * (texts.length / 2 + 0.2), 'start')
            : this.#block(texts, own.x1 + (isLeft ? 1 : -1) * line / 3, plot.y + line * (texts.length / 2 + 0.2), isLeft ? 'start' : 'end')];
        return { ...nothing, lines, readings, texts: block };
    }

    // The box between two places: what it fills of the plot, and its edges there.
    #box(a: ScenePlace, b: ScenePlace): { readonly fill: Box | null; readonly lines: readonly ReferenceStroke[] } {
        const corners = [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }] as const;
        const lines = corners.flatMap((corner, i) => this.#stroke(corner, elementAt(corners, (i + 1) % corners.length)));
        const [p, q] = this.#down ? [{ x: a.y, y: a.x }, { x: b.y, y: b.x }] : [a, b];
        const plot = this.#plot;
        const [x1, x2] = [Math.max(plot.x, Math.min(p.x, q.x)), Math.min(plot.x + plot.width, Math.max(p.x, q.x))];
        const [y1, y2] = [Math.max(plot.y, Math.min(p.y, q.y)), Math.min(plot.y + plot.height, Math.max(p.y, q.y))];
        return { lines, fill: x2 < x1 || y2 < y1 ? null : { x: x1, y: y1, width: x2 - x1, height: y2 - y1 } };
    }

    #area(a: ScenePlace, b: ScenePlace): Drawn {
        const { fill, lines } = this.#box(a, b);
        const texts = this.#written();
        if (fill === null || texts.length === 0) {
            return { ...nothing, fill, lines };
        }
        // In its corner, or over it where it is too small for its text.
        const line = this.#line;
        const [wide, high] = [greatest(texts.map(this.#widthOf)) + line * 0.7, (texts.length + 0.4) * line];
        const inside = wide <= fill.width && high <= fill.height;
        return { ...nothing, fill, lines, texts: [this.#block(texts, fill.x + (inside ? line / 3 : 0), inside ? fill.y + high / 2 : fill.y - high / 2, 'start')] };
    }

    #measure(a: ScenePlace, b: ScenePlace): Drawn {
        const { fill, lines } = this.#box(a, b);
        const { from, to } = this.#sketch;
        const axis = this.#axis;
        if (fill === null || axis === null || to === undefined || from.value === undefined || to.value === undefined) {
            return nothing;
        }
        const middle = (a.x + b.x) / 2;
        const [start, end] = [{ x: middle, y: a.y }, { x: middle, y: b.y }];
        const apart = this.#apart(from, to);
        const change = changeText(axis, from.value, to.value);
        const texts = [...this.#written(), ...(change === undefined ? [] : [change]), ...(apart === undefined ? [] : [this.#words.over(apart)])];
        // Past the end the values go to: over it where they rise.
        const line = this.#line;
        const high = (texts.length + 0.5) * line;
        const [x, y] = [fill.x + fill.width / 2, fill.y + fill.height / 2];
        const rises = to.value >= from.value;
        const block = (): SketchText => (this.#down ? this.#block(texts, rises ? fill.x + fill.width + line / 3 : fill.x - line / 3, y, rises ? 'start' : 'end', line / 4)
            : this.#block(texts, x, rises ? fill.y - high / 2 - line / 4 : fill.y + fill.height + high / 2 + line / 4, 'middle', line / 4));
        return { ...nothing, fill, lines: this.#stroke(start, end), thin: lines, head: this.#head(start, end), texts: texts.length === 0 ? [] : [block()] };
    }

    // How far apart two ends are: days and time between dates, a number between numbers, and between names nothing.
    #apart(from: SketchEnd, to: SketchEnd): string | undefined {
        const { axis, scene } = this.#space;
        if (axis.values === 'labels' || from.at === undefined || to.at === undefined) {
            return undefined;
        }
        const [low, high] = [Math.min(from.at, to.at), Math.max(from.at, to.at)];
        if (axis.values === 'numbers') {
            const span = scene.xTo - scene.xFrom;
            return upToPlaces(withoutNoise(high - low), Math.max(2, 3 - powerOf(span)));
        }
        const [a, b] = [momentOf(low), momentOf(high)];
        const ms = (b.day - a.day) * msADay + b.ms - a.ms;
        const words = this.#words;
        const parts: readonly (readonly [number, (count: string) => string])[] = [
            [Math.floor(ms / msADay), words.days], [Math.floor(ms / 3_600_000) % 24, words.hours], [Math.floor(ms / 60_000) % 60, words.minutes], [(ms / 1000) % 60, words.seconds],
        ];
        const said = parts.flatMap(([count, say]) => (count === 0 ? [] : [say(upToPlaces(count, 3))]));
        return said.length === 0 ? words.days('0') : said.join(' ');
    }

    #retracement(a: ScenePlace, b: ScenePlace): Drawn {
        const { from, to } = this.#sketch;
        const [axis, line] = [this.#axis, this.#line];
        if (axis === null || to === undefined || from.value === undefined || to.value === undefined) {
            return nothing;
        }
        const move = from.value - to.value;
        const end = to.value;
        const lines: ReferenceStroke[] = [];
        const levels: { readonly own: ReferenceStroke; readonly text: string }[] = [];
        const most = axis.formatCode === undefined ? Math.max(0, 3 - powerOf(axis.max - axis.min)) : 2 - powerOf(axis.max - axis.min);
        // The two ends first, and between them the levels that leave a line of text's room.
        for (const share of [0, 1, ...levelsBack.slice(1, -1)]) {
            const value = withoutNoise(end + share * move);
            const y = yOf(axis, value, this.#plot);
            const own = this.#stroke({ x: a.x, y }, { x: b.x, y })[0];
            if (own === undefined) {
                continue;
            }
            lines.push(own);
            const text = `${upToPlaces(share * 100, 1)}%  ${writeOn(axis, value, most)}`;
            const [at, room] = this.#down ? [own.x1, this.#widthOf(text) + line / 2] : [own.y1, line];
            if (levels.every(l => Math.abs((this.#down ? l.own.x1 : l.own.y1) - at) >= room)) {
                levels.push({ own, text });
            }
        }
        const texts = this.#besideLevels(levels);
        const thin = this.#stroke(a, b);
        const own = this.#written();
        const first = lines[0];
        return { ...nothing, lines, thin, texts: own.length === 0 || first === undefined ? texts : [...texts, this.#ofRetracement(own, lines)] };
    }

    // What each level is, off the end of its line that has the room, the first end before the last, and over the line where neither has.
    #besideLevels(levels: readonly { readonly own: ReferenceStroke; readonly text: string }[]): readonly SketchText[] {
        const [line, plot] = [this.#line, this.#plot];
        const first = levels[0];
        if (first === undefined) {
            return [];
        }
        if (this.#down) {
            const [top, bottom] = [Math.min(first.own.y1, first.own.y2), Math.max(first.own.y1, first.own.y2)];
            const middle = top - line >= plot.y ? top - line * 0.6 : bottom + line <= plot.y + plot.height ? bottom + line * 0.6 : top + line * 0.6;
            return levels.map(({ own, text }) => this.#block([text], own.x1, middle, 'middle'));
        }
        const [left, right, gap] = [Math.min(first.own.x1, first.own.x2), Math.max(first.own.x1, first.own.x2), line / 3];
        const room = greatest(levels.map(({ text }) => this.#widthOf(text))) + gap;
        const [x, anchor, over] = left - room >= plot.x ? [left - gap, 'end', 0] as const
            : right + room <= plot.x + plot.width ? [right + gap, 'start', 0] as const : [left + gap, 'start', line * 0.55] as const;
        return levels.map(({ own, text }) => this.#block([text], x, own.y1 - over, anchor));
    }

    // The text of a retracement, over its topmost line's end.
    #ofRetracement(texts: readonly string[], lines: readonly ReferenceStroke[]): SketchText {
        const top = Math.min(...lines.map(l => Math.min(l.y1, l.y2)));
        const right = Math.max(...lines.map(l => Math.max(l.x1, l.x2)));
        return this.#block(texts, right, top - this.#line * (texts.length / 2 + 0.2), 'end');
    }

    // A note stands clear of the point it is about, on the first side it has room on.
    #note(at: ScenePlace): Drawn {
        const plot = this.#plot;
        const { x, y } = this.#down ? { x: at.y, y: at.x } : at;
        if (!isIn(plot, x, y, 0.75)) {
            return nothing;
        }
        const line = this.#line;
        const most = Math.min(noteWidth * line, plot.width * 0.6);
        const texts = this.#written().flatMap(own => (own.trim() === '' ? [''] : wrappedText(own, most, this.#widthOf)));
        const pad = line / 3;
        const [wide, high] = [greatest(texts.map(this.#widthOf)) + 2 * pad, texts.length * line + 2 * pad];
        const away = line * 0.9;
        const sides = [[1, -1], [-1, -1], [1, 1], [-1, 1]] as const;
        const fits = ([across, along]: readonly [number, number]): boolean => {
            const [left, top] = [across > 0 ? x + away : x - away - wide, along > 0 ? y + away : y - away - high];
            return left >= plot.x && left + wide <= plot.x + plot.width && top >= plot.y && top + high <= plot.y + plot.height;
        };
        const [across, along] = sides.find(fits) ?? sides[0];
        const block = this.#block(texts, x + across * (away + (across > 0 ? 0 : wide)), y + along * (away + high / 2), 'start', pad);
        const { ground } = block;
        if (ground === null) {
            return nothing;
        }
        const corner = { x: Math.max(ground.x, Math.min(ground.x + ground.width, x)), y: Math.max(ground.y, Math.min(ground.y + ground.height, y)) };
        return { ...nothing, dot: { x, y }, thin: [{ x1: x, y1: y, x2: corner.x, y2: corner.y }], texts: [block] };
    }
}

const msADay = 86_400_000;

const isIn = ({ x, y, width, height }: Box, px: number, py: number, slack: number): boolean => px >= x - slack && px <= x + width + slack && py >= y - slack && py <= y + height + slack;

// A stroke inside a box, by where it crosses its sides (Liang and Barsky); one along an edge is on it.
function cut({ x1, y1, x2, y2 }: ReferenceStroke, { x, y, width, height }: Box): readonly ReferenceStroke[] {
    const [dx, dy] = [x2 - x1, y2 - y1];
    let [from, to] = [0, 1];
    const slack = 0.75;
    for (const [run, room] of [[-dx, x1 - x + slack], [dx, x + width + slack - x1], [-dy, y1 - y + slack], [dy, y + height + slack - y1]] as const) {
        if (run === 0) {
            if (room < 0) {
                return [];
            }
        } else if (run < 0) {
            from = Math.max(from, room / run);
        } else {
            to = Math.min(to, room / run);
        }
    }
    return from > to ? [] : [{ x1: x1 + from * dx, y1: y1 + from * dy, x2: x1 + to * dx, y2: y1 + to * dy }];
}

// ---- What is written ----

// What a sum of two values loses to their binary fractions, past the twelfth digit.
const withoutNoise = (value: number): number => Number(value.toPrecision(12)) + 0;

// A value on its axis: with its own decimals, to a thousandth of the axis' span or two of them, whichever is finer, or up to `most`.
const writeOn = (axis: VerticalAxis, value: number, most?: number): string => writeAs(axis, writtenOn(axis, value), most);

function writeAs(axis: VerticalAxis, value: number, most = Math.max(2, 3 - powerOf(axis.max - axis.min))): string {
    return axis.formatCode === undefined ? upToPlaces(value, Math.min(20, most))
        : writeTick(value, { places: Math.min(placesOf(value), most), power: powerOf(value) }, axis.formatCode);
}

// The change between two values, and in percent of the first, where that is above zero and the values are not in percent themselves. Back to back it is one
// between two lengths, and from one side to the other there is none (ADR-0955).
function changeText(axis: VerticalAxis, one: number, other: number): string | undefined {
    if (axis.backToBack && one * other < 0) {
        return undefined;
    }
    const [from, to] = [writtenOn(axis, one), writtenOn(axis, other)];
    const change = withoutNoise(to - from);
    const sign = change > 0 ? '+' : '';
    const share = change / from * 100;
    const inPercent = axis.formatCode?.includes('%') === true;
    return `${sign}${writeAs(axis, change)}${from > 0 && !inPercent ? ` (${sign}${upToPlaces(share, share === 0 ? 1 : Math.max(1, 1 - powerOf(share)))}%)` : ''}`;
}

function saysOf(space: SketchSpace, vertical: VerticalAxis | null, { kind, from, to }: Sketch, words: SketchWords): string {
    const { axis } = space;
    const end = (of: SketchEnd): string => {
        const at = standsAt(kind) ? positionOf(space, of) : undefined;
        const position = at === undefined ? [] : [axis.values === 'labels' ? labelName(axis, at) : writePosition(axis, at)];
        return [...position, ...(of.value === undefined || vertical === null ? [] : [writeOn(vertical, of.value)])].join(', ');
    };
    return to === undefined ? words.at(words.kinds[kind], end(from)) : words.between(words.kinds[kind], end(from), end(to));
}

// ---- What the pointer is on ----

/** The Sketch within `reach` pixels of a place on the screen, the nearest, and of two as near the one drawn over the other; `undefined` where there is none. */
export function sketchAt(placed: readonly PlacedSketch[], panel: number, x: number, y: number, reach: number): PlacedSketch | undefined {
    let found: PlacedSketch | undefined;
    let nearest = reach;
    for (const own of placed) {
        const away = own.panel === panel ? awayFrom(own, x, y) : Infinity;
        if (away <= nearest) {
            [found, nearest] = [own, away];
        }
    }
    return found;
}

// How far a place is from what a Sketch draws. The inside of a box is not on it, and the ground of its text is.
function awayFrom({ lines, thin, dot, texts }: PlacedSketch, x: number, y: number): number {
    const grounds = texts.some(t => t.ground !== null && isIn(t.ground, x, y, 0));
    return grounds ? 0 : Math.min(...[...lines, ...thin].map(l => toStroke(l, x, y)), dot === null ? Infinity : Math.hypot(dot.x - x, dot.y - y));
}

function toStroke({ x1, y1, x2, y2 }: ReferenceStroke, x: number, y: number): number {
    const [dx, dy] = [x2 - x1, y2 - y1];
    const long = dx * dx + dy * dy;
    const along = long === 0 ? 0 : Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / long));
    return Math.hypot(x1 + along * dx - x, y1 + along * dy - y);
}

// ---- From the scene to the data ----

/** An end put at a place, and the axis its value is on. */
export interface PutEnd {
    readonly end: Required<Pick<SketchEnd, 'at' | 'value'>> & Pick<SketchEnd, 'name'>;
    readonly axis: AxisSide;
}

/**
 * The end a place on a panel puts, in the scene's terms: at the nearest position, and at the drawn value that is near, on its series' axis, or at a value rounded to
 * what a pixel tells apart. `free` has no value draw it, and `on` keeps it on an axis. `undefined` where the panel has no axis or no position.
 */
export function endAt(space: SketchSpace, panelIndex: number, place: ScenePlace, { free = false, on }: { readonly free?: boolean; readonly on?: AxisSide } = {}): PutEnd | undefined {
    const { scene, axis, metrics } = space;
    const panel = scene.panels[panelIndex];
    const vertical = panel === undefined ? null : on === undefined ? panel.left ?? panel.right : axisFor(panel, on);
    if (panel === undefined || vertical === null) {
        return undefined;
    }
    const near = resolveMetrics(metrics).lineHeight / 2;
    const named = (at: number): Pick<SketchEnd, 'name'> => (axis.values === 'labels' ? { name: labelName(axis, at) } : {});
    const take = (at: number, y: number, side: AxisSide): PutEnd | undefined => {
        const own = axisFor(panel, side);
        return own === null ? undefined : { end: { at, value: readAt(own, y, panel.plot), ...named(at) }, axis: side };
    };
    if (scene.scatter && !free) {
        const mark = nearestOf(scene.marks.filter(m => m.panel === panelIndex && (on === undefined || sideOf(space, m.seriesId) === on)),
            m => (scene.down ? Math.hypot(m.y - place.x, m.x - place.y) : Math.hypot(m.x - place.x, m.y - place.y)), near);
        if (mark !== undefined) {
            const s = space.definition.series.find(own => own.id === mark.seriesId);
            return s === undefined ? undefined : take(elementAt(s.points, mark.point).x, scene.down ? mark.x : mark.y, s.axis);
        }
    }
    const held = nearestOf(scene.positions, ([, x]) => Math.abs(x - place.x), space.stands === null ? near / 2 : Infinity);
    if (held === undefined && space.stands !== null) {
        return undefined;
    }
    const at = held !== undefined ? held[0] : multipleOf(roundStep(Math.abs(positionAt(scene, place.x + 0.5) - positionAt(scene, place.x - 0.5))), positionAt(scene, place.x));
    const drawn = free || held === undefined || scene.scatter ? undefined
        : nearestOf(drawnAt(space, panelIndex, at).filter(d => on === undefined || d.side === on), d => Math.abs(d.y - place.y), near);
    if (drawn !== undefined) {
        return take(at, drawn.y, drawn.side);
    }
    const step = roundStep(pixelWorth(vertical, place.y, panel.plot));
    return { end: { at, value: multipleOf(step, valueAt(vertical, place.y, panel.plot)), ...named(at) }, axis: vertical.side };
}

const sideOf = ({ definition }: SketchSpace, id: string): AxisSide | undefined => definition.series.find(s => s.id === id)?.axis;

function nearestOf<T extends object>(items: readonly T[], away: (item: T) => number, reach: number): T | undefined {
    let found: T | undefined;
    let nearest = reach;
    for (const item of items) {
        const own = away(item);
        if (own <= nearest && (found === undefined || own < nearest)) {
            [found, nearest] = [item, own];
        }
    }
    return found;
}

// The value drawn at a height, to a billionth of the axis: what the data has, without what the way to a pixel and back leaves.
function readAt(axis: VerticalAxis, y: number, plot: Box): number {
    const value = valueAt(axis, y, plot);
    const places = Math.max(0, Math.min(20, 9 - powerOf(axis.logarithmic ? value : axis.max - axis.min)));
    return Number(value.toFixed(places)) + 0;
}

// The heights drawn at a position, each with its series' axis: what the reading there lists, a candle's four prices and a box's figures.
function drawnAt({ definition, scene }: SketchSpace, panelIndex: number, at: number): readonly { readonly y: number; readonly side: AxisSide }[] {
    const panel = elementAt(scene.panels, panelIndex);
    const sides = new Map(definition.series.map(s => [s.id, s.axis] as const));
    const of = (id: string, heights: readonly (number | null)[]): { readonly y: number; readonly side: AxisSide }[] => {
        const side = sides.get(id);
        return side === undefined ? [] : heights.flatMap(y => (y === null ? [] : [{ y, side }]));
    };
    return [
        ...linesAt(definition, scene, at, panelIndex).flatMap(line => of(line.id, [line.y])),
        ...panel.series.flatMap(p => [
            ...p.candles.filter(c => c.from <= at && at <= c.to).flatMap(c => of(p.id, [c.openY, c.highY, c.lowY, c.closeY])),
            ...p.boxes.filter(b => b.position === at).flatMap(b => of(p.id, [...(b.body === null ? [] : b.body), b.medianY, b.meanY, ...b.whiskers.flat(), ...b.beyondY])),
        ]),
    ];
}

/** How far a Sketch is moved, in pixels in the scene's terms; `steps`, where a key moves it, is how many positions, wherever they stand. */
export interface SketchShift extends ScenePlace {
    readonly steps?: number;
}

/**
 * A Sketch with a part of it moved: an end alone, or every end by as many positions, or as much along an axis of numbers, and by as much in value, or on a
 * logarithmic axis by as many times. It stops where an end would leave the positions there are. `undefined` where it has no place on the chart.
 */
export function movedSketch(space: SketchSpace, sketch: Sketch, part: SketchPart, shift: SketchShift): Sketch | undefined {
    const { scene } = space;
    const { kind, panel: name = '', axis: side = 'left', from, to } = sketch;
    const panel = scene.panels.find(p => p.name === name);
    if (panel === undefined) {
        return undefined;
    }
    const axis = axisFor(panel, side);
    const ends = part === 'whole' ? [from, ...(to === undefined ? [] : [to])] : part === 'from' || to === undefined ? [from] : [to];
    const start = placeOf(space, panel, axis, kind, elementAt(ends, 0));
    if (start === undefined) {
        return undefined;
    }
    const along = standsAt(kind) ? alongBy(space, ends, start.x, shift) : unmoved;
    const up = hasValue(kind) && axis !== null ? upBy(axis, panel.plot, start.y, shift.y) : unmoved;
    if (along === undefined) {
        return undefined;
    }
    const moved = (end: SketchEnd): SketchEnd => (ends.includes(end) ? up(along(end)) : end);
    return { ...sketch, from: moved(from), ...(to === undefined ? {} : { to: moved(to) }) };
}

const unmoved = (end: SketchEnd): SketchEnd => end;

// How many pixels a key moves an end along an axis of numbers.
const keyStep = 4;

function alongBy(space: SketchSpace, ends: readonly SketchEnd[], x: number, { x: by, steps: asked }: SketchShift): ((end: SketchEnd) => SketchEnd) | undefined {
    const { stands, axis, scene } = space;
    if (stands === null) {
        const [before, after] = [positionAt(scene, x), positionAt(scene, x + (asked === undefined ? by : asked * keyStep))];
        const step = roundStep(Math.abs(positionAt(scene, x + 0.5) - positionAt(scene, x - 0.5)));
        return ({ at, ...rest }) => (at === undefined ? rest : { ...rest, at: withoutNoise(scene.logarithmicX ? at * after / before : at + multipleOf(step, after - before)) });
    }
    const places = ends.map(end => positionOf(space, end)).map(at => (at === undefined ? undefined : placeAmong(stands, at)));
    if (!places.every(p => p !== undefined)) {
        return undefined;
    }
    // The position that is as far along as the first end now is.
    const target = asked !== undefined ? undefined
        : nearestOf(stands.map((at, i) => ({ i, x: acrossOf(space, at) })), p => (p.x === undefined ? Infinity : Math.abs(p.x - x - by)), Infinity);
    const wanted = asked ?? (target === undefined ? 0 : target.i - Math.round(elementAt(places, 0)));
    const steps = Math.max(-Math.floor(Math.min(...places)), Math.min(stands.length - 1 - Math.ceil(Math.max(...places)), wanted));
    return end => {
        const at = positionOf(space, end);
        const own = at === undefined ? undefined : placeAmong(stands, at);
        if (steps === 0 || own === undefined) {
            return end;
        }
        const next = elementAt(stands, Math.round(own) + steps);
        return { ...end, at: next, ...(axis.values === 'labels' ? { name: labelName(axis, next) } : {}) };
    };
}

function upBy(axis: VerticalAxis, plot: Box, y: number, by: number): (end: SketchEnd) => SketchEnd {
    const [before, after] = [valueAt(axis, y, plot), valueAt(axis, y + by, plot)];
    const step = roundStep(pixelWorth(axis, y, plot));
    return ({ value, ...rest }) => (value === undefined ? rest : { ...rest, value: withoutNoise(axis.logarithmic ? value * after / before : value + multipleOf(step, after - before)) });
}
