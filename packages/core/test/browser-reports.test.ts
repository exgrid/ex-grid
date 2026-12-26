// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 6): what the browser's own reports tell the grid, under a ResizeObserver the test drives.
import { Window as OtherWindow } from 'happy-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CellWeight, FontKey } from '../src/columns/measured-font';
import { browserReports, type FontLoadReport } from '../src/dom/browser-reports';
import { createGrid } from '../src/dom/create-grid';

type Observed = (entries: { target: Element; borderBoxSize: { blockSize: number; inlineSize: number }[] }[]) => void;

const laid = (target: Element, blockSize: number): { target: Element; borderBoxSize: { blockSize: number; inlineSize: number }[] } =>
    ({ target, borderBoxSize: [{ blockSize, inlineSize: 1 }] });

// One ResizeObserver whose callback the test calls, as the browser would after a layout.
function drivenObserver(): (blockSize: number, inlineSize?: number) => void {
    let observed: Observed | undefined;
    let target: Element | undefined;
    vi.stubGlobal('ResizeObserver', class {
        constructor(callback: Observed) { observed = callback; }
        observe(element: Element): void { target = element; }
        disconnect(): void { /* nothing to let go of */ }
    });
    return (blockSize, inlineSize = 1) => {
        if (observed === undefined || target === undefined) throw new Error('Nothing observes the probe.');
        observed([{ target, borderBoxSize: [{ blockSize, inlineSize }] }]);
    };
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe('the Layout Ceiling report (ADR-0053)', () => {
    it('ADR-0053: a probe laid out at nothing, taken out of the document or hidden, tells no ceiling', () => {
        vi.useFakeTimers();
        const lays = drivenObserver();
        const told: number[] = [];
        let heard = 0;
        const stop = browserReports.observeCeiling(document.createElement('div'), [], ceilingPx => { heard = ceilingPx; }, () => { told.push(heard); });

        lays(33_554_400);
        vi.runAllTimers();
        // Removed before the grid is disposed (a Blazor Server navigation), or under display: none.
        lays(0);
        vi.runAllTimers();
        // Laid out again at another scale or zoom, the ceiling it now has is told.
        lays(22_369_600);
        vi.runAllTimers();
        stop();

        expect(told).toEqual([33_554_400, 22_369_600]);
    });

    it('ADR-0053: the ceiling is half the tallest probe laid out, where a browser lays the first out at nothing and holds a sticky header so far', () => {
        vi.useFakeTimers();
        let observed: Observed | undefined;
        const watched: Element[] = [];
        vi.stubGlobal('ResizeObserver', class {
            constructor(callback: Observed) { observed = callback; }
            observe(probe: Element): void { watched.push(probe); }
            disconnect(): void { /* nothing to let go of */ }
        });
        const told: number[] = [];
        let heard = 0;
        const [first, second, third] = [document.createElement('div'), document.createElement('div'), document.createElement('div')] as const;
        const probes = [first, second, third];
        const stop = browserReports.observeCeiling(first, [second, third], ceilingPx => { heard = ceilingPx; }, () => { told.push(heard); });
        expect(watched).toEqual(probes);

        // Firefox: nothing for a length past its own limit, and those below it whole, of which a sticky header goes half
        // the way down. Then the page is zoomed, and an observation names the one probe whose size moved.
        observed?.([laid(first, 0), laid(second, 16_777_216), laid(third, 8_388_608)]);
        vi.runAllTimers();
        observed?.([laid(second, 0)]);
        vi.runAllTimers();
        observed?.([laid(second, 16_777_216)]);
        vi.runAllTimers();
        stop();

        expect(told).toEqual([8_388_608, 4_194_304, 8_388_608]);
    });
});

/** A window at `ratio` whose resolution the test moves, as a display's scale or a zoom moves it, and an element of
 * its document. Each media query it is asked for keeps its own listeners, as a browser's does: `asked` counts the
 * queries, and `listening` the listeners every one of them still holds. */
function windowAt(ratio: number): {
    readonly element: HTMLElement;
    readonly asked: () => number;
    readonly listening: () => number;
    readonly moveTo: (ratio: number) => void;
} {
    const view = new OtherWindow();
    const queries: { readonly media: string; readonly listeners: Set<() => void> }[] = [];
    let current = ratio;
    Object.defineProperty(view, 'devicePixelRatio', { get: () => current });
    Object.defineProperty(view, 'matchMedia', {
        value: (media: string) => {
            const query = { media, listeners: new Set<() => void>() };
            queries.push(query);
            return {
                addEventListener: (_type: string, listener: () => void): void => { query.listeners.add(listener); },
                removeEventListener: (_type: string, listener: () => void): void => { query.listeners.delete(listener); },
            };
        },
    });
    return {
        element: view.document.createElement('div') as unknown as HTMLElement,
        asked: () => queries.length,
        listening: () => queries.reduce((count, query) => count + query.listeners.size, 0),
        moveTo: next => {
            const before = `(resolution: ${current}dppx)`;
            const after = `(resolution: ${next}dppx)`;
            current = next;
            // A query hears a change when it starts or stops matching, and only then. Those are found before any
            // is told: one asked for while the change is told is asked of the window as it now is.
            const changed = queries.filter(query => (query.media === before) !== (query.media === after));
            for (const query of changed) for (const listener of query.listeners) listener();
        },
    };
}

/** A listener as its event and phase, which is what a removal has to name again. */
function listenerOf(type: string, options?: boolean | EventListenerOptions): string {
    return `${type}${(typeof options === 'boolean' ? options : options?.capture === true) ? ' (capture)' : ''}`;
}

describe('the Device Pixel report (ADR-0090)', () => {
    it('ADR-0090: an element in another window than the script\'s is told that window\'s Device Pixel (#565)', () => {
        const other = windowAt(2);
        const told: number[] = [];
        const stop = browserReports.observeDevicePixel(other.element, ratio => { told.push(ratio); });
        stop();

        expect(window.devicePixelRatio, 'the script\'s own window is at another scale').toBe(1);
        expect(told).toEqual([2]);
    });

    it('ADR-0090: a change is heard from the element\'s window, and the script\'s window is never asked (#565)', () => {
        const own = vi.spyOn(window, 'matchMedia');
        const other = windowAt(2);
        const told: number[] = [];
        const stop = browserReports.observeDevicePixel(other.element, ratio => { told.push(ratio); });

        // Dragged to a display of another scale, then zoomed: one query listened to at a time.
        other.moveTo(1);
        expect(other.listening()).toBe(1);
        other.moveTo(1.5);
        expect(other.listening()).toBe(1);
        stop();
        // Nothing hears the window once the grid has let go of it.
        other.moveTo(3);

        expect(told).toEqual([2, 1, 1.5]);
        expect(other.asked()).toBe(3);
        expect(other.listening(), 'the listeners left on any of the window\'s queries').toBe(0);
        expect(own).not.toHaveBeenCalled();
    });

    it('ADR-0090: an element of a document that no window shows has no Device Pixel, and is refused (#565)', () => {
        const unshown = document.implementation.createHTMLDocument('').createElement('div');

        expect(() => browserReports.observeDevicePixel(unshown, () => { /* never told */ }))
            .toThrow('The grid\'s element is in a document with no window: it has no Device Pixel.');
    });

    it('ADR-0090, ADR-0018: a grid refused for a root that no window shows leaves no observer and no listener behind (#565)', () => {
        const observing = new Set<object>();
        vi.stubGlobal('ResizeObserver', class {
            observe(): void { observing.add(this); }
            disconnect(): void { observing.delete(this); }
        });
        const unshown = document.implementation.createHTMLDocument('').createElement('div');
        // What the root hears, by event and phase, as the grid adds and removes it.
        const listening: string[] = [];
        const add = unshown.addEventListener.bind(unshown);
        const remove = unshown.removeEventListener.bind(unshown);
        unshown.addEventListener = (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void => {
            listening.push(listenerOf(type, options));
            add(type, listener, options);
        };
        unshown.removeEventListener = (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void => {
            const at = listening.indexOf(listenerOf(type, options));
            if (at !== -1) listening.splice(at, 1);
            remove(type, listener, options);
        };

        expect(() => createGrid(unshown, { columns: [{ name: 'Book', type: 'text', value: (row: { readonly book: string }) => row.book }], rows: [{ book: 'Rates' }] }))
            .toThrow('The grid\'s element is in a document with no window: it has no Device Pixel.');
        expect(observing.size).toBe(0);
        expect(listening).toEqual([]);
    });
});

/** A FontFaceSet's event of the faces of these families. */
const fontEvent = (type: string, families: readonly string[]): Event =>
    Object.assign(new Event(type), { fontfaces: families.map(family => ({ family })) });

const probes = (): number => document.querySelectorAll('[data-ex-font-probe]').length;

const inter: FontKey = { sizePx: 13, family: '"Inter Var", serif' };

/** Reads `inter` in a browser that lays every box out `px` wide. */
function readAt(px: number, weight?: CellWeight): void {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(DOMRect.fromRect({ width: px }));
    browserReports.readFont(document.createElement('div'), inter, weight);
    rect.mockRestore();
}

describe('the font reports (ADR-0630)', () => {
    it('ADR-0630: a document with no FontFaceSet is refused by name, rather than leave a grid deaf to its faces', () => {
        // happy-dom's document has none, as no browser the grid supports lacks one.
        expect('fonts' in document).toBe(false);
        expect(() => browserReports.observeFontLoading(document.createElement('div'), [{ key: inter }], () => undefined)).toThrow(/document\.fonts.*ADR-0630/);
    });

    it('ADR-0630: a face loaded or failed is told with its families, unquoted, and nothing is heard once let go', () => {
        const fonts = new EventTarget();
        Object.defineProperty(document, 'fonts', { value: fonts, configurable: true });
        try {
            const told: string[] = [];
            const stop = browserReports.observeFontLoading(document.createElement('div'), [{ key: inter }], report => {
                told.push(`${report.outcome}:${report.families.join('|')}`);
            });
            fonts.dispatchEvent(fontEvent('loadingdone', ['"Inter Var"', 'Roboto']));
            fonts.dispatchEvent(fontEvent('loadingerror', ['Georgia']));
            stop();
            fonts.dispatchEvent(fontEvent('loadingdone', ['Late']));
            expect(told).toEqual(['loaded:inter var|roboto', 'failed:georgia']);
        } finally {
            Reflect.deleteProperty(document, 'fonts');
        }
    });

    // Safari has `onloadingdone` and never fires it, and has no FontFaceSetLoadEvent (webkit.org/b/304091).
    it('ADR-0630: in a browser that never says a face loaded, a hidden line laid out at another width says it, one cause for every grid of the font, and goes with the last of them', () => {
        vi.useFakeTimers();
        const lays = drivenObserver();
        Object.defineProperty(document, 'fonts', { value: new EventTarget(), configurable: true });
        try {
            const told: FontLoadReport[] = [];
            const hear = (): (() => void) => browserReports.observeFontLoading(document.createElement('div'), [{ key: inter }], report => { told.push(report); });
            // The font as it was read before the face arrived, 30px a weight's line; the later reading is another grid's,
            // and is not what these two were drawn with.
            readAt(30);
            const [stopOne, stopTwo] = [hear(), hear()];
            expect(probes()).toBe(1);
            readAt(32);
            // Laid out at what the reading read, but for a rounding of the browser's; then at another width.
            lays(16, 90.01);
            vi.runAllTimers();
            expect(told).toEqual([]);
            lays(16, 126);
            vi.runAllTimers();
            expect(told.map(({ outcome, families }) => [outcome, ...families])).toEqual([['loaded', 'inter var', 'serif'], ['loaded', 'inter var', 'serif']]);
            expect(told[0]?.cause).toBe(told[1]?.cause);
            // The same width again, then a second face.
            lays(16, 126);
            vi.runAllTimers();
            stopOne();
            expect([told.length, probes()]).toEqual([2, 1]);
            lays(16, 130);
            vi.runAllTimers();
            stopTwo();
            expect([told.length, told[2]?.cause === told[0]?.cause, probes()]).toEqual([3, false, 0]);
        } finally {
            Reflect.deleteProperty(document, 'fonts');
        }
    });

    it('ADR-0630: a face that arrives between the font\'s reading and the line\'s first layout is told by that first report', () => {
        vi.useFakeTimers();
        const lays = drivenObserver();
        Object.defineProperty(document, 'fonts', { value: new EventTarget(), configurable: true });
        try {
            const told: FontLoadReport[] = [];
            readAt(30);
            const stop = browserReports.observeFontLoading(document.createElement('div'), [{ key: inter }], report => { told.push(report); });
            lays(16, 126);
            vi.runAllTimers();
            stop();
            expect(told).toHaveLength(1);
            // Heard before anything read the font: the first layout is what a later one is held to.
            const early: FontLoadReport[] = [];
            const unread: FontKey = { ...inter, sizePx: 14 };
            const stopEarly = browserReports.observeFontLoading(document.createElement('div'), [{ key: unread }], report => { early.push(report); });
            lays(16, 90);
            vi.runAllTimers();
            expect(early).toEqual([]);
            lays(16, 95);
            vi.runAllTimers();
            stopEarly();
            expect(early).toHaveLength(1);
        } finally {
            Reflect.deleteProperty(document, 'fonts');
        }
    });

    it('ADR-0630, ADR-0875: a font read at one weight for the cells that name it has a line of that weight alone, held to that reading', () => {
        vi.useFakeTimers();
        const lays = drivenObserver();
        Object.defineProperty(document, 'fonts', { value: new EventTarget(), configurable: true });
        try {
            const told: FontLoadReport[] = [];
            readAt(30);
            readAt(30, 'bold');
            const stop = browserReports.observeFontLoading(document.createElement('div'), [{ key: inter }, { key: inter, weight: 'bold' }], report => { told.push(report); });
            expect([...document.querySelectorAll('[data-ex-font-probe]')].map(line => line.childElementCount)).toEqual([3, 1]);
            stop();
            const stopBold = browserReports.observeFontLoading(document.createElement('div'), [{ key: inter, weight: 'bold' }], report => { told.push(report); });
            lays(16, 30);
            vi.runAllTimers();
            expect(told).toEqual([]);
            lays(16, 42);
            vi.runAllTimers();
            stopBold();
            expect([told.length, probes()]).toEqual([1, 0]);
        } finally {
            Reflect.deleteProperty(document, 'fonts');
        }
    });

    it('ADR-0630: where the browser says when a face loads, no line is laid out for it', () => {
        vi.stubGlobal('FontFaceSetLoadEvent', Event);
        Object.defineProperty(document, 'fonts', { value: new EventTarget(), configurable: true });
        try {
            const stop = browserReports.observeFontLoading(document.createElement('div'), [{ key: inter }], () => undefined);
            expect(probes()).toBe(0);
            stop();
        } finally {
            Reflect.deleteProperty(document, 'fonts');
        }
    });
});

/** A page whose asynchronous write settles as its item does, and whose execCommand answers `commands`. */
function page(commands: (doc: Document) => boolean): { readonly element: HTMLElement; readonly items: string[] } {
    const items: string[] = [];
    vi.stubGlobal('ClipboardItem', class {
        readonly flavours: Readonly<Record<string, Promise<Blob>>>;
        constructor(flavours: Readonly<Record<string, Promise<Blob>>>) { this.flavours = flavours; }
    });
    vi.spyOn(navigator.clipboard, 'write').mockImplementation(async given => {
        const [item] = given as unknown as readonly { readonly flavours: Readonly<Record<string, Promise<Blob>>> }[];
        const blobs = await Promise.all(Object.values(item?.flavours ?? {})); // oxlint-disable-line ex-grid/no-stand-in-default -- an item the test was not given has nothing to write
        for (const blob of blobs) items.push(await blob.text());
    });
    const element = document.createElement('div');
    document.body.append(element);
    Object.defineProperty(document, 'execCommand', { configurable: true, value: () => commands(document) });
    return { element, items };
}

/** A copy event as execCommand makes it, writing to `data`. */
function copyEvent(doc: Document, data: Map<string, string>): boolean {
    const event = new Event('copy', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { setData: (type: string, value: string) => { data.set(type, value); } } });
    doc.body.dispatchEvent(event);
    return true;
}

describe('the write of a Large Copy (ADR-0980 CP-38)', () => {
    const long = { text: 'T'.repeat(10), html: 'x'.repeat(500_001) };

    afterEach(() => {
        Reflect.deleteProperty(document, 'execCommand');
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        document.body.replaceChildren();
    });

    it('ADR-0980: a long one is set on a copy event made for it, which nothing else hears, and the asynchronous write is given up', async () => {
        const data = new Map<string, string>();
        const heard = vi.fn<() => void>();
        const { element, items } = page(doc => copyEvent(doc, data));
        document.body.addEventListener('copy', heard);
        expect(await browserReports.writeClipboard(element, Promise.resolve(long))).toBe(true);
        document.body.removeEventListener('copy', heard);
        expect([...data]).toEqual([['text/plain', long.text], ['text/html', long.html]]);
        expect([items, heard.mock.calls]).toEqual([[], []]);
        // The listeners went with the call: the page's next copy is its own.
        data.clear();
        copyEvent(document, data);
        expect(data.size).toBe(0);
    });

    it.each([
        ['makes no event', () => false],
        ['says it did and made none', () => true],
    ])('ADR-0980: where the browser %s, the asynchronous write writes it', async (_, commands) => {
        const { element, items } = page(commands);
        expect(await browserReports.writeClipboard(element, Promise.resolve(long))).toBe(true);
        expect(items).toEqual([long.text, long.html]);
    });

    it('ADR-0980: a short one is the asynchronous write\'s, and a copy that came to nothing writes nothing', async () => {
        const commands = vi.fn<() => boolean>(() => true);
        const { element, items } = page(commands);
        expect(await browserReports.writeClipboard(element, Promise.resolve({ text: 'a', html: '<table></table>' }))).toBe(true);
        expect(items).toEqual(['a', '<table></table>']);
        expect(await browserReports.writeClipboard(element, Promise.resolve(undefined))).toBe(false);
        expect(commands).not.toHaveBeenCalled();
    });

    it('ADR-0980: one the browser has refused already is not written on an event after all', async () => {
        const commands = vi.fn<() => boolean>(() => true);
        const { element } = page(commands);
        vi.spyOn(navigator.clipboard, 'write').mockRejectedValue(new DOMException('Write permission denied.', 'NotAllowedError'));
        const gathered = new Promise<typeof long>(done => { setTimeout(() => { done(long); }, 5); });
        const written = browserReports.writeClipboard(element, gathered);
        await expect(written).rejects.toThrow('Write permission denied.');
        await gathered;
        expect(commands).not.toHaveBeenCalled();
    });
});
