// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a column that shows repeated values once (ADR-0878). Which rows are painted joined, which of
// them shows the value as the rows scroll, and that every row still holds its own. How the joined cells look is layer 3's.
import { afterEach, describe, expect, it } from 'vitest';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
import { GridSource } from '../src/source/grid-source';
import { mount, painted, q, scrollTo, unmountAll } from './grid-harness';

afterEach(unmountAll);

interface Line { readonly desk: string | null; readonly book: string; readonly var: number }
const once = { type: 'text', repeatedValues: 'once', width: 100 } as const;
const columns: readonly GridColumn<Line>[] = [
    { name: 'Desk', value: (line: Line) => line.desk, ...once },
    { name: 'Book', value: (line: Line) => line.book, ...once },
    { name: 'VaR', type: 'number', value: (line: Line) => line.var, width: 100 },
];
const lines = (...of: readonly (readonly [desk: string | null, book: string])[]): Line[] => of.map(([desk, book], index) => ({ desk, book, var: index }));

// 24 px rows in a readable height of 240 px under a 24 px header.
const base = { rowHeight: 24, headerHeight: 24, viewportHeight: 264, viewportWidth: 400, showSelectionSummary: false } as const;
const gridOf = (rows: readonly Line[], extra: Partial<GridOptions<Line>> = {}) =>
    mount<Line>({ ...base, columns, source: GridSource.from(rows), ...extra });

const cellAt = (root: HTMLElement, row: number, column: number): HTMLElement => q(root, `[id$="r${row}c${column}"]`);
/** A column as painted: the text of each row, `|` before it where a rule stands above it and nothing where it is joined to the row above. */
const drawn = (root: HTMLElement, column: number, rows: readonly number[]): string[] => rows.map(row => {
    const above = root.querySelector(`[id$="r${row - 1}c${column}"]`);
    return `${above?.classList.contains('ex-repeated-on') === true ? '' : '|'}${cellAt(root, row, column).textContent}`;
});
const withDesk = (extra: Partial<GridColumn<Line>>) => (): unknown => gridOf(deep, { columns: [{ name: 'Desk', type: 'text', value: line => line.desk, ...extra }] });
const press = (root: HTMLElement, name: string, init: KeyboardEventInit = {}): void => {
    root.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));
};
/** Puts the Focus on a cell of the Desk column, by pressing it. */
const pressDesk = (root: HTMLElement, row: number): void => {
    for (const name of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(name, { bubbles: true, cancelable: true, button: 0, buttons: name === 'mousedown' ? 1 : 0 });
        Object.defineProperty(event, 'offsetX', { value: 10 });
        Object.defineProperty(event, 'offsetY', { value: (row * 24) + 5 });
        q(root, '.ex-viewport').dispatchEvent(event);
    }
};
const byVar = (line: Line): number => line.var;
const upTo = (count: number, from = 0): number[] => Array.from({ length: count }, (_, i) => from + i);
/** A hundred rows under one desk, in books of four. */
const deep = Array.from({ length: 100 }, (_, i): Line => ({ desk: 'Rates', book: `B${String(Math.floor(i / 4))}`, var: i }));

describe('Which rows are joined (ADR-0878 section 2)', () => {
    it('VZ-83: rows one after another with the same value show it once, and a run ends where one to its left does', async () => {
        const { root } = gridOf(lines(['Rates', 'Core'], ['Rates', 'Core'], ['Credit', 'Core'], ['Credit', 'Core'], ['Credit', 'HY'], ['Rates', 'HY']));
        await painted();
        expect(drawn(root, 0, upTo(6))).toEqual(['|Rates', '', '|Credit', '', '', '|Rates']);
        expect(drawn(root, 1, upTo(6))).toEqual(['|Core', '', '|Core', '', '|HY', '|HY']);
        expect(cellAt(root, 5, 0).classList.contains('ex-repeated')).toBe(false);
    });

    it('VZ-83: a blank joins nothing, and ends no run to its right', async () => {
        const { root } = gridOf(lines([null, 'Core'], [null, 'Core'], ['Rates', 'Core'], [null, 'Core']));
        await painted();
        expect(drawn(root, 0, upTo(4))).toEqual(['|', '|', '|Rates', '|']);
        expect(drawn(root, 1, upTo(4))).toEqual(['|Core', '', '|Core', '|Core']);
    });

    it('VZ-83: two values shown as one text stay two', async () => {
        const rate: GridColumn<Line> = { name: 'VaR', value: line => line.var, format: () => '1.23', ...once, type: 'number' };
        const { root } = gridOf([{ desk: 'a', book: 'b', var: 1.234 }, { desk: 'a', book: 'b', var: 1.2341 }, { desk: 'a', book: 'b', var: 1.2341 }], { columns: [rate] });
        await painted();
        expect(drawn(root, 0, upTo(3))).toEqual(['|1.23', '|1.23', '']);
    });

    it('VZ-83: a total row, an open Row Panel, the edge of the Pinned Rows and a page\'s end a run', async () => {
        const kinds = gridOf(lines(['Rates', 'Core'], ['Rates', 'Core'], ['Rates', 'Core'], ['Rates', 'Core']), { rowKind: line => (line.var === 1 ? 'total' : 'detail') });
        await painted();
        expect(drawn(kinds.root, 0, upTo(4))).toEqual(['|Rates', '|Rates', '|Rates', '']);

        const panel = gridOf(deep, { source: GridSource.from(deep, { rowKey: byVar, rowPanels: { heightOf: () => 50, openKeys: [1] } }), rowPanel: () => () => undefined });
        await painted();
        expect(drawn(panel.root, 0, upTo(4))).toEqual(['|Rates', '', '|Rates', '']);

        const pinned = gridOf(deep, { pinnedRowCount: 2, pinnedTrailingRowCount: 1 });
        await painted();
        expect(drawn(pinned.root, 0, [0, 1, 2, 3, 99])).toEqual(['|Rates', '', '|Rates', '', '|Rates']);

        const paged = gridOf(deep, { pageSize: 5 });
        await painted();
        q(paged.root, '.ex-pager button:last-child').click();
        await painted();
        expect(drawn(paged.root, 0, upTo(5, 5))).toEqual(['|Rates', '', '', '', '']);
        expect(cellAt(paged.root, 9, 0).classList.contains('ex-repeated-on')).toBe(false);
    });

    it('VZ-83, ADR-0860: in a tree a run is of rows at one depth, so a parent\'s value is joined to none of its children\'s', async () => {
        const rows = lines(['Rates', 'Core'], ['Rates', 'Core'], ['Rates', 'Core'], ['Rates', 'Core']);
        const source = GridSource.from(rows, { rowKey: byVar, tree: { parentKey: line => (line.var === 1 || line.var === 2 ? 0 : undefined), openLevels: 1 } });
        const { root } = mount<Line>({
            ...base, columns: [{ name: 'VaR', type: 'number', value: byVar, width: 100 }, ...columns.slice(0, 1)], source,
            rowToggleColumn: 'VaR', rowOpen: source.tree.isOpen, rowDepth: source.tree.depthOf, onRowToggled: () => { /* no row is opened or closed here */ },
        });
        await painted();
        expect(drawn(root, 1, upTo(4))).toEqual(['|Rates', '|Rates', '', '|Rates']);
    });

    it('VZ-83: only a column that paints its values shows them once, and nothing but the two words is taken', () => {
        expect(withDesk({ repeatedValues: 'once', template: () => () => { /* nothing to take away */ } })).toThrow(/Column 'Desk' shows repeated values once and paints a template/u);
        expect(withDesk({ repeatedValues: 'once', type: 'boolean', editable: true, editor: { kind: 'checkbox' } })).toThrow(/Column 'Desk' shows repeated values once and paints checkboxes/u);
        const untyped: object = { repeatedValues: true };
        expect(withDesk(untyped)).toThrow(/repeatedValues is 'everyRow' or 'once'/u);
    });
});

describe('Where the value stands (ADR-0878 section 3)', () => {
    it('VZ-84: once the run\'s first row has scrolled away, the first in sight shows it, and one row at a time does', async () => {
        const { root } = gridOf(deep);
        await painted();
        const shows = (column: number): string => Array.from(root.querySelectorAll<HTMLElement>(`.ex-row > [aria-colindex="${column + 1}"]`))
            .filter(cell => cell.textContent !== '').map(cell => `${/r(\d+)c/u.exec(cell.id)?.[1] ?? '?'}:${cell.textContent}`).join(' '); // oxlint-disable-line ex-grid/no-stand-in-default -- a cell with no row in its id reads as a question mark, which no expectation has
        expect(shows(0)).toBe('0:Rates');
        // A quarter of a row hidden, and then a pixel more.
        await scrollTo(root, 6);
        expect(shows(0)).toBe('0:Rates');
        await scrollTo(root, 7);
        expect(shows(0)).toBe('1:Rates');
        expect(shows(1).split(' ').slice(0, 2)).toEqual(['1:B0', '4:B1']);
        await scrollTo(root, 74);
        // Row 3, the last of its Book, is hidden by two pixels and shows it still; the next Book begins below.
        expect([shows(0), shows(1).split(' ')[0]]).toEqual(['3:Rates', '3:B0']);
        await scrollTo(root, 90);
        expect([shows(0), shows(1).split(' ').slice(0, 2)]).toEqual(['4:Rates', ['3:B0', '4:B1']]);
    });

    it('VZ-84 / ADR-0003: a step of the scroll paints again the rows that take and give up the value, and no other', async () => {
        const { root } = gridOf(deep);
        await painted();
        const rows = (): Map<string, Element> => new Map(Array.from(root.querySelectorAll('.ex-row > [aria-colindex="1"]'), cell => [cell.id.replace(/^.*r(\d+)c\d+$/u, '$1'), cell]));
        const before = rows();
        await scrollTo(root, 24);
        const after = rows();
        expect(Array.from(after).filter(([row, cell]) => before.has(row) && before.get(row) !== cell).map(([row]) => row)).toEqual(['1']);
    });

    it('VZ-84: a cell with something of its own to say shows its value', async () => {
        const { root } = gridOf(deep, { cellState: (line, column) => (column.name === 'Desk' && line.var === 2 ? 'error' : 'normal') });
        await painted();
        expect(drawn(root, 0, upTo(5))).toEqual(['|Rates', '', 'Rates', '', '']);

        const found = gridOf(deep.slice(0, 5));
        await painted();
        pressDesk(found.root, 0);
        press(found.root, 'f', { ctrlKey: true });
        await painted();
        const field = q(found.root, 'input.ex-find-field');
        if (!(field instanceof HTMLInputElement)) throw new Error('The find field is an input.');
        field.value = 'rat';
        field.dispatchEvent(new Event('input', { bubbles: true }));
        await painted();
        expect(drawn(found.root, 0, upTo(5))).toEqual(['|Rates', 'Rates', 'Rates', 'Rates', 'Rates']);
        press(q(found.root, 'input.ex-find-field'), 'Escape');
        await painted();
        expect(drawn(found.root, 0, upTo(5))).toEqual(['|Rates', '', '', '', '']);

        // Lit for a second, and joined again as the light goes out.
        const lit = gridOf(deep, { cellChangedAt: (line, column) => (column === 'Desk' && line.var === 1 ? 0 : undefined) });
        await painted();
        expect(drawn(lit.root, 0, upTo(3))).toEqual(['|Rates', 'Rates', '']);
        lit.told.clock.advance(1000);
        await painted();
        expect(drawn(lit.root, 0, upTo(3))).toEqual(['|Rates', '', '']);
    });

    it('VZ-84, ADR-0771, ADR-0775: a cell with a Cell Bar, an icon or a mark of its own shows its value', async () => {
        const { root } = gridOf(deep, { cellAppearance: (line, column) => (column.name === 'Desk' && line.var === 2 ? { mark: { colour: 0xC0_00_00, label: 'Note' } } : {}) });
        await painted();
        expect(drawn(root, 0, upTo(4))).toEqual(['|Rates', '', 'Rates', '']);
    });

    it('VZ-84: a row that comes and goes above it moves the value', async () => {
        const source = GridSource.from(lines(['Rates', 'Core'], ['Rates', 'Core']), { rowKey: byVar });
        const { root } = gridOf([], { source });
        await painted();
        source.replaceAll(lines(['Credit', 'Core'], ['Rates', 'Core'], ['Rates', 'Core']));
        await painted();
        expect(drawn(root, 0, upTo(3))).toEqual(['|Credit', '|Rates', '']);
    });
});

describe('What stays each row\'s own (ADR-0878 section 4)', () => {
    it('VZ-85: a screen reader is told the value in every row, and of no cell that spans others', async () => {
        const { root } = gridOf(lines(['Rates', 'Core'], ['Rates', 'Core']));
        await painted();
        const second = cellAt(root, 1, 0);
        expect([second.textContent, second.getAttribute('aria-label'), second.getAttribute('aria-hidden'), second.getAttribute('role')]).toEqual(['', 'Rates', null, 'gridcell']);
        expect(cellAt(root, 0, 0).getAttribute('aria-rowspan')).toBeNull();
        expect(cellAt(root, 0, 0).getAttribute('aria-label')).toBeNull();
    });

    it('VZ-85: a row in the middle of a run is copied with its value and edited from it, and written over is a cell of its own', async () => {
        const source = GridSource.from(deep, { rowKey: byVar });
        const editable = columns.map(column => (column.name === 'Desk' ? { ...column, editable: true } : column));
        const { root } = gridOf([], { source, columns: editable, onEdit: ({ row, value }) => { source.replaceRow(row, { ...row, desk: value }); } });
        await painted();
        pressDesk(root, 2);
        const copied = new Map<string, string>();
        const copy = new Event('copy', { bubbles: true, cancelable: true });
        Object.defineProperty(copy, 'clipboardData', { value: { setData: (type: string, text: string) => { copied.set(type, text); } } });
        root.dispatchEvent(copy);
        expect(copied.get('text/plain')).toBe('Rates\r\n');

        press(root, 'F2');
        await painted();
        const editor = q(root, '.ex-viewport .ex-editor');
        if (!(editor instanceof HTMLInputElement)) throw new Error('A cell of one line is edited in an input.');
        expect(editor.value).toBe('Rates');
        editor.value = 'Credit';
        editor.dispatchEvent(new Event('input', { bubbles: true }));
        press(editor, 'Enter');
        await painted();
        expect(drawn(root, 0, upTo(5))).toEqual(['|Rates', '', '|Credit', '|Rates', '']);
    });
});
