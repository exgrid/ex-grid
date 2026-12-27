// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a Viewport as tall as its rows (ADR-1021). Its height is worked out from what the source says
// of its rows, and is written before a paint, so every figure here is arithmetic over what the grid was handed.
import { describe, expect, it } from 'vitest';
import { defined, present } from '../../shared/src/must';
import { GridSource } from '../src/source/grid-source';
import type { ViewportHeight } from '../src/dom/grid-options';
import { columns, mount, painted, q, rowsOf, styleOf, trades, type Trade } from './grid-harness';

const scrollerOf = (root: HTMLElement): string | null => styleOf(q(root, ':scope > .ex-scroller'));
const pressed = (element: Element): void => {
    for (const type of ['mousedown', 'mouseup', 'click']) element.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
};

// Pages of 10 rows at 40px, of 10 at 20px and of 5 at the grid's height.
const heightsByPage = (trade: Trade): number | undefined => (trade.notional < 10_000 ? 40 : trade.notional < 20_000 ? 20 : undefined);

const at = (viewportHeight: unknown) => () => mount({ columns, rows: trades(1), viewportHeight: viewportHeight as ViewportHeight });

describe('viewportHeight \'rows\'', () => {
    it('ADR-1021: the Viewport is the header and its rows, all of them painted, and nothing scrolls down in it', async () => {
        const { root } = mount({ columns, rows: trades(5), rowHeight: 24, headerHeight: 32, viewportHeight: 'rows' });
        await painted();
        expect(scrollerOf(root)).toBe('width: 800px; height: 152px; overflow-y: hidden');
        expect(rowsOf(root)).toHaveLength(5);
    });

    it('ADR-1021: past the most it comes to it scrolls, 600px unless said, and the DOM does not grow with the rows', async () => {
        const { root, view } = mount({ columns, rows: trades(100_000), rowHeight: 24, viewportHeight: 'rows' });
        await painted();
        expect(scrollerOf(root)).toBe('width: 800px; height: 600px');
        expect(rowsOf(root)).toHaveLength(25);
        view.update({ columns, rows: trades(100_000), rowHeight: 24, viewportHeight: { rowsUpTo: 240 } });
        await painted();
        expect(scrollerOf(root)).toBe('width: 800px; height: 240px');
        expect(rowsOf(root)).toHaveLength(10);
        // The very height the rows need is no more than they need.
        view.update({ columns, rows: trades(9), rowHeight: 24, viewportHeight: { rowsUpTo: 240 } });
        await painted();
        expect(scrollerOf(root)).toBe('width: 800px; height: 240px; overflow-y: hidden');
    });

    it('ADR-1021 ADR-0013: the strip a horizontal scrollbar takes is added, and comes off again with it', async () => {
        const { root, told } = mount({ columns, rows: trades(5), rowHeight: 24, viewportWidth: 150, viewportHeight: 'rows' });
        await painted();
        told.viewport({ gutterHeightPx: 12, contentHeightPx: 132, contentWidthPx: 150 });
        await painted();
        expect(scrollerOf(root)).toBe('width: 150px; height: 156px; overflow-y: hidden');
        expect(rowsOf(root)).toHaveLength(5);
        told.viewport({ contentHeightPx: 156, contentWidthPx: 150 });
        await painted();
        expect(scrollerOf(root)).toBe('width: 150px; height: 144px; overflow-y: hidden');
    });

    it('ADR-1021: rows that come, go or are filtered away change it, and no rows have the room of three', async () => {
        const source = GridSource.from(trades(8));
        const { root } = mount<Trade>({ columns, source, rowHeight: 24, viewportHeight: 'rows', showEmptyMessage: true });
        await painted();
        expect(scrollerOf(root)).toContain('height: 216px;');
        source.setFilter({ columns: { Book: { clauses: [{ operator: 'equals', value: 'Book-3' }] } } });
        await painted();
        expect(scrollerOf(root)).toContain('height: 48px;');
        source.setFilter({ columns: { Book: { clauses: [{ operator: 'equals', value: 'None' }] } } });
        await painted();
        expect(scrollerOf(root)).toContain('height: 96px;');
        expect(styleOf(q(root, '.ex-empty'))).toContain('height: 72px');
        source.setFilter(undefined);
        await painted();
        expect(scrollerOf(root)).toContain('height: 216px;');
    });

    it('ADR-1021 ADR-0870: rows of their own height are counted at it', async () => {
        const source = GridSource.from(trades(4), { rowHeightOf: trade => (trade.notional === 1000 ? 60 : undefined) });
        const { root } = mount<Trade>({ columns, source, rowHeight: 24, viewportHeight: 'rows' });
        await painted();
        expect(scrollerOf(root)).toBe(`width: 800px; height: ${24 + 72 + 60}px; overflow-y: hidden`);
    });

    it('ADR-1021 ADR-0015: under a pager it is a page\'s, and the last page keeps it, so the pager stays where it is', async () => {
        const { root } = mount({ columns, rows: trades(25), rowHeight: 24, viewportHeight: 'rows', pageSize: 10 });
        await painted();
        expect(scrollerOf(root)).toContain('height: 264px;');
        const next = defined([...root.querySelectorAll('.ex-pager button')].at(-1), 'the last page\'s button');
        pressed(next);
        await painted();
        pressed(next);
        await painted();
        expect(rowsOf(root)).toHaveLength(5);
        expect(scrollerOf(root)).toContain('height: 264px;');
    });

    it('ADR-1021 ADR-0870: where the rows have heights of their own, a short last page keeps the height of the page before it, however it was come to', async () => {
        const { root, view } = mount<Trade>({ columns, source: GridSource.from(trades(25), { rowHeightOf: heightsByPage }), rowHeight: 24, viewportHeight: 'rows', pageSize: 10 });
        await painted();
        expect(scrollerOf(root)).toContain('height: 424px;');
        const [back, next] = ['‹', '›'].map(text => defined([...root.querySelectorAll('.ex-pager button')].find(button => button.textContent === text), text));
        for (const [button, height, rows] of [[next, 224, 10], [next, 224, 5], [back, 224, 10], [back, 424, 10]] as const) {
            pressed(defined(button, 'a pager button'));
            await painted();
            expect(rowsOf(root)).toHaveLength(rows);
            expect(scrollerOf(root)).toContain(`height: ${height}px;`);
        }
        // One page alone, not full, has the room of its own rows and no more.
        view.update({ columns, source: GridSource.from(trades(4), { rowHeightOf: () => 12 }), rowHeight: 24, viewportHeight: 'rows', pageSize: 10 });
        await painted();
        expect(scrollerOf(root)).toContain('height: 72px;');
    });

    it('ADR-1021 ADR-0852: the bands above the header are counted, and stand above the scroller', async () => {
        const { root } = mount({ columns, rows: trades(5), rowHeight: 24, headerHeight: 32, viewportHeight: 'rows', showSearchBox: true });
        await painted();
        expect(styleOf(root)).toContain('padding-top: 32px');
        expect(scrollerOf(root)).toBe('width: 800px; height: 152px; overflow-y: hidden');
    });

    it('ADR-1021: while a menu stands in it, a filter takes none of its room, and the height follows once it is closed', async () => {
        const source = GridSource.from(trades(10));
        const { root } = mount<Trade>({ columns, source, rowHeight: 24, viewportHeight: 'rows' });
        await painted();
        root.focus();
        pressed(q(root, '.ex-header-cell > .ex-menu-button'));
        await painted();
        source.setFilter({ columns: { Book: { clauses: [{ operator: 'equals', value: 'Book-3' }] } } });
        await painted();
        expect(rowsOf(root)).toHaveLength(1);
        expect(scrollerOf(root)).toContain('height: 264px;');
        present(document.activeElement, 'what holds the keyboard').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        await painted();
        expect(root.querySelector('.ex-popover, .ex-column-menu')).toBeNull();
        expect(scrollerOf(root)).toContain('height: 48px;');
    });

    it('ADR-1021: what is no height is refused by name, and a width follows no rows', () => {
        expect(at({ rowsUpTo: 0 })).toThrow(/rowsUpTo is the most pixels/);
        expect(at({ rowsUpTo: Number.POSITIVE_INFINITY })).toThrow(/rowsUpTo is the most pixels/);
        expect(at({})).toThrow(/rowsUpTo is the most pixels/);
        expect(at('row')).toThrow(/'stretch' or 'rows', not row/);
        expect(() => mount({ columns, rows: trades(1), viewportWidth: 'rows' as never })).toThrow(/viewportWidth is .* or 'stretch', not rows/);
    });
});
