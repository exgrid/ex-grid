// @vitest-environment happy-dom
// The React half of a Row Panel (ADR-0876): what the page's rowPanel answers is rendered in the panel the core opened, by the
// React tree the ExGrid stands in, and the component in it keeps its state while the panel stands.
import { createElement, useState, type ReactElement } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GridSource, type GridColumn } from '@ex-grid/core';
import { ExGrid } from '../src/ex-grid';

interface Order { readonly id: string; readonly book: string }
const columns: readonly GridColumn<Order>[] = [{ name: 'Book', type: 'text', value: order => order.book, width: 120 }];
const orders: readonly Order[] = [{ id: 'a', book: 'Rates' }, { id: 'b', book: 'Credit' }];
const sourceOf = (openKeys: readonly string[]) => GridSource.from(orders, { rowKey: order => order.id, rowPanels: { heightOf: () => 80, openKeys } });
const settled = (): Promise<void> => act(async () => { await Promise.resolve(); });

afterEach(() => { cleanup(); });

/** Fills counted by the reader, which the panel must not forget. */
function Fills({ order, desk }: { readonly order: Order; readonly desk: string }): ReactElement {
    const [read, setRead] = useState(0);
    return createElement('button', { onClick: () => { setRead(read + 1); } }, `${order.book} for ${desk}, read ${read}`);
}

const buttonIn = (container: HTMLElement): HTMLButtonElement => {
    const button = container.querySelector<HTMLButtonElement>('.ex-row-panel-slot button');
    if (button === null) throw new Error('no panel was rendered');
    return button;
};

describe('A Row Panel in React (ADR-0876)', () => {
    it('ADR-0876: its content keeps its state through a new version of its row and a rowPanel written inline', async () => {
        const source = sourceOf(['b']);
        const page = (desk: string): ReactElement => createElement(ExGrid<Order>, { columns, source, rowPanel: order => createElement(Fills, { order, desk }) });
        const { container, rerender } = render(page('London'));
        await settled();
        const button = buttonIn(container);
        expect(button.textContent).toBe('Credit for London, read 0');
        act(() => { button.click(); });
        expect(button.textContent).toBe('Credit for London, read 1');
        rerender(page('Tokyo'));
        await settled();
        expect(buttonIn(container)).toBe(button);
        expect(button.textContent).toBe('Credit for Tokyo, read 1');
        const [, held] = source.snapshot().window;
        if (held === undefined) throw new Error('no second row');
        act(() => { source.replaceRow(held, { id: 'b', book: 'FX' }); });
        await settled();
        expect(buttonIn(container)).toBe(button);
        expect(button.textContent).toBe('FX for Tokyo, read 1');
        act(() => { source.rowPanels.closeAll(); });
        await settled();
        expect(container.querySelector('.ex-row-panel')).toBeNull();
        expect(button.isConnected).toBe(false);
    });

    it('ADR-0876: F6 goes to the first control of the panel, whose content React rendered', async () => {
        const source = sourceOf(['a']);
        const { container } = render(createElement(ExGrid<Order>, { columns, source, rowPanel: order => createElement(Fills, { order, desk: 'London' }) }));
        await settled();
        const root = container.firstElementChild;
        const table = root?.querySelector<HTMLElement>('.ex-table');
        act(() => { table?.focus(); });
        act(() => { table?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })); });
        act(() => { table?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', ctrlKey: true, bubbles: true, cancelable: true })); });
        act(() => { table?.dispatchEvent(new KeyboardEvent('keydown', { key: 'F6', bubbles: true, cancelable: true })); });
        await settled();
        await settled();
        expect(document.activeElement).toBe(buttonIn(container));
    });

    it('ADR-0876: a rowPanel that is no function is refused by name', () => {
        const source = sourceOf([]);
        // @ts-expect-error -- a page in JavaScript can pass anything
        expect(() => render(createElement(ExGrid<Order>, { columns, source, rowPanel: 'fills' }))).toThrow(/rowPanel is a function/u);
    });
});
