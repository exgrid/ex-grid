// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): rows of their own height (ADR-0870). The source names them for the whole result; the
// grid places the rows, the Selection, the editor and the bands by them, keeps the row at the top edge where it is when
// they change, and paints no row again for a height that is not its own.
import { afterEach, describe, expect, it } from 'vitest';
import { GridSource } from '../src/source/grid-source';
import type { GridOptions } from '../src/dom/grid-options';
import { RowHeights } from '../src/viewport/row-heights';
import { columns, mount, painted, q, scrollTo, trades, unmountAll, type Trade } from './grid-harness';

afterEach(unmountAll);

// 24 px rows in a readable height of 456 px under a 24 px header: 19 rows of the grid's height.
const base = { columns, rowHeight: 24, headerHeight: 24, viewportHeight: 480, showSelectionSummary: false } as const;
const tall = new Map([['Book-2', 72], ['Book-5', 48], ['Book-6', 12]]);
const heightOf = (trade: Trade): number | undefined => tall.get(trade.book);
const sourceOf = (count = 1000, rowHeightOf: (row: Trade) => number | undefined = heightOf): ReturnType<typeof GridSource.from<Trade>> =>
    GridSource.from(trades(count), { rowHeightOf });
const grid = (options: Partial<GridOptions<Trade>> = {}): ReturnType<typeof mount<Trade>> => mount({ ...base, source: sourceOf(), ...options });

const rowAt = (root: HTMLElement, index: number): HTMLElement => {
    const row = q(root, `[id$="r${index}c0"]`).parentElement;
    if (row === null) throw new Error('A cell stands in its row.');
    return row;
};
const styleOf = (root: HTMLElement, selector: string): string => String(q(root, selector).getAttribute('style'));
const focus = (root: HTMLElement): string => String((root.querySelector('.ex-key-field') ?? q(root, '.ex-table')).getAttribute('aria-activedescendant')).replace(/^.*(r\d+c\d+)$/u, '$1');
const layerTopPx = (root: HTMLElement): number => Number(/translateY\(round\(nearest, (-?[\d.]+)px/u.exec(styleOf(root, '.ex-viewport'))?.[1]);

function key(root: HTMLElement, name: string, init: KeyboardEventInit = {}): void {
    root.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));
}

function press(root: HTMLElement, x: number, y: number): void {
    for (const type of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mousedown' ? 1 : 0 });
        Object.defineProperty(event, 'offsetX', { value: x });
        Object.defineProperty(event, 'offsetY', { value: y });
        q(root, '.ex-viewport').dispatchEvent(event);
    }
}

describe('Rows of their own height (ADR-0870)', () => {
    it('ADR-0870: a row stands at the height its source names, the others at the grid\'s, and the scroll height is their sum', async () => {
        const { root } = grid();
        await painted();
        expect([1, 2, 5, 6, 7].map(index => rowAt(root, index).style.height)).toEqual(['', '72px', '48px', '12px', '']);
        // A row shorter than the grid's keeps its line in its middle; a taller one has it where the others do.
        expect([2, 6].map(index => rowAt(root, index).style.lineHeight)).toEqual(['', '12px']);
        expect(q(root, '.ex-spacer').style.getPropertyValue('--ex-spacer-height')).toBe(`${24 + (1000 * 24) + 48 + 24 - 12}px`);
    });

    it('ADR-0870 / ADR-0008: a press lands on the row whose pixels it is on, and the Focus is painted at that row\'s height', async () => {
        const { root } = grid();
        await painted();
        // Row 2 spans 48 to 120 px, and row 3 begins there.
        press(root, 130, 118);
        await painted();
        expect(focus(root)).toBe('r2c1');
        expect(styleOf(root, '.ex-focus')).toContain('top: 48px; width: 100px; height: 72px');
        press(root, 130, 121);
        await painted();
        expect(focus(root)).toBe('r3c1');
        expect(styleOf(root, '.ex-focus')).toContain('top: 120px; width: 100px; height: 24px');
    });

    it('ADR-0870 / ADR-0206: a range is as tall as its rows together', async () => {
        const { root } = grid();
        await painted();
        press(root, 130, 30);
        key(root, 'ArrowDown', { shiftKey: true });
        key(root, 'ArrowDown', { shiftKey: true });
        await painted();
        expect(styleOf(root, '.ex-range')).toContain('top: 24px; width: 100px; height: 120px');
    });

    it('ADR-0870 / ADR-0010: the Cell Editor has its cell\'s box, its line where the cell\'s first line is', async () => {
        const { root } = grid({ columns: columns.map(column => ({ ...column, editable: true })), onEdit: () => { /* nothing is committed here */ } });
        await painted();
        press(root, 130, 100);
        key(root, 'F2');
        await painted();
        expect(styleOf(root, '.ex-editor')).toContain('top: 48px; width: 100px; height: 72px; padding-bottom: 48px');
    });

    it('ADR-0870 / ADR-0012: arrows, PageDown and Ctrl+End move by rows, each revealed whole', async () => {
        const { root } = grid({ source: sourceOf(1000, trade => (Number(trade.book.slice(5)) % 2 === 0 ? 100 : undefined)) });
        await painted();
        press(root, 130, 5);
        key(root, 'PageDown');
        await painted();
        // Rows 1 to 7 come to 24*4 + 100*3 = 396 px, and row 8's 100 would not fit with them in 456.
        expect(focus(root)).toBe('r7c1');
        key(root, 'End', { ctrlKey: true });
        await painted();
        expect(focus(root)).toBe('r999c1');
        const content = (500 * 100) + (500 * 24);
        expect(q(root, '.ex-scroller').scrollTop).toBe(content - 456);
    });

    it('ADR-0870 / ADR-0003: a height that changed moves the rows and paints no cell again', async () => {
        const heights = new Map<string, number>([['Book-2', 72]]);
        const source = sourceOf(1000, trade => heights.get(trade.book));
        const { root } = grid({ source });
        await painted();
        const before = [1, 2, 3].map(index => rowAt(root, index));
        heights.set('Book-2', 36);
        source.rowHeightsChanged();
        await painted();
        expect([1, 2, 3].map(index => rowAt(root, index))).toEqual(before);
        expect(before.every((element, i) => element === rowAt(root, i + 1))).toBe(true);
        expect(rowAt(root, 2).style.height).toBe('36px');
        expect(q(root, '.ex-spacer').style.getPropertyValue('--ex-spacer-height')).toBe(`${24 + (1000 * 24) + 12}px`);
    });

    it('ADR-0870 / ADR-0028: heights that change above the Viewport leave what it shows where it is', async () => {
        const heights = new Map<string, number>();
        const source = sourceOf(1000, trade => heights.get(trade.book));
        const { root, told } = grid({ source });
        await painted();
        await scrollTo(root, 4810);
        told.clock.advance(1000);
        await painted();
        expect(q(root, '.ex-viewport').getAttribute('data-ex-first-row')).toBe('200');
        heights.set('Book-10', 124);
        heights.set('Book-300', 500);
        source.rowHeightsChanged();
        await painted();
        // Row 200's top edge stood 10 px above the readable area, and still does.
        expect(q(root, '.ex-scroller').scrollTop).toBe(4910);
        expect(q(root, '.ex-viewport').getAttribute('data-ex-first-row')).toBe('200');
        expect(layerTopPx(root) - 4910).toBe(-10);
    });

    it('ADR-0870 / ADR-0600: the bands of Pinned Rows are as tall as their rows', async () => {
        const { root } = grid({ pinnedRowCount: 3, pinnedTrailingRowCount: 1, source: sourceOf(1000, trade => (trade.book === 'Book-999' ? 40 : heightOf(trade))) });
        await painted();
        expect(styleOf(root, '.ex-pinned-rows-top')).toContain('height: 120px');
        expect(styleOf(root, '.ex-pinned-rows-bottom')).toContain('height: 40px');
        expect(q(root, '.ex-pinned-rows-top').querySelectorAll<HTMLElement>('.ex-row')[2]?.style.height).toBe('72px');
    });

    it('ADR-0870 / ADR-0015: a page is as tall as its own rows', async () => {
        const { root } = grid({ pageSize: 4 });
        await painted();
        expect(q(root, '.ex-spacer').style.getPropertyValue('--ex-spacer-height')).toBe(`${24 + (3 * 24) + 72}px`);
    });

    it('ADR-0870: a Sort takes each row\'s height with it, and a source\'s heights are the same object while none changed', async () => {
        const source = sourceOf(20);
        const { root } = grid({ source });
        await painted();
        const held = source.snapshot().rowHeights;
        source.setSorts([{ column: 'Notional', direction: 'descending' }]);
        await painted();
        expect(rowAt(root, 17).style.height).toBe('72px');
        expect(source.snapshot().rowHeights?.heightOf(17)).toBe(72);
        source.setSorts([]);
        expect(source.snapshot().rowHeights).not.toBe(held);
        expect(source.snapshot().rowHeights?.equals(held ?? RowHeights.none)).toBe(true);
        const again = source.snapshot().rowHeights;
        source.rowHeightsChanged();
        expect(source.snapshot().rowHeights).toBe(again);
        expect(() => { GridSource.from(trades(2)).rowHeightsChanged(); }).toThrow(/ADR-0870/u);
    });
});
