// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): the columns pinned at the Viewport's right edge (ADR-0857), in the DOM. Where they are held is
// `tests/cases/columns/trailing-geometry.json`'s; here is what the grid writes for the browser to hold them by.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GridOptions } from '../src/dom/grid-view';
import { mount, painted, q, trades, unmountAll, type Trade } from './grid-harness';

const rows = trades(20);
// Twenty columns of 100 in the harness's 800: 2,000 to scroll through.
const columns: GridOptions<Trade>['columns'] = Array.from({ length: 20 }, (_, i) => ({ name: `C${i}`, type: 'number' as const, value: () => i, width: 100 }));

const options = (over: Partial<GridOptions<Trade>> = {}): GridOptions<Trade> =>
    ({ columns, rows, rowHeight: 24, viewportHeight: 480, viewportWidth: 800, pinnedColumnCount: 1, pinnedTrailingColumnCount: 2, ...over });

const held = (root: HTMLElement, selector: string): string[] => [...root.querySelectorAll<HTMLElement>(selector)]
    .filter(element => element.style.right !== '').map(element => `${element.getAttribute('aria-colindex')} ${element.style.right}`);

afterEach(unmountAll);

describe('Trailing Pinned Columns (ADR-0857)', () => {
    it('VZ-50: every row and the header paint the last columns, held from the right, after a gap for those left out', async () => {
        const { root } = mount<Trade>(options());
        await painted();
        const row = q(root, '.ex-viewport .ex-row');
        expect(held(row, '.ex-cell')).toEqual(['19 100px', '20 0px']);
        expect(held(root, '.ex-header-cell')).toEqual(['19 100px', '20 0px']);
        // The widths in the flow add up to the content's, or the held cells would stick from the wrong place.
        const flow = [...row.children].map(child => (child instanceof HTMLElement ? Number.parseFloat(child.style.width) : Number.NaN));
        expect(flow.reduce((sum, width) => sum + width, 0)).toBe(2000);
        expect(flow.length, 'the columns between are virtualised').toBeLessThan(20);
    });

    it('VZ-50: only the first of them names the rule at the block\'s edge', async () => {
        const { root } = mount<Trade>(options());
        await painted();
        const ruled = [...root.querySelectorAll<HTMLElement>('.ex-header-cell, .ex-viewport .ex-row:first-child .ex-cell')]
            .filter(element => element.style.getPropertyValue('--ex-edge-rule') !== '').map(element => element.getAttribute('aria-colindex'));
        expect(ruled).toEqual(['19', '19']);
    });

    it('VZ-53: a box that would leave less than 40px between the blocks holds neither', async () => {
        const { root } = mount<Trade>(options({ pinnedColumnCount: 4, pinnedTrailingColumnCount: 4 }));
        await painted();
        expect(root.querySelectorAll('.ex-pinned')).toHaveLength(0);
    });

    it('VZ-53: more columns pinned than there are is refused by name', () => {
        expect(() => mount<Trade>(options({ pinnedColumnCount: 11, pinnedTrailingColumnCount: 10 }))).toThrow(/ADR-0857/);
        expect(() => mount<Trade>(options({ pinnedTrailingColumnCount: -1 }))).toThrow(RangeError);
    });

    it('VZ-54: the menu offers the command only where it is heard, and asks for this column and all after it', async () => {
        const text = 'Pin from this column to the right';
        const open = async (over: Partial<GridOptions<Trade>>): Promise<HTMLElement[]> => {
            const { root } = mount<Trade>(options({ onPinnedCountChanged: vi.fn<(count: number) => void>(), ...over }));
            await painted();
            const buttons = [...root.querySelectorAll<HTMLElement>('.ex-header-cell .ex-menu-button')];
            buttons[1]?.click();
            await painted();
            const items = [...root.ownerDocument.querySelectorAll<HTMLElement>('[role="menuitem"]')];
            expect(items.length).toBeGreaterThan(3);
            return items.filter(item => item.textContent.includes(text));
        };
        expect(await open({})).toHaveLength(0);
        unmountAll();
        const heard = vi.fn<(count: number) => void>();
        const [command] = await open({ onPinnedTrailingCountChanged: heard });
        command?.click();
        await painted();
        expect(heard.mock.calls).toEqual([[19]]);
    });
});
