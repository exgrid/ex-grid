// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a Cell Button (ADR-0734). The grid draws the Consumer's button and notifies its press;
// what opens is the Consumer's, under the cell.
import { afterEach, describe, expect, it } from 'vitest';
import type { GridCellButton } from '../src/dom/cell-paint';
import type { GridCellButtonPress, GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-view';
import type { GridRefusal } from '../src/dom/grid-refusal';
import { cell } from '../src/selection/cell';
import { GridSource } from '../src/source/grid-source';
import { mount, painted, unmountAll } from './grid-harness';

afterEach(unmountAll);

interface Line { readonly id: string; readonly desk: string; readonly amount: number }

const desk: GridColumn<Line> = { name: 'Desk', type: 'text', value: line => line.desk, width: 160 };
const amount: GridColumn<Line> = { name: 'Amount', type: 'number', value: line => line.amount, width: 100 };

const lines: readonly Line[] = [
    { id: 'h', desk: 'Desk', amount: 0 }, { id: '1', desk: 'Credit', amount: 5 },
    { id: '2', desk: 'Rates', amount: 7 }, { id: '3', desk: 'Credit', amount: 11 },
];

// The first row is a table's header row: each of its cells carries a button, as Excel's AutoFilter draws them.
const onHeader = (look: Partial<GridCellButton> = {}) => (line: Line, column: GridColumn<Line>): GridCellButton | undefined =>
    line.id === 'h' ? { label: `${column.name} filter`, ...look } : undefined;

function gridOf(extra: Partial<GridOptions<Line>> = {}, source = GridSource.from(lines, { rowKey: line => line.id })) {
    const heard: GridCellButtonPress<Line>[] = [];
    const refused: GridRefusal<Line>[] = [];
    const options: GridOptions<Line> = {
        rowHeight: 24, headerHeight: 28, viewportHeight: 320, viewportWidth: 720, source, columns: [desk, amount],
        cellButton: onHeader(),
        onCellButtonPress: press => { heard.push(press); },
        onRefused: refusal => { refused.push(refusal); },
        ...extra,
    };
    const mounted = mount(options);
    return { ...mounted, source, heard, refused };
}

const buttons = (root: HTMLElement): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('.ex-cell-button')];
const nth = (root: HTMLElement, at: number): HTMLElement => {
    const found = buttons(root)[at];
    if (found === undefined) throw new Error(`no Cell Button ${at}`);
    return found;
};

function send(target: Element, ...types: readonly string[]): void {
    for (const type of types) target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
}
const click = (target: Element): void => { send(target, 'mousedown', 'mouseup', 'click'); };
const altDown = (root: HTMLElement): void => {
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }));
};

describe('a Cell Button', () => {
    it('ADR-0734: is drawn in the cells the Consumer names, by its words, and the cell keeps its value\'s name', async () => {
        const { root } = gridOf();
        await painted();
        expect(buttons(root).map(each => [each.getAttribute('aria-label'), each.getAttribute('aria-expanded'), each.tabIndex]))
            .toEqual([['Desk filter', 'false', -1], ['Amount filter', 'false', -1]]);
        const holder = nth(root, 0).parentElement;
        expect([holder?.getAttribute('aria-label'), holder?.classList.contains('ex-cell-button-cell')]).toEqual(['Desk', true]);
        expect(root.querySelectorAll('.ex-cell-button-cell')).toHaveLength(2);
    });

    it('ADR-0734: shows the funnel and the arrow it is told of', async () => {
        const { root } = gridOf({ cellButton: onHeader({ filtered: true, sorted: 'descending' }) });
        await painted();
        expect([nth(root, 0).hasAttribute('data-ex-filtered'), nth(root, 0).getAttribute('data-ex-sorted')]).toEqual([true, 'descending']);
    });

    it('ADR-0734, ADR-0016: a number that does not fit beside the button becomes ####, though it fits the cell', async () => {
        const wide: Line = { id: 'h', desk: 'Desk', amount: 123456789 };
        const narrow: GridColumn<Line> = { ...amount, width: 110 };
        const source = GridSource.from([wide], { rowKey: line => line.id });
        const without = gridOf({ columns: [desk, narrow], cellButton: () => undefined }, source);
        await painted();
        const plain = without.root.querySelectorAll('[role="gridcell"]')[1];
        expect(plain?.textContent).toBe('123456789');
        unmountAll();
        const { root } = gridOf({ columns: [desk, narrow] }, GridSource.from([wide], { rowKey: line => line.id }));
        await painted();
        const held = root.querySelectorAll('[role="gridcell"]')[1];
        expect(held?.querySelector('.ex-hashes')?.textContent).toMatch(/^#+$/u);
        expect(held?.getAttribute('aria-label')).toBe('123456789');
    });

    it('ADR-0734: a press is heard on its row and column, and moves neither the Focus nor the Selection', async () => {
        const { root, view, heard } = gridOf();
        await painted();
        view.placeSelection({ topRow: 2, leftColumn: 0, rowCount: 1, columnCount: 1 }, cell(2, 0), 0);
        click(nth(root, 1));
        expect(heard.map(({ row, column }) => [row.id, column])).toEqual([['h', 'Amount']]);
        expect(view.readView().selection.focus).toEqual(cell(2, 0));
    });

    it('ADR-0734: its popover stands under the cell, named, takes the keyboard, and the button says it is open until it closes', async () => {
        let closed = 0;
        const { root, view } = gridOf({
            onCellButtonPress: press => {
                press.openPopover(() => {
                    const ok = document.createElement('button');
                    ok.textContent = 'OK';
                    return ok;
                }, 'Filter Desk', () => { closed += 1; });
            },
        });
        await painted();
        click(nth(root, 0));
        const frame = root.querySelector<HTMLElement>('.ex-popover-consumer');
        expect(frame?.getAttribute('aria-label')).toBe('Filter Desk');
        // Under the cell: its left edge and the foot of the first row, below the header band.
        expect(frame?.style.left).toBe('0px');
        expect(frame?.style.top).toBe(`${28 + 24}px`);
        expect(document.activeElement?.textContent).toBe('OK');
        expect(nth(root, 0).getAttribute('aria-expanded')).toBe('true');
        expect(nth(root, 1).getAttribute('aria-expanded')).toBe('false');
        view.closePopover();
        expect(closed).toBe(1);
        expect(nth(root, 0).getAttribute('aria-expanded')).toBe('false');
    });

    it('ADR-0734: a popover for a cell at the right hangs from the cell\'s right edge', async () => {
        const { root } = gridOf({
            columns: [{ ...desk, width: 500 }, { ...amount, width: 200 }],
            onCellButtonPress: press => { press.openPopover(() => document.createElement('div'), 'Filter Amount'); },
        });
        await painted();
        click(nth(root, 1));
        const frame = root.querySelector<HTMLElement>('.ex-popover-consumer');
        expect(frame?.style.left).toBe('700px');
        expect(frame?.style.transform).toBe('translate(-100%, 0)');
    });

    it('ADR-0734 section 4: Alt+↓ on a cell that carries one presses it; on any other cell it does not', async () => {
        const { root, view, heard } = gridOf({ hideColumnMenu: true });
        await painted();
        view.placeSelection({ topRow: 0, leftColumn: 1, rowCount: 1, columnCount: 1 }, cell(0, 1), 0);
        altDown(root);
        expect(heard.map(({ row, column }) => [row.id, column])).toEqual([['h', 'Amount']]);
        view.placeSelection({ topRow: 1, leftColumn: 1, rowCount: 1, columnCount: 1 }, cell(1, 1), 0);
        altDown(root);
        expect(heard).toHaveLength(1);
    });

    it('ADR-0734, ADR-0142: a press whose row has left the Window is refused by name, and nothing is heard', async () => {
        const { root, source, heard, refused } = gridOf();
        await painted();
        const pressed = nth(root, 0);
        send(pressed, 'mousedown');
        source.setFilter({ columns: { Desk: { clauses: [{ operator: 'equals', value: 'Credit' }] } } });
        send(pressed, 'click');
        expect(heard).toEqual([]);
        expect(refused).toEqual([{ kind: 'cellButton', reason: 'rowLeftTheWindow', row: undefined, column: 'Desk' }]);
    });

    it('ADR-0734, ADR-0033: a button with no words is refused by name', () => {
        expect(() => gridOf({ cellButton: () => ({ label: ' ' }) })).toThrow(/label is not empty/u);
    });
});
