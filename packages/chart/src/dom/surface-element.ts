// A 3D surface in the DOM (ADR-0274, ADR-0370 section 1): ExChart's Script Core builds the elements inside
// the instance root to the DOM contract ExSurface.razor writes, so ex-chart.css and layer 3 read both alike.
// It is turned by dragging or with the arrow keys, zoomed with the wheel or + and -, and panned with Shift or
// the right button; the tooltip names the point nearest the pointer, and a click on a tenor or a strike draws
// that slice as a 2D chart beside the surface, where its values are read exactly.
//
// The Razor component needed a script entry to project the surface while it turns (ADR-0255); here the
// projection runs where the pointer is heard, with no round trip. It holds no view state of the Consumer's
// (ADR-0272): the view and the slice are raised when a gesture ends and taken back as options, in the data's
// terms. A gesture begun against one surface is ended unreported when another is drawn (spine rule 6).
import { densityText, type GridDensity } from '@ex-grid/core';
import type { ChartDefinition } from '../definition';
import { contourNotes } from '../contours';
import { elementAt } from '../must';
import { roundToDigits } from '../numbers';
import { defaultSurfaceView, SurfaceDefinition, type SurfaceSlice, type SurfaceView } from '../surface';
import { measuredQuotes, surfaceMesh, surfaceSlicePath, surfaceSummary, valueAt, type MeasuredQuote, type SurfaceMesh, type SurfaceMeshPoint } from '../surface-mesh';
import { tooltipAt } from './chart-drawing';
import { ChartElement } from './chart-element';
import { fileName, fileNotes, mediaType, paintPng, save, type ChartFileFormat, type SvgFile } from './chart-files';
import { chartWord, chartWordIds, type ChartLabel } from './chart-words';
import { contoursOf, drawContours, type Contours } from './contour-drawing';
import { stylesheetName, stylesheetStamp } from './shipped-stylesheet';
import { dropSelection, refuseSelection } from './page-text';
import { clamp, drawSurface, mostElements, nearest, sliceAxisAt, surfaceModel, type DrawnSurfacePoint, type SurfaceDrawing, type SurfaceModel } from './surface-drawing';
import { CanvasPen, SurfaceInks, SvgPen } from './surface-pens';
import { n } from './svg-markup';
import { drawTable, setText, tableBlock, type TableCell, type TableContent } from './table-block';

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
    /** The view, taken back from `onViewChanged`; `null` or not given is the default view. */
    readonly view?: SurfaceView | null;
    /** Raised when the user ends a turn, a zoom or a pan, or turns to the contour map or from it, with the view it left (ADR-0272). */
    readonly onViewChanged?: (view: SurfaceView) => void;
    /** The slice drawn beside the surface, taken back from `onSliceChanged`; `null` or not given draws none. */
    readonly slice?: SurfaceSlice | null;
    /** Raised when the user clicks a tenor or a strike, with the slice it names (ADR-0274). */
    readonly onSliceChanged?: (slice: SurfaceSlice) => void;
    /** The name a saved file takes, without its extension; the title when not set, then `surface` (ADR-0282). */
    readonly fileName?: string;
    /** The Consumer's words for ExChart's own (ADR-0370 section 10); `japaneseChartWords` for Japanese. */
    readonly label?: ChartLabel;
}

/** How far, in CSS pixels, the pointer may be from a point and still read it. */
const reach = 32;

/** How far a press may move and still be a click, not a turn. */
const clickSlop = 4;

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

interface Tip {
    readonly k: number;
    readonly x: number;
    readonly y: number;
}

/** An angle brought into (-180, 180]. */
function turn(degrees: number): number {
    const d = ((degrees % 360) + 360) % 360;
    return d > 180 ? d - 360 : d;
}

const sameView = (a: SurfaceView, b: SurfaceView): boolean =>
    a.yaw === b.yaw && a.pitch === b.pitch && a.zoom === b.zoom && a.panX === b.panX && a.panY === b.panY && a.flat === b.flat && a.difference === b.difference;

const sameSlice = (a: SurfaceSlice | null, b: SurfaceSlice | null): boolean =>
    a === b || (a !== null && b !== null && a.axis === b.axis && a.value === b.value);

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
    #view: SurfaceView = defaultSurfaceView;
    #held: SurfaceView = defaultSurfaceView;
    // The views raised and not yet taken back, oldest first: an echo of any of them is not the Consumer's own
    // view, however late it arrives (spine rule 6).
    #raised: SurfaceView[] = [];
    #slice: SurfaceSlice | null = null;
    #taken: { readonly view: SurfaceView | null; readonly slice: SurfaceSlice | null } | undefined;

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
    #slicePath: readonly (readonly SurfaceMeshPoint[])[] | null = null;
    #sliceChart: ChartDefinition | undefined;
    #sliceNote: string | null = null;
    #sliceFrom: readonly unknown[] = [];

    // The pointer.
    #drawing: SurfaceDrawing | null = null;
    #drawnFrom: readonly unknown[] = [];
    #drag: Drag | null = null;
    #tip: Tip | null = null;
    #tableOpen = false;

    // The elements.
    readonly #notice: HTMLDivElement;
    readonly #toolbar: HTMLDivElement;
    readonly #reset: HTMLButtonElement;
    readonly #flatToggle: HTMLButtonElement;
    readonly #differenceToggle: HTMLButtonElement;
    readonly #tableToggle: HTMLButtonElement;
    readonly #downloads: HTMLSpanElement;
    readonly #svgButton: HTMLButtonElement;
    readonly #pngButton: HTMLButtonElement;
    readonly #row: HTMLDivElement;
    readonly #stage: HTMLDivElement;
    readonly #box: HTMLDivElement;
    readonly #svg: SVGSVGElement;
    #markup = '';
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
    #tableBlocks: HTMLDivElement[] = [];
    #tableShape = '';
    #tableOf: SurfaceDefinition | undefined;
    readonly #unlisten: readonly (() => void)[];

    constructor(root: HTMLElement, options: SurfaceOptions) {
        this.#root = root;
        this.#options = SurfaceElement.#checked(options);

        root.replaceChildren();
        root.classList.add('ex-chart', 'ex-chart-surface');
        this.#notice = document.createElement('div');
        this.#notice.setAttribute('data-ex-notice', 'stylesheet');
        this.#notice.setAttribute('data-ex-stylesheet', stylesheetName);
        this.#notice.setAttribute('data-ex-stamp', stylesheetStamp);
        this.#notice.style.display = 'none';
        this.#toolbar = document.createElement('div');
        this.#toolbar.className = 'ex-chart-toolbar';
        this.#toolbar.setAttribute('role', 'toolbar');
        this.#reset = toolbarButton('ex-chart-surface-reset');
        this.#flatToggle = toolbarButton('ex-chart-surface-flat');
        this.#differenceToggle = toolbarButton('ex-chart-surface-difference');
        this.#tableToggle = toolbarButton('ex-chart-table-toggle');
        this.#downloads = document.createElement('span');
        this.#downloads.className = 'ex-chart-downloads';
        this.#downloads.setAttribute('role', 'group');
        this.#svgButton = toolbarButton('ex-chart-download-svg');
        this.#pngButton = toolbarButton('ex-chart-download-png');
        this.#downloads.append(this.#svgButton, this.#pngButton);
        this.#toolbar.append(this.#flatToggle, this.#reset, this.#tableToggle, this.#downloads);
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
        this.#box.append(this.#svg);
        this.#stage.append(this.#box);
        this.#row.append(this.#stage);
        root.append(this.#notice, this.#toolbar, this.#row);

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
        listen(box, 'pointerleave', () => { this.#onLeave(); });
        listen(box, 'keydown', e => { this.#onKey(e); }, false);
        listen(box, 'wheel', e => { this.#onWheel(e); }, false);
        listen(box, 'contextmenu', e => { this.#onMenu(e); }, false);
        listen(this.#toolbar, 'click', e => { this.#onToolbar(e); });
        this.#unlisten = unlisten;
        this.#take(this.#options);
        this.#rebuild();
        this.#paint();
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
        const { definition, width, height, sliceWidth, onViewChanged, onSliceChanged, label }: {
            readonly definition?: unknown; readonly width?: unknown; readonly height?: unknown; readonly sliceWidth?: unknown;
            readonly onViewChanged?: unknown; readonly onSliceChanged?: unknown; readonly label?: unknown;
        } = options;
        if (!(definition instanceof SurfaceDefinition)) {
            throw new TypeError('An ExSurface is given its definition, a SurfaceDefinition.');
        }
        for (const [name, value] of [['width', width], ['height', height], ['sliceWidth', sliceWidth]] as const) {
            if (value !== undefined && !(typeof value === 'number' && Number.isFinite(value) && value > 0)) {
                throw new RangeError(`An ExSurface's ${name} is a finite, positive number of CSS pixels. (${name}: ${typeof value === 'number' ? String(value) : `a ${typeof value}`})`);
            }
        }
        for (const [name, value] of [['onViewChanged', onViewChanged], ['onSliceChanged', onSliceChanged], ['label', label]] as const) {
            if (value !== undefined && typeof value !== 'function') {
                throw new TypeError(`An ExSurface's ${name} is a function.`);
            }
        }
        return options;
    }

    // Taken back as plain options (ADR-0272): an option that changed replaces what the user last did; one
    // that did not leaves it. A view raised here comes back as an echo, equal to what is held, and leaves the
    // view where the keys and the drags left it, unrounded.
    #take(options: SurfaceOptions): void {
        const view = options.view === undefined ? null : options.view;
        const slice = options.slice === undefined ? null : options.slice;
        const taken = this.#taken;
        if (taken === undefined || !sameTakenView(taken.view, view)) {
            const next = view === null ? defaultSurfaceView : rounded(view);
            const echoed = this.#raised.findIndex(v => sameView(v, next));
            if (echoed >= 0) {
                this.#raised.splice(0, echoed + 1);
            } else if (taken === undefined || !sameView(next, this.#held)) {
                this.#view = view === null ? defaultSurfaceView : view;
                this.#held = next;
                this.#raised = [];
                this.#drag = null;
                this.#tip = null;
            }
        }
        if (taken === undefined || !sameSlice(taken.slice, slice)) {
            this.#slice = slice;
        }
        this.#taken = { view, slice };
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
            this.#summary = surfaceSummary(definition, o.title, o.description, flat);
            // A gesture begun against another surface ends unreported, and the point read on it is gone.
            this.#version += 1;
            this.#drag = null;
            this.#tip = null;
        }
        this.#buildSlice();
    }

    // The slice, in the data's terms: one the surface does not hold is said, not drawn (ADR-0272).
    #buildSlice(): void {
        const definition = this.#definition;
        const slice = this.#slice;
        const from = [definition, slice?.axis, slice?.value, this.#options.label];
        if (from.every((v, i) => v === this.#sliceFrom[i])) {
            return;
        }
        this.#sliceFrom = from;
        this.#sliceChart = slice === null ? undefined : definition.sliceChart(slice);
        this.#slicePath = slice === null || this.#sliceChart === undefined ? null : surfaceSlicePath(definition, slice);
        if (slice === null || this.#sliceChart !== undefined) {
            this.#sliceNote = null;
            return;
        }
        const axis = slice.axis === 'x' ? definition.x : definition.y;
        this.#sliceNote = this.#word(definition.isMesh ? chartWordIds.noSliceOnMesh : chartWordIds.noSliceOnGrid,
            nameOr(axis.title, slice.axis), axis.writeValue(slice.value));
    }

    // ---- The pointer and the keys (ADR-0274) ----

    #redraw(): void {
        const density = this.#density;
        const contours = this.#flat ? this.#contours : undefined;
        const model = this.#flat ? undefined : this.#model;
        const from = [contours, model, contours === undefined ? this.#view : null, this.#slicePath, this.#width, this.#height, density];
        if (this.#drawing !== null && from.every((v, i) => v === this.#drawnFrom[i])) {
            return;
        }
        this.#drawnFrom = from;
        let drawing: SurfaceDrawing;
        if (contours !== undefined && this.#mesh !== undefined) {
            drawing = drawContours(this.#mesh, contours, this.#slicePath, this.#width, this.#height, densityText(density));
        } else if (model === undefined) {
            throw new Error('Internal: the surface is drawn before what it is drawn from is built.');
        } else {
            drawing = drawSurface(model, this.#view, this.#slicePath, this.#width, this.#height, densityText(density));
        }
        this.#drawing = drawing;
        const svg = this.#svg;
        this.#sized(svg);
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
    #point(point: DrawnSurfacePoint | null, x: number, y: number): void {
        const tip = point === null || (this.#quoteAt(point.k) === null && this.#definition.node(point.k)[2] === null) ? null : { k: point.k, x, y };
        if ((tip === null) === (this.#tip === null) && (tip === null || tip.k === this.#tip?.k)) {
            return;
        }
        this.#tip = tip;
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
        // One pointer at a time: a second finger, or a second button, does not join the gesture.
        if (this.#drag !== null || (event.button !== 0 && event.button !== 2) || !this.#own(event)) {
            return;
        }
        // Captured first: a pointer the browser does not know throws here and starts no gesture to wait on.
        this.#box.setPointerCapture(event.pointerId);
        this.#drag = {
            id: event.pointerId, x: event.offsetX, y: event.offsetY, view: this.#view, pan: event.shiftKey || event.button === 2,
            moved: false, version: this.#version,
        };
    }

    #onMove(event: PointerEvent): void {
        const drag = this.#drag;
        if (drag !== null && event.pointerId !== drag.id) {
            return;
        }
        if (drag !== null) {
            const dx = event.offsetX - drag.x;
            const dy = event.offsetY - drag.y;
            if (!drag.moved && dx * dx + dy * dy < clickSlop * clickSlop) {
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
        if (!this.#own(event)) {
            return;
        }
        this.#point(this.#nearest(event.offsetX, event.offsetY), event.offsetX, event.offsetY);
    }

    #onUp(event: PointerEvent): void {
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
        if (over === null || drawing === null) {
            return;
        }
        // A quoted point stands on no line of the surface's: the click is the surface's point beside it.
        const point = this.#quoteAt(over.k) === null ? over : nearest(drawing.points, pressed.x, pressed.y, reach);
        if (point === null) {
            return;
        }
        const axis = sliceAxisAt(drawing, point, pressed.x, pressed.y);
        // A click slices along the line it fell on: a grid's tenor or strike, or on a mesh the position of
        // the node it fell on, which cuts its triangles (ADR-0311).
        const [x, y] = this.#definition.node(point.k);
        const slice: SurfaceSlice = Object.freeze({ axis, value: axis === 'x' ? x : y });
        this.#slice = slice;
        this.#buildSlice();
        this.#paint();
        this.#options.onSliceChanged?.(slice);
    }

    #onCancel(event: PointerEvent): void {
        const drag = this.#drag;
        if (drag !== null && event.pointerId !== drag.id) {
            return;
        }
        this.#drag = null;
        if (drag !== null && drag.moved && drag.version === this.#version) {
            this.#raiseView();
        }
    }

    #onLeave(): void {
        if (this.#drag === null) {
            this.#point(null, 0, 0);
        }
    }

    #onKey(event: KeyboardEvent): void {
        if (event.altKey || event.ctrlKey || event.metaKey || this.#flat) {
            return;
        }
        const step = arrowStep(event.key);
        const view = this.#view;
        if (step !== null && event.shiftKey) {
            this.#view = { ...view, panX: view.panX + step[0] * 0.05, panY: view.panY + step[1] * 0.05 };
        } else if (step !== null) {
            // An arrow turns the surface as a drag the same way would.
            this.#view = { ...view, yaw: turn(view.yaw + step[0] * 5), pitch: clamp(view.pitch + step[1] * 5, -90, 90) };
        } else if (event.key === '+' || event.key === '=') {
            this.#view = { ...view, zoom: clamp(view.zoom * 1.25, 0.5, 8) };
        } else if (event.key === '-') {
            this.#view = { ...view, zoom: clamp(view.zoom / 1.25, 0.5, 8) };
        } else {
            return;
        }
        event.preventDefault();
        // The point under the pointer has moved: the tooltip waits for the pointer's next move.
        this.#point(null, 0, 0);
        this.#redraw();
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
        this.#view = { ...this.#view, zoom: clamp(this.#view.zoom * Math.exp(-pixels * wheelZoom), 0.5, 8) };
        this.#point(null, 0, 0);
        this.#redraw();
        this.#raiseView();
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

    #onToolbar(event: MouseEvent): void {
        const target = event.target;
        if (!(target instanceof Element)) {
            return;
        }
        const button = target.closest('button');
        if (button === this.#reset) {
            const { difference } = this.#view;
            this.#show(rounded({ ...defaultSurfaceView, ...(this.#options.definition.flat ? { flat: false } : {}), ...(difference === undefined ? {} : { difference }) }));
        } else if (button === this.#flatToggle) {
            // The turn it had waits for it.
            this.#show(rounded({ ...this.#view, flat: !this.#flat }));
        } else if (button === this.#differenceToggle) {
            this.#show(rounded({ ...this.#view, difference: !this.#isDifference }));
        } else if (button === this.#tableToggle) {
            this.#tableOpen = !this.#tableOpen;
            this.#paint();
        } else if (button === this.#svgButton) {
            void this.download('svg');
        } else if (button === this.#pngButton) {
            void this.download('png');
        }
    }

    // A view a button shows, whole, and raised.
    #show(view: SurfaceView): void {
        this.#view = view;
        this.#held = view;
        this.#raised = [view];
        this.#drag = null;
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
        this.#box.classList.toggle('ex-chart-surface-box-flat', this.#flat);
        // Flat, it takes no key.
        this.#box.tabIndex = this.#flat ? -1 : 0;
        this.#box.setAttribute('aria-label', this.#summary);
        this.#paintToolbar();
        this.#redraw();
        this.#paintTooltip();
        this.#paintSliceChart();
        this.#paintNotes();
        this.#paintTable();
    }

    #paintToolbar(): void {
        setText(this.#notice, this.#word(chartWordIds.stylesheetNotice));
        const { title } = this.#options;
        this.#toolbar.setAttribute('aria-label', blank(title) ? this.#word(chartWordIds.surface) : title);
        setText(this.#reset, this.#word(chartWordIds.resetView));
        const { flat: _, difference: __, ...held } = this.#held;
        this.#reset.disabled = this.#flat || sameView(held, defaultSurfaceView);
        setText(this.#flatToggle, this.#word(chartWordIds.contourMap));
        this.#flatToggle.setAttribute('aria-pressed', this.#flat ? 'true' : 'false');
        // It stands where there is a surface to compare with.
        if (this.#options.definition.compared === undefined) {
            this.#differenceToggle.remove();
        } else {
            setText(this.#differenceToggle, this.#word(chartWordIds.difference));
            this.#differenceToggle.setAttribute('aria-pressed', this.#isDifference ? 'true' : 'false');
            if (!this.#differenceToggle.isConnected) {
                this.#flatToggle.after(this.#differenceToggle);
            }
        }
        setText(this.#tableToggle, this.#word(chartWordIds.table));
        this.#tableToggle.setAttribute('aria-expanded', this.#tableOpen ? 'true' : 'false');
        this.#downloads.setAttribute('aria-label', this.#word(chartWordIds.downloads));
        setText(this.#svgButton, this.#word(chartWordIds.downloadSvg));
        setText(this.#pngButton, this.#word(chartWordIds.downloadPng));
    }

    #paintTooltip(): void {
        const tip = this.#tip;
        const definition = this.#definition;
        const font = densityText(this.#density).fontSizePx;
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
        const gap = Math.ceil(font);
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
        tooltip.setAttribute('role', 'status');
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
        const first = chart.series[0];
        const options = {
            definition: chart,
            ...(first === undefined ? {} : { title: first.name }),
            width: this.#sliceWidth,
            height: this.#height,
            density: this.#density,
            // The slice is read on the surface's vertical scale (ADR-0312).
            ...(definition.effectiveZScale === 'logarithmic' ? { yScale: 'logarithmic' as const } : {}),
            ...(this.#options.label === undefined ? {} : { label: this.#options.label }),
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
            ...(this.#drawing?.crowded === true ? ['The points stand too close together to be marked.'] : []), ...(this.#sliceNote === null ? [] : [this.#sliceNote])];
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

function toolbarButton(cls: string): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `ex-chart-button ${cls}`;
    return b;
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
