// A 3D surface in the DOM (ADR-0274, ADR-0370 section 1): ExChart's Script Core builds the elements inside
// the instance root to the DOM contract ExSurface.razor writes, so ex-chart.css and layer 3 read both alike.
// It is turned by dragging or with the arrow keys, zoomed with the wheel or + and -, and panned with Shift or
// the right button; two fingers zoom and move it, and one that goes up or down scrolls the page. The tooltip names
// the point nearest the pointer, or the one the keys are at, with lines from it to the floor and the walls, and a
// click on a tenor or a strike draws that slice as a 2D chart beside the surface, where its values are read exactly;
// with Ctrl or Cmd held it is laid over those drawn (ADR-0969).
//
// The Razor component needed a script entry to project the surface while it turns (ADR-0255); here the
// projection runs where the pointer is heard, with no round trip. It holds no view state of the Consumer's
// (ADR-0272): the view and the slice are raised when a gesture ends and taken back as options, in the data's
// terms. A gesture begun against one surface is ended unreported when another is drawn (spine rule 6).
import { densityText, type GridDensity } from '@ex-grid/core';
import { appearanceOf } from '../appearance';
import type { ChartDefinition } from '../definition';
import { contourNotes } from '../contours';
import { defined, elementAt } from '../must';
import { roundToDigits } from '../numbers';
import { sliced, SurfaceDefinition, surfaceSides, type SurfaceSide, type SurfaceSlice, type SurfaceView } from '../surface';
import { measuredQuotes, surfaceFigures, surfaceMesh, surfaceSlicePath, surfaceSummary, valueAt, type MeasuredQuote, type SurfaceMesh } from '../surface-mesh';
import { tooltipAt } from './chart-drawing';
import { checkedChartChrome, type ChartChrome } from './chart-chrome';
import { ChartElement } from './chart-element';
import { fileName, fileNotes, mediaType, paintPng, save, type ChartFileFormat, type SvgFile } from './chart-files';
import { fingersAt, type Pixel } from './chart-gestures';
import { chartWord, chartWordIds, type ChartLabel } from './chart-words';
import { contoursOf, drawContours, type Contours } from './contour-drawing';
import { stylesheetName, stylesheetStamp } from './shipped-stylesheet';
import { dropSelection, refuseSelection } from './page-text';
import { clamp, drawSurface, mostElements, nearest, sliceAxisAt, surfaceModel, type DrawnSlice, type DrawnSurfacePoint, type Screen, type SurfaceDrawing, type SurfaceModel } from './surface-drawing';
import { CanvasPen, SurfaceInks, SvgPen } from './surface-pens';
import { firstRead, slicedNext, steppedTo } from './surface-reading';
import { SurfaceToolbar, type SurfaceCommand } from './surface-toolbar';
import { n } from './svg-markup';
import { setText } from './set-text';
import { drawTable, tableBlock, type TableCell, type TableContent } from './table-block';

/** What a 3D surface is drawn from, and what it raises. */
export interface SurfaceOptions {
    /** The surface, in the data's terms. */
    readonly definition: SurfaceDefinition;
    /** Its width in CSS pixels: 640 when not given. Geometry is an option, never only a stylesheet value (ADR-0027). */
    readonly width?: number;
    /** Its height in CSS pixels, which the slice's chart beside it shares: 420 when not given. */
    readonly height?: number;
    /** The width of the slice's chart, in CSS pixels: 420 when not given. */
    readonly sliceWidth?: number;
    /** The density the font size is resolved from, as a grid's is (ADR-0028): `standard` when not given. */
    readonly density?: GridDensity;
    /** The surface's title, which opens its accessible summary. */
    readonly title?: string;
    /** A sentence the accessible summary ends with. */
    readonly description?: string;
    /** The view, taken back from `onViewChanged`; `null` or not given is the one the definition is first seen at. */
    readonly view?: SurfaceView | null;
    /** Raised when the user ends a turn, a zoom or a pan, or turns to the contour map or from it, with the view it left (ADR-0272). */
    readonly onViewChanged?: (view: SurfaceView) => void;
    /** The slice drawn beside the surface, taken back from `onSliceChanged`; `null` or not given draws those the definition says, none where it says none. */
    readonly slice?: SurfaceSlice | null;
    /** Raised when the user clicks a tenor or a strike, with the slice it names (ADR-0274). A page that takes one slice is offered no others to lay over it. */
    readonly onSliceChanged?: (slice: SurfaceSlice) => void;
    /** The slices drawn beside the surface in one chart, all on one axis, taken back from `onSlicesChanged` (ADR-0969): in place of `slice`, never beside it. `null` or not given draws those the definition says; `[]` none. */
    readonly slices?: readonly SurfaceSlice[] | null;
    /** Raised when the user clicks a tenor or a strike, or with Ctrl or Cmd held adds one or takes one away, with every slice then drawn (ADR-0969). */
    readonly onSlicesChanged?: (slices: readonly SurfaceSlice[]) => void;
    /** The name a saved file takes, without its extension; the title when not set, then `surface` (ADR-0282). */
    readonly fileName?: string;
    /** The Consumer's words for ExChart's own (ADR-0370 section 10); `japaneseChartWords` for Japanese. */
    readonly label?: ChartLabel;
    /** What draws the surface's toolbar, and the toolbar and the menu of the slices' chart, in place of the built-in markup (ADR-0390, ADR-0969): the Chrome a chart takes. */
    readonly chrome?: ChartChrome;
}

/** How far, in CSS pixels, the pointer may be from a point and still read it. */
const reach = 32;

/** How far a press may move and still be a click, not a turn; and a finger's, which is never as still. */
const clickSlop = 4;
const tapSlop = 10;

/** How far in and out a surface is zoomed. */
const [leastZoom, mostZoom] = [0.5, 8];

/** How far a drag turns the surface: a whole turn for a drag the box's height, either way (as Plotly's turntable and three.js's OrbitControls do). */
const turnPerHeight = 360;

/** How far one wheel step of 100 pixels zooms; the wheel zooms in proportion to how far it moved. */
const wheelZoom = Math.log(1.1) / 100;

const svgNs = 'http://www.w3.org/2000/svg';

/** How many raised views wait to be taken back before the oldest is forgotten. */
const raisedKept = 64;

interface Drag {
    readonly id: number;
    readonly x: number;
    readonly y: number;
    readonly view: SurfaceView;
    readonly pan: boolean;
    readonly version: number;
    moved: boolean;
}

// Two fingers on the surface: which, how they stood as the second came down, the view then, and where its middle was drawn.
interface Pinch {
    readonly fingers: readonly [number, number];
    readonly from: { readonly between: Pixel; readonly apart: number };
    readonly view: SurfaceView;
    readonly centre: Screen;
}

// The point read, where its tooltip stands, and whether the pointer is at it, a finger was put on it or the keys are at it.
interface Tip {
    readonly k: number;
    readonly x: number;
    readonly y: number;
    readonly by: 'pointer' | 'finger' | 'keys';
}

/** The sides a surface is turned to by a button, each with the button's word and its class. */
const sideButtons: readonly (readonly [side: SurfaceSide, id: string, cls: string])[] = [
    ['front', chartWordIds.viewFront, 'ex-chart-surface-front'], ['side', chartWordIds.viewSide, 'ex-chart-surface-side'], ['above', chartWordIds.viewAbove, 'ex-chart-surface-above'],
];

/** An angle brought into (-180, 180]. */
function turn(degrees: number): number {
    const d = ((degrees % 360) + 360) % 360;
    return d > 180 ? d - 360 : d;
}

const sameView = (a: SurfaceView, b: SurfaceView): boolean =>
    a.yaw === b.yaw && a.pitch === b.pitch && a.zoom === b.zoom && a.panX === b.panX && a.panY === b.panY && a.flat === b.flat && a.difference === b.difference;

const sameSlice = (a: SurfaceSlice, b: SurfaceSlice): boolean => a.axis === b.axis && a.value === b.value;

const sameSlices = (a: readonly SurfaceSlice[] | null, b: readonly SurfaceSlice[] | null): boolean =>
    a === b || (a !== null && b !== null && a.length === b.length && a.every((s, i) => sameSlice(s, elementAt(b, i))));

// A view as it is raised: to a hundredth of a degree and a ten-thousandth of the zoom and the box, as the
// Razor component rounds it, so a view taken back and raised again is the same view.
const rounded = (v: SurfaceView): SurfaceView => Object.freeze({
    yaw: roundToDigits(v.yaw, 2), pitch: roundToDigits(v.pitch, 2), zoom: roundToDigits(v.zoom, 4),
    panX: roundToDigits(v.panX, 4), panY: roundToDigits(v.panY, 4), ...(v.flat === undefined ? {} : { flat: v.flat }), ...(v.difference === undefined ? {} : { difference: v.difference }),
});

const sameTakenView = (a: SurfaceView | null, b: SurfaceView | null): boolean =>
    a === b || (a !== null && b !== null && sameView(a, b));

const nameOr = (title: string, fallback: string): string => (title.trim() === '' ? fallback : title);

const blank = (text: string | undefined): text is undefined => text === undefined || text.trim() === '';

// What a surface of many faces is painted on: the canvas between what stands behind it and what stands over it, and the colours it is painted in.
interface Painted {
    readonly under: SVGSVGElement;
    readonly canvas: HTMLCanvasElement;
    readonly to: CanvasRenderingContext2D;
    readonly inks: SurfaceInks;
    readonly stop: () => void;
}

/** A 3D surface drawn into an element, which becomes its instance root. */
export class SurfaceElement {
    readonly #root: HTMLElement;
    #options: SurfaceOptions;
    #destroyed = false;

    // What the user changed, as last taken from an option or a gesture.
    #view: SurfaceView;
    #held: SurfaceView;
    // The view the definition is first seen at, rounded as one raised is.
    #first: SurfaceView;
    // The views raised and not yet taken back, oldest first: an echo of any of them is not the Consumer's own
    // view, however late it arrives (spine rule 6).
    #raised: SurfaceView[] = [];
    // The slices drawn, or `null` for those the definition says; and whether a click adds to them (ADR-0969).
    #slices: readonly SurfaceSlice[] | null = null;
    #isAdding = false;
    #taken: { readonly view: SurfaceView | null; readonly slices: readonly SurfaceSlice[] | null } | undefined;

    // The difference last shown, and the surface it is of.
    #less: { readonly of: SurfaceDefinition; readonly definition: SurfaceDefinition } | undefined;
    // The mesh and what it was built from.
    #builtFrom: readonly unknown[] = [];
    #mesh: SurfaceMesh | undefined;
    // The quoted points it has a place for, each with the surface's height there.
    #quotes: readonly MeasuredQuote[] = [];
    // The mesh with its colours cut, once it is seen turned.
    #model: SurfaceModel | undefined;
    // Its contours, once it is seen flat (ADR-0948).
    #contours: Contours | undefined;
    #summary = '';
    #version = 0;
    #drawnSlices: readonly DrawnSlice[] = [];
    #sliceChart: { readonly definition: ChartDefinition; readonly title: string } | undefined;
    #sliceNotes: readonly string[] = [];
    #sliceFrom: readonly unknown[] = [];
    // The colour keys of the slices compared, in the order they were added: one taken away leaves the others the colours they had (ADR-0936).
    #compared: readonly string[] = [];

    // The pointer.
    #drawing: SurfaceDrawing | null = null;
    #drawnFrom: readonly unknown[] = [];
    #drag: Drag | null = null;
    // The fingers on the box, where each is, and what two of them do.
    readonly #fingers = new Map<number, Pixel>();
    #pinch: Pinch | null = null;
    #tip: Tip | null = null;
    // The point last read, where the keys begin.
    #lastRead: number | null = null;
    #tableOpen = false;

    // The elements.
    readonly #notice: HTMLDivElement;
    readonly #toolbar: SurfaceToolbar;
    readonly #row: HTMLDivElement;
    readonly #stage: HTMLDivElement;
    readonly #box: HTMLDivElement;
    readonly #svg: SVGSVGElement;
    #markup = '';
    // The guides of the point read, over the drawing (ADR-0969), and what the keys read, for a screen reader.
    readonly #guides: SVGSVGElement;
    #guidesMarkup = '';
    readonly #said: HTMLDivElement;
    // A surface of many faces is painted between what stands behind it and what stands over it.
    #painted: Painted | null = null;
    #underMarkup = '';
    #tooltip: HTMLDivElement | null = null;
    #tooltipShape = '';
    #sliceBlock: HTMLDivElement | null = null;
    #sliceHandle: ChartElement | null = null;
    #notes: HTMLUListElement | null = null;
    #notesShape = '';
    // The surface's own table, then those of the one it is compared with and of the points it is held against.
    readonly #tableBlocks: HTMLDivElement[] = [];
    #tableShape = '';
    #tableOf: SurfaceDefinition | undefined;
    readonly #unlisten: readonly (() => void)[];

    constructor(root: HTMLElement, options: SurfaceOptions) {
        this.#root = root;
        this.#options = SurfaceElement.#checked(options);
        this.#view = this.#options.definition.firstView;
        this.#first = rounded(this.#view);
        this.#held = this.#first;

        root.replaceChildren();
        root.classList.add('ex-chart', 'ex-chart-surface');
        this.#notice = document.createElement('div');
        this.#notice.setAttribute('data-ex-notice', 'stylesheet');
        this.#notice.setAttribute('data-ex-stylesheet', stylesheetName);
        this.#notice.setAttribute('data-ex-stamp', stylesheetStamp);
        this.#notice.style.display = 'none';
        this.#row = document.createElement('div');
        this.#row.className = 'ex-chart-surface-row';
        this.#stage = document.createElement('div');
        this.#stage.className = 'ex-chart-stage';
        this.#box = document.createElement('div');
        this.#box.className = 'ex-chart-surface-box';
        this.#box.tabIndex = 0;
        this.#box.setAttribute('role', 'img');
        this.#svg = document.createElementNS(svgNs, 'svg');
        this.#svg.setAttribute('class', 'ex-chart-surface-svg');
        this.#svg.setAttribute('aria-hidden', 'true');
        this.#guides = document.createElementNS(svgNs, 'svg');
        this.#guides.setAttribute('class', 'ex-chart-surface-guides');
        this.#guides.setAttribute('aria-hidden', 'true');
        this.#box.append(this.#svg, this.#guides);
        this.#said = document.createElement('div');
        this.#said.className = 'ex-chart-surface-said';
        this.#said.setAttribute('role', 'status');
        this.#stage.append(this.#box, this.#said);
        this.#row.append(this.#stage);
        root.append(this.#notice, this.#row);
        this.#toolbar = new SurfaceToolbar(this.#row);

        const unlisten: (() => void)[] = [];
        const listen = <K extends keyof HTMLElementEventMap>(target: HTMLElement, type: K, handle: (event: HTMLElementEventMap[K]) => void,
            passive = true): void => {
            target.addEventListener(type, handle, { passive });
            unlisten.push(() => { target.removeEventListener(type, handle); });
        };
        const box = this.#box;
        listen(box, 'pointerdown', e => { this.#onDown(e); });
        listen(box, 'mousedown', dropSelection);
        listen(box, 'selectstart', refuseSelection, false);
        listen(box, 'pointermove', e => { this.#onMove(e); });
        listen(box, 'pointerup', e => { this.#onUp(e); });
        listen(box, 'pointercancel', e => { this.#onCancel(e); });
        listen(box, 'pointerleave', e => { this.#onLeave(e); });
        listen(box, 'blur', () => { this.#onBlur(); });
        listen(box, 'keydown', e => { this.#onKey(e); }, false);
        listen(box, 'wheel', e => { this.#onWheel(e); }, false);
        listen(box, 'contextmenu', e => { this.#onMenu(e); }, false);
        // What two fingers do is the surface's, and is kept from the page, which one of them may scroll.
        for (const type of ['touchstart', 'touchmove'] as const) {
            listen(box, type, e => {
                if (this.#pinch !== null && e.cancelable) {
                    e.preventDefault();
                }
            }, false);
        }
        this.#unlisten = unlisten;
        this.#take(this.#options);
        this.#rebuild();
        // A surface its Chrome cannot draw is not made: what it attached is taken back, and the error thrown on.
        try {
            this.#paint();
        } catch (error) {
            this.destroy();
            throw error;
        }
    }

    /** Takes the options again, whole: what did not change costs nothing. */
    update(options: SurfaceOptions): void {
        this.#alive();
        this.#options = SurfaceElement.#checked(options);
        this.#take(this.#options);
        this.#rebuild();
        this.#paint();
    }

    /** Stops the surface: it hears nothing more and empties its element. */
    destroy(): void {
        if (this.#destroyed) {
            return;
        }
        this.#destroyed = true;
        for (const stop of this.#unlisten) {
            stop();
        }
        this.#toolbar.destroy();
        this.#sliceHandle?.destroy();
        this.#sliceHandle = null;
        this.#painted?.stop();
        this.#painted = null;
        this.#root.replaceChildren();
        this.#root.classList.remove('ex-chart', 'ex-chart-surface');
        this.#root.style.removeProperty('font-size');
        this.#root.style.removeProperty('--ex-chart-line-height');
    }

    /**
     * The drawing as it stands — turned, zoomed and panned as the user left it — with its Notes under it (ADR-0257), as SVG
     * text that carries its size and its colours resolved, for a file (ADR-0282): painted off the page, it has no stylesheet
     * to read. `undefined` once the surface is destroyed.
     */
    svgText(): string | undefined {
        return this.#file()?.text;
    }

    #file(): SvgFile | undefined {
        if (this.#destroyed) {
            return undefined;
        }
        const width = this.#width;
        const font = densityText(this.#density);
        const notes = fileNotes(this.#notesShown(), { width, height: this.#height, fontSize: font.fontSizePx, lineHeight: Math.ceil(font.fontSizePx * 1.4) },
            text => font.textWidthPx(text), [['style', `fill:${getComputedStyle(this.#notes ?? this.#root).color}`]]);
        const height = this.#height + notes.height;
        const drawing = this.#drawing;
        if (drawing === null) {
            throw new Error('Internal: a surface is saved before it is drawn.');
        }
        // One painted on a canvas is written as elements for the file, beside the drawing while its colours are read.
        const svg = this.#painted === null ? this.#svg : document.createElementNS(svgNs, 'svg');
        if (svg !== this.#svg) {
            svg.setAttribute('class', 'ex-chart-surface-svg ex-chart-surface-inks');
            svg.innerHTML = whole(drawing);
            this.#box.append(svg);
        }
        const copy = svg.cloneNode(true);
        if (!(copy instanceof SVGSVGElement)) {
            throw new Error('Internal: a copy of the surface\'s drawing is not an SVG element.');
        }
        copy.setAttribute('xmlns', svgNs);
        copy.setAttribute('width', n(width));
        copy.setAttribute('height', n(height));
        copy.setAttribute('viewBox', `0 0 ${n(width)} ${n(height)}`);
        copy.removeAttribute('aria-hidden');
        copy.removeAttribute('class');
        const rootStyle = getComputedStyle(svg);
        const background = getComputedStyle(this.#root).backgroundColor;
        copy.setAttribute('style', `font-family:${rootStyle.fontFamily};font-size:${rootStyle.fontSize}`);
        const from = svg.querySelectorAll('*');
        const to = copy.querySelectorAll('*');
        const properties = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-linecap', 'opacity', 'paint-order', 'stroke-linejoin', 'font-weight'];
        // What an element looks like is said by its class and its group's, so elements of one class are read once: a surface may have thousands.
        const read = new Map<string, string>();
        from.forEach((element, k) => {
            const key = `${element.tagName} ${String(element.getAttribute('class'))} ${String(element.parentElement?.getAttribute('class'))}`;
            const known = read.get(key);
            const computed = known === undefined ? getComputedStyle(element) : null;
            const style = computed === null ? known : properties.map(p => `${p}:${computed.getPropertyValue(p)}`).join(';');
            const target = to.item(k);
            if (style !== undefined) {
                read.set(key, style);
                target.setAttribute('style', style);
            }
            target.removeAttribute('class');
            target.removeAttribute('data-ex-node');
        });
        if (svg !== this.#svg) {
            svg.remove();
        }
        // A file has no page behind it: the background is drawn, so a PNG is not transparent (ADR-0282).
        const backdrop = document.createElementNS(svgNs, 'rect');
        backdrop.setAttribute('width', n(width));
        backdrop.setAttribute('height', n(height));
        backdrop.setAttribute('style', `fill:${background}`);
        copy.prepend(backdrop);
        const end = '</svg>';
        const text = new XMLSerializer().serializeToString(copy);
        return { text: `${text.slice(0, -end.length)}${notes.markup}${end}`, height };
    }

    /**
     * Saves the drawing as it stands as an SVG or a PNG file, the PNG painted from that SVG at the screen's
     * Device Pixel (ADR-0282). One call is one save. False for a CSV — a surface's values are read in "View as
     * table" — and once the surface is destroyed.
     */
    async download(format: ChartFileFormat): Promise<boolean> {
        const file = format === 'csv' ? undefined : this.#file();
        if (file === undefined) {
            return false;
        }
        const { title } = this.#options;
        const name = fileName(this.#options.fileName, blank(title) ? 'surface' : title, format);
        if (format === 'svg') {
            save(name, mediaType(format), file.text);
        } else {
            save(name, mediaType(format), await paintPng(file.text, this.#width, file.height));
        }
        return true;
    }

    // ---- Options ----

    static #checked(options: SurfaceOptions): SurfaceOptions {
        // An untyped caller's options are checked here, at the boundary (CONVENTIONS.md).
        const { definition, width, height, sliceWidth, onViewChanged, slice, onSliceChanged, slices, onSlicesChanged, label, chrome }: {
            readonly definition?: unknown; readonly width?: unknown; readonly height?: unknown; readonly sliceWidth?: unknown;
            readonly onViewChanged?: unknown; readonly slice?: unknown; readonly onSliceChanged?: unknown; readonly slices?: unknown; readonly onSlicesChanged?: unknown; readonly label?: unknown;
            readonly chrome?: unknown;
        } = options;
        if (!(definition instanceof SurfaceDefinition)) {
            throw new TypeError('An ExSurface is given its definition, a SurfaceDefinition.');
        }
        for (const [name, value] of [['width', width], ['height', height], ['sliceWidth', sliceWidth]] as const) {
            if (value !== undefined && !(typeof value === 'number' && Number.isFinite(value) && value > 0)) {
                throw new RangeError(`An ExSurface's ${name} is a finite, positive number of CSS pixels. (${name}: ${typeof value === 'number' ? String(value) : `a ${typeof value}`})`);
            }
        }
        for (const [name, value] of [['onViewChanged', onViewChanged], ['onSliceChanged', onSliceChanged], ['onSlicesChanged', onSlicesChanged], ['label', label]] as const) {
            if (value !== undefined && typeof value !== 'function') {
                throw new TypeError(`An ExSurface's ${name} is a function.`);
            }
        }
        if (((slice !== undefined && slice !== null) || onSliceChanged !== undefined) && ((slices !== undefined && slices !== null) || onSlicesChanged !== undefined)) {
            throw new TypeError('An ExSurface is given one slice, with slice and onSliceChanged, or several, with slices and onSlicesChanged, never both (ADR-0969).');
        }
        checkedChartChrome(chrome);
        return options;
    }

    // Taken back as plain options (ADR-0272): an option that changed replaces what the user last did; one
    // that did not leaves it. A view raised here comes back as an echo, equal to what is held, and leaves the
    // view where the keys and the drags left it, unrounded.
    #take(options: SurfaceOptions): void {
        const view = options.view === undefined ? null : options.view;
        const { slice, slices: several } = options;
        const slices = slice !== undefined && slice !== null ? sliced([slice]) : several === undefined || several === null ? null : sliced(several);
        const taken = this.#taken;
        const { firstView } = options.definition;
        const first = rounded(firstView);
        // A definition first seen another way turns a surface that nobody has turned.
        const isFirst = taken !== undefined && view === null && sameView(this.#held, this.#first) && !sameView(first, this.#first);
        this.#first = first;
        if (taken === undefined || isFirst || !sameTakenView(taken.view, view)) {
            const next = view === null ? first : rounded(view);
            const echoed = this.#raised.findIndex(v => sameView(v, next));
            if (echoed >= 0) {
                this.#raised.splice(0, echoed + 1);
            } else if (taken === undefined || !sameView(next, this.#held)) {
                this.#view = view === null ? firstView : view;
                this.#held = next;
                this.#raised = [];
                this.#drag = null;
                this.#pinch = null;
                this.#tip = null;
            }
        }
        if (taken === undefined || !sameSlices(taken.slices, slices)) {
            this.#slices = slices;
        }
        this.#taken = { view, slices };
    }

    // The slices drawn: the user's or the Consumer's, or those the definition says.
    get #open(): readonly SurfaceSlice[] {
        return this.#slices === null ? this.#options.definition.slices : this.#slices;
    }

    // Whether slices may be laid over one another: a page that takes one back is told of one.
    get #isSeveral(): boolean {
        const { slice, onSliceChanged } = this.#options;
        return onSliceChanged === undefined && (slice === undefined || slice === null);
    }

    get #width(): number {
        const { width = 640 } = this.#options;
        return width;
    }

    get #height(): number {
        const { height = 420 } = this.#options;
        return height;
    }

    get #sliceWidth(): number {
        const { sliceWidth = 420 } = this.#options;
        return sliceWidth;
    }

    get #density(): GridDensity {
        const { density = 'standard' } = this.#options;
        return density;
    }

    get #flat(): boolean {
        const { flat = this.#definition.flat } = this.#view;
        return flat;
    }

    // Whether it is seen as its difference from the surface it is compared with (ADR-0968).
    get #isDifference(): boolean {
        const { compared, difference: first } = this.#options.definition;
        const { difference = first } = this.#view;
        return compared !== undefined && difference;
    }

    // The surface shown: the Consumer's, or its difference from the one it is compared with, a surface of its own.
    get #definition(): SurfaceDefinition {
        const given = this.#options.definition;
        if (!this.#isDifference) {
            return given;
        }
        if (this.#less === undefined || this.#less.of !== given) {
            const definition = given.differenceSurface();
            if (definition === undefined) {
                throw new Error('Internal: a surface compared with none is shown as its difference.');
            }
            this.#less = { of: given, definition };
        }
        return this.#less.definition;
    }

    #word(id: string, ...args: readonly string[]): string {
        return chartWord(id, this.#options.label, ...args);
    }

    #alive(): void {
        if (this.#destroyed) {
            throw new Error('This surface was destroyed; create another.');
        }
    }

    #rebuild(): void {
        const o = this.#options;
        const flat = this.#flat;
        const definition = this.#definition;
        const builtFrom = [definition, this.#width, this.#height, o.title, o.description, flat];
        if (!builtFrom.every((v, i) => v === this.#builtFrom[i])) {
            if (this.#builtFrom[0] !== definition || this.#mesh === undefined) {
                this.#mesh = surfaceMesh(definition);
                this.#quotes = measuredQuotes(definition, this.#mesh);
                this.#contours = undefined;
                this.#model = undefined;
            }
            if (flat && this.#contours === undefined) {
                this.#contours = contoursOf(definition, this.#mesh);
            }
            if (!flat && this.#model === undefined) {
                this.#model = surfaceModel(definition, this.#mesh);
            }
            this.#builtFrom = builtFrom;
            const said = `${surfaceSummary(definition, o.title, undefined, flat)} ${surfaceFigures(definition)}`;
            this.#summary = blank(o.description) ? said : `${said} ${o.description}`;
            // A gesture begun against another surface ends unreported, and the point read on it is gone.
            this.#version += 1;
            this.#drag = null;
            this.#pinch = null;
            this.#tip = null;
            this.#lastRead = null;
        }
        this.#buildSlices();
    }

    // The slices, in the data's terms: one the surface does not hold is said, not drawn (ADR-0272).
    #buildSlices(): void {
        const definition = this.#definition;
        const slices = this.#open;
        const [was, open, label] = this.#sliceFrom;
        if (was === definition && open === slices && label === this.#options.label) {
            return;
        }
        this.#sliceFrom = [definition, slices, this.#options.label];
        const keys = slices.map(s => definition.sliceKeys(s).colour);
        // Slices that share none with those compared before are another comparison.
        const kept = keys.some(k => this.#compared.includes(k)) ? this.#compared : [];
        this.#compared = [...kept, ...keys.filter(k => !kept.includes(k))];
        const [alone] = this.#compared.length > 1 ? [undefined] : slices;
        const drawn = definition.sliceChart(alone === undefined ? slices : alone);
        const chart = drawn === undefined || alone !== undefined ? drawn : drawn.withFirstKeys(this.#compared.map(colour => ({ colour })));
        const looks = chart === undefined || alone !== undefined ? undefined : appearanceOf(chart).looks;
        const runs = slices.map(s => surfaceSlicePath(definition, s));
        this.#sliceChart = chart === undefined ? undefined : { definition: chart, title: alone === undefined ? definition.sliceTitle(slices) : defined(chart.series[0], 'the slice\'s line').name };
        this.#drawnSlices = runs.map((of, i) => {
            const look = looks?.get(elementAt(keys, i));
            return { runs: of, colour: look === undefined ? null : look.colour };
        });
        this.#sliceNotes = slices.flatMap(({ axis: held, value }, i) => {
            const axis = held === 'x' ? definition.x : definition.y;
            const isHeld = definition.isMesh ? elementAt(runs, i).length > 0 : axis.indexOf(value) >= 0;
            return isHeld ? [] : [this.#word(definition.isMesh ? chartWordIds.noSliceOnMesh : chartWordIds.noSliceOnGrid, nameOr(axis.title, held), axis.writeValue(value))];
        });
    }

    // ---- The pointer and the keys (ADR-0274) ----

    #redraw(): void {
        const density = this.#density;
        const contours = this.#flat ? this.#contours : undefined;
        const model = this.#flat ? undefined : this.#model;
        const from = [contours, model, contours === undefined ? this.#view : null, this.#drawnSlices, this.#width, this.#height, density];
        if (this.#drawing !== null && from.every((v, i) => v === this.#drawnFrom[i])) {
            return;
        }
        this.#drawnFrom = from;
        let drawing: SurfaceDrawing;
        if (contours !== undefined && this.#mesh !== undefined) {
            drawing = drawContours(this.#mesh, contours, this.#drawnSlices, this.#width, this.#height, densityText(density));
        } else if (model === undefined) {
            throw new Error('Internal: the surface is drawn before what it is drawn from is built.');
        } else {
            drawing = drawSurface(model, this.#view, this.#drawnSlices, this.#width, this.#height, densityText(density));
        }
        this.#drawing = drawing;
        const svg = this.#svg;
        this.#sized(svg);
        this.#sized(this.#guides);
        const painted = model !== undefined && drawing.paint !== null && model.mesh.faces.length > mostElements ? this.#canvas() : null;
        if (painted === null) {
            this.#painted?.stop();
            this.#painted = null;
        } else {
            this.#sized(painted.under);
            if (drawing.under !== this.#underMarkup) {
                this.#underMarkup = drawing.under;
                painted.under.innerHTML = drawing.under;
            }
            this.#paintCanvas();
        }
        const markup = painted === null ? whole(drawing) : drawing.over;
        if (markup !== this.#markup) {
            this.#markup = markup;
            svg.innerHTML = markup;
        }
        // Zoomed into, points that stood too close together to be marked may be marked.
        this.#paintNotes();
    }

    #sized(svg: SVGSVGElement): void {
        svg.setAttribute('width', n(this.#width));
        svg.setAttribute('height', n(this.#height));
        svg.setAttribute('viewBox', `0 0 ${n(this.#width)} ${n(this.#height)}`);
    }

    // The canvas a surface of many faces is painted on, made when one is first drawn; `null` where the browser gives none, and it is drawn as elements.
    #canvas(): Painted | null {
        if (this.#painted !== null) {
            return this.#painted;
        }
        const canvas = document.createElement('canvas');
        const to = canvas.getContext('2d');
        const view = this.#root.ownerDocument.defaultView;
        if (to === null || view === null) {
            return null;
        }
        canvas.className = 'ex-chart-surface-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        const under = document.createElementNS(svgNs, 'svg');
        under.setAttribute('class', 'ex-chart-surface-svg ex-chart-surface-under');
        under.setAttribute('aria-hidden', 'true');
        const probes = document.createElementNS(svgNs, 'svg');
        probes.setAttribute('class', 'ex-chart-surface-inks');
        probes.setAttribute('aria-hidden', 'true');
        const inks = new SurfaceInks(probes.appendChild(document.createElementNS(svgNs, 'g')));
        this.#box.prepend(under, canvas, probes);
        // Painted again when a colour of the page's has become another, once for all that change together, and when the browser reports another Device
        // Pixel (ADR-0090).
        let frame: number | undefined;
        const again = (): void => {
            inks.forget();
            frame ??= view.requestAnimationFrame(() => {
                frame = undefined;
                this.#paintCanvas();
            });
        };
        probes.addEventListener('transitionrun', again);
        const queries = ['(prefers-color-scheme: dark)', '(forced-colors: active)'].map(q => view.matchMedia(q));
        queries.forEach(q => { q.addEventListener('change', again); });
        let pixels: MediaQueryList | undefined;
        const watch = (): void => {
            pixels?.removeEventListener('change', moved);
            pixels = view.matchMedia(`(resolution: ${String(view.devicePixelRatio)}dppx)`);
            pixels.addEventListener('change', moved);
        };
        const moved = (): void => {
            watch();
            this.#paintCanvas();
        };
        watch();
        this.#underMarkup = '';
        this.#painted = {
            under, canvas, to, inks,
            stop: () => {
                if (frame !== undefined) {
                    view.cancelAnimationFrame(frame);
                }
                pixels?.removeEventListener('change', moved);
                queries.forEach(q => { q.removeEventListener('change', again); });
                under.remove();
                canvas.remove();
                probes.remove();
            },
        };
        return this.#painted;
    }

    #paintCanvas(): void {
        const painted = this.#painted;
        const drawing = this.#drawing;
        const view = this.#root.ownerDocument.defaultView;
        if (painted === null || drawing === null || drawing.paint === null || view === null) {
            return;
        }
        const { canvas, to, inks } = painted;
        const ratio = view.devicePixelRatio;
        const [wide, high] = [Math.round(this.#width * ratio), Math.round(this.#height * ratio)];
        if (canvas.width !== wide || canvas.height !== high) {
            canvas.width = wide;
            canvas.height = high;
            canvas.style.cssText = `width:${n(this.#width)}px;height:${n(this.#height)}px`;
        }
        to.setTransform(ratio, 0, 0, ratio, 0, 0);
        to.clearRect(0, 0, this.#width, this.#height);
        drawing.paint(new CanvasPen(to, drawing.xy, inks.inkOf));
    }

    #nearest(x: number, y: number): DrawnSurfacePoint | null {
        return this.#drawing === null ? null : this.#drawing.pick(x, y, reach);
    }

    // The point read in the tooltip changes only when the pointer comes nearer another (ADR-0255).
    #point(point: DrawnSurfacePoint | null, x: number, y: number, by: Tip['by'] = 'pointer'): void {
        const tip = point === null || (this.#quoteAt(point.k) === null && this.#definition.node(point.k)[2] === null) ? null : { k: point.k, x, y, by };
        if (tip?.k === this.#tip?.k && tip?.by === this.#tip?.by) {
            return;
        }
        this.#tip = tip;
        if (tip !== null && this.#quoteAt(tip.k) === null) {
            this.#lastRead = tip.k;
        }
        this.#paintTooltip();
    }

    // The quoted point a drawn point is, counted after the surface's own, or `null` where it is one of those (ADR-0968).
    #quoteAt(k: number): MeasuredQuote | null {
        const { nodeCount } = this.#definition;
        return k < nodeCount ? null : elementAt(this.#quotes, k - nodeCount);
    }

    // The positions are the event's offsets on the box itself: the drawing takes no pointer events, so the
    // box is always the target.
    #own(event: Event): boolean {
        return event.target === this.#box;
    }

    #onDown(event: PointerEvent): void {
        if (event.pointerType === 'touch' && !this.#flat && this.#own(event)) {
            this.#fingers.set(event.pointerId, { x: event.offsetX, y: event.offsetY });
            if (this.#fingers.size > 1) {
                this.#pinchBegins(event);
                return;
            }
        }
        // One pointer at a time: a second button does not join the gesture.
        if (this.#drag !== null || this.#pinch !== null || (event.button !== 0 && event.button !== 2) || !this.#own(event)) {
            return;
        }
        // Captured first: a pointer the browser does not know throws here and starts no gesture to wait on.
        this.#box.setPointerCapture(event.pointerId);
        this.#drag = {
            id: event.pointerId, x: event.offsetX, y: event.offsetY, view: this.#view, pan: event.shiftKey || event.button === 2,
            moved: false, version: this.#version,
        };
    }

    // A second finger turns the first one's turn into a pinch, from the view it has come to; a third does nothing.
    #pinchBegins(event: PointerEvent): void {
        const [a, b, ...others] = this.#fingers;
        const drawing = this.#drawing;
        if (a === undefined || b === undefined || others.length > 0 || drawing === null) {
            return;
        }
        this.#box.setPointerCapture(event.pointerId);
        this.#drag = null;
        this.#pinch = { fingers: [a[0], b[0]], from: fingersAt(a[1], b[1]), view: this.#view, centre: drawing.centre };
        this.#point(null, 0, 0);
    }

    // What stood between the fingers still does: the surface is as much larger as they are farther apart, and has gone where they have.
    #pinched({ fingers, from, view, centre }: Pinch): void {
        const [a, b] = fingers.map(id => this.#fingers.get(id));
        if (a === undefined || b === undefined) {
            throw new Error('Internal: a pinch has lost one of its fingers.');
        }
        const now = fingersAt(a, b);
        const zoom = clamp(view.zoom * now.apart / from.apart, leastZoom, mostZoom);
        const left = 1 - zoom / view.zoom;
        this.#view = {
            ...view, zoom,
            panX: view.panX + (now.between.x - from.between.x + (from.between.x - centre[0]) * left) / this.#width,
            panY: view.panY + (now.between.y - from.between.y + (from.between.y - centre[1]) * left) / this.#height,
        };
        this.#redraw();
    }

    #onMove(event: PointerEvent): void {
        if (this.#fingers.has(event.pointerId)) {
            this.#fingers.set(event.pointerId, { x: event.offsetX, y: event.offsetY });
        }
        if (this.#pinch !== null) {
            if (this.#pinch.fingers.includes(event.pointerId)) {
                this.#pinched(this.#pinch);
            }
            return;
        }
        const drag = this.#drag;
        if (drag !== null && event.pointerId !== drag.id) {
            return;
        }
        if (drag !== null) {
            const dx = event.offsetX - drag.x;
            const dy = event.offsetY - drag.y;
            const slop = event.pointerType === 'touch' ? tapSlop : clickSlop;
            if (!drag.moved && dx * dx + dy * dy < slop * slop) {
                return;
            }
            drag.moved = true;
            // Seen flat there is nothing to turn: a press that moves is no click, and moves nothing.
            if (this.#flat) {
                return;
            }
            if (drag.pan) {
                this.#view = { ...drag.view, panX: drag.view.panX + dx / this.#width, panY: drag.view.panY + dy / this.#height };
            } else {
                // The surface is held where it was pressed: a drag to the right brings its near side to the
                // right, a drag down tips its top toward the viewer.
                const degrees = turnPerHeight / Math.max(1, this.#height);
                this.#view = { ...drag.view, yaw: turn(drag.view.yaw + dx * degrees), pitch: clamp(drag.view.pitch + dy * degrees, -90, 90) };
            }
            this.#point(null, 0, 0);
            this.#redraw();
            return;
        }
        // A finger reads where it is put down, not where it passes.
        if (!this.#own(event) || event.pointerType === 'touch') {
            return;
        }
        this.#point(this.#nearest(event.offsetX, event.offsetY), event.offsetX, event.offsetY);
    }

    #onUp(event: PointerEvent): void {
        this.#fingers.delete(event.pointerId);
        if (this.#pinch !== null) {
            this.#pinchEnds(this.#pinch, event.pointerId);
            return;
        }
        const pressed = this.#drag;
        if (pressed !== null && event.pointerId !== pressed.id) {
            return;
        }
        this.#drag = null;
        if (pressed === null || pressed.version !== this.#version) {
            return;
        }
        if (pressed.moved) {
            this.#raiseView();
            return;
        }
        if (pressed.pan) {
            return;
        }
        const drawing = this.#drawing;
        const over = this.#nearest(pressed.x, pressed.y);
        if (event.pointerType === 'touch') {
            // A finger has no way to point: it reads the point it is put on, which stays read once it has left.
            this.#point(over, pressed.x, pressed.y, 'finger');
        }
        if (over === null || drawing === null) {
            return;
        }
        // A quoted point stands on no line of the surface's: the click is the surface's point beside it.
        const point = this.#quoteAt(over.k) === null ? over : nearest(drawing.points, pressed.x, pressed.y, reach);
        if (point === null) {
            return;
        }
        // A click slices along the line it fell on: a grid's tenor or strike, or on a mesh the position of
        // the node it fell on, which cuts its triangles (ADR-0311).
        this.#sliceAt(point.k, sliceAxisAt(drawing, point, pressed.x, pressed.y), this.#isAdding || event.ctrlKey || event.metaKey);
    }

    // The gesture is over once one of its fingers has left; the other does nothing more until it is put down again.
    #pinchEnds(pinch: Pinch, finger: number): void {
        if (pinch.fingers.includes(finger)) {
            this.#pinch = null;
            this.#raiseView();
        }
    }

    // The slice through a point, alone, or laid over those drawn, or taken away where it is one of them (ADR-0969): those hold one axis fixed, which one added does too.
    #sliceAt(k: number, along: 'x' | 'y', isAdded: boolean): void {
        const open = this.#open;
        const [first] = open;
        const adds = isAdded && this.#isSeveral && first !== undefined;
        const axis = adds ? first.axis : along;
        const [x, y] = this.#definition.node(k);
        const slice: SurfaceSlice = Object.freeze({ axis, value: axis === 'x' ? x : y });
        const others = adds ? open.filter(s => !sameSlice(s, slice)) : [];
        this.#slices = Object.freeze(adds && others.length < open.length ? others : [...others, slice]);
        if (!adds) {
            this.#compared = [];
        } else if (this.#slices.length === 0) {
            this.#isAdding = false;
        }
        this.#rebuild();
        this.#paint();
        this.#options.onSliceChanged?.(slice);
        this.#options.onSlicesChanged?.(this.#slices);
    }

    #onCancel(event: PointerEvent): void {
        this.#fingers.delete(event.pointerId);
        if (this.#pinch !== null) {
            this.#pinchEnds(this.#pinch, event.pointerId);
            return;
        }
        const drag = this.#drag;
        if (drag !== null && event.pointerId !== drag.id) {
            return;
        }
        this.#drag = null;
        if (drag === null || !drag.moved || drag.version !== this.#version) {
            return;
        }
        if (event.pointerType === 'touch') {
            // The browser took the finger, to scroll the page: what it had turned by then was no turn.
            this.#view = drag.view;
            this.#redraw();
            return;
        }
        this.#raiseView();
    }

    // What a finger read, and what the keys do, stays read when the pointer goes.
    #onLeave(event: PointerEvent): void {
        if (this.#drag === null && event.pointerType !== 'touch' && this.#tip?.by === 'pointer') {
            this.#point(null, 0, 0);
        }
    }

    #onBlur(): void {
        if (this.#tip !== null && this.#tip.by !== 'pointer') {
            this.#point(null, 0, 0);
        }
    }

    // ---- The keys (ADR-0274, ADR-0969) ----

    #onKey(event: KeyboardEvent): void {
        if (event.altKey) {
            return;
        }
        const isHeld = event.ctrlKey || event.metaKey;
        if (this.#onReadingKey(event, isHeld) || (!isHeld && !this.#flat && this.#onViewKey(event))) {
            event.preventDefault();
        }
    }

    // Enter begins to read a point, and slices at the one read; the arrows, Home, End, Page Up and Page Down go from it to another; Escape ends it.
    #onReadingKey(event: KeyboardEvent, isHeld: boolean): boolean {
        const read = this.#tip?.by === 'keys' ? this.#tip.k : null;
        const isPressed = event.key === 'Enter' || event.key === ' ';
        if (read === null) {
            if (!isPressed || isHeld) {
                return false;
            }
            this.#read(this.#lastRead === null ? firstRead(this.#definition) : this.#lastRead);
            return true;
        }
        if (isPressed) {
            if (!event.repeat) {
                const [, y] = this.#definition.node(read);
                this.#sliceAt(read, slicedNext(this.#open, y), this.#isAdding || isHeld);
            }
            return true;
        }
        if (isHeld || event.shiftKey) {
            return false;
        }
        if (event.key === 'Escape') {
            this.#point(null, 0, 0);
            return true;
        }
        const to = steppedTo(this.#definition, read, event.key);
        if (to !== null) {
            this.#read(to);
        }
        return to !== null;
    }

    // The keys read the point `k`, wherever it is now drawn.
    #read(k: number | null): void {
        const at = k === null || this.#drawing === null ? undefined : this.#drawing.points.find(p => p.k === k);
        if (at !== undefined) {
            this.#tip = null;
            this.#point(at, at.x, at.y, 'keys');
        }
    }

    #onViewKey(event: KeyboardEvent): boolean {
        const step = arrowStep(event.key);
        const view = this.#view;
        if (step !== null && event.shiftKey) {
            this.#view = { ...view, panX: view.panX + step[0] * 0.05, panY: view.panY + step[1] * 0.05 };
        } else if (step !== null) {
            // An arrow turns the surface as a drag the same way would.
            this.#view = { ...view, yaw: turn(view.yaw + step[0] * 5), pitch: clamp(view.pitch + step[1] * 5, -90, 90) };
        } else if (event.key === '+' || event.key === '=') {
            this.#view = { ...view, zoom: clamp(view.zoom * 1.25, leastZoom, mostZoom) };
        } else if (event.key === '-') {
            this.#view = { ...view, zoom: clamp(view.zoom / 1.25, leastZoom, mostZoom) };
        } else {
            return false;
        }
        this.#moved();
        return true;
    }

    // The point under the pointer has moved: the tooltip waits for the pointer's next move. One the keys read is followed.
    #moved(): void {
        const read = this.#tip?.by === 'keys' ? this.#tip.k : null;
        this.#point(null, 0, 0);
        this.#redraw();
        this.#read(read);
        this.#raiseView();
    }

    #onWheel(event: WheelEvent): void {
        if (event.deltaY === 0 || this.#flat) {
            return;
        }
        event.preventDefault();
        // A trackpad sends many small steps and a mouse a few large ones; each zooms by how far it moved, in
        // pixels whatever the event's unit.
        const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? Math.max(1, this.#height) : 1);
        this.#view = { ...this.#view, zoom: clamp(this.#view.zoom * Math.exp(-pixels * wheelZoom), leastZoom, mostZoom) };
        this.#moved();
    }

    // The right button pans, so it opens no menu over the drawing; seen flat there is nothing to pan.
    #onMenu(event: MouseEvent): void {
        if (this.#own(event) && !this.#flat) {
            event.preventDefault();
        }
    }

    #raiseView(): void {
        const view = rounded(this.#view);
        if (sameView(view, this.#held)) {
            return;
        }
        this.#held = view;
        this.#raised.push(view);
        // A Consumer that never takes the view back keeps only the latest raised.
        if (this.#raised.length > raisedKept) {
            this.#raised.shift();
        }
        this.#paintToolbar();
        this.#options.onViewChanged?.(view);
    }

    // The buttons above it, in their order.
    #commands(): readonly SurfaceCommand[] {
        const flat = this.#flat;
        const { compared, firstView } = this.#options.definition;
        const { flat: _, difference, ...held } = this.#held;
        const { flat: __, difference: ___, ...first } = this.#first;
        const word = (id: string): string => this.#word(id);
        const kept = difference === undefined ? {} : { difference };
        return [
            // The turn it had waits for it.
            { id: chartWordIds.contourMap, label: word(chartWordIds.contourMap), enabled: true, pressed: flat, cls: 'ex-chart-surface-flat', run: () => { this.#show(rounded({ ...this.#view, flat: !flat })); } },
            // It stands where there is a surface to compare with.
            ...(compared === undefined ? [] : [{
                id: chartWordIds.difference, label: word(chartWordIds.difference), enabled: true, pressed: this.#isDifference, cls: 'ex-chart-surface-difference',
                run: () => { this.#show(rounded({ ...this.#view, difference: !this.#isDifference })); },
            }]),
            ...sideButtons.map(([side, id, cls]) => ({
                id, label: word(id), enabled: !flat, cls, group: chartWordIds.views, run: () => { this.#show(rounded({ ...this.#view, ...surfaceSides[side] })); },
            })),
            {
                id: chartWordIds.resetView, label: word(chartWordIds.resetView), enabled: !flat && !sameView(held, first), cls: 'ex-chart-surface-reset',
                run: () => { this.#show(rounded({ ...firstView, ...(this.#options.definition.flat ? { flat: false } : {}), ...kept })); },
            },
            // For a finger, which holds no key as it taps: it stands once there is a slice to lay another over.
            ...(this.#isSeveral && this.#open.length > 0 ? [{
                id: chartWordIds.compareSlices, label: word(chartWordIds.compareSlices), enabled: true, pressed: this.#isAdding, cls: 'ex-chart-surface-compare-slices',
                run: () => { this.#isAdding = !this.#isAdding; this.#paintToolbar(); },
            }] : []),
            {
                id: chartWordIds.table, label: word(chartWordIds.table), enabled: true, expanded: this.#tableOpen, cls: 'ex-chart-table-toggle',
                run: () => { this.#tableOpen = !this.#tableOpen; this.#paint(); },
            },
            { id: chartWordIds.downloadSvg, label: word(chartWordIds.downloadSvg), enabled: true, cls: 'ex-chart-download-svg', group: chartWordIds.downloads, run: () => { void this.download('svg'); } },
            { id: chartWordIds.downloadPng, label: word(chartWordIds.downloadPng), enabled: true, cls: 'ex-chart-download-png', group: chartWordIds.downloads, run: () => { void this.download('png'); } },
        ];
    }

    // A view a button shows, whole, and raised.
    #show(view: SurfaceView): void {
        this.#view = view;
        this.#held = view;
        this.#raised = [view];
        this.#drag = null;
        this.#pinch = null;
        this.#tip = null;
        this.#rebuild();
        this.#paint();
        this.#options.onViewChanged?.(view);
    }

    // ---- Painting ----

    #paint(): void {
        const text = densityText(this.#density);
        const root = this.#root;
        // Only the surface's own properties, so a style the Consumer gave the element stays.
        root.style.setProperty('font-size', `${n(text.fontSizePx)}px`);
        root.style.setProperty('--ex-chart-line-height', `${n(Math.ceil(text.fontSizePx * 1.4))}px`);
        const size = `width:${n(this.#width)}px;height:${n(this.#height)}px`;
        this.#stage.style.cssText = size;
        this.#box.style.cssText = size;
        this.#box.setAttribute('aria-roledescription', this.#word(this.#flat ? chartWordIds.contourMap : chartWordIds.surfaceRole));
        this.#box.setAttribute('aria-description', this.#word(chartWordIds.readsByKeys));
        this.#box.classList.toggle('ex-chart-surface-box-flat', this.#flat);
        this.#box.setAttribute('aria-label', this.#summary);
        setText(this.#notice, this.#word(chartWordIds.stylesheetNotice));
        this.#redraw();
        this.#paintTooltip();
        this.#paintSliceChart();
        this.#paintNotes();
        this.#paintTable();
        // A Chrome's contents are mounted last: what the surface draws itself stands whatever they do.
        this.#paintToolbar();
    }

    #paintToolbar(): void {
        const { title, chrome } = this.#options;
        this.#toolbar.paint({
            name: blank(title) ? this.#word(chartWordIds.surface) : title, commands: this.#commands(), chrome: chrome?.toolbar, word: id => this.#word(id),
        });
    }

    // What the point read says, a name and a value a line, and the note under them.
    #tipSaid(tip: Tip | null): { readonly lines: readonly (readonly [cls: string, name: string, value: string])[]; readonly note: string | null } {
        const definition = this.#definition;
        const lines: (readonly [cls: string, name: string, value: string])[] = [];
        let note: string | null = null;
        const quoted = tip === null ? null : this.#quoteAt(tip.k);
        if (quoted !== null) {
            const { quote, surface } = quoted;
            if (!blank(quote.name)) {
                lines.push(['ex-chart-tooltip-line ex-chart-tooltip-position', quote.name, '']);
            }
            lines.push(['ex-chart-tooltip-line', nameOr(definition.x.title, 'x'), definition.x.writeValue(quote.x)]);
            lines.push(['ex-chart-tooltip-line', nameOr(definition.y.title, 'y'), definition.y.writeValue(quote.y)]);
            lines.push(['ex-chart-tooltip-line ex-chart-tooltip-position', this.#word(chartWordIds.quote), definition.writeZ(quote.z)]);
            if (surface !== null) {
                const stands = roundToDigits(valueAt(definition, surface), 12);
                lines.push(['ex-chart-tooltip-line', nameOr(definition.zTitle, this.#word(chartWordIds.surfaceValue)), definition.writeZ(stands)]);
                lines.push(['ex-chart-tooltip-line', this.#word(chartWordIds.difference), definition.writeDifference(quote.z, stands)]);
            }
        } else if (tip !== null) {
            const [x, y, z] = definition.node(tip.k);
            if (z === null) {
                throw new Error('Internal: the tooltip reads a hole.');
            }
            lines.push(['ex-chart-tooltip-line', nameOr(definition.x.title, 'x'), definition.x.writeValue(x)]);
            lines.push(['ex-chart-tooltip-line', nameOr(definition.y.title, 'y'), definition.y.writeValue(y)]);
            lines.push(['ex-chart-tooltip-line ex-chart-tooltip-position', nameOr(definition.zTitle, this.#word(chartWordIds.surfaceValue)), definition.writeZ(z)]);
            const { colour } = definition;
            if (colour !== undefined) {
                const said = definition.colourOf(tip.k);
                if (said !== null) {
                    lines.push(['ex-chart-tooltip-line', colour.title, definition.writeColour(said)]);
                }
            }
            const { compared } = definition;
            if (compared !== undefined) {
                const other = elementAt(compared.values.flat(), tip.k);
                if (other !== null) {
                    lines.push(['ex-chart-tooltip-line', compared.title, definition.writeZ(other)]);
                    lines.push(['ex-chart-tooltip-line', this.#word(chartWordIds.difference), definition.writeDifference(z, other)]);
                }
            }
            const method = definition.method;
            if (method !== undefined) {
                note = definition.isInterpolatedNode(tip.k) ? this.#word(chartWordIds.interpolated, method) : this.#word(chartWordIds.quoted);
            }
        }
        return { lines, note };
    }

    #paintTooltip(): void {
        const tip = this.#tip;
        const { lines, note } = this.#tipSaid(tip);
        const guides = tip === null || this.#drawing === null ? '' : this.#drawing.guides(tip.k);
        if (guides !== this.#guidesMarkup) {
            this.#guidesMarkup = guides;
            this.#guides.innerHTML = guides;
        }
        // What the keys read is said, by an element that stands before it is; the pointer's tooltip stands where it is looked at.
        setText(this.#said, tip?.by === 'keys' ? [...lines.map(([, name, value]) => (value === '' ? name : `${name} ${value}`)), ...(note === null ? [] : [note])].join(', ') : '');
        const gap = Math.ceil(densityText(this.#density).fontSizePx);
        const flip = tip !== null && tip.x > this.#width / 2;
        const left = tip === null ? 0 : flip ? tip.x - gap : tip.x + gap;
        const top = tip === null ? 0 : tip.y + gap;
        const shape = tip === null ? '' : JSON.stringify([lines, note, flip, left, top]);
        if (shape === this.#tooltipShape) {
            return;
        }
        this.#tooltipShape = shape;
        this.#tooltip?.remove();
        this.#tooltip = null;
        if (tip === null) {
            return;
        }
        const tooltip = document.createElement('div');
        tooltip.className = 'ex-chart-tooltip ex-chart-surface-tooltip';
        tooltip.style.cssText = `${tooltipAt(left, flip)};top:${n(top)}px`;
        if (tip.by !== 'keys') {
            tooltip.setAttribute('role', 'status');
        }
        for (const [cls, name, value] of lines) {
            const line = document.createElement('div');
            line.className = cls;
            const nameSpan = document.createElement('span');
            nameSpan.className = 'ex-chart-tooltip-name';
            nameSpan.textContent = name;
            const valueSpan = document.createElement('span');
            valueSpan.className = 'ex-chart-tooltip-value';
            valueSpan.textContent = value;
            line.append(nameSpan, valueSpan);
            tooltip.append(line);
        }
        if (note !== null) {
            const noteLine = document.createElement('div');
            noteLine.className = 'ex-chart-tooltip-note';
            noteLine.textContent = note;
            tooltip.append(noteLine);
        }
        this.#stage.append(tooltip);
        this.#tooltip = tooltip;
    }

    #paintSliceChart(): void {
        const chart = this.#sliceChart;
        if (chart === undefined) {
            this.#sliceHandle?.destroy();
            this.#sliceHandle = null;
            this.#sliceBlock?.remove();
            this.#sliceBlock = null;
            return;
        }
        const definition = this.#definition;
        const { chrome } = this.#options;
        const options = {
            definition: chart.definition,
            title: chart.title,
            width: this.#sliceWidth,
            height: this.#height,
            density: this.#density,
            // The slice is read on the surface's vertical scale (ADR-0312).
            ...(definition.effectiveZScale === 'logarithmic' ? { yScale: 'logarithmic' as const } : {}),
            ...(this.#options.label === undefined ? {} : { label: this.#options.label }),
            ...(chrome === undefined ? {} : { chrome }),
        };
        if (this.#sliceHandle === null || this.#sliceBlock === null) {
            const block = document.createElement('div');
            block.className = 'ex-chart-surface-slice-chart';
            const element = document.createElement('div');
            block.append(element);
            this.#row.append(block);
            this.#sliceBlock = block;
            this.#sliceHandle = new ChartElement(element, options);
        } else {
            this.#sliceHandle.update(options);
        }
    }

    #notesShown(): readonly string[] {
        return [...this.#definition.notesSeen(this.#flat), ...(this.#flat ? contourNotes(this.#definition) : []),
            ...(this.#drawing?.crowded === true ? ['The points stand too close together to be marked.'] : []), ...this.#sliceNotes];
    }

    #paintNotes(): void {
        const notes = this.#notesShown();
        const shape = JSON.stringify(notes);
        if (shape === this.#notesShape) {
            return;
        }
        this.#notesShape = shape;
        this.#notes?.remove();
        this.#notes = null;
        if (notes.length === 0) {
            return;
        }
        const list = document.createElement('ul');
        list.className = 'ex-chart-notes';
        for (const note of notes) {
            const item = document.createElement('li');
            item.textContent = note;
            list.append(item);
        }
        this.#row.after(list);
        this.#notes = list;
    }

    #paintTable(): void {
        const definition = this.#definition;
        const { title } = this.#options;
        const caption = blank(title) ? this.#word(chartWordIds.surfaceData) : title;
        const shape = this.#tableOpen ? JSON.stringify([caption, this.#word(chartWordIds.surfaceValue)]) : '';
        if (shape === this.#tableShape && this.#tableOf === definition) {
            return;
        }
        this.#tableShape = shape;
        this.#tableOf = definition;
        if (!this.#tableOpen) {
            this.#tableBlocks.splice(0).forEach(block => { block.remove(); });
            return;
        }
        // While the table stays open its block stands, and new data rewrites only the cells whose text changed,
        // so the keyboard and the scroll position stay where the reader left them (ADR-0275's note of 2026-11-09).
        const compared = definition.comparedSurface();
        const tables: readonly TableContent[] = [
            { caption, ...this.#tableCells(definition) },
            ...(compared === undefined ? [] : [{ caption: compared.zTitle, ...this.#tableCells(compared) }]),
            ...(definition.quotes.length === 0 ? [] : [{ caption: this.#word(chartWordIds.quotes), ...this.#quoteCells(definition) }]),
        ];
        this.#tableBlocks.splice(tables.length).forEach(block => { block.remove(); });
        tables.forEach((content, i) => {
            if (i === this.#tableBlocks.length) {
                this.#tableBlocks.push(this.#root.appendChild(tableBlock(this.#root.ownerDocument)));
            }
            drawTable(elementAt(this.#tableBlocks, i), content);
        });
    }

    // The points a surface is held against, a row each: where it stands, what was quoted, and how far off the surface it lies (ADR-0968).
    #quoteCells(definition: SurfaceDefinition): Omit<TableContent, 'caption'> {
        const measured = new Map(this.#quotes.map(q => [q.quote, q.surface]));
        const isNamed = definition.quotes.some(q => !blank(q.name));
        return {
            head: [...(isNamed ? [''] : []), nameOr(definition.x.title, 'x'), nameOr(definition.y.title, 'y'), this.#word(chartWordIds.quote),
                nameOr(definition.zTitle, this.#word(chartWordIds.surfaceValue)), this.#word(chartWordIds.difference)].map(text => cell('th', text, 'col')),
            rows: definition.quotes.map(quote => {
                const height = measured.get(quote);
                const stands = height === undefined || height === null ? null : roundToDigits(valueAt(definition, height), 12);
                return [
                    ...(isNamed ? [cell('th', blank(quote.name) ? '' : quote.name, 'row')] : []), cell('td', definition.x.writeValue(quote.x)), cell('td', definition.y.writeValue(quote.y)),
                    cell('td', definition.writeZ(quote.z)), cell('td', stands === null ? '' : definition.writeZ(stands)), cell('td', stands === null ? '' : definition.writeDifference(quote.z, stands)),
                ];
            }),
        };
    }

    // The surface's values as cells: a row per y and a column per x, or a mesh's nodes, each where it lies.
    #tableCells(definition: SurfaceDefinition): Omit<TableContent, 'caption'> {
        const x = nameOr(definition.x.title, 'x');
        const y = nameOr(definition.y.title, 'y');
        const nodes = definition.nodes;
        if (nodes === undefined) {
            return {
                head: [cell('th', `${y} \\ ${x}`, 'col'), ...definition.x.values.map((_, i) => cell('th', definition.x.write(i), 'col'))],
                rows: definition.y.values.map((_, j) => [
                    cell('th', definition.y.write(j), 'row'),
                    ...definition.x.values.map((__, i) => {
                        const v = definition.at(i, j);
                        return cell('td', v === null ? '' : definition.writeZ(v));
                    }),
                ]),
            };
        }
        // A mesh has no grid to tabulate: its nodes are listed, each where it lies (ADR-0311).
        return {
            head: [cell('th', x, 'col'), cell('th', y, 'col'), cell('th', nameOr(definition.zTitle, this.#word(chartWordIds.surfaceValue)), 'col')],
            rows: nodes.map(q => [cell('td', definition.x.writeValue(q.x)), cell('td', definition.y.writeValue(q.y)),
                cell('td', q.z === null ? '' : definition.writeZ(q.z))]),
        };
    }

}

// A drawing as one piece of markup, the surface itself between what stands behind it and what stands over it.
function whole(drawing: SurfaceDrawing): string {
    const { under, over, paint, xy } = drawing;
    if (paint === null) {
        return under + over;
    }
    const pen = new SvgPen(xy);
    paint(pen);
    return `${under}<g class="ex-chart-surface-faces">${pen.markup}</g>${over}`;
}

function cell(tag: 'th' | 'td', text: string, scope?: 'col' | 'row'): TableCell {
    return scope === undefined ? { tag, text } : { tag, text, scope };
}

function arrowStep(key: string): readonly [number, number] | null {
    switch (key) {
        case 'ArrowLeft': return [-1, 0];
        case 'ArrowRight': return [1, 0];
        case 'ArrowUp': return [0, -1];
        case 'ArrowDown': return [0, 1];
        default: return null;
    }
}
