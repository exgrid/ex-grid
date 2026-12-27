// The user's hand on a chart (ADR-0942): the kind being drawn, a Sketch being drawn, moved or written on, and the stops the keyboard reaches each by. What a Sketch
// is and where it stands is the core's; who holds the list is the page, so whatever a gesture came to is raised, once, when it is over.
import type { AxisSide } from '../model';
import type { ChartDefinition } from '../definition';
import type { ChartMetrics, ChartView } from '../metrics';
import { takesSketches, type ChartScene, type PanelScene } from '../scene';
import {
    endAt, movedSketch, placeSketches, sketchAt, sketchSpace, type PlacedSketch, type PlacedSketches, type PutEnd, type ScenePlace, type SketchPart, type SketchSpace,
    type SketchWords,
} from '../sketch-layout';
import { hasTwoEnds, hasValue, nextSketchId, sketchKinds, standsAt, type Sketch, type SketchEnd, type SketchKind } from '../sketches';
import { chartWordIds } from './chart-words';
import type { Pixel } from './chart-gestures';
import { pixelOn, placeLayer } from './layers';
import { sketchesMarkup } from './sketch-drawing';
import { n } from './svg-markup';

/** A chart as it is laid out, for a pad to lie on. */
export interface SketchedChart {
    readonly definition: ChartDefinition;
    readonly scene: ChartScene;
    readonly metrics: ChartMetrics;
    readonly view: ChartView;
}

/** What a pad asks of the chart it lies on. */
export interface SketchHost {
    /** What the pad's own elements stand in. */
    readonly stage: HTMLElement;
    readonly lineHeight: () => number;
    /** The chart, the same object while it is laid out the same. */
    readonly chart: () => SketchedChart;
    readonly word: (id: string, ...args: readonly string[]) => string;
    /** Draws the whole chart again: what its commands say has changed. */
    readonly paint: () => void;
    /** Draws the Sketches again, and nothing else. */
    readonly redraw: () => void;
    readonly raise: (sketches: readonly Sketch[]) => void;
    /** Puts the keyboard on the plots. */
    readonly focusPlots: () => void;
    /** What has the keyboard, and whether an element that had it went and left it to nothing. */
    readonly activeElement: () => Element | null;
    readonly keyboardDropped: () => boolean;
}

/** A command as the chart lists it. */
export interface SketchCommand {
    readonly id: string;
    readonly label: string;
    readonly enabled: boolean;
    readonly run: () => void;
    readonly expanded?: boolean;
    readonly pressed?: boolean;
}

/** Where the pointer is on the drawing, on the screen, and over which panel. */
export interface PadPoint extends Pixel {
    readonly panel: number;
}

// A Sketch taken hold of: what it was, what it has come to, and how far from the place it is held by the pointer took it.
interface Grip {
    readonly pointer: number;
    readonly part: SketchPart;
    readonly pressed: Pixel;
    readonly off: Pixel;
    readonly was: Sketch;
    readonly now: Sketch;
}

// A Sketch being drawn: its first end, the second as far as the pointer or the keys have taken it, and the press that is held.
interface Draft {
    readonly sketch: Sketch;
    readonly panel: number;
    readonly pressed: { readonly pointer: number; readonly at: Pixel } | null;
    /** Whether the first end was clicked, so that the next press puts the second. */
    readonly waits: boolean;
}

// How near a press is to be, in pixels: with a mouse and a pen, and with a finger.
const reach = { mouse: 6, touch: 16 } as const;

// How far a hand slips in a click.
const slip = 4;

// What a finger finds (WCAG 2.5.8).
const handleSize = 24;

const kindId = (kind: SketchKind): string => `${chartWordIds.draw}.${kind}`;

// What a kind is called: a level runs across a chart that stands, and down one that lies on its side, where an upright runs across.
function kindOn({ down }: ChartScene, kind: SketchKind, word: SketchHost['word']): string {
    const isTurned = down && (kind === 'level' || kind === 'upright');
    return word(kindId(isTurned ? (kind === 'level' ? 'upright' : 'level') : kind));
}

function wordsOn(scene: ChartScene, word: SketchHost['word']): SketchWords {
    const of = (kind: SketchKind): string => kindOn(scene, kind, word);
    const kinds: Record<SketchKind, string> = {
        line: of('line'), arrow: of('arrow'), level: of('level'), upright: of('upright'), area: of('area'), measure: of('measure'), retracement: of('retracement'), note: of('note'),
    };
    return {
        kinds, over: distance => word(chartWordIds.measuredOver, distance),
        days: count => (count === '1' ? word(chartWordIds.measuredDay) : word(chartWordIds.measuredDays, count)),
        hours: count => word(chartWordIds.measuredHours, count), minutes: count => word(chartWordIds.measuredMinutes, count), seconds: count => word(chartWordIds.measuredSeconds, count),
        at: (kind, end) => word(chartWordIds.drawing, kind, end), between: (kind, from, to) => word(chartWordIds.drawingBetween, kind, from, to),
    };
}

/** `sketches` on a chart as it is laid out, for a picture of it that is saved with no pad on it: their markup, and how many have no place there. */
export function sketchesOn(chart: SketchedChart, sketches: readonly Sketch[], word: SketchHost['word']): { readonly markup: string; readonly missing: number } {
    const { placed, missing } = placeSketches(sketchSpace(chart.definition, chart.scene, chart.metrics, chart.view), sketches, wordsOn(chart.scene, word));
    return { markup: sketchesMarkup(placed), missing };
}

const sideOf = ({ axis = 'left' }: Sketch): AxisSide => axis;

// The end of a kind of Sketch, without what that kind has no use for.
function endOf(kind: SketchKind, { at, name, value }: PutEnd['end']): SketchEnd {
    return { ...(standsAt(kind) ? { at, ...(name === undefined ? {} : { name }) } : {}), ...(hasValue(kind) ? { value } : {}) };
}

const sameEnd = (a: SketchEnd, b: SketchEnd): boolean => a.at === b.at && a.name === b.name && a.value === b.value;

const sameSketch = (a: Sketch, b: Sketch): boolean => a === b || (sameEnd(a.from, b.from) && (a.to === b.to || (a.to !== undefined && b.to !== undefined && sameEnd(a.to, b.to)))
    && a.id === b.id && a.kind === b.kind && a.panel === b.panel && sideOf(a) === sideOf(b) && a.text === b.text && a.tone === b.tone);

/** Whether two lists say the same Sketches. */
export const sameSketches = (a: readonly Sketch[], b: readonly Sketch[]): boolean => a === b || (a.length === b.length && a.every((s, i) => {
    const other = b[i];
    return other !== undefined && sameSketch(s, other);
}));

const isNear = (a: Pixel, b: Pixel): boolean => Math.hypot(a.x - b.x, a.y - b.y) <= slip;

/** The Sketches of a chart, and what the user is doing to them. */
export class SketchPad {
    readonly #host: SketchHost;
    readonly #layer: HTMLDivElement;
    readonly #says: HTMLDivElement;
    readonly #stops = new Map<string, HTMLDivElement>();
    readonly #handles = new Map<SketchPart, HTMLDivElement>();
    #list: readonly Sketch[] = [];
    #taken: readonly Sketch[] | undefined;
    #isHeard = false;
    #placed: PlacedSketches = { placed: [], missing: 0 };
    #on: { readonly chart: SketchedChart; readonly space: SketchSpace } | null = null;
    #isOpen = false;
    #kind: SketchKind | null = null;
    #draft: Draft | null = null;
    #grip: Grip | null = null;
    #tap: { readonly pointer: number; readonly id: string; readonly at: Pixel } | null = null;
    // The one the keyboard is on, or its menu is open for.
    #chosen: string | null = null;
    #writing: { readonly sketch: Sketch; readonly isNew: boolean; readonly field: HTMLTextAreaElement } | null = null;
    #stopEscape: (() => void) | null = null;
    #escaped: KeyboardEvent | null = null;
    // While its elements are put in place, what the browser says of the keyboard is of its own making.
    #isLaying = false;

    constructor(host: SketchHost) {
        this.#host = host;
        this.#layer = document.createElement('div');
        this.#layer.className = 'ex-chart-sketches';
        this.#says = document.createElement('div');
        this.#says.className = 'ex-chart-sketch-says';
        this.#says.setAttribute('role', 'status');
    }

    /** The Sketches, as the user last left them. */
    get list(): readonly Sketch[] {
        return this.#list;
    }

    /** How many of them have no place on the chart as it was last drawn. */
    get missing(): number {
        return this.#placed.missing;
    }

    /** Whether a kind is chosen, so that a press draws. */
    get isDrawing(): boolean {
        return this.#kind !== null;
    }

    /** Whether the pointer draws or moves one now, or would: what it is over is then not read out. */
    get isBusy(): boolean {
        return this.#kind !== null || this.#grip !== null;
    }

    /** Whether the user may draw on the chart as it stands. */
    get isOpenToHand(): boolean {
        return this.#isHeard && takesSketches(this.#space.scene);
    }

    // What is placed on, kept while the chart is laid out the same.
    get #space(): SketchSpace {
        const chart = this.#host.chart();
        const { definition, scene, metrics, view } = chart;
        const own = this.#on !== null && this.#on.chart === chart ? this.#on : { chart, space: sketchSpace(definition, scene, metrics, view) };
        this.#on = own;
        return own.space;
    }

    /** Whether an Escape was answered here, and so is nothing else's. */
    answered(event: KeyboardEvent): boolean {
        return event === this.#escaped;
    }

    /** Takes the page's list, where it is another than it last handed, and whether it hears of changes. */
    take(sketches: readonly Sketch[], isHeard: boolean): void {
        this.#isHeard = isHeard;
        if (this.#taken === undefined || !sameSketches(this.#taken, sketches)) {
            this.#taken = sketches;
            if (!sameSketches(this.#list, sketches)) {
                this.#list = sketches;
                // What is held is of a Sketch the page has changed or taken away.
                const grip = this.#grip;
                if (grip !== null && !sketches.some(s => sameSketch(s, grip.was))) {
                    this.#grip = null;
                }
            }
        }
        if (!isHeard) {
            this.#drop();
            [this.#isOpen, this.#chosen] = [false, null];
        }
    }

    /** Lets go of whatever is being drawn or moved, and hears no key more. */
    destroy(): void {
        this.#drop();
        this.#closeField();
        this.#hearEscape();
    }

    #drop(): void {
        [this.#kind, this.#draft, this.#grip, this.#tap] = [null, null, null, null];
    }

    // ---- Commands ----

    /** What the toolbar has for drawing: `Draw`, and while it is open the kinds and `Clear drawings`. */
    commands(): readonly SketchCommand[] {
        if (!this.isOpenToHand) {
            return [];
        }
        const { word, paint } = this.#host;
        const open: SketchCommand = {
            id: chartWordIds.draw, label: word(chartWordIds.draw), enabled: true, expanded: this.#isOpen, run: () => {
                this.#isOpen = !this.#isOpen;
                this.#drop();
                paint();
            },
        };
        return !this.#isOpen ? [open] : [
            open,
            ...sketchKinds.map(kind => ({
                id: kindId(kind), label: this.#wordOf(kind), enabled: true, pressed: this.#kind === kind, run: () => {
                    const was = this.#kind;
                    this.#drop();
                    this.#kind = was === kind ? null : kind;
                    paint();
                },
            })),
            { id: chartWordIds.clearDrawings, label: word(chartWordIds.clearDrawings), enabled: this.#list.length > 0, run: () => { this.#change([]); } },
        ];
    }

    /** What the context menu has for the Sketch it was opened on. */
    menu(): readonly SketchCommand[] {
        const sketch = this.#list.find(s => s.id === this.#chosen);
        if (sketch === undefined || !this.isOpenToHand) {
            return [];
        }
        const { word } = this.#host;
        const command = (id: string, run: (own: Sketch) => void): SketchCommand => ({
            id, label: word(id), enabled: true, run: () => {
                // The page may have changed or taken it while its menu was open.
                const own = this.#list.find(s => s.id === sketch.id);
                if (own !== undefined) {
                    run(own);
                }
            },
        });
        const toned = (tone: Sketch['tone']) => (own: Sketch): void => {
            const { tone: _, ...rest } = own;
            this.#replace(tone === undefined ? rest : { ...rest, tone });
        };
        return [
            command(chartWordIds.editDrawingText, own => { this.#write(own, false); }),
            ...(sketch.tone === 'positive' ? [] : [command(chartWordIds.markPositive, toned('positive'))]),
            ...(sketch.tone === 'negative' ? [] : [command(chartWordIds.markNegative, toned('negative'))]),
            ...(sketch.tone === undefined ? [] : [command(chartWordIds.markNone, toned(undefined))]),
            command(chartWordIds.deleteDrawing, own => { this.#remove(own.id); }),
        ];
    }

    #change(list: readonly Sketch[]): void {
        this.#list = Object.freeze([...list]);
        this.#host.raise(this.#list);
        this.#host.paint();
    }

    #replace(sketch: Sketch): void {
        this.#change(this.#list.map(s => (s.id === sketch.id ? sketch : s)));
    }

    #remove(id: string): void {
        const held = this.#layer.contains(this.#host.activeElement());
        this.#chosen = null;
        this.#change(this.#list.filter(s => s.id !== id));
        if (held) {
            this.#host.focusPlots();
        }
    }

    // ---- The pointer ----

    // Where a pixel of the screen is in the scene's terms, inside the plot of its panel.
    #placeOn({ x, y }: Pixel, panel: PanelScene): ScenePlace {
        const { plot } = panel;
        const [across, down] = [Math.max(plot.x, Math.min(plot.x + plot.width, x)), Math.max(plot.y, Math.min(plot.y + plot.height, y))];
        return this.#space.scene.down ? { x: down, y: across } : { x: across, y: down };
    }

    #at({ panel, x, y }: PadPoint, touches: boolean): PlacedSketch | undefined {
        return this.isOpenToHand && this.#kind === null ? sketchAt(this.#placed.placed, panel, x, y, touches ? reach.touch : reach.mouse) : undefined;
    }

    /** Whether a place is on a Sketch the hand could take. */
    isOn(at: PadPoint | null, touches = false): boolean {
        return at !== null && this.#at(at, touches) !== undefined;
    }

    // Where a pointer over one of the pad's own elements, or over the plots, is.
    #pixelOf(event: PointerEvent, at: PadPoint | null): Pixel | null {
        const handle = handleOf(event.target);
        return handle !== null && this.#layer.contains(handle) ? pixelOn(handle, event) : at;
    }

    /** A press: begins one, puts its second end, or takes hold of the one it is on. True where it is the pad's, and not the chart's. */
    onDown(event: PointerEvent, at: PadPoint | null): boolean {
        this.#tap = null;
        if (!this.isOpenToHand || this.#grip !== null || !event.isPrimary) {
            return false;
        }
        const handle = handleOf(event.target);
        const own = handle === null ? undefined : this.#placed.placed.find(p => p.sketch.id === this.#chosen);
        if (handle !== null && own !== undefined) {
            this.#take(event, handle, own, partOf(handle), pixelOn(handle, event));
            return true;
        }
        if (at === null || !(event.target instanceof Element)) {
            return false;
        }
        const panel = this.#space.scene.panels[at.panel];
        if (this.#kind !== null) {
            if (panel === undefined) {
                return false;
            }
            event.target.setPointerCapture(event.pointerId);
            this.#press(event, at, panel);
            return true;
        }
        const touches = event.pointerType === 'touch';
        const on = this.#at(at, touches);
        if (on === undefined) {
            return false;
        }
        // A finger that goes on from here scrolls the page or narrows the range; one that is lifted again chose it.
        if (touches) {
            this.#tap = { pointer: event.pointerId, id: on.sketch.id, at };
            return false;
        }
        this.choose(on.sketch.id);
        this.#take(event, event.target, on, 'whole', at);
        return true;
    }

    #take(event: PointerEvent, target: Element, { sketch, handles }: PlacedSketch, part: SketchPart, at: Pixel): void {
        target.setPointerCapture(event.pointerId);
        const held = handles.find(h => h.part === part);
        // One held anywhere on it goes with the pointer by how far that is from the place it stands by; a level stands by no position, and an upright by no value.
        const [along, up] = [standsAt(sketch.kind), hasValue(sketch.kind)];
        const [across, down] = this.#space.scene.down ? [up, along] : [along, up];
        const off = { x: held === undefined || !across ? 0 : held.x - at.x, y: held === undefined || !down ? 0 : held.y - at.y };
        this.#grip = { pointer: event.pointerId, part, pressed: at, off, was: sketch, now: sketch };
        this.#hearEscape();
    }

    #press(event: PointerEvent, at: PadPoint, panel: PanelScene): void {
        const draft = this.#draft;
        const pressed = { pointer: event.pointerId, at };
        if (draft !== null && draft.waits) {
            this.#draft = { ...draft, pressed };
            this.#toSecond(at, event.altKey);
        } else {
            this.#begin(at.panel, this.#placeOn(at, panel), event.altKey, pressed);
        }
        this.#host.redraw();
    }

    #begin(index: number, place: ScenePlace, free: boolean, pressed: Draft['pressed']): void {
        const space = this.#space;
        const put = endAt(space, index, place, { free });
        const kind = this.#kind;
        const panel = space.scene.panels[index];
        if (put === undefined || kind === null || panel === undefined) {
            this.#draft = null;
            return;
        }
        const from = endOf(kind, put.end);
        this.#draft = {
            panel: index, pressed, waits: false,
            sketch: {
                id: nextSketchId(this.#list), kind, ...(panel.name === '' ? {} : { panel: panel.name }), ...(put.axis === 'left' ? {} : { axis: put.axis }), from,
                ...(hasTwoEnds(kind) ? { to: from } : {}), ...(kind === 'note' ? { text: '…' } : {}),
            },
        };
    }

    // The end that is not put yet follows the pointer or the keys: the second, or the only one while its press is held.
    #follow(place: ScenePlace, free: boolean): void {
        const draft = this.#draft;
        if (draft === null) {
            return;
        }
        const { sketch } = draft;
        const put = endAt(this.#space, draft.panel, place, { free, ...(sketch.to === undefined ? {} : { on: sideOf(sketch) }) });
        if (put === undefined) {
            return;
        }
        const end = endOf(sketch.kind, put.end);
        const { axis: _, ...rest } = sketch;
        this.#draft = { ...draft, sketch: sketch.to === undefined ? { ...rest, ...(put.axis === 'left' ? {} : { axis: put.axis }), from: end } : { ...sketch, to: end } };
    }

    #toSecond(at: Pixel, free: boolean): void {
        const panel = this.#draft === null ? undefined : this.#space.scene.panels[this.#draft.panel];
        if (panel !== undefined) {
            this.#follow(this.#placeOn(at, panel), free);
        }
    }

    /** A move: true where it is the pad's. */
    onMove(event: PointerEvent, at: PadPoint | null): boolean {
        const grip = this.#grip;
        const pixel = this.#pixelOf(event, at);
        if (grip !== null && grip.pointer === event.pointerId) {
            if (pixel !== null && (grip.now !== grip.was || !isNear(grip.pressed, pixel))) {
                this.#grip = { ...grip, now: this.#moved(grip, pixel, event.altKey) };
                this.#host.redraw();
            }
            return true;
        }
        const draft = this.#draft;
        if (draft === null || pixel === null || !(draft.pressed === null ? draft.waits : draft.pressed.pointer === event.pointerId)) {
            return false;
        }
        this.#toSecond(pixel, event.altKey);
        this.#host.redraw();
        return true;
    }

    #moved({ part, was, now, off, pressed }: Grip, to: Pixel, free: boolean): Sketch {
        const space = this.#space;
        const { scene } = space;
        const { panel: name = '' } = was;
        const index = scene.panels.findIndex(p => p.name === name);
        const panel = scene.panels[index];
        if (panel === undefined) {
            return now;
        }
        if (part === 'whole' && hasTwoEnds(was.kind)) {
            const [x, y] = [to.x - pressed.x, to.y - pressed.y];
            return movedSketch(space, was, 'whole', scene.down ? { x: y, y: x } : { x, y }) ?? now;
        }
        const put = endAt(space, index, this.#placeOn({ x: to.x + off.x, y: to.y + off.y }, panel), { free, on: sideOf(was) });
        if (put === undefined) {
            return now;
        }
        const end = endOf(was.kind, put.end);
        return part === 'to' ? { ...was, to: end } : { ...was, from: end };
    }

    /** A release: what was drawn or moved is raised. True where it was the pad's. */
    onUp(event: PointerEvent, at: PadPoint | null): boolean {
        const tap = this.#tap;
        this.#tap = null;
        if (tap !== null && tap.pointer === event.pointerId && at !== null && isNear(tap.at, at)) {
            this.choose(tap.id);
            return true;
        }
        const grip = this.#grip;
        if (grip !== null && grip.pointer === event.pointerId) {
            this.#grip = null;
            this.#hearEscape();
            if (sameSketch(grip.was, grip.now)) {
                this.#host.redraw();
            } else {
                this.#replace(grip.now);
            }
            return true;
        }
        const draft = this.#draft;
        if (draft === null || draft.pressed === null || draft.pressed.pointer !== event.pointerId) {
            return false;
        }
        const pixel = this.#pixelOf(event, at);
        if (pixel !== null) {
            this.#toSecond(pixel, event.altKey);
        }
        const clicked = pixel === null || isNear(draft.pressed.at, pixel);
        this.#end(clicked && !draft.waits);
        return true;
    }

    // The press or the key that put an end is over: the Sketch is whole, or waits for its second end.
    #end(isFirst: boolean): void {
        const draft = this.#draft;
        if (draft === null) {
            return;
        }
        const { sketch } = draft;
        if (sketch.to !== undefined && (isFirst || sameEnd(sketch.from, sketch.to))) {
            this.#draft = { ...draft, pressed: null, waits: true };
            this.#host.redraw();
            return;
        }
        this.#drop();
        if (sketch.kind === 'note') {
            this.#write(sketch, true);
            return;
        }
        this.#change([...this.#list, sketch]);
        this.choose(sketch.id);
    }

    /** The browser took the gesture: what it was doing is undone. */
    onCancel(event: PointerEvent): boolean {
        const mine = (this.#grip !== null && this.#grip.pointer === event.pointerId) || (this.#draft !== null && this.#draft.pressed !== null && this.#draft.pressed.pointer === event.pointerId);
        this.#tap = null;
        if (mine) {
            [this.#grip, this.#draft] = [null, null];
            this.#hearEscape();
            this.#host.redraw();
        }
        return mine;
    }

    /** Writes the text of the Sketch a double click is on; false where it is on none. */
    onDoubleClick(at: PadPoint | null): boolean {
        const on = at === null ? undefined : this.#at(at, false);
        if (on === undefined) {
            return false;
        }
        this.#write(on.sketch, false);
        return true;
    }

    /** Chooses the Sketch a menu is asked for on. */
    onContextMenu(at: PadPoint | null, touches: boolean): void {
        const on = at === null ? undefined : this.#at(at, touches);
        if (on !== undefined) {
            this.choose(on.sketch.id);
        }
    }

    /** Whether the browser would take the keyboard from a Sketch the press has just put it on. */
    keepsKeyboard(target: EventTarget | null, at: PadPoint | null): boolean {
        const handle = handleOf(target);
        return handle === null ? this.isOn(at, true) && this.#chosen !== null : !handle.hasAttribute('tabindex');
    }

    // ---- The keyboard ----

    /** Puts the keyboard on a Sketch, which shows its ends. */
    choose(id: string): void {
        this.#stops.get(id)?.focus({ preventScroll: true });
    }

    /** The keyboard came to an element of the chart. */
    onFocusIn(target: EventTarget | null): void {
        const id = this.#isLaying ? null : this.#idOf(target);
        if (id !== null && id !== this.#chosen) {
            this.#chosen = id;
            this.#host.redraw();
        }
    }

    /** It left one, for `next`: a Sketch stays chosen while its menu is open or its text is written. */
    onFocusOut(target: EventTarget | null, next: EventTarget | null): void {
        if (this.#isLaying) {
            return;
        }
        if (this.#writing !== null && target === this.#writing.field) {
            this.#commit();
            return;
        }
        const isKept = next instanceof Element && (this.#layer.contains(next) || next.closest('.ex-chart-menu') !== null);
        if (this.#chosen !== null && this.#idOf(target) === this.#chosen && !isKept) {
            this.#chosen = null;
            this.#host.redraw();
        }
    }

    #idOf(target: EventTarget | null): string | null {
        const own = target instanceof Element && this.#layer.contains(target) ? target.closest('[data-ex-sketch]') : null;
        return own === null ? null : own.getAttribute('data-ex-sketch');
    }

    /** A key on a Sketch, one of its ends or the field its text is written in; true where it was heard there. */
    onKey(event: KeyboardEvent): boolean {
        const { target } = event;
        if (this.#writing !== null && target === this.#writing.field) {
            this.#onFieldKey(event);
            return true;
        }
        const sketch = this.#list.find(s => s.id === this.#idOf(target));
        if (sketch === undefined) {
            return false;
        }
        if (event.ctrlKey || event.metaKey || event.altKey) {
            return true;
        }
        const step = arrows.get(event.key);
        if (step !== undefined) {
            event.preventDefault();
            this.#step(sketch, partOf(target), step, event.shiftKey ? 5 : 1);
        } else if (event.key === 'Enter' || event.key === 'F2') {
            event.preventDefault();
            this.#write(sketch, false);
        } else if (event.key === 'Delete' || event.key === 'Backspace') {
            event.preventDefault();
            this.#remove(sketch.id);
        } else if (event.key === 'Escape' && !this.answered(event)) {
            this.#host.focusPlots();
        }
        return true;
    }

    // Along the positions a key goes from one to the next, and along the values by a few pixels.
    #step(sketch: Sketch, part: SketchPart, [right, down]: readonly [number, number], times: number): void {
        const space = this.#space;
        const [along, up] = space.scene.down ? [down, right] : [right, down];
        const moved = movedSketch(space, sketch, part, { x: 0, y: up * times * slip, steps: along * times });
        if (moved !== undefined && !sameSketch(sketch, moved)) {
            this.#replace(moved);
        }
    }

    /** Enter, at the place the keyboard reads: puts an end there, while a kind is chosen. True where one is. */
    onEnter(panel: number, place: ScenePlace): boolean {
        if (this.#kind === null || !this.isOpenToHand) {
            return false;
        }
        const waits = this.#draft !== null && this.#draft.waits;
        if (waits) {
            this.#follow(place, false);
        } else {
            this.#begin(panel, place, false, null);
        }
        this.#end(!waits);
        return true;
    }

    /** The keyboard reads another place: the end that is not put yet goes there. */
    onReading(place: ScenePlace): void {
        if (this.#draft !== null && this.#draft.waits) {
            this.#follow(place, false);
            this.#host.redraw();
        }
    }

    // Escape is heard on the document only while there is something of the user's hand to let go of: the keyboard may still be on a button of the toolbar.
    #hearEscape(): void {
        const on = this.#kind !== null || this.#grip !== null;
        if (on === (this.#stopEscape !== null)) {
            return;
        }
        if (!on) {
            this.#stopEscape?.();
            this.#stopEscape = null;
            return;
        }
        const handle = (event: KeyboardEvent): void => {
            if (event.key !== 'Escape') {
                return;
            }
            this.#escaped = event;
            event.preventDefault();
            if (this.#grip !== null) {
                this.#grip = null;
            } else if (this.#draft !== null) {
                this.#draft = null;
            } else {
                this.#kind = null;
            }
            this.#host.paint();
        };
        const doc = this.#host.stage.ownerDocument;
        doc.addEventListener('keydown', handle, true);
        this.#stopEscape = () => { doc.removeEventListener('keydown', handle, true); };
    }

    // ---- The text ----

    #write(sketch: Sketch, isNew: boolean): void {
        this.#closeField();
        const field = document.createElement('textarea');
        field.className = 'ex-chart-sketch-field';
        field.rows = 2;
        field.value = isNew || sketch.text === undefined ? '' : sketch.text;
        field.setAttribute('aria-label', this.#host.word(chartWordIds.drawingText));
        this.#writing = { sketch, isNew, field };
        this.#layer.append(field);
        this.#host.paint();
        field.focus({ preventScroll: true });
        field.select();
    }

    #closeField(): void {
        const writing = this.#writing;
        this.#writing = null;
        writing?.field.remove();
    }

    #onFieldKey(event: KeyboardEvent): void {
        // The Enter and the Escape of an input method choose and leave a word, and not the field.
        if (event.isComposing || event.key === 'Process') {
            return;
        }
        if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            const id = this.#commit();
            if (id !== null) {
                this.choose(id);
            } else {
                this.#host.focusPlots();
            }
        } else if (event.key === 'Escape') {
            event.preventDefault();
            this.#escaped = event;
            const id = this.#writing === null || this.#writing.isNew ? null : this.#writing.sketch.id;
            this.#closeField();
            this.#host.paint();
            if (id !== null) {
                this.choose(id);
            } else {
                this.#host.focusPlots();
            }
        }
    }

    // Takes what is written: a new note left empty is none, and one that has a text keeps it. The Sketch it is of, or `null` where there is none.
    #commit(): string | null {
        const writing = this.#writing;
        if (writing === null) {
            return null;
        }
        const { isNew, field } = writing;
        const text = field.value.trim();
        this.#closeField();
        if (isNew) {
            if (text === '') {
                this.#host.paint();
                return null;
            }
            const id = nextSketchId(this.#list);
            this.#change([...this.#list, { ...writing.sketch, id, text }]);
            return id;
        }
        const sketch = this.#list.find(s => s.id === writing.sketch.id);
        if (sketch === undefined) {
            this.#host.paint();
            return null;
        }
        const { text: was = '', ...rest } = sketch;
        if (text === was || (text === '' && sketch.kind === 'note')) {
            this.#host.paint();
        } else {
            this.#replace(text === '' ? rest : { ...rest, text });
        }
        return sketch.id;
    }

    // ---- Drawing ----

    // The list as it is drawn: with what is being drawn, moved or written.
    get #shown(): readonly Sketch[] {
        const grip = this.#grip;
        const list = grip === null ? this.#list : this.#list.map(s => (s.id === grip.was.id ? grip.now : s));
        const fresh = this.#draft !== null ? [this.#draft.sketch] : this.#writing !== null && this.#writing.isNew ? [this.#writing.sketch] : [];
        return [...list, ...fresh];
    }

    /** What a saved picture has of them: the list, without what is being done to it. */
    fileMarkup(): string {
        return sketchesMarkup(placeSketches(this.#space, this.#list, this.#words).placed);
    }

    /** Lays the Sketches out on the chart as it stands, and gives their markup. */
    markup(): string {
        this.#placed = placeSketches(this.#space, this.#shown, this.#words);
        return sketchesMarkup(this.#placed.placed);
    }

    /** Puts the pad's elements over the Sketches as they were last laid out: once their markup stands, because an element that goes takes the keyboard with it. */
    layElements(): void {
        const { stage } = this.#host;
        const active = this.#host.activeElement();
        const held = active !== null && this.#layer.contains(active);
        this.#isLaying = true;
        const isOpen = this.isOpenToHand;
        if (!isOpen) {
            this.#layer.remove();
        } else if (this.#layer.parentElement !== stage) {
            stage.append(this.#layer);
        }
        const shown = !isOpen ? [] : this.#placed.placed.filter(p => this.#list.some(s => s.id === p.sketch.id));
        const stops = this.#putStops(shown);
        const chosen = this.#kind === null ? shown.find(p => p.sketch.id === this.#chosen) : undefined;
        const handles = this.#putHandles(chosen);
        // The ends of the one the keyboard is on are the next stops after it.
        const elements = [this.#says, ...stops.flatMap(stop => (stop.getAttribute('data-ex-sketch') === this.#chosen ? [stop, ...handles] : [stop])),
            ...(this.#writing === null ? [] : [this.#writing.field])];
        elements.forEach((element, i) => {
            const there = this.#layer.children.item(i);
            if (there !== element) {
                this.#layer.insertBefore(element, there);
            }
        });
        this.#putField();
        this.#putSays();
        this.#hearEscape();
        this.#isLaying = false;
        if (held && this.#host.keyboardDropped()) {
            this.#handBack(active);
        }
    }

    // The element that had the keyboard was moved among the others, or went: with its end alone, or with its Sketch.
    #handBack(active: Element): void {
        const stop = this.#chosen === null ? undefined : this.#stops.get(this.#chosen);
        if (active instanceof HTMLElement && this.#layer.isConnected && this.#layer.contains(active)) {
            active.focus({ preventScroll: true });
        } else if (stop === undefined) {
            this.#chosen = null;
            this.#host.focusPlots();
        } else {
            stop.focus({ preventScroll: true });
        }
    }

    #wordOf(kind: SketchKind): string {
        return kindOn(this.#space.scene, kind, this.#host.word);
    }

    get #words(): SketchWords {
        return wordsOn(this.#space.scene, this.#host.word);
    }

    // A stop for the keyboard on each of the list's that is in sight, round what it draws.
    #putStops(shown: readonly PlacedSketch[]): readonly HTMLDivElement[] {
        for (const [id, stop] of this.#stops) {
            if (!shown.some(p => p.sketch.id === id)) {
                stop.remove();
                this.#stops.delete(id);
            }
        }
        return shown.map(own => {
            const { id } = own.sketch;
            const old = this.#stops.get(id);
            const stop = old === undefined ? document.createElement('div') : old;
            if (old === undefined) {
                stop.className = 'ex-chart-sketch-stop';
                stop.tabIndex = 0;
                stop.setAttribute('role', 'button');
                stop.setAttribute('data-ex-sketch', id);
                stop.setAttribute('aria-keyshortcuts', 'Enter Delete');
                this.#stops.set(id, stop);
            }
            stop.setAttribute('aria-label', own.says);
            placeLayer(stop, boundsOf(own));
            return stop;
        });
    }

    // Where the one the keyboard is on is taken hold of. The ends are stops of their own, after it.
    #putHandles(own: PlacedSketch | undefined): readonly HTMLDivElement[] {
        const all = own === undefined ? [] : own.handles;
        const ends = all.filter(h => h.part !== 'whole');
        const [a, b] = ends;
        // Between two ends as near as this there is no room for the middle's.
        const isTight = a !== undefined && b !== undefined && Math.hypot(a.x - b.x, a.y - b.y) < 2 * handleSize;
        const wanted = isTight ? ends : all;
        for (const [part, handle] of this.#handles) {
            if (own === undefined || handle.getAttribute('data-ex-sketch') !== own.sketch.id || !wanted.some(h => h.part === part)) {
                handle.remove();
                this.#handles.delete(part);
            }
        }
        return own === undefined ? [] : wanted.map(({ part, x, y }) => {
            const old = this.#handles.get(part);
            const handle = old === undefined ? document.createElement('div') : old;
            if (old === undefined) {
                handle.className = `ex-chart-sketch-handle ex-chart-sketch-handle-${part}`;
                handle.setAttribute('data-ex-sketch', own.sketch.id);
                handle.setAttribute('data-ex-part', part);
                if (part === 'whole') {
                    handle.setAttribute('aria-hidden', 'true');
                } else {
                    handle.tabIndex = 0;
                    handle.setAttribute('role', 'button');
                }
                this.#handles.set(part, handle);
            }
            if (part !== 'whole') {
                handle.setAttribute('aria-label', this.#host.word(part === 'from' ? chartWordIds.drawingStart : chartWordIds.drawingEnd, own.says));
            }
            placeLayer(handle, { x: x - handleSize / 2, y: y - handleSize / 2, width: handleSize, height: handleSize });
            return handle;
        });
    }

    // The field stands where the text does, or beside the Sketch, and on the chart whole.
    #putField(): void {
        const writing = this.#writing;
        if (writing === null) {
            return;
        }
        const { definition: _, scene, metrics } = this.#space;
        const own = this.#placed.placed.find(p => p.sketch.id === writing.sketch.id);
        const line = this.#host.lineHeight();
        const [width, height] = [Math.min(14 * line, metrics.width), 2.8 * line];
        const text = own === undefined ? undefined : own.texts[0];
        const middle = own === undefined ? undefined : own.handles.find(h => h.part === 'whole');
        const plot = scene.panels[own === undefined ? 0 : own.panel]?.plot;
        const at = text !== undefined && text.ground !== null && own?.sketch.kind === 'note' ? text.ground
            : middle !== undefined ? { x: middle.x - width / 2, y: middle.y + line / 2 } : plot === undefined ? { x: 0, y: 0 } : plot;
        const [x, y] = [Math.max(0, Math.min(metrics.width - width, at.x)), Math.max(0, Math.min(metrics.height - height, at.y))];
        writing.field.style.cssText = `left:${n(x)}px;top:${n(y)}px;width:${n(width)}px;height:${n(height)}px`;
    }

    // How the chosen kind is drawn, at the head of the plots and to a screen reader.
    #putSays(): void {
        const kind = this.#kind;
        const said = kind === null ? '' : this.#host.word(hasTwoEnds(kind) ? chartWordIds.drawBetween : chartWordIds.drawAt);
        if (this.#says.textContent !== said) {
            this.#says.textContent = said;
        }
        const plot = this.#space.scene.panels[0]?.plot;
        if (kind !== null && plot !== undefined) {
            this.#says.style.cssText = `left:${n(plot.x)}px;top:${n(plot.y)}px;max-width:${n(plot.width)}px`;
        }
    }
}

const arrows: ReadonlyMap<string, readonly [right: number, down: number]> = new Map([
    ['ArrowLeft', [-1, 0]], ['ArrowRight', [1, 0]], ['ArrowUp', [0, -1]], ['ArrowDown', [0, 1]],
] as const);

const handleOf = (target: EventTarget | null): Element | null => (target instanceof Element ? target.closest('.ex-chart-sketch-handle') : null);

function partOf(target: EventTarget | null): SketchPart {
    const handle = handleOf(target);
    const part = handle === null ? 'whole' : handle.getAttribute('data-ex-part');
    if (part !== 'whole' && part !== 'from' && part !== 'to') {
        throw new Error('Internal: a handle of a Sketch does not say which part it is.');
    }
    return part;
}

// Round everything a Sketch draws but what it writes on the axes, and no thinner than a finger finds.
function boundsOf({ lines, thin, dot, texts }: PlacedSketch): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } {
    const strokes = [...lines, ...thin];
    const grounds = texts.flatMap(t => (t.ground === null ? [] : [t.ground]));
    const xs = [...strokes.flatMap(l => [l.x1, l.x2]), ...grounds.flatMap(g => [g.x, g.x + g.width]), ...(dot === null ? [] : [dot.x])];
    const ys = [...strokes.flatMap(l => [l.y1, l.y2]), ...grounds.flatMap(g => [g.y, g.y + g.height]), ...(dot === null ? [] : [dot.y])];
    const [left, right, top, foot] = [Math.min(...xs) - slip, Math.max(...xs) + slip, Math.min(...ys) - slip, Math.max(...ys) + slip];
    return { x: left, y: top, width: right - left, height: foot - top };
}
