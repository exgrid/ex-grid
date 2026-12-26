// Row Panels as the sources open them (ADR-0876): by Row Key, over a Sort, a Filter and live data, with no Row Sequence
// Version moved.
import { describe, expect, it, vi } from 'vitest';
import { GridSource } from '../src/source/grid-source';
import type { RowHeights } from '../src/viewport/row-heights';

interface Order { readonly id: string; readonly book: string; readonly fills: number }
const orders: readonly Order[] = [
    { id: 'a', book: 'Rates', fills: 3 }, { id: 'b', book: 'Credit', fills: 0 }, { id: 'c', book: 'Rates', fills: 1 }, { id: 'd', book: 'Credit', fills: 2 },
];
const heightOf = (order: Order): number | undefined => (order.fills === 0 ? undefined : 40 * order.fills);
const rowKey = (order: Order): string => order.id;
const sourceOf = (openKeys: readonly string[] = []) => GridSource.from(orders, { rowKey, rowPanels: { heightOf, openKeys } });
const runs = (heights: RowHeights | undefined): readonly (readonly [number, number])[] | undefined => heights?.runs().map(({ row, heightPx }) => [row, heightPx]);
const row = (id: string): Order => {
    const found = orders.find(order => order.id === id);
    if (found === undefined) throw new Error(`no order ${id}`);
    return found;
};
const book = { name: 'Book', type: 'text', value: (order: Order) => order.book } as const;

describe('The Row Panels of an in-memory source (ADR-0876)', () => {
    it('ADR-0876: opens and closes the panel under a row, and moves no Row Sequence Version', () => {
        const source = sourceOf();
        const before = source.snapshot();
        expect(before.rowPanelHeights).toBeUndefined();
        const told = vi.fn<() => void>();
        source.subscribe(told);
        source.rowPanels.setOpen(row('c'), true);
        expect(told).toHaveBeenCalledOnce();
        const after = source.snapshot();
        expect(runs(after.rowPanelHeights)).toEqual([[2, 40]]);
        expect(after.rowSequenceVersion).toBe(before.rowSequenceVersion);
        expect([source.rowPanels.isOpen(row('a')), source.rowPanels.isOpen(row('b')), source.rowPanels.isOpen(row('c'))]).toEqual([false, undefined, true]);
        // Said again, it is no change.
        source.rowPanels.setOpen(row('c'), true);
        expect(told).toHaveBeenCalledOnce();
        source.rowPanels.setOpen(row('c'), false);
        expect(source.snapshot().rowPanelHeights).toBeUndefined();
    });

    it('ADR-0876: what is open is kept by Row Key over a Sort, a Filter and a row\'s next version', () => {
        const source = sourceOf(['a', 'd']);
        expect(runs(source.snapshot().rowPanelHeights)).toEqual([[0, 120], [3, 80]]);
        source.setColumns([book]);
        source.setSorts([{ column: 'Book', direction: 'ascending' }]);
        // Credit: b, d; Rates: a, c.
        expect(runs(source.snapshot().rowPanelHeights)).toEqual([[1, 80], [2, 120]]);
        source.replaceRow(row('a'), { ...row('a'), fills: 5 });
        expect(runs(source.snapshot().rowPanelHeights)).toEqual([[1, 80], [2, 200]]);
        source.setFilter({ columns: { Book: { clauses: [{ operator: 'equals', value: 'Credit' }] } } });
        expect(runs(source.snapshot().rowPanelHeights)).toEqual([[1, 80]]);
        source.setFilter(undefined);
        expect(runs(source.snapshot().rowPanelHeights)).toEqual([[1, 80], [2, 200]]);
        source.replaceAll([row('b'), row('c'), row('d')]);
        source.publishGathered();
        expect(runs(source.snapshot().rowPanelHeights)).toEqual([[1, 80]]);
        // Its key stays open, for the row that comes back under it.
        expect(source.rowPanels.openKeys).toEqual(['a', 'd']);
    });

    it('ADR-0876: opens all that have one, those the Filter leaves out among them, and closes them all', () => {
        const source = sourceOf();
        source.rowPanels.openAll();
        expect(source.rowPanels.openKeys).toEqual(['a', 'c', 'd']);
        source.rowPanels.closeAll();
        expect(source.rowPanels.openKeys).toEqual([]);
        source.rowPanels.setOpenKeys(['d', 'later']);
        expect(source.rowPanels.openKeys).toEqual(['d', 'later']);
        expect(runs(source.snapshot().rowPanelHeights)).toEqual([[3, 80]]);
    });

    it('ADR-0876: asks for the heights again when the page says they changed', () => {
        const kept = { heightPx: 40 };
        const source = GridSource.from(orders, { rowKey, rowPanels: { heightOf: () => kept.heightPx, openKeys: ['b'] } });
        expect(runs(source.snapshot().rowPanelHeights)).toEqual([[1, 40]]);
        kept.heightPx = 90;
        source.rowPanels.heightsChanged();
        expect(runs(source.snapshot().rowPanelHeights)).toEqual([[1, 90]]);
    });

    it('ADR-0876: a group and a trailing row have none, and heightOf is not asked of them', () => {
        const asked = vi.fn<(order: Order) => number | undefined>(() => 50);
        const source = GridSource.from(orders, {
            rowKey, rowPanels: { heightOf: asked },
            grouping: { by: [book], groupRow: group => ({ id: `g:${String(group.value)}`, book: String(group.value), fills: 0 }) },
        });
        source.rowPanels.openAll();
        const { window, rowPanelHeights } = source.snapshot();
        expect(window.map(order => order.id)).toEqual(['g:Credit', 'b', 'd', 'g:Rates', 'a', 'c']);
        expect(rowPanelHeights?.runs()).toEqual([{ row: 1, count: 2, heightPx: 50 }, { row: 4, count: 2, heightPx: 50 }]);
        const [group] = window;
        if (group === undefined) throw new Error('no group row');
        expect(source.rowPanels.isOpen(group)).toBeUndefined();
        expect(asked.mock.calls.some(([order]) => order.id.startsWith('g:'))).toBe(false);
        expect(() => { source.rowPanels.setOpen(group, true); }).toThrow(/has no panel to open/u);
    });

    it('ADR-0876: refuses by name a source without a Row Key, and a height that is none, what was open standing', () => {
        expect(() => GridSource.from(orders, { rowPanels: { heightOf } })).toThrow(/rowKey/u);
        const kept = { heightPx: 40 };
        const source = GridSource.from(orders, { rowKey, rowPanels: { heightOf: order => (order.id === 'c' ? -3 : kept.heightPx), openKeys: ['a'] } });
        expect(() => { source.rowPanels.setOpen(row('c'), true); }).toThrow(RangeError);
        expect(source.rowPanels.openKeys).toEqual(['a']);
        expect(runs(source.snapshot().rowPanelHeights)).toEqual([[0, 40]]);
    });
});
