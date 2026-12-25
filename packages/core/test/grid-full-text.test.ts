// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): the whole text of a cell or a header that is cut, shown where the pointer rests
// (ADR-0859). What is cut is the grid's own decision from the widths it paints by, never a measurement.
import { afterEach, describe, expect, it } from 'vitest';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
import { mount, painted, q, scrollTo, trades, unmountAll, type Trade } from './grid-harness';

afterEach(unmountAll);

const long = 'Emerging Markets Rates Desk, London, second book';
const columns: readonly GridColumn<Trade>[] = [
    { name: 'Book', type: 'text', value: trade => (trade.notional === 0 ? 'EM' : `${long} ${trade.notional}`), width: 120 },
    { name: 'Notional', header: 'Notional in the reporting currency', type: 'number', value: trade => trade.notional * 1_000_000_000_000, width: 100 },
];
type Mounted = ReturnType<typeof mount<Trade>>;
const options: GridOptions<Trade> = { columns, rows: trades(40), rowHeight: 24, viewportHeight: 480 };

function mouse(root: HTMLElement, type: string, x: number, y: number, target: Element = q(root, '.ex-viewport')): void {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'mousedown' ? 1 : 0 });
    Object.defineProperty(event, 'offsetX', { value: x });
    Object.defineProperty(event, 'offsetY', { value: y });
    target.dispatchEvent(event);
}

const shown = (root: HTMLElement): string | undefined => {
    const message = root.querySelector('.ex-message');
    return message === null ? undefined : message.textContent;
};

async function rest({ root, told }: Mounted, x: number, y: number, target?: Element): Promise<void> {
    mouse(root, 'mousemove', x, y, target);
    told.clock.advance(300);
    await painted();
}

async function mounted(more: Partial<GridOptions<Trade>> = {}): Promise<Mounted> {
    const grid = mount<Trade>({ ...options, ...more });
    await painted();
    return grid;
}

describe('The whole text of what is cut (ADR-0859)', () => {
    it('ADR-0859: a cut text and a number painted as #### are shown whole where the pointer rests 300 ms, and one that fits is not', async () => {
        const grid = await mounted();
        const { root, told } = grid;
        mouse(root, 'mousemove', 10, 30);
        told.clock.advance(299);
        await painted();
        expect(shown(root)).toBeUndefined();
        told.clock.advance(1);
        await painted();
        expect([shown(root), q(root, '.ex-message').className, q(root, '.ex-message').getAttribute('role')]).toEqual([`${long} 1000`, 'ex-message ex-full-text', 'tooltip']);
        await rest(grid, 130, 30);
        expect(shown(root)).toBe('1000000000000000');
        await rest(grid, 10, 5);
        expect(shown(root)).toBeUndefined();
    });

    it('ADR-0859, ADR-0220: a pointer at rest where nothing is cut, and one moving on from there, leave the grid settled', async () => {
        const grid = await mounted();
        const { root, told } = grid;
        const settled = (): boolean => root.hasAttribute('data-ex-settled');
        expect(settled()).toBe(true);
        mouse(root, 'mousemove', 10, 5);
        told.clock.advance(300);
        expect(settled(), 'over a text that fits').toBe(true);
        mouse(root, 'mousemove', 10, 30);
        expect(settled(), 'moving on from it').toBe(true);
        told.clock.advance(300);
        expect(settled(), 'the whole text is still to be painted').toBe(false);
        await painted();
        expect([settled(), shown(root)]).toEqual([true, `${long} 1000`]);
        mouse(root, 'mousemove', 10, 5);
        expect(settled(), 'the whole text is still to be taken away').toBe(false);
        await painted();
        expect([settled(), shown(root)]).toEqual([true, undefined]);
    });

    it('ADR-0859: it goes as the pointer moves onto another cell, leaves the grid or scrolls, and stands while it moves inside its own', async () => {
        const grid = await mounted();
        const { root } = grid;
        await rest(grid, 10, 30);
        mouse(root, 'mousemove', 20, 32);
        await painted();
        expect(shown(root)).toBe(`${long} 1000`);
        mouse(root, 'mousemove', 20, 60);
        await painted();
        expect(shown(root)).toBeUndefined();
        await rest(grid, 20, 60);
        expect(shown(root)).toBe(`${long} 2000`);
        root.dispatchEvent(new MouseEvent('mouseleave'));
        await painted();
        expect(shown(root)).toBeUndefined();
        await rest(grid, 20, 60);
        await scrollTo(root, 48);
        await painted();
        expect(shown(root)).toBeUndefined();
    });

    it('ADR-0859: a press takes it away, and Escape does wherever the keyboard is, until the pointer rests again', async () => {
        const grid = await mounted();
        const { root } = grid;
        await rest(grid, 10, 30);
        mouse(root, 'mousedown', 10, 30);
        await painted();
        expect(shown(root)).toBeUndefined();
        mouse(root, 'mouseup', 10, 30);
        await rest(grid, 10, 30);
        expect(shown(root)).toBe(`${long} 1000`);
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        await painted();
        expect(shown(root)).toBeUndefined();
        await rest(grid, 12, 30);
        expect(shown(root)).toBe(`${long} 1000`);
    });

    it('ADR-0859: a header whose label is cut says it whole, below the header', async () => {
        const grid = await mounted();
        const { root } = grid;
        const header = q(root, '.ex-header');
        await rest(grid, 130, 5, header);
        expect([shown(root), q(root, '.ex-message').style.top]).toEqual(['Notional in the reporting currency', '24px']);
        await rest(grid, 5, 5, header);
        expect(shown(root)).toBeUndefined();
        // Over the ▾, which covers the label of a column narrow enough.
        await rest(grid, 5, 5, q(root, '.ex-header-cell:nth-child(2) .ex-menu-button'));
        expect(shown(root)).toBe('Notional in the reporting currency');
        await rest(grid, 5, 5, header);
        expect(shown(root)).toBeUndefined();
    });

    it('ADR-0859: it follows the width under it, and hideFullText shows none', async () => {
        const grid = await mounted();
        const { root, view } = grid;
        await rest(grid, 10, 30);
        view.update({ ...options, columns: columns.map(column => ({ ...column, width: 600 })) });
        await painted();
        expect(shown(root)).toBeUndefined();
        view.update({ ...options, hideFullText: true });
        await painted();
        await rest(grid, 10, 30);
        expect(shown(root)).toBeUndefined();
    });

    it('ADR-0859: the Consumer\'s sentence stands in its place, and where it has none the whole text does', async () => {
        const grid = await mounted({ cellMessage: row => (row.notional === 1000 ? 'over the limit' : undefined) });
        const { root } = grid;
        await rest(grid, 10, 30);
        expect([shown(root), q(root, '.ex-message').className]).toEqual(['over the limit', 'ex-message']);
        await rest(grid, 10, 60);
        expect(shown(root)).toBe(`${long} 2000`);
    });

    it('FN-23: a text longer than its box can show is given to it in part and says so, never cut inside a character', async () => {
        const pairs = `x${'\u{1f600}'.repeat(50_000)}`;
        const note = ({ notional }: Trade): string => (notional === 3000 ? pairs : 'x'.repeat(notional === 2000 ? 100_000 : 4_000));
        const grid = await mounted({ columns: [{ name: 'Note', type: 'text', value: note, width: 120 }] });
        const { root } = grid;
        await rest(grid, 10, 30);
        expect(shown(root)).toBe('x'.repeat(4_000));
        await rest(grid, 10, 60);
        expect(shown(root)).toBe(`${'x'.repeat(4_000)}…`);
        await rest(grid, 10, 80);
        expect(shown(root)).toBe(`x${'\u{1f600}'.repeat(1_999)}…`);
    });

    it('ADR-0859: nothing but a boolean is taken', () => {
        expect(() => mount<Trade>({ ...options, hideFullText: 'yes' as unknown as boolean })).toThrow('hideFullText');
        expect(() => mount<Trade>({ ...options, showEmptyMessage: 1 as unknown as boolean })).toThrow('showEmptyMessage');
    });

    it('FN-24: it follows the row under the pointer: another row\'s text there takes it away', async () => {
        const grid = await mounted();
        const { root, view } = grid;
        await rest(grid, 10, 30);
        expect(shown(root)).toBe(`${long} 1000`);
        view.update({ ...options, rows: trades(40).toReversed() });
        await painted();
        expect(shown(root)).not.toBe(`${long} 1000`);
    });
});
