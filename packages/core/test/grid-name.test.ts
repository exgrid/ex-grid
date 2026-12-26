// @vitest-environment happy-dom
// The grid's accessible name (ADR-0620, A11Y-26): the root and its Keyboard Field carry one name, the Consumer's
// `ariaLabel` or the Chrome's words for `gridLabelIds.grid`, so a reader that tabs in hears which grid it is in.
import { describe, expect, it } from 'vitest';
import { gridLabelIds } from '../src/chrome/command-ids';
import { japaneseGridWords } from '../src/chrome/japanese-grid-words';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
import { mount, painted, q, trades, type Trade } from './grid-harness';

let valuesRead = 0;
const columns: readonly GridColumn<Trade>[] = [
    { name: 'Book', type: 'text', value: trade => { valuesRead++; return trade.book; }, width: 120, editable: true },
    { name: 'Notional', type: 'number', value: trade => trade.notional, width: 100 },
];

const editing: GridOptions<Trade> = {
    columns, rows: trades(20), rowHeight: 24, viewportHeight: 240, onEdit: () => { /* the edit is not the test's */ },
};

const names = (root: HTMLElement): readonly (string | null)[] =>
    [q(root, '.ex-table').getAttribute('aria-label'), q(root, 'input.ex-key-field').getAttribute('aria-label')];

describe('the grid\'s name (ADR-0620)', () => {
    it('A11Y-26: unless given, the root and the Keyboard Field are both named by the built-in words for grid', async () => {
        const { root } = mount<Trade>(editing);
        await painted();

        expect(names(root)).toEqual(['Grid', 'Grid']);
    });

    it('A11Y-26: the Consumer\'s ariaLabel names both, and two grids on a page are told apart', async () => {
        const trades1 = mount<Trade>({ ...editing, ariaLabel: 'Trades' });
        const positions = mount<Trade>({ ...editing, ariaLabel: 'Positions' });
        await painted();

        expect([names(trades1.root), names(positions.root)]).toEqual([['Trades', 'Trades'], ['Positions', 'Positions']]);
    });

    it('A11Y-26: the default is the Chrome\'s words for grid, through commandLabel, Japanese included', async () => {
        const { root } = mount<Trade>({ ...editing, commandLabel: japaneseGridWords });
        await painted();

        expect(names(root)).toEqual(['グリッド', 'グリッド']);
        expect(japaneseGridWords(gridLabelIds.grid)).toBe('グリッド');
    });

    it('A11Y-26: the Keyboard Field keeps the grid\'s name over a cell that does not edit, where it is readonly', async () => {
        const { root } = mount<Trade>({ ...editing, ariaLabel: 'Trades' });
        await painted();
        // A press on Notional, which does not edit: the viewport's rows start at 0, 24 px each.
        for (const name of ['mousedown', 'mouseup']) {
            const event = new MouseEvent(name, { bubbles: true, cancelable: true, button: 0, buttons: name === 'mouseup' ? 0 : 1 });
            Object.defineProperty(event, 'offsetX', { value: 130 });
            Object.defineProperty(event, 'offsetY', { value: 29 });
            q(root, '.ex-viewport').dispatchEvent(event);
        }
        await painted();
        const field = q(root, 'input.ex-key-field');

        expect([field.hasAttribute('readonly'), field.getAttribute('aria-label')]).toEqual([true, 'Trades']);
    });

    it('A11Y-26: a grid that does not edit has no Keyboard Field, and its root is named', async () => {
        const { root } = mount<Trade>({ columns: columns.map(column => ({ ...column, editable: false })), rows: trades(5), ariaLabel: 'Prices' });
        await painted();

        expect([q(root, '.ex-table').getAttribute('aria-label'), root.querySelector('input.ex-key-field')?.isConnected === true]).toEqual(['Prices', false]);
    });

    it('A11Y-26, A11Y-14: a name changed in place renames both and paints no row again', async () => {
        const { root, view } = mount<Trade>({ ...editing, ariaLabel: 'Trades' });
        await painted();
        const before = valuesRead;

        view.update({ ...editing, ariaLabel: 'Trades, London' });
        await painted();

        expect(names(root)).toEqual(['Trades, London', 'Trades, London']);
        expect(valuesRead).toBe(before);
    });

    it('A11Y-26: a blank name is refused, given or answered by commandLabel, naming the ADR', () => {
        expect(() => mount<Trade>({ ...editing, ariaLabel: ' ' })).toThrow(/ADR-0620/);
        expect(() => mount<Trade>({ ...editing, ariaLabel: 3 as never })).toThrow(TypeError);
        expect(() => mount<Trade>({ ...editing, commandLabel: id => (id === gridLabelIds.grid ? '' : undefined) })).toThrow(/ADR-0620/);
    });
});
