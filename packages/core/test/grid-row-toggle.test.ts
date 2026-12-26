// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a row's toggle (ADR-0710). The grid draws it and notifies; the source opens and closes.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { actionColumn, type GridColumn, type GridRowToggled } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
import { gridLabelIds } from '../src/chrome/command-ids';
import type { GridRefusal } from '../src/dom/grid-refusal';
import { cell } from '../src/selection/cell';
import { GridSource } from '../src/source/grid-source';
import { mount, painted, q, unmountAll } from './grid-harness';

afterEach(unmountAll);

interface Line { readonly id: string; readonly desk: string; readonly amount: number }

const desk: GridColumn<Line> = { name: 'Desk', type: 'text', value: line => line.desk, width: 160 };
const amount: GridColumn<Line> = { name: 'Amount', type: 'number', value: line => line.amount, width: 100 };

const lines: readonly Line[] = [
    { id: '1', desk: 'Credit', amount: 5 }, { id: '2', desk: 'Rates', amount: 7 },
    { id: '3', desk: 'Credit', amount: 11 }, { id: '4', desk: 'Rates', amount: 13 },
];

function grouped(keyed = true, openLevels?: number) {
    return GridSource.from(lines, {
        ...(keyed ? { rowKey: (line: Line) => line.id } : {}),
        grouping: {
            by: [desk], ...(openLevels === undefined ? {} : { openLevels }),
            groupRow: group => ({ id: `g:${String(group.value)}`, desk: String(group.value), amount: group.rows.length }),
        },
    });
}

function gridOf(source: ReturnType<typeof grouped>, extra: Partial<GridOptions<Line>> = {}) {
    const heard: GridRowToggled<Line>[] = [];
    const refused: GridRefusal<Line>[] = [];
    const options: GridOptions<Line> = {
        rowHeight: 24, headerHeight: 28, viewportHeight: 320, viewportWidth: 720, source, columns: [desk, amount],
        rowToggleColumn: 'Desk', rowOpen: source.groups.isOpen,
        onRowToggled: toggle => { heard.push(toggle); source.groups.setOpen(toggle.row, toggle.open); },
        onRefused: refusal => { refused.push(refusal); },
        ...extra,
    };
    const mounted = mount(options);
    return { ...mounted, options, heard, refused, shown: () => source.snapshot().window.map(line => line.id) };
}

const toggles = (root: HTMLElement): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('.ex-row-toggle')];
const nth = (root: HTMLElement, at: number): HTMLElement => {
    const found = toggles(root)[at];
    if (found === undefined) throw new Error(`no toggle ${at}`);
    return found;
};

function send(target: Element, ...types: readonly string[]): void {
    for (const type of types) target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
}
const click = (target: Element): void => { send(target, 'mousedown', 'mouseup', 'click'); };
const space = (root: HTMLElement): void => { root.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })); };

describe('a row\'s toggle', () => {
    it('ADR-0710: is drawn where the row answers open or closed, named with its value, and its cell says the state', async () => {
        const { root } = gridOf(grouped());
        await painted();
        expect(toggles(root).map(each => [each.getAttribute('aria-expanded'), each.getAttribute('aria-label')]))
            .toEqual([['true', 'Collapse Credit'], ['true', 'Collapse Rates']]);
        const [head, line] = [...root.querySelectorAll('.ex-row-toggle-cell')];
        expect([head?.getAttribute('aria-expanded'), head?.getAttribute('aria-label'), head?.textContent]).toEqual(['true', 'Credit', 'Credit']);
        // A row with none keeps the place, and says nothing of a state.
        expect([line?.getAttribute('aria-expanded'), line?.querySelector('button')]).toEqual([null, null]);
    });

    it.each([true, false])('ADR-0710, ADR-0011: a press closes the group, and the Focus stays on the row (keyed: %s)', async keyed => {
        const { root, view, heard, shown } = gridOf(grouped(keyed));
        await painted();
        click(nth(root, 1));
        await painted();
        expect(heard.map(({ row, open }) => [row.id, open])).toEqual([['g:Rates', false]]);
        expect(shown()).toEqual(['g:Credit', '1', '3', 'g:Rates']);
        expect(view.readView().selection.focus).toEqual(cell(3, 0));
        expect(nth(root, 1).getAttribute('aria-expanded')).toBe('false');
        // The keyboard comes with the Focus, as on a press beside the button.
        expect(root.contains(document.activeElement)).toBe(true);
    });

    it('ADR-0710, ADR-0020: Space on its cell toggles, again and again, and on another cell of the row does not', async () => {
        const { root, view, heard } = gridOf(grouped());
        await painted();
        view.placeSelection({ topRow: 0, leftColumn: 0, rowCount: 1, columnCount: 1 }, cell(0, 0), 0);
        space(root);
        space(root);
        space(root);
        expect(heard.map(({ open }) => open)).toEqual([false, true, false]);
        expect(view.readView().selection.focus).toEqual(cell(0, 0));
        root.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
        space(root);
        expect(heard).toHaveLength(3);
    });

    it('ADR-0710: a second press on what was shown asks for the same state, and lands where one does', async () => {
        const { root, heard, shown } = gridOf(grouped());
        await painted();
        const pressed = nth(root, 0);
        click(pressed);
        click(pressed);
        expect(heard.map(({ open }) => open)).toEqual([false, false]);
        expect(shown()).toEqual(['g:Credit', 'g:Rates', '2', '4']);
    });

    it('ADR-0710, ADR-0011: rows moved before the answer do not lose the Focus, and a Sort after it drops the Selection', async () => {
        const source = grouped();
        const asked: GridRowToggled<Line>[] = [];
        const { root, view } = gridOf(source, { onRowToggled: toggle => { asked.push(toggle); } });
        await painted();
        click(nth(root, 0));
        source.setSorts([{ column: 'Desk', direction: 'descending' }]);
        await painted();
        expect(view.readView().selection.focus).toBeUndefined();
        const [toggle] = asked;
        if (toggle === undefined) throw new Error('not heard');
        source.groups.setOpen(toggle.row, toggle.open);
        await painted();
        expect(view.readView().selection.focus).toEqual(cell(3, 0));
        source.setSorts([]);
        await painted();
        expect(view.readView().selection.focus).toBeUndefined();
    });

    it('ADR-0710, ADR-0142: a press whose row has left the Window is refused by name, and nothing opens', async () => {
        const source = grouped();
        const { root, heard, refused } = gridOf(source);
        await painted();
        const pressed = nth(root, 1);
        send(pressed, 'mousedown');
        source.setFilter({ columns: { Desk: { clauses: [{ operator: 'equals', value: 'Credit' }] } } });
        send(pressed, 'click');
        expect(heard).toEqual([]);
        expect(refused).toEqual([{ kind: 'rowToggle', reason: 'rowLeftTheWindow', row: undefined, column: 'Desk' }]);
    });

    it('ADR-0710, ADR-0003: only the rows whose answer changed are painted again', async () => {
        const open = new Set(['1']);
        const { root, view, options } = gridOf(grouped(), { rowOpen: line => (line.id === '1' || line.id === '2' ? open.has(line.id) : undefined) });
        await painted();
        const before = [...root.querySelectorAll('.ex-row')];
        open.add('2');
        view.update({ ...options, rowOpen: line => (line.id === '1' || line.id === '2' ? open.has(line.id) : undefined) });
        await painted();
        const after = [...root.querySelectorAll('.ex-row')];
        expect(after.map((row, i) => row === before[i])).toEqual([true, true, true, true, false, true]);
    });

    it('ADR-0801: is named by rowToggleLabel where it is given, asked of the rows with a toggle alone, and the cell keeps its value\'s name', async () => {
        const asked: string[] = [];
        const { root } = gridOf(grouped(true, 1), {
            rowToggleLabel: line => { asked.push(line.id); return `${line.desk}, all books`; },
            commandLabel: id => (id === gridLabelIds.headerGroupCollapse ? '{label} zuklappen' : undefined),
        });
        await painted();
        expect(toggles(root).map(each => each.getAttribute('aria-label'))).toEqual(['Credit, all books zuklappen', 'Rates, all books zuklappen']);
        expect(q(root, '.ex-row-toggle-cell').getAttribute('aria-label')).toBe('Credit');
        expect([...new Set(asked)]).toEqual(['g:Credit', 'g:Rates']);
    });

    it('ADR-0801, ADR-0003: a name that changes paints its row again and no other, and one that goes is the text again', async () => {
        const names = new Map([['g:Credit', 'One'], ['g:Rates', 'Two']]);
        const { root, view, options } = gridOf(grouped(), { rowToggleLabel: line => names.get(line.id) });
        await painted();
        const before = [...root.querySelectorAll('.ex-row')];
        names.set('g:Rates', 'Three');
        view.update({ ...options, rowToggleLabel: line => names.get(line.id) });
        await painted();
        expect([...root.querySelectorAll('.ex-row')].map((row, i) => row === before[i])).toEqual([true, true, true, false, true, true]);
        expect(toggles(root).map(each => each.getAttribute('aria-label'))).toEqual(['Collapse One', 'Collapse Three']);
        // A row it names none for is called by its cell's text, and so is every row once the option is left out.
        names.delete('g:Credit');
        view.update({ ...options });
        await painted();
        expect(toggles(root).map(each => each.getAttribute('aria-label'))).toEqual(['Collapse Credit', 'Collapse Three']);
        const { rowToggleLabel: _, ...without } = options;
        view.update(without);
        await painted();
        expect(toggles(root).map(each => each.getAttribute('aria-label'))).toEqual(['Collapse Credit', 'Collapse Rates']);
    });

    it('ADR-0710, ADR-0016: a number is refused the room the toggle takes, and an Auto column counts it', async () => {
        const long: GridColumn<Line> = { ...desk, value: line => `${line.desk} trading desk, London and New York`, width: { auto: true } };
        const plain = gridOf(grouped(), { columns: [long, amount] });
        await painted();
        const wide = Number.parseFloat(q(plain.root, '.ex-row-toggle-cell').style.width);
        unmountAll();
        const bare = mount<Line>({ rowHeight: 24, headerHeight: 28, viewportHeight: 320, viewportWidth: 720, source: grouped(), columns: [long, amount] });
        await painted();
        const without = Number.parseFloat(q(bare.root, '.ex-cell').style.width);
        unmountAll();
        // A number that fits its column alone and not beside a toggle is hashed, never cut.
        const big: GridColumn<Line> = { ...amount, value: () => 123456789, width: 104 };
        const beside = gridOf(grouped(), { columns: [desk, big], rowToggleColumn: 'Amount' });
        const alone = gridOf(grouped(), { columns: [desk, big] });
        await painted();
        expect([wide > without, beside.root.querySelectorAll('.ex-hashes').length, alone.root.querySelectorAll('.ex-hashes').length]).toEqual([true, 6, 0]);
    });

    it('ADR-0710: the three options are refused apart, and over a column that paints no value', () => {
        const source = grouped();
        expect(() => mount<Line>({ source, columns: [desk], rowToggleColumn: 'Desk' })).toThrow(/given together/);
        const onRowToggled = vi.fn<(toggle: GridRowToggled<Line>) => void>();
        expect(() => mount<Line>({ source, columns: [actionColumn<Line>('Do', [{ name: 'go', label: 'Go' }]), desk], rowToggleColumn: 'Do', rowOpen: () => true, onRowToggled }))
            .toThrow(/hold content of their own/);
        // ADR-0801: a name for toggles nothing draws, and one that is no function.
        expect(() => mount<Line>({ source, columns: [desk], rowToggleLabel: line => line.desk })).toThrow(/given beside them/);
        expect(() => mount<Line>({ source, columns: [desk], rowToggleLabel: 'Desk' as unknown as () => string })).toThrow(/a function of the row/);
    });
});

const placed = (root: HTMLElement): (string | null)[][] => [...root.querySelectorAll<HTMLElement>('.ex-row')].map(row =>
    [row.getAttribute('aria-level'), q(row, '.ex-row-toggle-cell').style.getPropertyValue('--ex-row-depth')]);

describe('how deep a row stands', () => {
    it('ADR-0860: a grouped source answers it, each row says its level, and the grid is a tree grid', async () => {
        const source = grouped();
        const { root, view, options } = gridOf(source, { rowDepth: source.groups.depthOf });
        await painted();
        expect(placed(root)).toEqual([['1', ''], ['2', '1'], ['2', '1'], ['1', ''], ['2', '1'], ['2', '1']]);
        expect(q(root, '.ex-table').getAttribute('role')).toBe('treegrid');
        view.update({ ...options, rowDepth: () => undefined });
        await painted();
        expect(placed(root).every(([level, depth]) => level === '1' && depth === '')).toBe(true);
    });

    it('VZ-37 / ADR-0860: the indent is no part of the value: a cell\'s text and a copy have none of it', async () => {
        const source = grouped();
        const { root } = gridOf(source, { rowDepth: source.groups.depthOf });
        await painted();
        expect([...root.querySelectorAll('.ex-row-toggle-cell')].map(each => each.textContent)).toEqual(['Credit', 'Credit', 'Credit', 'Rates', 'Rates', 'Rates']);
        root.focus();
        root.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, cancelable: true }));
        const copied = new Map<string, string>();
        const event = new Event('copy', { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'clipboardData', { value: { setData: (type: string, value: string) => { copied.set(type, value); } } });
        root.dispatchEvent(event);
        expect(copied.get('text/plain')?.split('\r\n').filter(line => line !== '').map(line => line.split('\t')[0])).toEqual(['Credit', 'Credit', 'Credit', 'Rates', 'Rates', 'Rates']);
    });

    it('ADR-0860, ADR-0610: a grid whose rows say no depth is a grid, and its rows name no level', async () => {
        const { root } = gridOf(grouped());
        await painted();
        expect([q(root, '.ex-table').getAttribute('role'), placed(root)[0]]).toEqual(['grid', [null, '']]);
    });

    it('ADR-0860: a trailing row stands under no group', () => {
        const source = GridSource.from<Line>(lines, {
            grouping: { by: [desk], groupRow: group => ({ id: 'g', desk: String(group.value), amount: 0 }) },
            trailingRows: () => [{ id: 'all', desk: 'Total', amount: 36 }],
        });
        expect(source.snapshot().window.map(source.groups.depthOf)).toEqual([0, 1, 1, 0, 1, 1, 0]);
    });

    it('ADR-0860, ADR-0016: the indent is charged to the row it stands in: a number that has no room beside it is hashed, and an Auto width counts it', async () => {
        const big: GridColumn<Line> = { ...amount, value: () => 123456789, width: 124 };
        const deep = gridOf(grouped(), { columns: [desk, big], rowToggleColumn: 'Amount', rowDepth: line => (line.id === '3' ? 2 : 0) });
        await painted();
        expect([...deep.root.querySelectorAll('.ex-row')].map(row => row.querySelector('.ex-hashes') !== null)).toEqual([false, false, true, false, false, false]);
        unmountAll();
        const auto: GridColumn<Line> = { ...desk, value: line => `${line.desk} trading desk`, width: { auto: true } };
        const widths: number[] = [];
        for (const rowDepth of [undefined, () => 3]) {
            const { root } = gridOf(grouped(), { columns: [auto, amount], ...(rowDepth === undefined ? {} : { rowDepth }) });
            await painted();
            widths.push(Number.parseFloat(q(root, '.ex-row-toggle-cell').style.width));
            unmountAll();
        }
        const [flat = 0, indented = 0] = widths;
        expect(indented - flat).toBe(60);
    });

    it('ADR-0860: is refused alone, and an answer that is no depth is refused by name', () => {
        expect(() => mount<Line>({ source: grouped(), columns: [desk], rowDepth: () => 0 })).toThrow(/given with rowToggleColumn/);
        expect(() => gridOf(grouped(), { rowDepth: () => -1 })).toThrow(/whole number of at least 0/);
    });
});

describe('a tree\'s toggle', () => {
    it('ADR-0861: goes and comes with the row\'s children, though the row is the same object', async () => {
        interface Node { readonly id: string; readonly under: string | null }
        const source = GridSource.from<Node>([{ id: 'A', under: null }, { id: 'B', under: 'A' }], {
            rowKey: node => node.id, tree: { parentKey: node => node.under, openLevels: 0 },
        });
        source.gatherInterval = 0;
        const { root } = mount<Node>({
            rowHeight: 24, headerHeight: 28, viewportHeight: 320, viewportWidth: 720, source, columns: [{ name: 'Id', type: 'text', value: node => node.id, width: 160 }],
            rowToggleColumn: 'Id', rowOpen: source.tree.isOpen, rowDepth: source.tree.depthOf, onRowToggled: ({ row, open }) => { source.tree.setOpen(row, open); },
        });
        await painted();
        expect(toggles(root).map(each => each.getAttribute('aria-expanded'))).toEqual(['false']);
        source.apply({ removedKeys: ['B'] });
        await painted();
        expect(toggles(root)).toHaveLength(0);
        source.apply({ added: [{ id: 'C', under: 'A' }] });
        await painted();
        click(nth(root, 0));
        await painted();
        expect([...root.querySelectorAll('.ex-row')].map(row => row.getAttribute('aria-level'))).toEqual(['1', '2']);
    });
});
