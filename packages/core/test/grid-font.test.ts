// @vitest-environment happy-dom
// Layer 2 (ADR-0630): a grid given a font, mounted in the DOM emulation, with the browser's reading of the font told by
// the harness (Told.readFont). The ledger is the document's, and the file's tests share one document, so each test
// uses sizes no other test of the file uses.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CellTextMetrics } from '../src/columns/cell-text-metrics';
import type { FontKey } from '../src/columns/measured-font';
import type { GridColumn } from '../src/dom/grid-column';
import { GridPresentationDefaults } from '../src/grid-presentation-defaults';
import { cellTextMeasure } from '../src/dom/cell-paint';
import { gridCellMetrics, gridCellTextMeasure, gridHeaderRequiredPx, gridTextGeometry, onGridCellFontLoaded, onGridFontLoaded } from '../src/text-geometry';
import type { FontProblem, GridOptions } from '../src/dom/grid-options';
import { mount, painted, rowsOf, unmountAll } from './grid-harness';

afterEach(unmountAll);

interface Amount { readonly id: string; readonly value: number }
const columns: readonly GridColumn<Amount>[] = [
    { name: 'Id', type: 'text', value: row => row.id, width: 60 },
    { name: 'Value', type: 'number', value: row => row.value, width: 90 },
];
const rows: readonly Amount[] = [{ id: 'a', value: 1 }, { id: 'b', value: 123_456_789 }];
const options = (font: GridOptions<Amount>['font'], more: Partial<GridOptions<Amount>> = {}): GridOptions<Amount> =>
    ({ columns, rows, rowHeight: 26, viewportHeight: 300, ...(font === undefined ? {} : { font }), ...more });
const hashed = (root: HTMLElement, row: number): boolean => rowsOf(root)[row]?.children[1]?.querySelector('.ex-hashes') !== null;
const token = (root: HTMLElement, name: string): string => root.style.getPropertyValue(name).trim();

// A fallback face with narrow digits, and the web face that arrives with wide ones.
const fallback = (glyph: string, key: FontKey): number => key.sizePx * (/[0-9]/u.test(glyph) ? 0.4 : 0.3);
const arrived = (glyph: string, key: FontKey): number => key.sizePx * (/[0-9]/u.test(glyph) ? 0.9 : 0.5);

describe('a grid given a font', () => {
    it('ADR-0630 section 1: writes its size and family on the root, the family its Wrapper\'s where it gives none', async () => {
        const { root, told } = mount(options({ sizePx: 13 }));
        await painted();
        expect(token(root, '--ex-font-size')).toBe('13px');
        expect(token(root, '--ex-font-family')).toBe('system-ui, sans-serif');
        expect(told.fontReads).toEqual([{ sizePx: 13, family: 'system-ui, sans-serif' }]);
        const wrapped = mount(options({ sizePx: 13 }, {
            presentationDefaults: new GridPresentationDefaults({ wideWidthPx: 14, digitWidthPx: 9, narrowWidthPx: 6, fontSizePx: 14, fontFamily: 'Roboto, sans-serif' }),
        }));
        await painted();
        expect(token(wrapped.root, '--ex-font-family')).toBe('Roboto, sans-serif');
        expect(wrapped.told.fontReads).toEqual([{ sizePx: 13, family: 'Roboto, sans-serif' }]);
    });

    it('ADR-0630 section 1: a grid given no font writes no family, and reads nothing', async () => {
        const { root, told } = mount(options(undefined));
        await painted();
        expect(token(root, '--ex-font-family')).toBe('');
        expect(told.fontReads).toEqual([]);
        expect(told.fontListeners).toBe(0);
    });

    it('ADR-0630 section 2: grids of 12px and 16px stand on one page, each judging #### by its own widths, and ten grids of one font read it once', async () => {
        const small = mount(options({ sizePx: 12, family: 'Arial' }));
        const large = mount(options({ sizePx: 16, family: 'Arial' }));
        const more = Array.from({ length: 9 }, () => mount(options({ sizePx: 12, family: 'Arial' })));
        await painted();
        expect(hashed(small.root, 1)).toBe(false);
        expect(hashed(large.root, 1)).toBe(true);
        expect(hashed(large.root, 0)).toBe(false);
        expect([small, large, ...more].flatMap(({ told }) => told.fontReads)).toEqual([{ sizePx: 12, family: 'Arial' }, { sizePx: 16, family: 'Arial' }]);
        expect(more.every(({ root }) => !hashed(root, 1))).toBe(true);
    });

    it('ADR-0630 section 3: the font is read as the grid takes it, never as it scrolls, renders or takes the same options again', async () => {
        const { view, told } = mount(options({ sizePx: 15 }));
        await painted();
        told.viewport({ contentHeightPx: 120 });
        view.update(options({ sizePx: 15 }));
        view.update(options({ sizePx: 15 }, { rowHeight: 30 }));
        await painted();
        expect(told.fontReads).toHaveLength(1);
    });

    it('ADR-0630 section 2: explicit Cell Metrics beat the font, which is then not read', async () => {
        const { root, told } = mount(options({ sizePx: 17 }, {
            rowHeight: 26, cellMetrics: new CellTextMetrics({ digitWidthPx: 2, cellHorizontalPaddingPx: 4 }),
        }));
        await painted();
        expect(told.fontReads).toEqual([]);
        expect(token(root, '--ex-font-size')).toBe('17px');
        expect(hashed(root, 1)).toBe(false);
    });

    it('ADR-0630 section 4: a face of its family loading has the font read again once for every grid, and #### follows', async () => {
        const family = 'Web Face, sans-serif';
        const one = mount(options({ sizePx: 11, family }), { glyphWidth: fallback });
        const two = mount(options({ sizePx: 11, family }), { glyphWidth: fallback });
        await painted();
        expect(hashed(one.root, 1)).toBe(false);
        // The face arrives, and its digits are wider than the fallback's.
        one.told.glyphWidth = arrived;
        two.told.glyphWidth = arrived;
        const cause = {};
        one.told.fontsLoaded(['web face'], 'loaded', cause);
        two.told.fontsLoaded(['web face'], 'loaded', cause);
        await painted();
        expect(one.told.fontReads.length + two.told.fontReads.length).toBe(2);
        expect(hashed(one.root, 1)).toBe(true);
        expect(hashed(two.root, 1)).toBe(true);
        // A face of another family is no business of these grids'.
        one.told.fontsLoaded(['other'], 'loaded', {});
        expect(one.told.fontReads.length + two.told.fontReads.length).toBe(2);
    });

    it('ADR-0630 section 4: a font read while its face was loading is read again by a later grid, though the grid that read it is gone', async () => {
        const family = 'Late Face, sans-serif';
        const early = mount(options({ sizePx: 17, family }), { glyphWidth: fallback, fontSettled: () => false });
        await painted();
        expect(hashed(early.root, 1)).toBe(false);
        // The only grid of the font goes before its face loads, so no grid hears the load.
        early.view.destroy();
        const later = mount(options({ sizePx: 17, family }), { glyphWidth: arrived });
        await painted();
        expect(later.told.fontReads).toEqual([{ sizePx: 17, family }]);
        expect(hashed(later.root, 1)).toBe(true);
    });

    it('ADR-0630 section 4: a face of its family that failed is told, and the grid stays on what it measured', async () => {
        const problems: FontProblem[] = [];
        const { told } = mount(options({ sizePx: 19, family: '"Missing Face", serif' }, { rowHeight: 30, onFontProblem: problem => { problems.push(problem); } }));
        await painted();
        told.fontsLoaded(['missing face'], 'failed');
        told.fontsLoaded(['someone else'], 'failed');
        expect(problems).toEqual([{ font: { sizePx: 19, family: '"Missing Face", serif' }, family: 'missing face' }]);
        expect(told.fontReads).toHaveLength(1);
    });

    it('ADR-0630 section 4 / ADR-0018: the grid hears the fonts only while it has a font, and not once destroyed', async () => {
        const { view, told } = mount(options({ sizePx: 21 }, { rowHeight: 30 }));
        await painted();
        expect(told.fontListeners).toBe(1);
        view.update(options(undefined));
        expect(told.fontListeners).toBe(0);
        view.update(options({ sizePx: 21 }, { rowHeight: 30 }));
        expect(told.fontListeners).toBe(1);
        view.destroy();
        expect(told.fontListeners).toBe(0);
    });

    it('ADR-0630 sections 1 and 5: a font that cannot be drawn is refused whole, and the grid stays as it was', async () => {
        const { root, view } = mount(options({ sizePx: 13 }));
        await painted();
        expect(() => { view.update(options({ sizePx: 22 })); }).toThrow(/taller than the row \(26px\)/u);
        expect(() => { view.update(options({ family: '' })); }).toThrow(/font\.family/u);
        expect(() => { view.update(options({ sizePx: 13 }, { onFontProblem: 1 as unknown as () => void })); }).toThrow(/onFontProblem is a function/u);
        expect(token(root, '--ex-font-size')).toBe('13px');
    });
});

// The emulation lays nothing out, so a reading the helpers take themselves is told here, as the harness tells a grid's:
// each glyph of the hidden reading laid out at `widthOf` its text, and every face loaded unless `settled` says not.
const browserLike = (widthOf: (text: string, sizePx: number) => number, settled: () => boolean = () => true): () => void => {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement): DOMRect {
        const reading = this.closest('[data-ex-font-reading]') !== null;
        const column = this.parentElement;
        const width = reading && column?.parentElement?.hasAttribute('data-ex-font-reading') === true
            ? widthOf(this.textContent, Number.parseFloat(column.style.fontSize)) : 0;
        return DOMRect.fromRect({ width, height: 0 });
    });
    Object.defineProperty(document, 'fonts', { value: { check: settled }, configurable: true });
    return () => {
        rect.mockRestore();
        Reflect.deleteProperty(document, 'fonts');
    };
};

// Digits at 0.5 of the em, everything else at 0.45, a run of ten exactly ten glyphs wide. Every glyph measured is one
// code point, which is what the length counts.
const evenly = (text: string, sizePx: number): number => Array.from(text).length * sizePx * (/[0-9]/u.test(text) ? 0.5 : 0.45);
// The header a column named Notional needs beside an Arial grid of `sizePx`, with its button and its sort mark.
const notionalRequired = (sizePx: number): number => gridHeaderRequiredPx('Notional', { font: { sizePx, family: 'Arial' }, document, menuButton: true, sortable: true });

// Issue #638: the helpers a Consumer sizes columns with beside the grid take its font, and charge what the grid charges.
describe('the text-geometry helpers given a font', () => {
    it('#638, ADR-0630 section 2: a width sized by the helpers in the grid\'s document is the grid\'s, read once for both', async () => {
        const { told } = mount(options({ sizePx: 18, family: 'Arial' }));
        await painted();
        const metrics = gridCellMetrics({ font: { sizePx: 18, family: 'Arial' }, document });

        // The harness lays the digit class's widest glyph, a currency sign, out at 0.6 of the em: 10.8px at 18px,
        // rounded up to the next 1/64px.
        expect(metrics.digitWidthPx).toBe(Math.ceil(18 * 0.6 * 64) / 64);
        expect(gridTextGeometry({ font: { sizePx: 18, family: 'Arial' }, document }).digitWidthPx).toBe(metrics.digitWidthPx);
        expect(cellTextMeasure('compact', { font: { sizePx: 18, family: 'Arial' }, document })).toBe(metrics);
        expect(told.fontReads).toEqual([{ sizePx: 18, family: 'Arial' }]);
    });

    it('#638, ADR-0630 section 2: the helpers read a font no grid has read yet, and a grid of it drawn after reads nothing', async () => {
        const restore = browserLike(evenly);
        let metrics;
        try {
            metrics = gridCellMetrics({ font: { sizePx: 20, family: 'Arial' }, document });
        } finally {
            restore();
        }
        expect(metrics.digitWidthPx).toBe(10);
        // Any other glyph is charged no less than the em, which a fallback paints it on, though this face lays its letters out narrower.
        expect(metrics.otherWidthPx).toBe(20);
        expect(metrics.fullWidthPx).toBe(20);
        const { told } = mount(options({ sizePx: 20, family: 'Arial' }));
        await painted();
        expect(told.fontReads).toEqual([]);
        // Asked again, the helpers hand the same metrics: nothing is resolved or read twice.
        expect(gridCellMetrics({ font: { sizePx: 20, family: 'Arial' }, document })).toBe(metrics);
    });

    it('#638, ADR-0630 section 1: the font resolves as the grid resolves it, its family the Wrapper\'s where it names none, its size the preset\'s', async () => {
        const defaults = new GridPresentationDefaults({ wideWidthPx: 14, digitWidthPx: 9, narrowWidthPx: 6, fontSizePx: 14, fontFamily: 'Georgia, serif' });
        const { told } = mount(options({ family: 'Verdana' }, { presentationDefaults: defaults, density: 'excel' }));
        const wrapped = mount(options({ sizePx: 18 }, { presentationDefaults: defaults }));
        await painted();
        expect([...told.fontReads, ...wrapped.told.fontReads]).toEqual([{ sizePx: 12, family: 'Verdana' }, { sizePx: 18, family: 'Georgia, serif' }]);

        // Both are in the ledger already: the helpers read nothing, and would refuse a reading in the emulation.
        const excel = gridTextGeometry({ density: 'excel', font: { family: 'Verdana' }, document });
        expect(excel.digitWidthPx).toBe(Math.ceil(12 * 0.6 * 64) / 64);
        expect(excel.fullWidthPx).toBe(12);
        const georgia = gridTextGeometry({ presentationDefaults: defaults, font: { sizePx: 18 }, document });
        expect(georgia.digitWidthPx).toBe(Math.ceil(18 * 0.6 * 64) / 64);
    });

    it('#638: a header sized beside a grid given a font is charged that font\'s widths, the larger size charging more', async () => {
        mount(options({ sizePx: 12, family: 'Arial' }));
        mount(options({ sizePx: 18, family: 'Arial' }));
        await painted();
        const small = notionalRequired(12);
        const large = notionalRequired(18);
        expect(large).toBeGreaterThan(small);
        // Eight letters at 0.6 of the em, then the same slack, button and mark: the difference is the letters' alone,
        // and the slack's em (ADR-0016).
        expect(large - small).toBeCloseTo(8 * (Math.ceil(18 * 0.6 * 64) - Math.ceil(12 * 0.6 * 64)) / 64 + (18 - 12), 5);
    });

    it('#638, ADR-0630 section 4: asked after a face of the font loaded, the helpers follow the face, as the grid does', () => {
        let loaded = false;
        let wide = false;
        const restore = browserLike((text, sizePx) => evenly(text, sizePx) * (wide ? 2 : 1), () => loaded);
        try {
            const before = gridCellMetrics({ font: { sizePx: 9.5, family: '"Late Face"' }, document });
            expect(before.digitWidthPx).toBe(4.75);
            loaded = true;
            wide = true;
            const after = gridCellMetrics({ font: { sizePx: 9.5, family: '"Late Face"' }, document });
            expect(after.digitWidthPx).toBe(9.5);
        } finally {
            restore();
        }
    });

    it('#638, ADR-0630 section 5: a font with no document to read it in is refused by name, never charged the preset\'s widths', () => {
        expect(() => gridTextGeometry({ font: { sizePx: 13 } })).toThrow(/font of 13px system-ui, sans-serif is measured in the document the grid is drawn in: give its document too.*ADR-0630/u);
        expect(() => cellTextMeasure('compact', { font: { family: 'Inter' } })).toThrow(/give its document too/u);
        expect(() => gridCellMetrics({ font: { sizePx: 13 }, document: Object.create(null) as Document })).toThrow(/document is the Document the grid is drawn in/u);
        expect(() => gridCellMetrics({ font: { sizePx: -1 }, document })).toThrow(/font\.sizePx is a finite, positive number/u);
        // Cell Metrics given state the widths: nothing is read, and the size still charges a full-width glyph its em.
        const cellMetrics = new CellTextMetrics({ digitWidthPx: 8, cellHorizontalPaddingPx: 4 });
        const given = gridCellMetrics({ font: { sizePx: 13 }, cellMetrics });
        expect(given.digitWidthPx).toBe(8);
        expect(given.fullWidthPx).toBe(13);
    });
});

// Issue #637: what a Consumer that sized something with the helpers, as a Sheet sizes its columns, sizes again by.
describe('onGridFontLoaded', () => {
    it('#637, ADR-0630 section 4: tells a face of the font loaded once the font is read again for it, and nothing else', () => {
        let wide = false;
        const restore = browserLike((text, sizePx) => evenly(text, sizePx) * (wide ? 2 : 1));
        const fonts = new EventTarget();
        Object.defineProperty(document, 'fonts', { value: Object.assign(fonts, { check: () => true }), configurable: true });
        try {
            const heard = { font: { sizePx: 10.5, family: '"Heard Face", serif' }, document };
            expect(gridCellMetrics(heard).digitWidthPx).toBe(5.25);
            let told = 0;
            const stop = onGridFontLoaded(document.body, heard, () => {
                told++;
                // The font is read again for the report before the Consumer is told, though every face read had loaded.
                expect(gridCellMetrics(heard).digitWidthPx).toBe(10.5);
            });
            wide = true;
            fonts.dispatchEvent(Object.assign(new Event('loadingdone'), { fontfaces: [{ family: 'Another Face' }] }));
            fonts.dispatchEvent(Object.assign(new Event('loadingerror'), { fontfaces: [{ family: 'Heard Face' }] }));
            expect(told).toBe(0);
            fonts.dispatchEvent(Object.assign(new Event('loadingdone'), { fontfaces: [{ family: '"Heard Face"' }] }));
            expect(told).toBe(1);
            stop();
            fonts.dispatchEvent(Object.assign(new Event('loadingdone'), { fontfaces: [{ family: 'Heard Face' }] }));
            expect(told).toBe(1);
        } finally {
            restore();
        }
    });

    it('#637: refuses options with no font, and a loaded that is no function', () => {
        expect(() => onGridFontLoaded(document.body, {}, () => undefined)).toThrow(/options give none.*ADR-0630/u);
        expect(() => onGridFontLoaded(document.body, { font: { sizePx: 12 } }, 'later' as unknown as () => void)).toThrow(/loaded is a function/u);
    });
});

const none = (): undefined => undefined;

// ADR-0875 section 3: the same for a cell's own font, which is charged for one weight.
describe('onGridCellFontLoaded', () => {
    it('ADR-0875 section 3: tells a face of a cell\'s font loaded once its weight is read again, and hears nothing where every face has loaded or no font is read', () => {
        let wide = false;
        const late = new Set(['Cell Face']);
        const restore = browserLike((text, sizePx) => evenly(text, sizePx) * (wide ? 2 : 1));
        const fonts = new EventTarget();
        Object.defineProperty(document, 'fonts', { value: Object.assign(fonts, { check: (font: string) => ![...late].some(family => font.includes(family)) }), configurable: true });
        const loads = (family: string): void => { fonts.dispatchEvent(Object.assign(new Event('loadingdone'), { fontfaces: [{ family }] })); };
        try {
            const bold = { font: { sizePx: 20, family: '"Cell Face"' }, bold: true };
            const digit = (): number => gridCellTextMeasure({ document }, bold).digitWidthPx;
            expect(digit()).toBe(10);
            let told = 0;
            const hear = () => onGridCellFontLoaded(document.body, { document }, bold, () => {
                told++;
                expect(digit()).toBe(20);
            });
            const stop = hear();
            wide = true;
            loads('Another Face');
            expect(told).toBe(0);
            late.clear();
            loads('Cell Face');
            expect(told).toBe(1);
            stop?.();
            loads('Cell Face');
            expect(told).toBe(1);

            // Nothing to wait for: its faces have loaded; the grid's own font where none was given, or Cell Metrics were.
            expect(hear()).toBeUndefined();
            late.add('Cell Face');
            const grids = { font: { sizePx: 20, family: '"Cell Face"' }, document };
            expect(onGridCellFontLoaded(document.body, { document }, {}, none)).toBeUndefined();
            expect(onGridCellFontLoaded(document.body, { ...grids, cellMetrics: new CellTextMetrics({ digitWidthPx: 8, cellHorizontalPaddingPx: 4 }) }, {}, none)).toBeUndefined();
            const heard = onGridCellFontLoaded(document.body, grids, {}, none);
            expect(heard).toBeTypeOf('function');
            heard?.();
        } finally {
            restore();
        }
    });

    it('ADR-0875 section 3: waits for a face on its way that the browser\'s check passes: one that holds other signs than a space, and in Safari one it calls failed while a fallback is painted', () => {
        const restore = browserLike(evenly);
        const face = { family: '"Cell Face"', status: 'loading' };
        Object.defineProperty(document, 'fonts', { value: Object.assign(new EventTarget(), { check: () => true, [Symbol.iterator]: () => [face].values() }), configurable: true });
        const waits = (status: string, family = '"Cell Face"'): boolean => {
            Object.assign(face, { status, family });
            const stop = onGridCellFontLoaded(document.body, { document }, { font: { sizePx: 20, family: 'cell face, serif' } }, none);
            stop?.();
            return stop !== undefined;
        };
        try {
            expect([waits('loading'), waits('error'), waits('loaded'), waits('unloaded'), waits('error', 'Another Face')]).toEqual([true, true, false, false, false]);
            // Every other browser says when a face fails, and calls none failed that may still come.
            vi.stubGlobal('FontFaceSetLoadEvent', Event);
            expect([waits('loading'), waits('error')]).toEqual([true, false]);
        } finally {
            vi.unstubAllGlobals();
            restore();
        }
    });
});
