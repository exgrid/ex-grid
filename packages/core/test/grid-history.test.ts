// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): undo and redo through the Consumer's history (ADR-0790). The grid asks the history it
// was given on Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z, runs each gesture that writes as one step of it, and selects, brings into
// view and says what the source says a step put back.
import { afterEach, describe, expect, it } from 'vitest';
import { actionColumn, type GridColumn } from '../src/dom/grid-column';
import type { GridOptions, GridView } from '../src/dom/grid-view';
import type { GridRestored } from '../src/history/restored';
import type { GridRefusal } from '../src/dom/grid-refusal';
import { japaneseGridWords } from '../src/chrome/japanese-grid-words';
import type { GridHistory, GridStepOutcome } from '../src/history/grid-history';
import { GridUndoStack } from '../src/history/undo-stack';
import { defined, itemAt } from '../src/must';
import { selectionRange } from '../src/selection/range';
import type { GridSelection } from '../src/selection/selection';
import { GridSource } from '../src/source/grid-source';
import type { InMemoryGridSource } from '../src/source/in-memory-source';
import { mount, painted, q, trades, unmountAll, type Told, type Trade } from './grid-harness';

afterEach(unmountAll);

const columns: readonly GridColumn<Trade>[] = [
    { name: 'Book', type: 'text', value: trade => trade.book, width: 120, editable: true },
    { name: 'Notional', type: 'number', value: trade => trade.notional, width: 100, editable: true },
    { name: 'Fee', type: 'number', value: trade => trade.notional / 100, width: 100 },
];

function key(name: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
}
const undo = (): KeyboardEvent => key('z', { ctrlKey: true });
const redo = (): KeyboardEvent => key('y', { ctrlKey: true });

function press(root: HTMLElement, x: number, row: number): void {
    for (const name of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(name, { bubbles: true, cancelable: true, button: 0, buttons: name === 'mouseup' ? 0 : 1 });
        Object.defineProperty(event, 'offsetX', { value: x });
        Object.defineProperty(event, 'offsetY', { value: (row * 24) + 5 });
        q(root, '.ex-viewport').dispatchEvent(event);
        if (name === 'mousedown' && !event.defaultPrevented) q(root, '.ex-scroller').focus();
    }
}

const said = (root: HTMLElement): string | null => q(root, '.ex-announce').textContent;

interface Mounted {
    readonly root: HTMLElement;
    readonly view: GridView<Trade>;
    readonly told: Told;
    readonly source: InMemoryGridSource<Trade>;
    readonly history: GridUndoStack;
    readonly refusals: GridRefusal<Trade>[];
    /** The last Selection heard. */
    readonly at: () => { readonly ranges: readonly (readonly number[])[]; readonly focus: readonly number[] | undefined };
}

/** A grid over a source that records in the stack the grid asks, whose edits are written. */
async function grid(options: Partial<GridOptions<Trade>> = {}, count = 20): Promise<Mounted> {
    const history = new GridUndoStack();
    const source = GridSource.from(trades(count), { rowKey: trade => trade.book, history });
    const refusals: GridRefusal<Trade>[] = [];
    let selection: GridSelection | undefined;
    const { root, view, told } = mount<Trade>({
        columns, source, history, rowHeight: 24, viewportHeight: 480,
        onEdit: intent => { source.replaceRow(intent.row, { ...intent.row, notional: Number(intent.value) }); },
        onRefused: refusal => { refusals.push(refusal); },
        onSelectionChanged: next => { selection = next; },
        ...options,
    });
    await painted();
    return {
        root, view, told, source, history, refusals,
        at: () => ({
            ranges: selection === undefined ? [] : selection.ranges.map(range => [range.topRow, range.leftColumn, range.rowCount, range.columnCount]),
            focus: selection?.focus === undefined ? undefined : [selection.focus.row, selection.focus.column],
        }),
    };
}

const write = (source: InMemoryGridSource<Trade>, at: number, notional: number): void => {
    const row = itemAt(source.snapshot().window, at);
    source.replaceRow(row, { ...row, notional });
};
const notionalAt = (source: InMemoryGridSource<Trade>, at: number): number => itemAt(source.snapshot().window, at).notional;

describe('Ctrl+Z and Ctrl+Y of a grid given a history (ADR-0790 section 2)', () => {
    it('ADR-0790: they undo and redo what the grid wrote, and are taken from the page', async () => {
        const { root, source } = await grid();
        press(root, 130, 2);
        key('7');
        key('Enter');
        await painted();
        expect(notionalAt(source, 2)).toBe(7);
        expect(undo().defaultPrevented).toBe(true);
        expect(notionalAt(source, 2)).toBe(2000);
        expect(redo().defaultPrevented).toBe(true);
        expect(notionalAt(source, 2)).toBe(7);
        undo();
        key('Z', { ctrlKey: true, shiftKey: true });
        expect(notionalAt(source, 2)).toBe(7);
    });

    it('ADR-0790: with nothing to undo or redo they are the history\'s still, and the grid says so', async () => {
        const { root, refusals } = await grid();
        press(root, 130, 2);
        expect(undo().defaultPrevented).toBe(true);
        expect(said(root)).toBe('There is nothing to undo.');
        redo();
        expect(said(root)).toBe('There is nothing to redo.');
        expect(refusals).toEqual([]);
    });

    it('ADR-0790: in an open Cell Editor they undo the typing, and the history is not asked', async () => {
        const { root, source, history } = await grid();
        write(source, 5, 1);
        press(root, 130, 2);
        key('7');
        undo();
        expect(history.canUndo).toBe(true);
        expect(notionalAt(source, 5)).toBe(1);
    });

    it('ADR-0790: a handler that writes its rows one at a time makes one step', async () => {
        const { root, source, history } = await grid({
            onClear: intent => {
                for (const range of intent.targets) for (let i = 0; i < range.rowCount; i++) write(source, range.topRow + i, 0);
            },
        });
        press(root, 130, 3);
        key('ArrowDown', { shiftKey: true });
        key('ArrowDown', { shiftKey: true });
        key('Delete');
        expect([3, 4, 5].map(at => notionalAt(source, at))).toEqual([0, 0, 0]);
        undo();
        expect([3, 4, 5].map(at => notionalAt(source, at))).toEqual([3000, 4000, 5000]);
        expect(history.canUndo).toBe(false);
    });

    it('ADR-0790: a paste of many rows is undone by one press, and redone by one', async () => {
        const { root, source, history, at, refusals } = await grid({
            onPaste: ({ plan, values }) => {
                for (const { topRow, rowCount } of plan.targets) {
                    for (let i = 0; i < rowCount; i++) write(source, topRow + i, Number(itemAt(itemAt(values, i % values.length), 0)));
                }
            },
        });
        press(root, 130, 3);
        key('ArrowDown', { shiftKey: true });
        key('ArrowDown', { shiftKey: true });
        const event = new Event('paste', { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'clipboardData', { value: { getData: (type: string) => (type === 'text/plain' ? '7\n8\n9' : '') } });
        root.dispatchEvent(event);
        expect(refusals).toEqual([]);
        expect([3, 4, 5].map(row => notionalAt(source, row))).toEqual([7, 8, 9]);
        undo();
        await painted();
        expect([3, 4, 5].map(row => notionalAt(source, row))).toEqual([3000, 4000, 5000]);
        expect(at().ranges).toEqual([[3, 1, 3, 1]]);
        expect(history.canUndo).toBe(false);
        redo();
        expect([3, 4, 5].map(row => notionalAt(source, row))).toEqual([7, 8, 9]);
        expect(history.canRedo).toBe(false);
    });

    it('ADR-0790: an action\'s handler makes one step of what it writes before it returns, and what it does later is its own', async () => {
        let after: Promise<void> | undefined;
        const { root, source, history } = await grid({
            columns: [...columns, actionColumn<Trade>('Act', [{ name: 'zero', label: 'Zero' }], { width: 80 })],
            onAction: ({ row }) => {
                const at = source.snapshot().window.indexOf(row);
                write(source, at, 0);
                write(source, at + 1, 0);
                after = Promise.resolve().then(() => { write(source, 9, 0); });
            },
        });
        press(root, 130, 0);
        q(root, 'button.ex-action').click();
        expect(history.canUndo).toBe(true);
        await after;
        undo();
        expect([notionalAt(source, 9), notionalAt(source, 0), notionalAt(source, 1)]).toEqual([9000, 0, 0]);
        undo();
        expect([notionalAt(source, 0), notionalAt(source, 1)]).toEqual([0, 1000]);
        expect(history.canUndo).toBe(false);
    });

    it('ADR-0790: an input made while an undo\'s answer is out waits for it, and lands where it would had the answer come at once', async () => {
        const answers: ((outcome: GridStepOutcome) => void)[] = [];
        const held: string[] = [];
        const history: GridHistory = {
            canUndo: true, canRedo: false,
            undo: () => {
                held.push('undo');
                return new Promise<GridStepOutcome>(resolve => { answers.push(resolve); });
            },
            redo: () => undefined,
        };
        const { root, source, at } = await grid({ history });
        press(root, 130, 2);
        await painted();
        undo();
        undo();
        key('ArrowDown');
        await painted();
        expect(held).toEqual(['undo']);
        expect(at().focus).toEqual([2, 1]);
        // What a server's undo does before it answers: it hands the rows back, and says whose the change is.
        source.apply({ changed: [{ book: 'Book-10', notional: 1 }] }, { by: 'undo' });
        itemAt(answers, 0)({ kind: 'done' });
        await painted();
        await painted();
        expect(held).toEqual(['undo', 'undo']);
        itemAt(answers, 1)({ kind: 'done' });
        for (let i = 0; i < 4; i++) await painted();
        expect(at().focus).toEqual([11, 1]);
        expect(said(root)).toBe('Undone.');
    });
});

describe('What a step put back is shown (ADR-0790 section 3)', () => {
    it('ADR-0790: the cells changed are selected, the first is scrolled to, and the step is said, whoever asked for it', async () => {
        const { root, source, history, at } = await grid({}, 1000);
        write(source, 500, 1);
        press(root, 130, 2);
        await painted();
        const keyboard = document.activeElement;
        // A button of the page, not the key.
        void history.undo();
        await painted();
        expect(at()).toEqual({ ranges: [[500, 1, 1, 1]], focus: [500, 1] });
        expect(q(root, '.ex-scroller').scrollTop).toBeGreaterThan(9000);
        expect(said(root)).toBe('Undone. Cells: 1');
        expect(document.activeElement).toBe(keyboard);
        void history.redo();
        await painted();
        expect(said(root)).toBe('Redone. Cells: 1');
    });

    it('ADR-0790: the cells are said and not the Selection they make, and a second step over the same cells is said again', async () => {
        const { root, source, told, history } = await grid();
        source.replaceRows([3, 4, 5].map(at => {
            const before = itemAt(source.snapshot().window, at);
            return { before, after: { ...before, notional: 1 } };
        }));
        press(root, 130, 2);
        await painted();
        undo();
        await painted();
        told.clock.advance(1000);
        expect(said(root)).toBe('Undone. Cells: 3');
        // Two steps before the grid paints: the last is shown, in the words that stand already.
        void history.redo();
        void history.undo();
        await painted();
        expect(said(root)).toBe('');
        told.frame();
        expect(said(root)).toBe('Undone. Cells: 3');
    });

    it('ADR-0790: it is scrolled back to though the Selection already is those cells', async () => {
        const { root, source, at } = await grid({}, 1000);
        write(source, 2, 1);
        press(root, 130, 2);
        await painted();
        const scroller = q(root, '.ex-scroller');
        scroller.scrollTop = 12_000;
        scroller.dispatchEvent(new Event('scroll'));
        await painted();
        undo();
        await painted();
        expect(at()).toEqual({ ranges: [[2, 1, 1, 1]], focus: [2, 1] });
        expect(scroller.scrollTop).toBeLessThanOrEqual(48);
    });

    it('ADR-0790: an undo that moves its row under the Sort selects it where it went', async () => {
        const { root, source, at } = await grid();
        source.setSorts([{ column: 'Notional', direction: 'ascending' }]);
        write(source, 3, 99_999);
        await painted();
        press(root, 130, 0);
        undo();
        await painted();
        expect(at()).toEqual({ ranges: [[3, 1, 1, 1]], focus: [3, 1] });
    });

    it('ADR-0790: what is not shown is said, and nothing is selected for it', async () => {
        const { root, source, at } = await grid();
        source.replaceRows([3, 4].map(row => {
            const before = itemAt(source.snapshot().window, row);
            return { before, after: { ...before, notional: 1 } };
        }));
        press(root, 130, 0);
        source.setFilter({ columns: { Book: { clauses: [{ operator: 'equals', value: 'Book-3' }] } } });
        await painted();
        undo();
        await painted();
        expect([said(root), at().ranges]).toEqual(['Undone. Cells: 1. Some of what changed is not shown.', [[0, 1, 1, 1]]]);
        source.setFilter({ columns: { Book: { clauses: [{ operator: 'equals', value: 'Book-9' }] } } });
        await painted();
        press(root, 130, 0);
        await painted();
        redo();
        await painted();
        expect([said(root), at().ranges]).toEqual(['Redone. What changed is not shown.', [[0, 1, 1, 1]]]);
    });

    it('ADR-0790, ADR-0710: what stands in a closed group, or in a column that is not shown, is said to be out of sight', async () => {
        const history = new GridUndoStack();
        const half: GridColumn<Trade> = { name: 'Half', type: 'text', value: trade => (trade.notional < 10_000 ? 'Low' : 'High'), width: 80 };
        const grouped = GridSource.from(trades(20), {
            history,
            grouping: { by: [half], groupRow: group => ({ ...itemAt(group.rows, 0), book: `Group ${String(group.path[0])}` }) },
        });
        const { root, view, at } = await grid({ source: grouped, history });
        const [low, first] = [itemAt(grouped.snapshot().window, 11), itemAt(grouped.snapshot().window, 12)];
        expect([low.book, first.book]).toEqual(['Group Low', 'Book-0']);
        grouped.replaceRow(first, { ...first, book: 'Book-0b' });
        defined(grouped.groups, 'the groups').setOpen(low, false);
        press(root, 130, 0);
        await painted();
        undo();
        await painted();
        expect([said(root), at().ranges]).toEqual(['Undone. What changed is not shown.', [[0, 1, 1, 1]]]);
        defined(grouped.groups, 'the groups').setOpen(low, true);
        view.update({ columns: columns.slice(1), source: grouped, history, rowHeight: 24, viewportHeight: 480 });
        await painted();
        redo();
        await painted();
        expect(said(root)).toBe('Redone. What changed is not shown.');
        expect(itemAt(grouped.snapshot().window, 12).book).toBe('Book-0b');
    });

    it('ADR-0790: an edit open keeps the Selection where it is, its editor and its typing, and the step is said over it', async () => {
        const { root, source, history, at } = await grid();
        write(source, 5, 1);
        press(root, 130, 2);
        key('7');
        await painted();
        void history.undo();
        await painted();
        expect(at().focus).toEqual([2, 1]);
        expect((q(root, 'input.ex-editor') as HTMLInputElement).value).toBe('7');
        expect(said(root)).toBe('Undone. Cells: 1');
    });

    it('ADR-0790: what was put back before the source was given to the grid is not shown', async () => {
        const { source, history, root, view } = await grid();
        write(source, 5, 1);
        const later = GridSource.from(trades(20), { rowKey: trade => trade.book, history });
        later.setColumns(columns);
        write(later, 5, 1);
        void history.undo();
        await painted();
        view.update({ columns, source: later, history, rowHeight: 24, viewportHeight: 480 });
        await painted();
        expect(said(root)).toBe('');
        void history.undo();
        await painted();
        expect(said(root)).toBe('');
        expect(notionalAt(source, 5)).toBe(5000);
    });

    it('ADR-0790: a source that says the cells itself has no row read for them', async () => {
        const own = GridSource.from(trades(20));
        const snapshot = own.snapshot.bind(own);
        const says: { restored?: GridRestored<Trade> } = {};
        own.snapshot = () => ({ ...snapshot(), ...says });
        const { root, at } = await grid({ source: own });
        press(root, 10, 0);
        says.restored = { direction: 'undo', rows: [], cells: { ranges: [selectionRange(7, 0, 2, 2)], hidden: true } };
        write(own, 0, 5);
        await painted();
        expect(at()).toEqual({ ranges: [[7, 0, 2, 2]], focus: [7, 0] });
        expect(said(root)).toBe('Undone. Cells: 4. Some of what changed is not shown.');
    });
});

describe('A step refused (ADR-0790 section 6)', () => {
    it('ADR-0790: the cell that stopped it is said and raised by name, and the next undo reaches the step before', async () => {
        const { root, source, refusals } = await grid();
        write(source, 1, 1);
        write(source, 3, 1);
        const live = { book: 'Book-3', notional: 2 };
        source.apply({ changed: [live] });
        press(root, 130, 0);
        undo();
        expect(said(root)).toBe('Nothing was undone: Notional in row 4 has changed since.');
        expect(refusals).toEqual([{ kind: 'history', reason: 'stepRefused', direction: 'undo', row: live, column: 'Notional', message: undefined }]);
        undo();
        expect([notionalAt(source, 1), notionalAt(source, 3)]).toEqual([1000, 2]);
    });

    it('ADR-0790: a row the Filter hides is not numbered, one gone names nothing, and a history\'s own words are said as they are', async () => {
        const { root, source, history, refusals } = await grid();
        write(source, 1, 1);
        write(source, 3, 1);
        source.apply({ changed: [{ book: 'Book-3', notional: 2 }], removedKeys: ['Book-1'] });
        source.setFilter({ columns: { Book: { clauses: [{ operator: 'equals', value: 'Book-5' }] } } });
        press(root, 130, 0);
        undo();
        expect(said(root)).toBe('Nothing was undone: Notional has changed since.');
        undo();
        expect(said(root)).toBe('Nothing was undone: the data has changed since.');
        history.record({ undo: () => ({ kind: 'refused', message: 'Trade 5 is settled.' }), redo: () => undefined });
        undo();
        expect(said(root)).toBe('Trade 5 is settled.');
        expect(refusals.map(refusal => refusal.kind === 'history' && [refusal.row, refusal.column, refusal.message])).toEqual([
            [undefined, 'Notional', undefined], [undefined, undefined, undefined], [undefined, undefined, 'Trade 5 is settled.'],
        ]);
    });

    it('ADR-0790, ADR-0203: the words are the Consumer\'s through commandLabel, and there is Japanese for each', async () => {
        const { root, source } = await grid({ commandLabel: japaneseGridWords });
        write(source, 3, 1);
        press(root, 130, 0);
        undo();
        await painted();
        expect(said(root)).toBe('元に戻しました。セル: 1 個');
        undo();
        expect(said(root)).toBe('元に戻す操作はありません。');
    });
});

describe('A history of the Consumer\'s own (ADR-0790 section 1)', () => {
    it('ADR-0790: one that answers nothing has done the step, and the grid says so where the source said no more', async () => {
        const asked: string[] = [];
        const { root } = await grid({ history: { canUndo: true, canRedo: true, undo: () => { asked.push('undo'); }, redo: () => { asked.push('redo'); } } });
        press(root, 130, 0);
        undo();
        expect(said(root)).toBe('Undone.');
        redo();
        expect(said(root)).toBe('Redone.');
        expect(asked).toEqual(['undo', 'redo']);
    });

    it('ADR-0790: given beside onUndo or onRedo, or as something else, it is refused as the grid is mounted', () => {
        const history = new GridUndoStack();
        const rows = trades(1);
        expect(() => mount({ columns, rows, history, onUndo: () => undefined })).toThrow('one key has one owner');
        expect(() => mount({ columns, rows, history, onRedo: () => undefined })).toThrow('one key has one owner');
        for (const given of [null, true, {}, { undo: () => undefined }]) {
            expect(() => mount({ columns, rows, history: given as unknown as GridHistory })).toThrow('history is an object');
        }
    });

    it('ADR-0790: one that does not run a write it is handed is refused by name, rather than the write being lost', async () => {
        const errors: unknown[] = [];
        const history = { canUndo: false, canRedo: false, undo: () => undefined, redo: () => undefined, asOneStep: () => undefined } as unknown as GridHistory;
        const { root, source } = await grid({ history });
        press(root, 130, 0);
        key('7');
        const heard = (event: ErrorEvent): void => { errors.push(event.error); event.preventDefault(); };
        window.addEventListener('error', heard);
        try {
            key('Enter');
        } catch (error) { // oxlint-disable-line ex-grid/no-catch -- held to what it says below
            errors.push(error);
        } finally {
            window.removeEventListener('error', heard);
        }
        expect(String(errors[0])).toContain('did not run a write');
        expect(notionalAt(source, 0)).toBe(0);
    });
});

const plus = (): KeyboardEvent => key('+', { ctrlKey: true, shiftKey: true });
const minus = (): KeyboardEvent => key('-', { ctrlKey: true });
const added = (book: string): Trade => ({ book, notional: 0 });
const books = (source: InMemoryGridSource<Trade>, count: number): string[] => source.snapshot().window.slice(0, count).map(trade => trade.book);

interface TreeNode { readonly id: string; readonly under: string | null; readonly notional: number; readonly book: string }
const node = (id: string, under: string | null, notional: number): TreeNode => ({ id, under, notional, book: id });

/** A grid whose Consumer adds a row in two writes, and takes rows out, over the source of its options. */
async function rowsGrid(): Promise<Mounted> {
    const history = new GridUndoStack();
    const source = GridSource.from(trades(20), { rowKey: trade => trade.book, history });
    return {
        ...await grid({
            source, history,
            onInsertRows: intent => {
                const row = added('New');
                source.insertRows([row], intent.side === 'above' ? { before: intent.beside } : { after: intent.beside });
                source.replaceRow(row, { ...row, notional: 5 });
                intent.added(source.snapshot().window.filter(trade => trade.book === 'New'));
            },
            onDeleteRows: intent => {
                source.deleteRows(source.ownRowsAt(intent.ranges, intent.rowSequenceVersion));
                intent.deleted();
            },
            onEdit: intent => { source.replaceRow(intent.row, { ...intent.row, notional: Number(intent.value) }); },
        }),
        source, history,
    };
}

describe('Rows added and deleted, undone (ADR-0790, ADR-0858)', () => {
    it('ADR-0790: what the handler of one key wrote is one step, and its undo leaves the Focus on the row in its place', async () => {
        const { root, source, history, at } = await rowsGrid();
        press(root, 130, 3);
        plus();
        await painted();
        expect(books(source, 5)).toEqual(['Book-0', 'Book-1', 'Book-2', 'New', 'Book-3']);
        press(root, 130, 9);
        undo();
        await painted();
        expect(books(source, 5)).toEqual(['Book-0', 'Book-1', 'Book-2', 'Book-3', 'Book-4']);
        expect(history.canUndo).toBe(false);
        expect(at()).toEqual({ ranges: [[3, 1, 1, 1]], focus: [3, 1] });
        expect(said(root)).toBe('Undone.');
        redo();
        await painted();
        expect(at()).toEqual({ ranges: [[3, 0, 1, 3]], focus: [3, 0] });
        expect(notionalAt(source, 3)).toBe(5);
    });

    it('ADR-0790: rows deleted come back selected whole, the Focus in the first, and go again to the row in their place', async () => {
        const { root, source, at } = await rowsGrid();
        press(root, 130, 18);
        key('ArrowDown', { shiftKey: true });
        minus();
        await painted();
        expect(source.snapshot().totalCount).toBe(18);
        expect(at()).toEqual({ ranges: [[17, 1, 1, 1]], focus: [17, 1] });
        undo();
        await painted();
        expect(at()).toEqual({ ranges: [[18, 0, 2, 3]], focus: [18, 0] });
        expect(said(root)).toBe('Undone. Cells: 6');
        redo();
        await painted();
        expect(at()).toEqual({ ranges: [[17, 0, 1, 1]], focus: [17, 0] });
    });

    it('ADR-0790, ADR-0861: an edit of a tree\'s parent, painted with its children\'s figures, is found and selected as it is undone', async () => {
        const history = new GridUndoStack();
        const source = GridSource.from([node('All', null, 0), node('A', 'All', 1), node('B', 'All', 2)], {
            rowKey: row => row.id, history,
            tree: { parentKey: row => row.under, parentRow: of => ({ ...of.row, notional: 3 }) },
        });
        let selection: GridSelection | undefined;
        const { root } = mount<TreeNode>({
            columns: [
                { name: 'Book', type: 'text', value: row => row.book, width: 120, editable: true },
                { name: 'Notional', type: 'number', value: row => row.notional, width: 100 },
            ],
            source, history, rowHeight: 24, viewportHeight: 480, onSelectionChanged: next => { selection = next; },
        });
        await painted();
        const all = defined(source.tree.nodeOf(itemAt(source.snapshot().window, 0)), 'the parent').row;
        source.replaceRow(all, { ...all, book: 'Everything' });
        await painted();
        void history.undo();
        await painted();
        expect(selection?.ranges).toEqual([selectionRange(0, 0, 1, 1)]);
        expect(said(root)).toBe('Undone. Cells: 1');
    });
});
