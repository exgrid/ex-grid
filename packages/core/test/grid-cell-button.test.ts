// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a Cell Button (ADR-0734). The grid draws the Consumer's button and notifies its press;
// what opens is the Consumer's, under the cell.
import { afterEach, describe, expect, it } from 'vitest';
import type { GridCellButton } from '../src/dom/cell-paint';
import type { GridCellButtonPress, GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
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

const none = (): Promise<never> => Promise.reject(new Error('Not asked of these rows.'));

/** A source whose rows are replaced in place, in the same order, as a live one's or a Sheet's are. */
function liveLines(): { readonly source: GridSource<Line>; readonly show: (rows: readonly Line[]) => void } {
    const listeners = new Set<() => void>();
    let rows = lines;
    return {
        source: {
            rowKey: line => line.id,
            subscribe: listener => {
                listeners.add(listener);
                return () => { listeners.delete(listener); };
            },
            snapshot: () => ({ window: rows, windowStart: 0, totalCount: rows.length, loading: false, rowSequenceVersion: 0, sorts: [], filter: undefined }),
            setColumns: () => { /* nothing is queried */ },
            setSorts: () => { throw new Error('Not sorted.'); },
            setFilter: () => { throw new Error('Not filtered.'); },
            needRange: () => Promise.resolve(),
            rows: none,
            distinctValues: none,
        },
        show: next => {
            rows = next;
            for (const listener of listeners) listener();
        },
    };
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

    it('ADR-0774: one at the Focus stands beside its cell while the Focus is there, and in no other cell', async () => {
        const { root, view, heard } = gridOf({ cellButton: (_line, column) => (column.name === 'Desk' ? { label: 'Pick a desk', atFocus: true } : undefined) });
        await painted();
        view.placeSelection({ topRow: 1, leftColumn: 0, rowCount: 1, columnCount: 1 }, cell(1, 0), 0);
        await painted();
        expect(buttons(root)).toHaveLength(1);
        // Its left at the cell's right edge, down the middle of a row of 24, a square of 16.
        expect([nth(root, 0).style.left, nth(root, 0).style.top]).toEqual(['160px', `${24 + 4}px`]);
        expect(nth(root, 0).closest('.ex-cell')).toBe(null);
        click(nth(root, 0));
        expect(heard.map(({ row, column }) => [row.id, column])).toEqual([['1', 'Desk']]);
        expect(view.readView().selection.focus).toEqual(cell(1, 0));
        view.placeSelection({ topRow: 3, leftColumn: 0, rowCount: 1, columnCount: 1 }, cell(3, 0), 0);
        await painted();
        expect(buttons(root).map(button => button.style.top)).toEqual([`${72 + 4}px`]);
        view.placeSelection({ topRow: 3, leftColumn: 1, rowCount: 1, columnCount: 1 }, cell(3, 1), 0);
        await painted();
        expect(buttons(root)).toEqual([]);
    });

    it('ADR-0774, ADR-0016: one at the Focus takes no room from its text, and its last column holds it inside', async () => {
        const wide = GridSource.from([{ id: 'h', desk: 'Desk', amount: 123456789 }], { rowKey: (line: Line) => line.id });
        const { root, view } = gridOf({
            columns: [desk, { ...amount, width: 110 }], cellButton: (_line, column) => (column.name === 'Amount' ? { label: 'Pick', atFocus: true } : undefined),
        }, wide);
        await painted();
        view.placeSelection({ topRow: 0, leftColumn: 1, rowCount: 1, columnCount: 1 }, cell(0, 1), 0);
        await painted();
        const text = root.querySelector('.ex-row .ex-cell:nth-child(2)');
        expect([text?.textContent, text?.getAttribute('aria-haspopup'), text?.getAttribute('aria-label')]).toEqual(['123456789', 'dialog', null]);
        expect(nth(root, 0).style.left).toBe(`${160 + 110 - 16}px`);
    });

    it('ADR-0774, ADR-0857: beside a trailing Pinned Column it is held inside its own cell, and in one it stands where the column is held', async () => {
        const { root, view, told } = gridOf({
            columns: [desk, amount, { ...amount, name: 'Pinned', width: 100 }], pinnedTrailingColumnCount: 1, viewportWidth: 160 + Number(amount.width) + 60,
            cellButton: () => ({ label: 'Pick', atFocus: true }),
        });
        const amountPx = Number(amount.width);
        told.viewport({ contentWidthPx: 160 + amountPx + 60 });
        await painted();
        view.placeSelection({ topRow: 0, leftColumn: 1, rowCount: 1, columnCount: 1 }, cell(0, 1), 0);
        await painted();
        expect(nth(root, 0).style.left).toBe(`${160 + amountPx - 16}px`);
        view.placeSelection({ topRow: 0, leftColumn: 2, rowCount: 1, columnCount: 1 }, cell(0, 2), 0);
        await painted();
        expect(nth(root, 0).style.left).toBe(`${160 + amountPx + 60 - 16}px`);
    });

    it('ADR-0774, ADR-0003: one at the Focus paints no row again as it comes and goes', async () => {
        const { root, view } = gridOf({ cellButton: () => ({ label: 'Pick', atFocus: true }) });
        await painted();
        const cells = [...root.querySelectorAll('.ex-row .ex-cell')];
        for (const row of [1, 2]) {
            view.placeSelection({ topRow: row, leftColumn: 0, rowCount: 1, columnCount: 1 }, cell(row, 0), 0);
            await painted();
            expect(buttons(root)).toHaveLength(1);
        }
        const after = [...root.querySelectorAll('.ex-row .ex-cell')];
        expect(after).toHaveLength(cells.length);
        expect(after.every((each, at) => each === cells[at])).toBe(true);
    });

    it('ADR-0774: at the Viewport\'s right edge it is held inside, over its own cell\'s right end', async () => {
        const wide = Array.from({ length: 6 }, (_, at): GridColumn<Line> => ({ name: `C${at}`, type: 'text', value: line => line.desk, width: 100 }));
        // The Viewport ends where the third column does; beside the second there is room.
        const { root, view } = gridOf({ viewportWidth: 300, columns: wide, cellButton: () => ({ label: 'Pick', atFocus: true }) });
        await painted();
        for (const [column, left] of [[1, '200px'], [2, `${300 - 16}px`]] as const) {
            view.placeSelection({ topRow: 1, leftColumn: column, rowCount: 1, columnCount: 1 }, cell(1, column), 0);
            await painted();
            expect(buttons(root).map(button => button.style.left)).toEqual([left]);
        }
    });

    it('ADR-0774: Alt+↓ asks what the cell declares, before the button is painted; and an edit takes the button away', async () => {
        const { root, view, heard } = gridOf({
            hideColumnMenu: true, onEdit: () => { /* the edit is what is asked about */ }, columns: [desk, { ...amount, editable: true }], cellButton: () => ({ label: 'Pick', atFocus: true }),
        });
        await painted();
        view.placeSelection({ topRow: 2, leftColumn: 1, rowCount: 1, columnCount: 1 }, cell(2, 1), 0);
        altDown(root);
        expect(heard.map(({ row, column }) => [row.id, column])).toEqual([['2', 'Amount']]);
        await painted();
        expect(buttons(root)).toHaveLength(1);
        root.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true, cancelable: true }));
        await painted();
        expect(buttons(root)).toEqual([]);
    });

    it('ADR-0774: the button stands for the row as it is now, though a new version of the row left its place alone', async () => {
        const live = liveLines();
        const { root, view, heard } = gridOf({ source: live.source, cellButton: () => ({ label: 'Pick', atFocus: true }) });
        await painted();
        view.placeSelection({ topRow: 1, leftColumn: 0, rowCount: 1, columnCount: 1 }, cell(1, 0), 0);
        await painted();
        const stood = nth(root, 0);
        live.show(lines.map(line => (line.id === '1' ? { ...line, amount: 99 } : line)));
        await painted();
        expect(nth(root, 0)).toBe(stood);
        click(stood);
        expect(heard.map(({ row }) => row.amount)).toEqual([99]);
    });

    it('ADR-0774: an answer whose atFocus is not true or false is refused by name', () => {
        // An untyped Consumer's answer.
        const untyped = JSON.parse('{ "label": "Pick", "atFocus": "yes" }') as GridCellButton;
        expect(() => { gridOf({ cellButton: () => untyped }); }).toThrow('atFocus is true or false');
    });

    it('ADR-0734, ADR-0033: a button with no words is refused by name', () => {
        expect(() => gridOf({ cellButton: () => ({ label: ' ' }) })).toThrow(/label is not empty/u);
    });
});
