// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): the rows in view as the browser tells the Layout Ceiling (ADR-0053), for the first
// time and again under another zoom. The emulation lays nothing out, so a test gives the scroller the browser's own
// rule: an offset past what is laid out is cut to the furthest one there is.
import { afterEach, describe, expect, it } from 'vitest';
import { selectionRange } from '../src/selection/range';
import { GridView } from '../src/dom/grid-view';
import { painted, q, Told, trades, type Trade } from './grid-harness';

const atScaleOne = 33_554_428;
const at150Percent = 22_369_618;
const visiblePx = 1_480;
const rowHeight = 280;
// The header band is a row tall, and stands in the scroll content above the rows.
const bandPx = rowHeight;
// 28,000,000px of rows, over the ceiling at 150% and under the one at 100%.
const rows = trades(100_000);
const options = { columns: [{ name: 'Book', type: 'text', value: (each: Trade) => each.book }], rows, rowHeight, viewportHeight: visiblePx } as const;

/** A scroller whose rows are laid out no taller than `laidOutPx`, or at nothing. */
class Scroller {
    readonly element: HTMLElement;
    laidOutPx: number;
    #held = 0;

    constructor(element: HTMLElement, laidOutPx: number) {
        this.element = element;
        this.laidOutPx = laidOutPx;
        Object.defineProperty(element, 'scrollTop', {
            configurable: true, get: () => this.#held, set: (px: number) => { this.#held = this.#cut(px); },
        });
    }

    #cut(px: number): number {
        return Math.max(0, Math.min(px, bandPx + this.laidOutPx - visiblePx));
    }

    /** The browser lays the rows out again: an offset past its end is cut, and its scroll event is still to come. */
    layOut(laidOutPx: number): void {
        this.laidOutPx = laidOutPx;
        this.#held = this.#cut(this.#held);
    }

    async tellScroll(): Promise<void> {
        this.element.dispatchEvent(new Event('scroll'));
        await painted();
    }
}

function untold(laidOutPx: number): { readonly root: HTMLElement; readonly view: GridView<Trade>; readonly told: Told; readonly scroller: Scroller } {
    const root = document.createElement('div');
    document.body.append(root);
    const told = new Told();
    const view = new GridView(root, options, told);
    const scroller = new Scroller(q(root, '.ex-scroller'), laidOutPx);
    told.viewport();
    return { root, view, told, scroller };
}

const firstRow = (root: HTMLElement): number => Number(q(root, '.ex-viewport').dataset['exFirstRow']);

describe('the rows in view when a Layout Ceiling is told (ADR-0053)', () => {
    const views: GridView<Trade>[] = [];
    const opened = (laidOutPx: number): ReturnType<typeof untold> => {
        const grid = untold(laidOutPx);
        views.push(grid.view);
        return grid;
    };
    afterEach(() => {
        for (const view of views.splice(0)) view.destroy();
        document.body.replaceChildren();
    });

    // The browser says it cut the offset by a scroll event, in the frame after the one that lays the rows out; or in the
    // same frame, before the ceiling, where a script on the page read a layout first (a listener of `resize`, say).
    it.each([['after', false], ['before', true]])('ADR-0053: another zoom keeps the first visible row, the browser\'s cut told %s the ceiling, and so does the zoom back', async (_, cutToldFirst) => {
        const { root, told, scroller } = opened(atScaleOne);
        told.ceiling(atScaleOne);
        await painted();
        scroller.element.scrollTop = 90_000 * rowHeight;
        await scroller.tellScroll();
        expect(firstRow(root)).toBe(90_000);

        scroller.layOut(at150Percent);
        if (cutToldFirst) await scroller.tellScroll();
        told.hearCeiling(at150Percent);
        if (!cutToldFirst) await scroller.tellScroll();
        told.tellCeiling();
        await painted();
        expect(firstRow(root)).toBe(90_000);
        expect(scroller.element.scrollTop).toBeLessThan(at150Percent - visiblePx);

        scroller.layOut(atScaleOne);
        told.ceiling(atScaleOne);
        await painted();
        expect([firstRow(root), Math.round(scroller.element.scrollTop)]).toEqual([90_000, 90_000 * rowHeight]);
    });

    it('ADR-0053: a scroll the grid has not heard yet stands when a ceiling is told', async () => {
        const { root, told, scroller } = opened(atScaleOne);
        told.ceiling(atScaleOne);
        await painted();
        scroller.element.scrollTop = 1_000 * rowHeight;
        await scroller.tellScroll();

        scroller.element.scrollTop = 0;
        told.ceiling(at150Percent);
        await painted();
        await scroller.tellScroll();
        expect([firstRow(root), scroller.element.scrollTop]).toEqual([0, 0]);
    });

    it.each([
        ['cuts the offset short, as Chrome at 150%', at150Percent, at150Percent],
        ['lays the content out at nothing, as Firefox', 0, 17_000_000],
        ['holds the offset, as Chrome at 100%', atScaleOne, atScaleOne],
    ])('ADR-0053, ADR-0012: a place selected before the first ceiling is in view after it, where the browser %s', async (_, laidOutPx, ceilingPx) => {
        const { root, view, told, scroller } = opened(laidOutPx);
        expect(view.placeSelection(selectionRange(90_000, 0, 1, 1), { row: 90_000, column: 0 }, 0)).toBe(true);
        await painted();
        await scroller.tellScroll();
        scroller.layOut(ceilingPx);
        told.ceiling(ceilingPx);
        await painted();
        await scroller.tellScroll();
        expect([firstRow(root), root.querySelectorAll('.ex-focus').length]).toEqual([89_996, 1]);
    });

    it('ADR-0053: an offset somebody else scrolled to before the first ceiling is read through it', async () => {
        const { root, told, scroller } = opened(at150Percent);
        await painted();
        scroller.element.scrollTop = Number.MAX_SAFE_INTEGER;
        await scroller.tellScroll();
        told.ceiling(at150Percent);
        await painted();
        // The end, six rows painted, not the row the offset showed before the grid knew its ceiling.
        expect(firstRow(root)).toBe(99_994);
    });

    it('ADR-0220: a ceiling heard and not painted yet leaves the grid unsettled', async () => {
        const { root, told } = opened(atScaleOne);
        told.ceiling(atScaleOne);
        await painted();
        expect(root.hasAttribute('data-ex-settled')).toBe(true);
        told.hearCeiling(at150Percent);
        expect(root.hasAttribute('data-ex-settled')).toBe(false);
        told.tellCeiling();
        await painted();
        expect(root.hasAttribute('data-ex-settled')).toBe(true);
    });
});
