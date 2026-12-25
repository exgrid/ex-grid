// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): rows added and deleted from the grid (ADR-0858): the keys, the menu, what the Consumer hears,
// and where the Focus is once the rows it added or took out arrive.
import { afterEach, describe, expect, it } from 'vitest';
import { defined } from '../src/must';
import type { GridRefusal } from '../src/dom/grid-refusal';
import type { GridOptions, GridView } from '../src/dom/grid-view';
import type { GridDeleteRowsIntent, GridInsertRowsIntent } from '../src/rows/row-intents';
import { GridSource } from '../src/source/grid-source';
import type { InMemoryGridSource } from '../src/source/in-memory-source';
import type { CellPosition } from '../src/selection/cell';
import type { SelectionRange } from '../src/selection/range';
import { columns, mount, painted, q, trades, unmountAll, type Trade } from './grid-harness';

afterEach(unmountAll);

const box = { columns, rowHeight: 24, viewportHeight: 320, viewportWidth: 720 } as const;

function key(root: HTMLElement, name: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init });
    root.dispatchEvent(event);
    return event;
}
const insertKey = (root: HTMLElement, init: KeyboardEventInit = {}): KeyboardEvent => key(root, '+', { ctrlKey: true, shiftKey: true, ...init });
const deleteKey = (root: HTMLElement, init: KeyboardEventInit = {}): KeyboardEvent => key(root, '-', { ctrlKey: true, ...init });
const settle = (): Promise<void> => new Promise(resolve => { setTimeout(resolve, 0); });
const said = (root: HTMLElement): string => q(root, '.ex-announce').textContent;
const focus = (view: GridView<Trade>): unknown => {
    const { selection } = view.readView();
    return selection.focus;
};
function select(view: GridView<Trade>, range: SelectionRange, cell: CellPosition, version: number): void {
    expect(view.placeSelection(range, cell, version), 'the Selection placed').toBe(true);
}
const made = (book: string, notional = 0): Trade => ({ book, notional });

type Over = { readonly [Name in keyof GridOptions<Trade>]?: GridOptions<Trade>[Name] | undefined };

interface Opened {
    readonly root: HTMLElement;
    readonly view: GridView<Trade>;
    readonly source: InMemoryGridSource<Trade>;
    readonly inserts: GridInsertRowsIntent<Trade>[];
    readonly deletes: GridDeleteRowsIntent[];
    readonly refused: GridRefusal<Trade>[];
}

/** A grid over a source, whose Consumer adds rows named for the count of the asks and takes out those named. */
async function opened(over: Over = {}, rows = trades(20)): Promise<Opened> {
    const source = GridSource.from(rows);
    const inserts: GridInsertRowsIntent<Trade>[] = [];
    const deletes: GridDeleteRowsIntent[] = [];
    const refused: GridRefusal<Trade>[] = [];
    const options: GridOptions<Trade> = {
        ...box, source,
        onInsertRows: intent => {
            inserts.push(intent);
            const added = Array.from({ length: intent.count }, (_, i) => made(`New ${inserts.length.toString()}.${i.toString()}`));
            source.insertRows(added, intent.side === 'above' ? { before: intent.beside } : { after: intent.beside });
            intent.added(added);
        },
        onDeleteRows: intent => {
            deletes.push(intent);
            source.deleteRows(source.ownRowsAt(intent.ranges, intent.rowSequenceVersion));
            intent.deleted();
        },
        onRefused: refusal => { refused.push(refusal); },
    };
    const given: Over = { ...options, ...over };
    const { root, view } = mount<Trade>(Object.fromEntries(Object.entries(given).filter(([, value]) => value !== undefined)) as unknown as GridOptions<Trade>); // oxlint-disable-line typescript/no-unsafe-type-assertion -- the options above, less the handlers a test takes away
    await painted();
    return { root, view, source, inserts, deletes, refused };
}
const books = (source: InMemoryGridSource<Trade>, count: number): string[] => source.snapshot().window.slice(0, count).map(row => row.book);

describe('Rows added from the grid (ADR-0858)', () => {
    it('ED-80: Ctrl+Shift+Plus asks for as many rows as are selected, above them, and goes to the first', async () => {
        const { root, view, source, inserts } = await opened();
        select(view, { topRow: 2, leftColumn: 1, rowCount: 2, columnCount: 1 }, { row: 2, column: 1 }, 0);
        const event = insertKey(root);
        await painted();
        expect(event.defaultPrevented).toBe(true);
        const [intent] = inserts;
        expect(intent).toMatchObject({ side: 'above', position: 2, count: 2, rowSequenceVersion: 0, beside: { book: 'Book-2' } });
        expect(books(source, 5)).toEqual(['Book-0', 'Book-1', 'New 1.0', 'New 1.1', 'Book-2']);
        expect(focus(view)).toEqual({ row: 2, column: 1 });
        expect(said(root)).toBe('Rows added: 2.');
    });

    it('ED-80: the number pad\'s Plus is the same key, and a held key\'s repeats add nothing more', async () => {
        const { root, view, inserts } = await opened();
        select(view, { topRow: 0, leftColumn: 0, rowCount: 1, columnCount: 1 }, { row: 0, column: 0 }, 0);
        key(root, '+', { ctrlKey: true });
        expect(insertKey(root, { repeat: true }).defaultPrevented).toBe(true);
        await painted();
        expect(inserts).toHaveLength(1);
    });

    it('ED-80: a grid not given the handler leaves the key to the page', async () => {
        const { root, view } = await opened({ onInsertRows: undefined, onDeleteRows: undefined });
        select(view, { topRow: 0, leftColumn: 0, rowCount: 1, columnCount: 1 }, { row: 0, column: 0 }, 0);
        expect(insertKey(root).defaultPrevented).toBe(false);
        expect(deleteKey(root).defaultPrevented).toBe(false);
    });

    it('ED-80: a grid with no rows asks for its first', async () => {
        const { root, view, inserts } = await opened({}, []);
        insertKey(root);
        await painted();
        expect(inserts[0]).toMatchObject({ position: 0, count: 1, beside: undefined });
        expect(focus(view)).toEqual({ row: 0, column: 0 });
    });

    it('ED-81: a Sort in force puts the row where its value goes, and the Focus follows it there', async () => {
        const { root, view, source } = await opened();
        source.setSorts([{ column: 'Notional', direction: 'descending' }]);
        await painted();
        select(view, { topRow: 0, leftColumn: 0, rowCount: 1, columnCount: 1 }, { row: 0, column: 0 }, source.snapshot().rowSequenceVersion);
        insertKey(root);
        await painted();
        const at = source.snapshot().window.findIndex(row => row.book === 'New 1.0');
        expect(at).toBeGreaterThan(17);
        expect(focus(view)).toEqual({ row: at, column: 0 });
    });

    it('ED-81: a row the Filter leaves out is said to be, and the Selection stays', async () => {
        const { root, view, source } = await opened();
        source.setFilter({ columns: { Notional: { clauses: [{ operator: 'greaterThan', value: 5000 }] } } });
        await painted();
        select(view, { topRow: 1, leftColumn: 0, rowCount: 1, columnCount: 1 }, { row: 1, column: 0 }, source.snapshot().rowSequenceVersion);
        insertKey(root);
        await painted();
        expect(source.snapshot().window).toHaveLength(14);
        expect(said(root)).toContain('a filter leaves them out');
        expect(focus(view)).toEqual({ row: 1, column: 0 });
    });

    it('ED-81: rows given as `rows` are gone to once the options that hold them come', async () => {
        const rows = trades(5);
        const added = made('New');
        const options: GridOptions<Trade> = { ...box, rows, onInsertRows: intent => { intent.added([added]); } };
        const { root, view } = mount<Trade>(options);
        await painted();
        select(view, { topRow: 3, leftColumn: 1, rowCount: 1, columnCount: 1 }, { row: 3, column: 1 }, 0);
        insertKey(root);
        await painted();
        expect(said(root)).toBe('');
        view.update({ ...options, rows: rows.toSpliced(3, 0, added) });
        await painted();
        expect(focus(view)).toEqual({ row: 3, column: 1 });
        expect(said(root)).toBe('Rows added: 1.');
    });

    it('ED-81: a Selection the user placed before the rows came stays where they put it', async () => {
        const rows = trades(5);
        const added = made('New');
        const options: GridOptions<Trade> = { ...box, rows, onInsertRows: intent => { intent.added([added]); } };
        const { root, view } = mount<Trade>(options);
        await painted();
        select(view, { topRow: 3, leftColumn: 1, rowCount: 1, columnCount: 1 }, { row: 3, column: 1 }, 0);
        insertKey(root);
        key(root, 'ArrowUp');
        view.update({ ...options, rows: rows.toSpliced(3, 0, added) });
        await painted();
        expect(focus(view), 'the new order dropped it, and nothing was put in its place').toBeUndefined();
        expect(said(root)).toContain('Rows added: 1.');
    });

    it('ED-81: what is typed while the Consumer is still answering goes into the new row', async () => {
        let answer: (() => void) | undefined;
        const gate = new Promise<void>(resolve => { answer = resolve; });
        const source = GridSource.from(trades(5));
        const { root, view } = mount<Trade>({
            ...box, source,
            onInsertRows: async intent => {
                await gate;
                const added = [made('New')];
                source.insertRows(added, { before: intent.beside });
                intent.added(added);
            },
        });
        await painted();
        select(view, { topRow: 2, leftColumn: 0, rowCount: 1, columnCount: 1 }, { row: 2, column: 0 }, 0);
        insertKey(root);
        key(root, 'ArrowDown');
        await painted();
        expect(focus(view), 'the arrow waits').toEqual({ row: 2, column: 0 });
        defined(answer, 'the gate')();
        await settle();
        await painted();
        expect(source.snapshot().window[2]).toMatchObject({ book: 'New' });
        expect(focus(view), 'from the new row, one down').toEqual({ row: 3, column: 0 });
    });
});

describe('GridSource.from\'s insertRows (ADR-0858)', () => {
    it('ED-84: a place on both sides is refused, and nothing is added', () => {
        const source = GridSource.from(trades(2));
        const [first, second] = source.snapshot().window;
        expect(() => { source.insertRows([made('New')], { before: second, after: first }); }).toThrow(/names both/);
        expect(source.snapshot().window).toHaveLength(2);
    });
});

describe('Rows deleted from the grid (ADR-0858)', () => {
    it('ED-82: Ctrl+Minus names every row the Selection touches once, and the Focus takes the first one\'s place', async () => {
        const { root, view, source, deletes } = await opened();
        select(view, { topRow: 3, leftColumn: 1, rowCount: 2, columnCount: 1 }, { row: 4, column: 1 }, 0);
        expect(deleteKey(root).defaultPrevented).toBe(true);
        await painted();
        expect(deletes[0]).toMatchObject({ ranges: [{ start: 3, count: 2 }], count: 2 });
        expect(books(source, 5)).toEqual(['Book-0', 'Book-1', 'Book-2', 'Book-5', 'Book-6']);
        expect(focus(view)).toEqual({ row: 3, column: 1 });
        expect(said(root)).toBe('Rows deleted: 2.');
    });

    it('ED-82: the last rows gone, the Focus is on the last there is, and none is left where none is', async () => {
        const { root, view, source } = await opened({}, trades(3));
        select(view, { topRow: 2, leftColumn: 0, rowCount: 1, columnCount: 1 }, { row: 2, column: 0 }, 0);
        deleteKey(root);
        await painted();
        expect(focus(view)).toEqual({ row: 1, column: 0 });
        select(view, { topRow: 0, leftColumn: 0, rowCount: 2, columnCount: 2 }, { row: 0, column: 0 }, source.snapshot().rowSequenceVersion);
        deleteKey(root);
        await painted();
        expect(source.snapshot().window).toHaveLength(0);
        expect(focus(view)).toBeUndefined();
        expect(said(root)).toBe('Rows deleted: 2.');
    });

    it('ED-82: a Consumer that deletes nothing moves nothing, and nothing is said', async () => {
        const { root, view } = await opened({ onDeleteRows: () => { /* asked first, and told no */ } });
        select(view, { topRow: 3, leftColumn: 0, rowCount: 1, columnCount: 1 }, { row: 3, column: 0 }, 0);
        deleteKey(root);
        await painted();
        expect(focus(view)).toEqual({ row: 3, column: 0 });
        expect(said(root)).toBe('');
    });

    it('ED-82: whole columns, and no Selection, name no row: refused aloud, and nothing is raised', async () => {
        const { root, view, deletes, inserts, refused } = await opened();
        deleteKey(root);
        select(view, { topRow: 0, leftColumn: 1, rowCount: 20, columnCount: 1 }, { row: 0, column: 1 }, 0);
        deleteKey(root);
        await painted();
        expect(said(root)).toContain('whole columns are selected');
        insertKey(root);
        expect([deletes.length, inserts.length]).toEqual([0, 0]);
        expect(refused).toEqual(['emptySelection', 'wholeColumns', 'wholeColumns'].map(reason => ({ kind: 'rows', reason })));
    });
});

const labels = async (over: Over): Promise<{ readonly items: HTMLButtonElement[]; readonly source: InMemoryGridSource<Trade> }> => {
    const { root, view, source } = await opened(over);
    select(view, { topRow: 1, leftColumn: 0, rowCount: 1, columnCount: 1 }, { row: 1, column: 0 }, 0);
    key(root, 'F10', { shiftKey: true });
    await painted();
    return { items: [...root.querySelectorAll<HTMLButtonElement>('.ex-popover button[role=menuitem]')], source };
};
const named = (items: readonly HTMLButtonElement[]): string[] => items.map(item => item.textContent).filter(text => /rows/i.test(text));

describe('The rows\' commands and options (ADR-0858)', () => {
    it('ED-83: the menu offers each command only on a grid that hears it', async () => {
        const both = await labels({});
        expect(named(both.items)).toEqual(['Insert rows above', 'Insert rows below', 'Delete rows']);
        defined(both.items.find(item => item.textContent === 'Insert rows below'), 'the command').click();
        await painted();
        expect(books(both.source, 3)).toEqual(['Book-0', 'Book-1', 'New 1.0']);
        unmountAll();
        expect(named((await labels({ onInsertRows: undefined })).items)).toEqual(['Delete rows']);
        unmountAll();
        expect(named((await labels({ onInsertRows: undefined, onDeleteRows: undefined })).items)).toEqual([]);
    });

    it('ED-83: a declared key that is one of them is refused by name', () => {
        const options: GridOptions<Trade> = { ...box, rows: trades(2), declaredKeys: ['Control+-'], onDeclaredKey: () => { /* never */ } };
        expect(() => mount<Trade>(options)).not.toThrow();
        expect(() => mount<Trade>({ ...options, onDeleteRows: () => { /* never */ } })).toThrow(/Control\+-.*onDeleteRows/s);
    });
});
