// What the browser tells the grid (ADR-0350 section 6): the grid is told when something the browser
// knows has changed, and never measures it on the path to a paint. Each report is the C# core's
// allowlisted one, kept to the same shape: a ResizeObserver for the Scrollbar Gutter and the Viewport's
// own size (ADR-0013, ADR-0028), one for the Layout Ceiling (ADR-0053), and a media query on the current
// resolution for the Device Pixel (ADR-0090), and the clipboard's own change for the Copied Range
// (ADR-0170, ADR-0021's clipboard entry). A layer-2 test hands in its own, and tells by hand.

import type { CopyFlavours } from '../clipboard/clipboard-data';
import type { VisualRect } from './menu-popover';
import { isA } from './any-window';
import {
    familyNames, fontReadName, measuredGlyphs, runLength, weightsOf, type CellWeight, type FontKey, type FontReading, type HeardFont,
    type WeightReading,
} from '../columns/measured-font';
import { systemClock, type GridClock } from '../source/grid-clock';
import { nextTask } from '../../../shared/src/in-slices';
import { itemAt } from '../must';

/** The Scrollbar Gutter and the scroller's content box, as one report. */
export interface ViewportReport {
    /** What a vertical scrollbar takes out of the scroller's width. */
    readonly gutterWidthPx: number;
    /** What a horizontal scrollbar takes out of its height. */
    readonly gutterHeightPx: number;
    /** The content box's width: under a Stretch width, the Viewport's width. */
    readonly contentWidthPx: number;
    /** The content box's height: under a Stretch height, the Viewport's height. */
    readonly contentHeightPx: number;
}

/** The browser's word that faces loaded or failed to (ADR-0630 section 4). */
export interface FontLoadReport {
    /** Whether the faces loaded or failed to. */
    readonly outcome: 'loaded' | 'failed';
    /** The families of the faces, unquoted and in lower case. */
    readonly families: readonly string[];
    /** The browser's event, the same object for every grid that hears it: a ledger measures once per cause. */
    readonly cause: object;
}

/** What Chrome answers a document's Permissions Policy by. */
interface FeaturePolicy {
    features(): readonly string[];
    allowsFeature(feature: string): boolean;
}

function isFeaturePolicy(policy: unknown): policy is FeaturePolicy {
    return typeof policy === 'object' && policy !== null && typeof Reflect.get(policy, 'features') === 'function' && typeof Reflect.get(policy, 'allowsFeature') === 'function';
}

// One flavour of what the clipboard holds, read from the first item that carries it: an empty string where none does.
async function clipboardFlavour(items: readonly ClipboardItem[], type: string): Promise<string> {
    const item = items.find(each => each.types.includes(type));
    return item === undefined ? '' : (await item.getType(type)).text();
}

/** Where the grid hears what the browser knows. Each `observe…` returns what stops hearing it. */
export interface BrowserReports {
    /** Hears the scroller's gutter and content box: once when it is first laid out, then on each change. */
    observeViewport(scroller: HTMLElement, tell: (report: ViewportReport) => void): () => void;
    /** Hears the Layout Ceiling: the height `tallest` is laid out at, or, where the browser lays that out at nothing, half
     * the height of the tallest of `lower` that it lays out, because a browser that lays nothing out above its limit holds
     * a sticky box to half of it. `hear` is called inside the browser's observation, so before any scroll event that
     * ceiling causes, and must paint nothing; `tell` from a task of its own after it, where the grid may paint. */
    observeCeiling(tallest: HTMLElement, lower: readonly HTMLElement[], hear: (ceilingPx: number) => void, tell: () => void): () => void;
    /** Hears the Device Pixel's size in `element`'s window, which need not be the script's (a window the page
     * opened has a scale of its own): at once, then whenever that window's scale or zoom moves it. The window is
     * the one `element` is in as this is called, which is as the grid is created: a grid moved into another
     * document is destroyed and created again there (ADR-0090). */
    observeDevicePixel(element: HTMLElement, tell: (devicePixelRatio: number) => void): () => void;
    /** The clock the settle delay after a fling runs on (ADR-0004), the announcement's (ADR-0033), and the Change Highlight's (ADR-0068). */
    readonly clock: GridClock;
    /** Calls `callback` before the next frame of `element`'s window is painted; the answer cancels the call
     * if it has not run. A reveal's repaint moves the offset in the frames after the reveal's (ADR-0012). */
    nextFrame(element: HTMLElement, callback: () => void): () => void;
    /** Calls `callback` once the browser has laid out what was written to `element`'s document and told any box it
     * changed through `observeViewport`, or found none changed; the answer cancels the call if it has not run
     * (ADR-0220). It may run before it answers, where nothing is laid out. */
    afterLayout(element: HTMLElement, callback: () => void): () => void;
    /** Whether Meta is this platform's primary modifier, as Command is on an Apple platform: only the
     * browser can answer it (ADR-0012). */
    metaIsPrimary(): boolean;
    /**
     * Writes a copy to the clipboard by the asynchronous route (ADR-0005), started now, inside the gesture,
     * while its flavours are still being gathered: Chrome takes a promise as a clipboard item's value. Answers
     * whether anything was written, `false` when the flavours came to nothing, and the clipboard holds what
     * it held; a write the browser refuses rejects with the browser's error.
     */
    writeClipboard(element: HTMLElement, flavours: Promise<CopyFlavours | undefined>): Promise<boolean>;
    /** Whether a page here may write its clipboard without a copy event (ADR-0980): not one served over plain HTTP, which has no
     * `navigator.clipboard`, nor one framed by a page of another origin that did not allow it `clipboard-write`. */
    writesClipboard(element: HTMLElement): boolean;
    /** Answers in a task of its own, once the browser has had its turn to paint and to hear the user (ADR-0980). */
    nextTask(): Promise<void>;
    /**
     * Reads the clipboard by the asynchronous route, started now, inside the gesture that asked (a menu's Paste,
     * ADR-0700 section 5): its plain text and its HTML, an empty string for a flavour it does not hold. A read the
     * browser refuses (a permission denied, a paste callout dismissed) answers `undefined`; it is never guessed.
     */
    readClipboard(element: HTMLElement): Promise<{ readonly text: string; readonly html: string } | undefined>;
    /**
     * Whether the browser reports a pointer that points finely and hovers, a mouse's or a trackpad's, read once as the
     * grid is made (ADR-0260): the first presentation of the handles, never an inventory of the hardware. `undefined`
     * where the browser cannot answer, which the grid takes as touch (ADR-0045 Q24).
     */
    pointsFinely(element: HTMLElement): boolean | undefined;
    /**
     * Tells the visual viewport's rectangle in the layout viewport's coordinates now, and again each time the browser
     * reports it resized or scrolled, a software keyboard or a pinch included, until the answer is called (ADR-0262).
     * A browser with no visual viewport tells the window's inner size at the origin, once.
     */
    observeVisualViewport(element: HTMLElement, tell: (rect: VisualRect) => void): () => void;
    /** Hears each change of the clipboard, by any write, the grid's own included (ADR-0170), told with the change
     * itself, which every grid of the document hears alike: `undefined` where the browser cannot say the
     * clipboard changed, and the grid then outlines no copy. */
    observeClipboard(element: HTMLElement, tell: (change: object) => void): (() => void) | undefined;
    /** Reads `key`'s glyphs as `element`'s document lays them out (ADR-0630 section 2): the one measurement the grid
     * makes, once per Font Key and document, never on the path to a paint and never of a cell. At every weight a grid paints,
     * or at those of `weight` alone, for a font only cells of that weight name (ADR-0875). */
    readFont(element: HTMLElement, key: FontKey, weight?: CellWeight): FontReading;
    /** Whether every face of `key` that `element`'s document declares has loaded, at each weight the grid paints:
     * `false` while one is still to load, so a reading taken now is the fallback's (ADR-0630 section 4); at those of `weight`
     * alone where it is given. */
    fontSettled(element: HTMLElement, key: FontKey, weight?: CellWeight): boolean;
    /** Hears `element`'s document's fonts load or fail to (ADR-0630 section 4), of whatever family; in Safari, which
     * says neither, that the text of one of `fonts` is laid out at another width than before (its note of 2026-12-25). */
    observeFontLoading(element: HTMLElement, fonts: readonly HeardFont[], tell: (report: FontLoadReport) => void): () => void;
}

/**
 * Tells from a task of its own, queued once however many notifications come before it runs and carrying
 * the latest values: a report told from inside a ResizeObserver's callback repaints in the observation that
 * caused it, and the browser reports the loop on `window` (CON-4).
 */
function toldAfterTheObservation(tell: () => void): () => void {
    let queued = false;
    return () => {
        if (queued) return;
        queued = true;
        setTimeout(() => {
            queued = false;
            tell();
        }, 0);
    };
}

/** The window `element` is in, which need not be the one this script runs in: a page may draw a grid in a window
 * it opened. A document that no window shows has none, and is refused, saying `lacking` what it leaves the grid
 * without. */
function windowOf(element: HTMLElement, lacking: string): Window & typeof globalThis {
    const view = element.ownerDocument.defaultView;
    if (view === null) throw new Error(`The grid's element is in a document with no window: ${lacking}.`);
    return view;
}

/** Whether `element`'s browser tells that a face loaded or failed to. Safari has `onloadingdone` and never fires it
 * (webkit.org/b/304091). */
const saysAFaceLoaded = (element: HTMLElement): boolean =>
    typeof Reflect.get(windowOf(element, 'no font loads there'), 'FontFaceSetLoadEvent') === 'function';

/**
 * Whether a face of `key` may still arrive in `element`'s document and move its widths, at `weight` alone where it is given
 * (ADR-0875 section 3). One declared for some signs alone counts while it loads, which `fontSettled` does not see. So does one
 * Safari calls failed, since it says so of a face it paints a fallback for meanwhile, and `check` then says that all is
 * loaded: it never tells such a face from one that will not come.
 */
export function fontAwaited(element: HTMLElement, key: FontKey, weight?: CellWeight): boolean {
    if (!browserReports.fontSettled(element, key, weight)) return true;
    const names = familyNames(key.family);
    const isOnItsWay = (status: FontFaceLoadStatus): boolean => status === 'loading' || (status === 'error' && !saysAFaceLoaded(element));
    return Array.from(element.ownerDocument.fonts).some(({ family, status }) => isOnItsWay(status) && familyNames(family).some(name => names.includes(name)));
}

interface FontProbe {
    readonly heard: Set<(report: FontLoadReport) => void>;
    readonly remove: () => void;
}

const fontProbes = new WeakMap<Document, Map<string, FontProbe>>();

/**
 * Tells that a face of `key` loaded where the browser never says so ({@link saysAFaceLoaded}): a grid left on the
 * fallback's widths would cut a figure rather than show `####`. A hidden
 * line in the font is laid out as the font's own reading laid it out, and a ResizeObserver tells its width: another one
 * than the reading's is what a face arriving does to it. One line per reading of a font and document, as the font is
 * measured, at the weights it is read at, so every grid that hears it is told one cause; it goes with the last of them.
 */
function probeFont(doc: Document, font: HeardFont, tell: (report: FontLoadReport) => void): () => void {
    const probes = fontProbes.get(doc) ?? new Map<string, FontProbe>();
    fontProbes.set(doc, probes);
    const name = fontReadName(font.key, font.weight);
    const probe = probes.get(name) ?? fontProbe(doc, font);
    probes.set(name, probe);
    const { heard, remove } = probe;
    // One hearing, whoever asks: the same function asked twice is two hearings.
    const hearing = (report: FontLoadReport): void => { tell(report); };
    heard.add(hearing);
    return () => {
        if (!heard.delete(hearing) || heard.size > 0) return;
        remove();
        probes.delete(name);
    };
}

// What each font's line was laid out at when it was last read in a document: what a probe's first report is held to.
const linesRead = new WeakMap<Document, Map<string, number>>();

/** The least a face moves the line by: under it are the browser's own roundings of the reading and of the report. */
const lineMovedPx = 1 / 16;

function fontProbe(doc: Document, { key, weight }: HeardFont): FontProbe {
    const name = fontReadName(key, weight);
    const line = doc.createElement('div');
    line.setAttribute('aria-hidden', 'true');
    line.setAttribute('data-ex-font-probe', '');
    line.style.cssText = `${hiddenFromThePage} display: flex; width: max-content;`;
    line.append(...weightsOf(weight).map(each => {
        const column = fontColumn(doc, key, each);
        column.append(fontBox(doc, lineOfGlyphs));
        return column;
    }));
    doc.documentElement.append(line);
    const heard = new Set<(report: FontLoadReport) => void>();
    // Later readings are other grids': what those this probe tells were drawn with is the reading made before it.
    let width = linesRead.get(doc)?.get(name);
    const told = toldAfterTheObservation(() => {
        const report: FontLoadReport = Object.freeze({ outcome: 'loaded', families: familyNames(key.family), cause: {} });
        // A copy, so a grid that starts hearing meanwhile is told from the next change on.
        for (const each of Array.from(heard)) each(report);
    });
    const observer = new ResizeObserver(entries => {
        const size = entries.at(-1)?.borderBoxSize[0];
        // Laid out at nothing is not laid out at all, as the Layout Ceiling's probe is.
        if (size === undefined || size.inlineSize === 0) return;
        const before = width ?? linesRead.get(doc)?.get(name);
        width = size.inlineSize;
        if (before !== undefined && Math.abs(width - before) >= lineMovedPx) told();
    });
    observer.observe(line);
    return { heard, remove: () => { observer.disconnect(); line.remove(); } };
}

// The text a font is read by is laid out hidden, out of view and out of every grid's layout, and nothing the page sets
// reaches it: `all: initial`, then the cell's font properties.
const hiddenFromThePage = 'all: initial; position: fixed; left: 0; top: 0; visibility: hidden; pointer-events: none; contain: layout style;';
const lineOfGlyphs = measuredGlyphs.join('');

/** A column of boxes in `key`'s font at `weight`, each laid out at its own width. */
function fontColumn(doc: Document, key: FontKey, weight: number): HTMLElement {
    const column = doc.createElement('div');
    column.style.cssText = 'all: initial; display: block; white-space: pre; '
        + 'font-variant-numeric: tabular-nums; font-kerning: normal; letter-spacing: normal; word-spacing: normal; line-height: normal; '
        + 'text-autospace: no-autospace;';
    column.style.fontFamily = key.family;
    // A list the browser does not read is dropped without a word, and the reading would be another face's.
    if (column.style.fontFamily === '') {
        throw new RangeError(`The browser reads no font-family list in ${JSON.stringify(key.family)} (ADR-0630).`);
    }
    column.style.fontSize = `${String(key.sizePx)}px`;
    column.style.fontWeight = String(weight);
    return column;
}

function fontBox(doc: Document, text: string): HTMLElement {
    const box = doc.createElement('span');
    box.textContent = text;
    return box;
}

// The characters of HTML past which the clipboard is written on a copy event of the grid's own where that can be: some 20,000
// cells. Chrome reads the HTML of an asynchronous write through once more before it writes it, with the page standing still,
// about a second and a half for a million cells; what a copy event sets it takes as it is (measured, ADR-0980 section 2).
const longHtml = 500_000;

// A beforecopy prevented says that there is something to copy where the page has nothing selected.
const somethingToCopy = (event: Event): void => { event.preventDefault(); };

// Writes `copy` on a copy event made for it, and says whether it was written. The browser makes one for some seconds after the
// user's key or press, in the window that has the keyboard, and otherwise makes none: the asynchronous write, begun already, then
// writes it. The listeners stand for the length of the call, on the document because the event goes to whatever holds the
// keyboard by now, which hears nothing of it (ADR-0018, ADR-0350 section 6).
function writtenOnEvent(doc: Document, copy: CopyFlavours): boolean {
    if (typeof doc.execCommand !== 'function') return false;
    let set = false;
    const write = (event: ClipboardEvent): void => {
        event.stopImmediatePropagation();
        if (event.clipboardData === null) return;
        event.preventDefault();
        event.clipboardData.setData('text/plain', copy.text);
        event.clipboardData.setData('text/html', copy.html);
        set = true;
    };
    doc.addEventListener('copy', write, true);
    doc.addEventListener('beforecopy', somethingToCopy, true);
    try {
        return doc.execCommand('copy') && set;
    } finally {
        doc.removeEventListener('copy', write, true);
        doc.removeEventListener('beforecopy', somethingToCopy, true);
    }
}

/** The browser's own reports. */
export const browserReports: BrowserReports = Object.freeze({
    observeViewport(scroller: HTMLElement, tell: (report: ViewportReport) => void): () => void {
        let last: ViewportReport | undefined;
        let latest: ViewportReport | undefined;
        const told = toldAfterTheObservation(() => {
            if (latest !== undefined) tell(latest);
        });
        const observer = new ResizeObserver(entries => {
            const entry = entries.at(-1);
            const border = entry?.borderBoxSize[0];
            const content = entry?.contentBoxSize[0];
            if (border === undefined || content === undefined) return;
            // `.ex-scroller` has no border and no padding, so what the border box has and the content box
            // does not is the scrollbar (ADR-0013).
            const report = Object.freeze({
                gutterWidthPx: Math.max(0, border.inlineSize - content.inlineSize),
                gutterHeightPx: Math.max(0, border.blockSize - content.blockSize),
                contentWidthPx: content.inlineSize,
                contentHeightPx: content.blockSize,
            });
            if (last !== undefined && last.gutterWidthPx === report.gutterWidthPx && last.gutterHeightPx === report.gutterHeightPx
                && last.contentWidthPx === report.contentWidthPx && last.contentHeightPx === report.contentHeightPx) {
                return;
            }
            last = report;
            latest = report;
            told();
        });
        observer.observe(scroller, { box: 'content-box' });
        return () => { observer.disconnect(); };
    },
    observeCeiling(tallest: HTMLElement, lower: readonly HTMLElement[], hear: (ceilingPx: number) => void, tell: () => void): () => void {
        let ceiling = -1;
        const told = toldAfterTheObservation(tell);
        // An observation names the probes whose size moved, and the ceiling is read of them all.
        const laidOut = new Map<Element, number>([tallest, ...lower].map(probe => [probe, 0]));
        const observer = new ResizeObserver(entries => {
            for (const { target, borderBoxSize } of entries) for (const { blockSize } of borderBoxSize) laidOut.set(target, blockSize);
            const whole = laidOut.get(tallest);
            const heard = whole === undefined || whole === 0 ? Math.max(0, ...laidOut.values()) / 2 : whole;
            // A probe laid out at nothing is not laid out at all: taken out of the document, as a host's own
            // renderer does on navigation before the grid's dispose reaches it, or under display: none. The
            // browser's ceiling has not moved, so nothing is told; read as a ceiling it would leave no room for
            // a single row, and the grid would refuse its own Viewport (ADR-0053).
            if (heard === 0 || heard === ceiling) return;
            ceiling = heard;
            hear(ceiling);
            told();
        });
        for (const probe of laidOut.keys()) observer.observe(probe);
        return () => { observer.disconnect(); };
    },
    observeDevicePixel(element: HTMLElement, tell: (devicePixelRatio: number) => void): () => void {
        const view = windowOf(element, 'it has no Device Pixel');
        let query: MediaQueryList | undefined;
        let told = -1;
        const arm = (): void => {
            query?.removeEventListener('change', arm);
            const ratio = view.devicePixelRatio;
            query = view.matchMedia(`(resolution: ${ratio}dppx)`);
            query.addEventListener('change', arm);
            if (ratio === told) return;
            told = ratio;
            tell(ratio);
        };
        arm();
        return () => { query?.removeEventListener('change', arm); };
    },
    clock: systemClock,
    observeVisualViewport(element: HTMLElement, tell: (rect: VisualRect) => void): () => void {
        const view = windowOf(element, 'it has no visual viewport');
        const visual = view.visualViewport;
        if (visual === null) {
            tell({ left: 0, top: 0, width: view.innerWidth, height: view.innerHeight });
            return () => undefined;
        }
        const told = (): void => { tell({ left: visual.offsetLeft, top: visual.offsetTop, width: visual.width, height: visual.height }); };
        visual.addEventListener('resize', told);
        visual.addEventListener('scroll', told);
        told();
        return () => {
            visual.removeEventListener('resize', told);
            visual.removeEventListener('scroll', told);
        };
    },
    pointsFinely(element: HTMLElement): boolean | undefined {
        const view = element.ownerDocument.defaultView;
        if (view === null || typeof view.matchMedia !== 'function') return undefined;
        return view.matchMedia('(any-pointer: fine) and (any-hover: hover)').matches;
    },
    readClipboard(element: HTMLElement): Promise<{ readonly text: string; readonly html: string } | undefined> {
        const view = windowOf(element, 'it has no clipboard');
        const clipboard = view.navigator.clipboard as Clipboard | undefined;
        if (clipboard === undefined) return Promise.resolve(undefined);
        // oxlint-disable-next-line ex-grid/no-catch -- ADR-0700 section 5: a read the browser refuses is a paste refused as unreadable, which the caller says
        return clipboard.read().then(async items => ({ text: await clipboardFlavour(items, 'text/plain'), html: await clipboardFlavour(items, 'text/html') }), (error: unknown) => {
            if (isA(error, 'DOMException') && (error.name === 'NotAllowedError' || error.name === 'SecurityError')) return undefined;
            throw error;
        });
    },
    writesClipboard(element: HTMLElement): boolean {
        const view = windowOf(element, 'it has no clipboard');
        const clipboard = view.navigator.clipboard as Clipboard | undefined;
        if (typeof clipboard?.write !== 'function' || typeof Reflect.get(view, 'ClipboardItem') !== 'function') return false;
        // Chrome says what a frame's policy allows it. A browser that cannot say, or that knows no such feature, is asked by
        // writing.
        const policy: unknown = Reflect.get(view.document, 'featurePolicy');
        if (!isFeaturePolicy(policy) || !policy.features().includes('clipboard-write')) return true;
        return policy.allowsFeature('clipboard-write');
    },
    nextTask,
    writeClipboard(element: HTMLElement, flavours: Promise<CopyFlavours | undefined>): Promise<boolean> {
        const view = windowOf(element, 'it has no clipboard');
        // Written on a copy event of the grid's own making, or the browser would write no more: either way, not by the item.
        let onEvent = false;
        let over = false;
        const byItem = flavours.then(copy => {
            onEvent = !over && copy !== undefined && copy.html.length > longHtml && writtenOnEvent(element.ownerDocument, copy);
            return onEvent ? undefined : copy;
        });
        const flavour = (type: string, pick: (copy: CopyFlavours) => string): Promise<Blob> => byItem.then(copy => {
            // Nothing to write rejects the item, and with it the whole write: never a part of the copy.
            if (copy === undefined) throw new Error('The copy was refused.');
            return new view.Blob([pick(copy)], { type });
        });
        const item = new view.ClipboardItem({
            'text/plain': flavour('text/plain', copy => copy.text),
            'text/html': flavour('text/html', copy => copy.html),
        });
        // A copy refused while it was gathered wrote nothing, which the grid has already said; any other
        // rejection is the browser's, and is the caller's to say.
        // oxlint-disable-next-line ex-grid/no-catch -- a copy refused while it was gathered answers false; anything else is rethrown
        return view.navigator.clipboard.write([item]).then(() => true, async (error: unknown) => {
            if (onEvent) return true;
            over = true;
            if (await flavours === undefined) return false;
            throw error;
        });
    },
    observeClipboard(element: HTMLElement, tell: (change: object) => void): (() => void) | undefined {
        const view = windowOf(element, 'it has no clipboard');
        // A browser before Chrome 143 has no clipboardchange, and an insecure context no clipboard at all.
        const clipboard = view.navigator.clipboard as Clipboard | undefined;
        if (typeof Reflect.get(view, 'ClipboardChangeEvent') !== 'function' || typeof clipboard?.addEventListener !== 'function') {
            return undefined;
        }
        const heard = (change: Event): void => { tell(change); };
        clipboard.addEventListener('clipboardchange', heard);
        return () => { clipboard.removeEventListener('clipboardchange', heard); };
    },
    readFont(element: HTMLElement, key: FontKey, weight?: CellWeight): FontReading {
        const doc = element.ownerDocument;
        // One hidden container, a block per weight, each glyph on a line of its own in an inline box: the glyph alone, then
        // ten of it, so nothing is shaped across glyphs (ADR-0630); and last all of them on one line, which is what a
        // probe of the font is held to. A forced break ends each line. An inline box is laid out in about half the time of
        // a block, to the same width.
        const host = doc.createElement('div');
        host.setAttribute('aria-hidden', 'true');
        host.setAttribute('data-ex-font-reading', '');
        host.style.cssText = hiddenFromThePage;
        const texts = [...measuredGlyphs.flatMap(glyph => [glyph, glyph.repeat(runLength)]), lineOfGlyphs];
        const columns = weightsOf(weight).map(each => {
            const column = fontColumn(doc, key, each);
            const boxes = texts.map(text => fontBox(doc, text));
            column.append(...boxes.flatMap(box => [box, '\n']));
            host.append(column);
            return { weight: each, boxes };
        });
        doc.documentElement.append(host);
        try {
            // One layout, read in one pass.
            let line = 0;
            const reading: FontReading = Object.freeze({
                weights: columns.map(({ weight: read, boxes }): WeightReading => {
                    const widths = boxes.map(box => box.getBoundingClientRect().width);
                    line += itemAt(widths, widths.length - 1);
                    const glyphs = widths.slice(0, -1);
                    return Object.freeze({
                        weight: read,
                        alone: Object.freeze(glyphs.filter((_, i) => i % 2 === 0)),
                        run: Object.freeze(glyphs.filter((_, i) => i % 2 === 1)),
                    });
                }),
            });
            const lines = linesRead.get(doc) ?? new Map<string, number>();
            linesRead.set(doc, lines.set(fontReadName(key, weight), line));
            return reading;
        } finally {
            host.remove();
        }
    },
    fontSettled(element: HTMLElement, key: FontKey, weight?: CellWeight): boolean {
        const doc = element.ownerDocument;
        if (!('fonts' in doc)) throw new Error('This document has no FontFaceSet (document.fonts), so a grid given a font could not tell whether its faces loaded (ADR-0630).');
        const fonts = doc.fonts;
        return weightsOf(weight).every(each => fonts.check(`${String(each)} ${String(key.sizePx)}px ${key.family}`));
    },
    observeFontLoading(element: HTMLElement, fonts: readonly HeardFont[], tell: (report: FontLoadReport) => void): () => void {
        const doc = element.ownerDocument;
        // Every browser the grid supports has one; a document without it could never tell the grid a face loaded.
        if (!('fonts' in doc)) throw new Error('This document has no FontFaceSet (document.fonts), so a grid given a font could not hear its faces load (ADR-0630).');
        const faces = doc.fonts;
        // An event that names no faces is not one this hears: where the browser has no such event, the probe answers.
        const heard = (outcome: 'loaded' | 'failed') => (event: FontFaceSetLoadEvent | Event): void => {
            if (!('fontfaces' in event)) return;
            tell(Object.freeze({
                outcome,
                families: Object.freeze(event.fontfaces.flatMap(face => familyNames(face.family))),
                cause: event,
            }));
        };
        const loaded = heard('loaded');
        const failed = heard('failed');
        faces.addEventListener('loadingdone', loaded);
        faces.addEventListener('loadingerror', failed);
        const stopProbing = saysAFaceLoaded(element) ? [] : fonts.map(font => probeFont(doc, font, tell));
        return () => {
            faces.removeEventListener('loadingdone', loaded);
            faces.removeEventListener('loadingerror', failed);
            for (const stop of stopProbing) stop();
        };
    },
    nextFrame(element: HTMLElement, callback: () => void): () => void {
        const view = windowOf(element, 'nothing paints it');
        const frame = view.requestAnimationFrame(callback);
        return () => { view.cancelAnimationFrame(frame); };
    },
    afterLayout(element: HTMLElement, callback: () => void): () => void {
        // A frame lays out what was written after its animation frame callbacks, then delivers its resize
        // observations, which hand their reports on through a timer of no delay (toldAfterTheObservation). So from the
        // animation frame callbacks of the frame after the next, a timer of no delay runs after any such report: the
        // browser runs timers of equal delay in the order they were set. An order, never a wait on time.
        let cancel = browserReports.nextFrame(element, () => {
            cancel = browserReports.nextFrame(element, () => {
                const timer = setTimeout(callback, 0);
                cancel = () => { clearTimeout(timer); };
            });
        });
        return () => { cancel(); };
    },
    metaIsPrimary(): boolean {
        // `userAgentData` is Chromium's; the others still answer `platform`.
        const { userAgentData } = navigator as Navigator & { readonly userAgentData?: { readonly platform: string } };
        return /mac|iphone|ipad|ipod/i.test(userAgentData === undefined ? navigator.platform : userAgentData.platform);
    },
});

/** How long scrolling must have stood still before a fling's Placeholders are painted over (ADR-0004), and
 * a Selection before it is announced (ADR-0033). */
export const settleDelayMs = 150;
