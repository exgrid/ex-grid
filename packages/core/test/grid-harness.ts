// The grid in a DOM emulation (ADR-0350 section 13), as the layer-2 tests mount it: what the browser tells
// — the gutter, the ceiling, the Device Pixel, the frames — is told here by hand.
import { defined } from '../src/must';
import type { CopyFlavours } from '../src/clipboard/clipboard-data';
import type { BrowserReports, FontLoadReport, ViewportReport } from '../src/dom/browser-reports';
import type { VisualRect } from '../src/dom/menu-popover';
import { measuredGlyphs, runLength, weightsOf, type CellWeight, type FontKey, type FontReading, type HeardFont } from '../src/columns/measured-font';
import type { GridColumn } from '../src/dom/grid-column';
import { GridView } from '../src/dom/grid-view';
import type { GridOptions } from '../src/dom/grid-options';
import { FakeClock } from './fake-clock';

export interface Trade {
    readonly book: string;
    readonly notional: number;
}

export const columns: readonly GridColumn<Trade>[] = [
    { name: 'Book', type: 'text', value: trade => trade.book, width: 120 },
    { name: 'Notional', type: 'number', value: trade => trade.notional, width: 100 },
];

export function trades(count: number): readonly Trade[] {
    return Array.from({ length: count }, (_, i) => ({ book: `Book-${i}`, notional: i * 1000 }));
}

/** The browser's reports, told by the test. */
export class Told implements BrowserReports {
    readonly clock = new FakeClock();
    #viewport: ((report: ViewportReport) => void) | undefined;
    #ceiling: ((px: number) => void) | undefined;
    #ceilingTold: (() => void) | undefined;

    observeViewport(_scroller: HTMLElement, tell: (report: ViewportReport) => void): () => void {
        this.#viewport = tell;
        return () => { this.#viewport = undefined; };
    }

    observeCeiling(_tallest: HTMLElement, _lower: readonly HTMLElement[], hear: (px: number) => void, tell: () => void): () => void {
        this.#ceiling = hear;
        this.#ceilingTold = tell;
        return () => { this.#ceiling = this.#ceilingTold = undefined; };
    }

    /** The Device Pixel ratio told once, at attach. */
    devicePixelRatio = 1;

    observeDevicePixel(_element: HTMLElement, tell: (ratio: number) => void): () => void {
        tell(this.devicePixelRatio);
        return () => { /* told once: the emulation's resolution never moves */ };
    }

    viewport(report: Partial<ViewportReport> = {}): void {
        defined(this.#viewport, 'the viewport\'s listener')({
            gutterWidthPx: 0, gutterHeightPx: 0, contentWidthPx: 800, contentHeightPx: 480, ...report,
        });
    }

    ceiling(px = 33_554_428): void {
        this.hearCeiling(px);
        this.tellCeiling();
    }

    /** The ceiling heard inside the browser's observation, before the task of `tellCeiling` lets the grid paint. */
    hearCeiling(px: number): void {
        defined(this.#ceiling, 'the ceiling\'s listener')(px);
    }

    tellCeiling(): void {
        defined(this.#ceilingTold, 'the ceiling\'s listener')();
    }

    #frames: (() => void)[] = [];
    #layouts: (() => void)[] = [];
    /** Whether the emulation holds what is written until `laidOut()`, as a browser lays it out in a later frame.
     * Otherwise nothing is laid out, and the grid is told so as it asks. */
    holdLayout = false;

    afterLayout(_element: HTMLElement, callback: () => void): () => void {
        if (!this.holdLayout) {
            callback();
            return () => { /* run already */ };
        }
        this.#layouts.push(callback);
        return () => { this.#layouts = this.#layouts.filter(layout => layout !== callback); };
    }

    /** Lays out what was held, telling the grid the boxes it changed are told. */
    laidOut(): void {
        const due = this.#layouts;
        this.#layouts = [];
        for (const callback of due) callback();
    }
    /** Whether the test's platform is an Apple one, where Meta is the primary modifier. */
    primaryIsMeta = false;

    metaIsPrimary(): boolean {
        return this.primaryIsMeta;
    }

    nextFrame(_element: HTMLElement, callback: () => void): () => void {
        this.#frames.push(callback);
        return () => { this.#frames = this.#frames.filter(frame => frame !== callback); };
    }

    /** Runs the frames asked for so far, as the browser runs them before its next paint. */
    frame(): void {
        const due = this.#frames;
        this.#frames = [];
        for (const callback of due) callback();
    }

    get framesAsked(): number {
        return this.#frames.length;
    }

    /** What the asynchronous copy route wrote, in order: a copy that came to nothing writes nothing. */
    readonly clipboard: CopyFlavours[] = [];
    /** Whether the browser refuses the next writes, as it does without permission. */
    clipboardRefused = false;
    /** The writes started and not yet finished. */
    writing = 0;

    #held: Promise<void> | undefined;

    /** Holds every write from now, its flavours in hand, until the function returned lets them be made. */
    holdWrites(): () => void {
        const release: (() => void)[] = [];
        this.#held = new Promise(resolve => { release.push(resolve); });
        return () => {
            this.#held = undefined;
            for (const resolve of release) resolve();
        };
    }

    /** The visual viewport a frame placed against it reads (ADR-0262), and who hears it while one stands. */
    visual: VisualRect = { left: 0, top: 0, width: 412, height: 800 };
    visualHeard: ((rect: VisualRect) => void) | undefined = undefined;

    observeVisualViewport(_element: HTMLElement, tell: (rect: VisualRect) => void): () => void {
        this.visualHeard = tell;
        tell(this.visual);
        return () => { this.visualHeard = undefined; };
    }

    /** The visual viewport moved or resized: a software keyboard, a pinch, a scroll. */
    visualMoved(rect: VisualRect): void {
        this.visual = rect;
        this.visualHeard?.(rect);
    }

    /** What the browser reports of its pointers (ADR-0260): a mouse's, unless a test says otherwise. */
    finely: boolean | undefined = true;

    pointsFinely(_element: HTMLElement): boolean | undefined {
        return this.finely;
    }

    /** What a read of the clipboard answers: `undefined` as a browser that refused it. */
    readable: { readonly text: string; readonly html: string } | undefined = undefined;

    readClipboard(_element: HTMLElement): Promise<{ readonly text: string; readonly html: string } | undefined> {
        return Promise.resolve(this.readable);
    }

    /** Whether the page may write the clipboard without a copy event, as one served over plain HTTP may not (ADR-0980). */
    clipboardWritable = true;

    writesClipboard(_element: HTMLElement): boolean {
        return this.clipboardWritable;
    }

    // Where a test holds the parts of a Large Copy, what lets the next one run.
    #parts: { waiting: (() => void)[] } | undefined;

    /** Holds the parts a Large Copy is made in, so a test stops between two of them (ADR-0980). */
    holdParts(): void {
        this.#parts = { waiting: [] };
    }

    /** Lets the parts held so far run, and every one after them. */
    letPartsRun(): void {
        const parts = this.#parts;
        this.#parts = undefined;
        parts?.waiting.forEach(run => { run(); });
    }

    nextTask(): Promise<void> {
        const parts = this.#parts;
        return parts === undefined ? new Promise(resolve => { setTimeout(resolve, 0); }) : new Promise(resolve => { parts.waiting.push(resolve); });
    }

    async writeClipboard(_element: HTMLElement, flavours: Promise<CopyFlavours | undefined>): Promise<boolean> {
        this.writing += 1;
        const held = this.#held;
        try {
            const copy = await flavours;
            if (copy === undefined) return false;
            await held;
            if (this.clipboardRefused) throw new DOMException('Write permission denied.', 'NotAllowedError');
            this.clipboard.push(copy);
            return true;
        } finally {
            this.writing -= 1;
        }
    }

    /** Whether the browser can say the clipboard changed, as Chrome 143 and later can; set before mounting. */
    clipboardWatched = true;
    #clipboardChange: ((change: object) => void) | undefined;

    observeClipboard(_element: HTMLElement, tell: (change: object) => void): (() => void) | undefined {
        if (!this.clipboardWatched) return undefined;
        this.#clipboardChange = tell;
        return () => { this.#clipboardChange = undefined; };
    }

    /** The browser reports a change of the clipboard: a write by the grid's own copy, or by anyone else. Every
     * grid of the document hears the same change: pass it to each grid's reports to tell them all. */
    clipboardChanged(change: object = {}): void {
        defined(this.#clipboardChange, 'the clipboard\'s listener')(change);
    }

    get listening(): boolean {
        return this.#viewport !== undefined || this.#ceiling !== undefined || this.#clipboardChange !== undefined || this.#fontLoad.size > 0;
    }

    /** Each font read, in order (ADR-0630): what a test counts the measurements by. */
    readonly fontReads: FontKey[] = [];
    /** What the emulation lays a glyph out at, alone, for a font and a weight: a test may change it, as a face loading
     * would. By default, a share of the em by class, wider at 700. */
    glyphWidth = (glyph: string, key: FontKey, weight: number): number => {
        const share = /[0-9]/u.test(glyph) ? 0.55 : /[.,()/: ]/u.test(glyph) ? 0.3 : /[%€−+#]/u.test(glyph) ? 0.8 : 0.6;
        return key.sizePx * share * (weight >= 700 ? 1.05 : 1);
    };

    /** The weight each of {@link fontReads} was read for: undefined for a grid's own font, read at every one (ADR-0875). */
    readonly weightReads: (CellWeight | undefined)[] = [];

    readFont(_element: HTMLElement, key: FontKey, weightRead?: CellWeight): FontReading {
        this.fontReads.push(key);
        this.weightReads.push(weightRead);
        return {
            weights: weightsOf(weightRead).map(weight => {
                const alone = measuredGlyphs.map(glyph => this.glyphWidth(glyph, key, weight));
                return { weight, alone, run: alone.map(px => px * runLength) };
            }),
        };
    }

    /** Whether a font's faces have all loaded: by default they have, and a test may say one is still to load. */
    fontSettled = (_element: HTMLElement, _key: FontKey): boolean => true;

    readonly #fontLoad = new Set<(report: FontLoadReport) => void>();

    observeFontLoading(_element: HTMLElement, _fonts: readonly HeardFont[], tell: (report: FontLoadReport) => void): () => void {
        this.#fontLoad.add(tell);
        return () => { this.#fontLoad.delete(tell); };
    }

    /** How many grids hear the document's fonts. */
    get fontListeners(): number {
        return this.#fontLoad.size;
    }

    /** The browser reports faces of `families` loaded or failed: one report, which every grid told by these reports
     * hears. */
    fontsLoaded(families: readonly string[], outcome: 'loaded' | 'failed' = 'loaded', cause: object = {}): void {
        const report = { outcome, families, cause };
        for (const tell of new Set(this.#fontLoad)) tell(report);
    }
}

/** Lets the pass a change asked for run. */
export async function painted(): Promise<void> {
    await Promise.resolve();
}

const mounted: { destroy(): void }[] = [];

/**
 * Destroys every grid mounted since the last call. The grids of a test file share its document, and with it the
 * clipboard's ledger (ADR-0170): a write one test counted and never heard would answer the next test's change.
 */
export function unmountAll(): void {
    for (const view of mounted.splice(0)) view.destroy();
}

/** Mounts a grid; `browser` sets what the browser can do before the grid attaches, and `parent` is what the grid's
 * root is placed in. */
export function mount<Row>(
    options: GridOptions<Row>, browser: Partial<Pick<Told, 'clipboardWatched' | 'primaryIsMeta' | 'devicePixelRatio' | 'glyphWidth' | 'fontSettled' | 'finely'>> = {}, parent: HTMLElement = document.body,
): { readonly root: HTMLElement; readonly view: GridView<Row>; readonly told: Told } {
    const root = document.createElement('div');
    parent.append(root);
    const told = Object.assign(new Told(), browser);
    const view = new GridView(root, options, told);
    mounted.push(view);
    told.viewport();
    told.ceiling();
    return { root, view, told };
}

/**
 * The inline style the grid wrote on `element`, as `getAttribute('style')` reads it, less the semicolon the browser's
 * serialisation ends it with: the grid writes it through the CSSOM (ADR-0590), so the attribute reads back as the
 * browser serialises the declarations, not as the text written. Undefined where `element` is.
 */
export function styleOf(element: Element): string | null;
export function styleOf(element: Element | null | undefined): string | null | undefined;
export function styleOf(element: Element | null | undefined): string | null | undefined {
    if (element === null || element === undefined) return undefined;
    const style = element.getAttribute('style');
    return style === null ? null : style.replace(/;\s*$/u, '');
}

/**
 * The rules of every stylesheet `root`'s document adopts, which is where the grid writes its own rules (ADR-0590), one
 * to a line as the CSSOM serialises them.
 */
export function adoptedRules(root: HTMLElement): string {
    return root.ownerDocument.adoptedStyleSheets.flatMap(sheet => [...sheet.cssRules].map(rule => rule.cssText)).join('\n');
}

export function q(root: HTMLElement, selector: string): HTMLElement {
    const found = root.querySelector<HTMLElement>(selector);
    if (found === null) throw new Error(`Nothing matches ${selector}.`);
    return found;
}
export const rowsOf = (root: HTMLElement): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('.ex-viewport > .ex-rows > .ex-row')];

export async function scrollTo(root: HTMLElement, top: number, left = 0): Promise<void> {
    const scroller = q(root, '.ex-scroller');
    scroller.scrollTop = top;
    scroller.scrollLeft = left;
    scroller.dispatchEvent(new Event('scroll'));
    await painted();
}
