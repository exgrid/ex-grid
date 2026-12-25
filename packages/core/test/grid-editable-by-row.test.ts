// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a column whose `editable` asks the row (ADR-0520). A cell whose row answers no
// opens no Cell Editor and holds the Keyboard Field read-only; the row is asked again at the commit; a paste, a
// fill, a Delete and a Replace that cover such a cell are refused whole and name it; and a target that reaches
// past the Window waits for its rows, read from the source, with the inputs made meanwhile behind it.
import { afterEach, describe, expect, it } from 'vitest';
import { defined } from '../src/must';
import type { EditDiscardReason, GridEditIntent } from '../src/cells/edit-intent';
import type { GridClearIntent } from '../src/clipboard/clear-intent';
import type { GridPasteIntent } from '../src/clipboard/paste-intent';
import { pasteRefusalLabelIds, columnPlaceholder as refusalColumnPlaceholder, rowPlaceholder as refusalRowPlaceholder } from '../src/chrome/refusal-words';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
import type { GridRefusal } from '../src/dom/grid-refusal';
import type { GridReplaceRequest, GridReplaceWrite } from '../src/finding/replace';
import type { CellPosition } from '../src/selection/cell';
import type { GridFillIntent } from '../src/selection/fill-intent';
import type { GridPage } from '../src/source/fetching-source';
import { GridSource } from '../src/source/grid-source';
import { mount, painted, q, unmountAll } from './grid-harness';

// The grid of issue #573: records, and below them blank lines on which a new record is typed in place. A blank
// line takes typing in Kind only, the column that says what record to make, and Kind takes none on a record;
// Amount is the reverse; Note takes a write on every row, and Id on none.
interface Line {
    readonly id: string;
    readonly kind: string;
    readonly amount: number;
    readonly note: string;
    readonly blank: boolean;
}

const columns: readonly GridColumn<Line>[] = [
    { name: 'Kind', type: 'text', value: line => line.kind, width: 100, editable: line => line.blank },
    { name: 'Amount', type: 'number', value: line => line.amount, width: 100, header: 'Amount ($&)', editable: line => !line.blank },
    { name: 'Note', type: 'text', value: line => line.note, width: 100, editable: true },
    { name: 'Id', type: 'text', value: line => line.id, width: 100 },
];

/** `count` lines, blank from `blankFrom` on. */
function lines(count: number, blankFrom: number): readonly Line[] {
    return Array.from({ length: count }, (_, i) => (i >= blankFrom
        ? { id: `L${i}`, kind: '', amount: 0, note: '', blank: true }
        : { id: `L${i}`, kind: 'Trade', amount: i * 10, note: `n${i}`, blank: false }));
}

// Rows of 24 px under a header of 24; the columns' left edges.
const rowY = (row: number): number => (row * 24) + 5;
const kind = 10;
const amount = 110;
const note = 210;

function mouse(root: HTMLElement, name: string, x: number, y: number, init: MouseEventInit = {}): MouseEvent {
    const event = new MouseEvent(name, { bubbles: true, cancelable: true, button: 0, buttons: name === 'mouseup' ? 0 : 1, ...init });
    Object.defineProperty(event, 'offsetX', { value: x });
    Object.defineProperty(event, 'offsetY', { value: y });
    q(root, '.ex-viewport').dispatchEvent(event);
    return event;
}

/** A press on the rows, as the browser lands it: the scroller takes DOM focus by default, unless prevented. */
function press(root: HTMLElement, x: number, y: number, init: MouseEventInit = {}): void {
    const down = mouse(root, 'mousedown', x, y, init);
    if (!down.defaultPrevented) q(root, '.ex-scroller').focus();
    mouse(root, 'mouseup', x, y, init);
}

/** A key typed where the keyboard is. */
function key(name: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init });
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    target.dispatchEvent(event);
    return event;
}

/** The paste event the browser's paste command fires on the root, carrying one value from a table. */
function paste(root: HTMLElement, rows: readonly (readonly string[])[]): void {
    const html = `<table data-ex-grid="invariant">${rows.map(row => `<tr>${row.map(value => `<td>${value}</td>`).join('')}</tr>`).join('')}</table>`;
    const flavours = new Map([['text/plain', rows.map(row => `${row.join('\t')}\r\n`).join('')], ['text/html', html]]);
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: (type: string) => defined(flavours.get(type), `the ${type} flavour`) } });
    root.dispatchEvent(event);
}

const editor = (root: HTMLElement): HTMLInputElement => q(root, 'input.ex-editor') as HTMLInputElement;
const keyField = (root: HTMLElement): HTMLInputElement => q(root, '.ex-viewport > .ex-key-field-layer > input.ex-key-field') as HTMLInputElement;
const hasEditor = (root: HTMLElement): boolean => root.querySelector('.ex-editor') !== null;
const announced = (root: HTMLElement): string | null => q(root, '.ex-announce').textContent;
const settle = async (): Promise<void> => {
    for (let i = 0; i < 4; i++) await new Promise(resolve => { setTimeout(resolve, 0); });
};

/** What the Consumer hears. */
function heard(): {
    readonly edits: GridEditIntent<Line>[]; readonly pastes: GridPasteIntent[]; readonly clears: GridClearIntent[]; readonly fills: GridFillIntent[];
    readonly refusals: GridRefusal[]; readonly discards: EditDiscardReason[]; readonly doubleClicks: CellPosition[];
    readonly options: Pick<GridOptions<Line>, 'onEdit' | 'onPaste' | 'onClear' | 'onFill' | 'onRefused' | 'onEditDiscarded' | 'onCellDoubleClick'>;
} {
    const edits: GridEditIntent<Line>[] = [];
    const pastes: GridPasteIntent[] = [];
    const clears: GridClearIntent[] = [];
    const fills: GridFillIntent[] = [];
    const refusals: GridRefusal[] = [];
    const discards: EditDiscardReason[] = [];
    const doubleClicks: CellPosition[] = [];
    return {
        edits, pastes, clears, fills, refusals, discards, doubleClicks,
        options: {
            onEdit: intent => { edits.push(intent); },
            onPaste: intent => { pastes.push(intent); },
            onClear: intent => { clears.push(intent); },
            onFill: intent => { fills.push(intent); },
            onRefused: refusal => { refusals.push(refusal); },
            onEditDiscarded: reason => { discards.push(reason); },
            onCellDoubleClick: cell => { doubleClicks.push(cell); },
        },
    };
}

/** Twenty lines, the last ten blank, all in the Window. */
async function grid(listener: ReturnType<typeof heard>, options: Partial<GridOptions<Line>> = {}): Promise<HTMLElement> {
    const { root } = mount<Line>({ columns, rows: lines(20, 10), rowHeight: 24, viewportHeight: 480, ...listener.options, ...options });
    await painted();
    return root;
}

/** Selects rows `from` to `to` of the column at `x`, the Focus on `from`. */
async function select(root: HTMLElement, x: number, from: number, to: number): Promise<void> {
    press(root, x, rowY(from));
    press(root, x, rowY(to), { shiftKey: true });
    await painted();
}

const cellRefused = { kind: 'paste', reason: 'targetCellNotEditable' } as const;

afterEach(unmountAll);

describe('the Cell Editor on a column that asks the row (ADR-0520 section 2)', () => {
    it('ED-40: a cell whose row answers no opens nothing on a key, F2, Backspace or a double click, and holds the Keyboard Field read-only', async () => {
        const listener = heard();
        const root = await grid(listener);
        // Kind on a record: the column edits, and this row answers no.
        press(root, kind, rowY(2));
        await painted();
        expect(keyField(root).hasAttribute('readonly')).toBe(true);
        for (const name of ['W', 'F2', 'Backspace']) key(name);
        await painted();
        expect(hasEditor(root)).toBe(false);
        mouse(root, 'dblclick', kind, rowY(2));
        await painted();
        // The double click is the Consumer's to hear, as on any cell that does not edit (ADR-0063).
        expect([hasEditor(root), listener.doubleClicks]).toEqual([false, [{ row: 2, column: 0 }]]);

        // Amount on a blank line: the same, the other way round.
        press(root, amount, rowY(12));
        await painted();
        expect(keyField(root).hasAttribute('readonly')).toBe(true);
        key('7');
        await painted();
        expect(hasEditor(root)).toBe(false);
    });

    it('ED-40: a cell of the same column whose row answers yes edits as any Editable cell does', async () => {
        const listener = heard();
        const root = await grid(listener);
        press(root, kind, rowY(12));
        await painted();
        expect(keyField(root).hasAttribute('readonly')).toBe(false);
        key('S');
        await painted();
        expect(editor(root).value).toBe('S');
        key('Enter');
        await painted();
        expect(listener.edits.map(({ row, column, value }) => [row.id, column, value])).toEqual([['L12', 'Kind', 'S']]);

        mouse(root, 'dblclick', amount, rowY(3));
        await painted();
        expect([editor(root).value, listener.doubleClicks]).toEqual(['30', []]);
    });

    it('ED-43 (ADR-0650 section 7): an edit asked for where the row answers no is told to the Consumer, once per gesture, and nothing else is', async () => {
        const told: CellPosition[] = [];
        const listener = heard();
        const root = await grid(listener, { onEditNotOpened: cell => { told.push(cell); } });
        press(root, kind, rowY(2));
        await painted();
        // Selecting the cell asks for no edit.
        expect(told).toEqual([]);
        for (const name of ['W', 'F2', 'Backspace']) key(name);
        mouse(root, 'dblclick', kind, rowY(2));
        await painted();
        expect([hasEditor(root), told, announced(root)]).toEqual([false, [{ row: 2, column: 0 }, { row: 2, column: 0 }, { row: 2, column: 0 }, { row: 2, column: 0 }], '']);

        // A cell that edits tells nothing, and neither does a column that is not Editable at all.
        told.length = 0;
        press(root, kind, rowY(12));
        await painted();
        key('S');
        await painted();
        key('Escape');
        await painted();
        expect(told).toEqual([]);
    });

    it('ED-41: the row is asked again at the commit, and one that answers no by then discards the edit by its own reason', async () => {
        const listener = heard();
        const all = lines(20, 10);
        const source = GridSource.from(all, { rowKey: line => line.id });
        const { root } = mount<Line>({ columns, source, rowHeight: 24, viewportHeight: 480, ...listener.options });
        await painted();
        press(root, kind, rowY(12));
        await painted();
        key('S');
        await painted();
        expect(hasEditor(root)).toBe(true);
        // The blank line becomes a record under the editor, as live data would make it.
        const line = defined(all[12], 'the line');
        source.replaceRow(line, { ...line, kind: 'Trade', blank: false });
        await painted();
        key('Enter');
        await painted();
        expect([hasEditor(root), listener.edits, listener.discards]).toEqual([false, [], ['cellNoLongerEditable']]);
    });
});

describe('a write over a cell whose row answers no (ADR-0520 section 3)', () => {
    it('CP-34: a paste is refused whole, and the words name the cell by its column\'s header and its row\'s number', async () => {
        const listener = heard();
        const root = await grid(listener);
        // Amount takes a write on records, rows 0 to 9: row 10 is the first blank line.
        await select(root, amount, 8, 10);
        paste(root, [['5']]);
        expect([listener.pastes, listener.refusals]).toEqual([[], [cellRefused]]);
        expect(announced(root)).toBe('Nothing was changed: Amount ($&) cannot be edited in row 11. Select only cells that can be edited.');

        // The same block one row up lands, as one intent over every cell.
        await select(root, amount, 7, 9);
        paste(root, [['5']]);
        expect(listener.pastes.map(intent => intent.plan.targets)).toEqual([[{ topRow: 7, leftColumn: 1, rowCount: 3, columnCount: 1 }]]);
        expect(listener.refusals).toEqual([cellRefused]);
    });

    it('CP-34 / ADR-0203: a Consumer\'s words for it take the column and the row where they ask for them', async () => {
        const listener = heard();
        const root = await grid(listener, {
            commandLabel: id => (id === pasteRefusalLabelIds.targetCellNotEditable
                ? `${refusalColumnPlaceholder}, line ${refusalRowPlaceholder}: ${refusalColumnPlaceholder} is fixed.` : undefined),
        });
        await select(root, kind, 9, 10);
        paste(root, [['x']]);
        expect(announced(root)).toBe('Kind, line 10: Kind is fixed.');
    });

    it('CP-34 / ADR-0054: Delete goes through the same gate, and a Selection of cells that take a write is cleared', async () => {
        const listener = heard();
        const root = await grid(listener);
        await select(root, kind, 9, 12);
        key('Delete');
        await painted();
        expect([listener.clears, listener.refusals]).toEqual([[], [cellRefused]]);
        expect(announced(root)).toBe('Nothing was changed: Kind cannot be edited in row 10. Select only cells that can be edited.');

        await select(root, kind, 10, 12);
        key('Delete');
        expect(listener.clears.map(clear => clear.targets)).toEqual([[{ topRow: 10, leftColumn: 0, rowCount: 3, columnCount: 1 }]]);
    });

    it('CP-34 / ADR-0035: Ctrl+D judges the cells it writes, never the row it fills from', async () => {
        const listener = heard();
        const root = await grid(listener);
        // Filled from row 9, a record Kind takes no write on, into the blank lines 10 and 11.
        await select(root, kind, 9, 11);
        key('d', { ctrlKey: true });
        await painted();
        expect(listener.pastes.map(fill => [fill.plan.targets, fill.fillSource])).toEqual([
            [[{ topRow: 10, leftColumn: 0, rowCount: 2, columnCount: 1 }], { topRow: 9, leftColumn: 0, rowCount: 1, columnCount: 1 }],
        ]);

        // Amount filled from row 8 into rows 9 and 10: row 10 is a blank line.
        await select(root, amount, 8, 10);
        key('d', { ctrlKey: true });
        await painted();
        expect([listener.pastes.length, listener.refusals]).toEqual([1, [cellRefused]]);
        expect(announced(root)).toBe('Nothing was changed: Amount ($&) cannot be edited in row 11. Select only cells that can be edited.');
    });

    it('CP-34 / ED-19: a Ctrl+Enter fill refused for a cell holds the editor with its text, and Enter still commits the one cell', async () => {
        const listener = heard();
        const root = await grid(listener);
        // The Focus on the blank line 11, the Selection reaching up over the record at row 9.
        await select(root, kind, 11, 9);
        key('S');
        key('Enter', { ctrlKey: true });
        await painted();
        expect([listener.pastes, listener.refusals, editor(root).value]).toEqual([[], [cellRefused], 'S']);
        expect(announced(root)).toBe('Nothing was changed: Kind cannot be edited in row 10. Select only cells that can be edited.');
        key('Enter');
        await painted();
        expect([hasEditor(root), listener.edits.map(({ row, value }) => [row.id, value])]).toEqual([false, [['L11', 'S']]]);
    });

    it('CP-34 / ADR-0050 item 5: a Fill Handle drag over such a cell raises no Fill Intent, and one over cells that take a write raises one', async () => {
        const listener = heard();
        const root = await grid(listener, { showFillHandle: true });
        // Amount, rows 7 and 8: the handle stands at their bottom-right, at x 200 and y 216.
        await select(root, amount, 7, 8);
        mouse(root, 'mousedown', 200, 216);
        mouse(root, 'mousemove', amount, rowY(10));
        await painted();
        mouse(root, 'mouseup', amount, rowY(10));
        await painted();
        expect([listener.fills, listener.refusals]).toEqual([[], [cellRefused]]);
        expect(announced(root)).toBe('Nothing was changed: Amount ($&) cannot be edited in row 11. Select only cells that can be edited.');

        await select(root, amount, 6, 7);
        mouse(root, 'mousedown', 200, 192);
        mouse(root, 'mousemove', amount, rowY(9));
        await painted();
        mouse(root, 'mouseup', amount, rowY(9));
        await painted();
        expect(listener.fills.map(fill => fill.target)).toEqual([{ topRow: 8, leftColumn: 1, rowCount: 2, columnCount: 1 }]);
    });

    it('CP-36: the column\'s declaration is judged first, the shape rules next, and the row last, on the cells a plan would write', async () => {
        const listener = heard();
        const root = await grid(listener);
        // Kind and Id together: the column that takes no write is what is said, though row 9 of Kind takes none either.
        press(root, kind, rowY(9));
        press(root, 310, rowY(10), { shiftKey: true });
        await painted();
        paste(root, [['x']]);
        expect(listener.refusals).toEqual([{ kind: 'paste', reason: 'targetNotEditable' }]);

        // Three rows of Kind, one of them a record's, and a block of two: the shape is refused, and no row is asked.
        await select(root, kind, 9, 11);
        paste(root, [['x'], ['y']]);
        expect(listener.refusals.at(-1)).toEqual({ kind: 'paste', reason: 'shapeMismatch' });
        // A block of the Selection's shape is then refused for the cell.
        paste(root, [['x'], ['y'], ['z']]);
        expect([listener.refusals.at(-1), listener.pastes]).toEqual([cellRefused, []]);
    });
});

/** Five hundred lines behind a source that answers when the test says, the first forty in the Window. */
async function remote(listener: ReturnType<typeof heard>, all: readonly Line[], options: Partial<GridOptions<Line>> = {}): Promise<{
    readonly root: HTMLElement; readonly answers: ((page: GridPage<Line>) => void)[]; readonly view: ReturnType<typeof mount<Line>>['view'];
    readonly failures: ((error: Error) => void)[]; readonly source: ReturnType<typeof GridSource.fetch<Line>>;
}> {
    const answers: ((page: GridPage<Line>) => void)[] = [];
    const failures: ((error: Error) => void)[] = [];
    const source = GridSource.fetch<Line>(() => new Promise((resolve, reject) => {
        answers.push(resolve);
        failures.push(reject);
    }), { readAheadRows: 0 });
    const { root, view } = mount<Line>({ columns, source, rowHeight: 24, viewportHeight: 480, ...listener.options, ...options });
    await painted();
    defined(answers.shift(), 'the first question')({ rows: all.slice(0, 40), start: 0, totalCount: all.length });
    await settle();
    answers.length = 0;
    failures.length = 0;
    return { root, answers, view, failures, source };
}

/** Selects the whole of the column at `x`, from its first row down. */
async function selectColumn(root: HTMLElement, x: number): Promise<void> {
    press(root, x, rowY(0));
    key('ArrowDown', { ctrlKey: true, shiftKey: true });
    await painted();
}

describe('a write that reaches rows the Window does not hold (ADR-0520 section 4)', () => {
    it('CP-35: a target in a column that asks no row is judged without one, and nothing is read', async () => {
        const listener = heard();
        const { root, answers } = await remote(listener, lines(500, 400));
        await selectColumn(root, note);
        paste(root, [['x']]);
        expect([listener.pastes.map(intent => intent.cellCount), answers.length, root.hasAttribute('data-ex-pending-commit')]).toEqual([[500], 0, false]);
    });

    it('CP-35: the rows are read from the source, the write is pending meanwhile, and a row that answers no refuses it by its number', async () => {
        const listener = heard();
        const all = lines(500, 400);
        const { root, answers } = await remote(listener, all);
        await selectColumn(root, amount);
        paste(root, [['5']]);
        // Nothing is raised or refused on the rows in hand alone.
        expect([listener.pastes, listener.refusals, answers.length, root.hasAttribute('data-ex-pending-commit')]).toEqual([[], [], 1, true]);
        defined(answers.shift(), 'the gate\'s question')({ rows: all, start: 0, totalCount: 500 });
        await settle();
        expect([listener.pastes, listener.refusals, root.hasAttribute('data-ex-pending-commit')]).toEqual([[], [cellRefused], false]);
        expect(announced(root)).toBe('Nothing was changed: Amount ($&) cannot be edited in row 401. Select only cells that can be edited.');
    });

    it('CP-35: every row answering yes, the one intent is raised once they are in, over the whole target', async () => {
        const listener = heard();
        const all = lines(500, 500);
        const { root, answers } = await remote(listener, all);
        await selectColumn(root, amount);
        paste(root, [['5']]);
        expect(listener.pastes).toEqual([]);
        defined(answers.shift(), 'the gate\'s question')({ rows: all, start: 0, totalCount: 500 });
        await settle();
        expect([listener.pastes.map(intent => [intent.cellCount, intent.plan.targets]), listener.refusals]).toEqual([
            [[500, [{ topRow: 0, leftColumn: 1, rowCount: 500, columnCount: 1 }]]], [],
        ]);
    });

    it('CP-35 / spine 6: an input made while the rows are out waits, and is taken after the answer in its turn', async () => {
        const listener = heard();
        const all = lines(500, 400);
        const { root, answers } = await remote(listener, all);
        await selectColumn(root, amount);
        paste(root, [['5']]);
        // A Delete typed at once is held behind the paste: it clears nothing, asks nothing and refuses nothing yet.
        key('Delete');
        await settle();
        expect([listener.clears, listener.refusals, answers.length]).toEqual([[], [], 1]);
        defined(answers.shift(), 'the paste\'s question')({ rows: all, start: 0, totalCount: 500 });
        await settle();
        // The paste is refused first; the Delete is then taken, and asks for its own target's rows.
        expect([listener.refusals, answers.length, root.hasAttribute('data-ex-pending-commit')]).toEqual([[cellRefused], 1, true]);
        defined(answers.shift(), 'the Delete\'s question')({ rows: all, start: 0, totalCount: 500 });
        await settle();
        expect([listener.clears, listener.refusals]).toEqual([[], [cellRefused, cellRefused]]);
    });

    it('CP-35 / ADR-0380 section 3: Escape cancels the write while its rows are out, aloud, and a late answer raises nothing', async () => {
        const listener = heard();
        const all = lines(500, 500);
        const { root, answers } = await remote(listener, all);
        await selectColumn(root, amount);
        paste(root, [['5']]);
        key('Escape');
        await settle();
        expect([listener.refusals, root.hasAttribute('data-ex-pending-commit')]).toEqual([[{ kind: 'paste', reason: 'cancelled' }], false]);
        defined(answers.shift(), 'the gate\'s question')({ rows: all, start: 0, totalCount: 500 });
        await settle();
        expect([listener.pastes, listener.refusals]).toEqual([[], [{ kind: 'paste', reason: 'cancelled' }]]);
    });

    it('CP-35: rows that come back short refuse the write, and no row left unasked is read as a yes', async () => {
        const listener = heard();
        const all = lines(500, 500);
        const { root, answers } = await remote(listener, all);
        await selectColumn(root, amount);
        paste(root, [['5']]);
        defined(answers.shift(), 'the gate\'s question')({ rows: all.slice(0, 300), start: 0, totalCount: 500 });
        await settle();
        expect([listener.pastes, listener.refusals]).toEqual([[], [{ kind: 'paste', reason: 'targetRowsUnavailable' }]]);
        expect(announced(root)).toBe('Nothing was changed: the rows of the selection could not all be read, to see whether their cells can be edited.');
    });

    it('CP-35: a read that fails refuses the write as rows that could not be had, and the failure itself still surfaces', async () => {
        const listener = heard();
        const { root, failures } = await remote(listener, lines(500, 500));
        await selectColumn(root, amount);
        paste(root, [['5']]);
        const surfaced: unknown[] = [];
        const hear = (reason: unknown): void => { surfaced.push(reason); };
        process.on('unhandledRejection', hear);
        try {
            defined(failures.shift(), 'the gate\'s question')(new Error('the server is away'));
            await settle();
        } finally {
            process.off('unhandledRejection', hear);
        }
        expect([listener.pastes, listener.refusals, root.hasAttribute('data-ex-pending-commit')])
            .toEqual([[], [{ kind: 'paste', reason: 'targetRowsUnavailable' }], false]);
        expect(announced(root)).toBe('Nothing was changed: the rows of the selection could not all be read, to see whether their cells can be edited.');
        // The refusal is the user's; the error is the Consumer's, and is not swallowed for having been said.
        expect(surfaced.map(reason => (reason instanceof Error ? reason.message : reason))).toEqual(['the server is away']);
    });

    it('CP-35 / ADR-0011: an order that moved while the rows were out refuses the write as aimed under another order', async () => {
        const listener = heard();
        const all = lines(500, 500);
        const { root, answers, source } = await remote(listener, all);
        await selectColumn(root, amount);
        paste(root, [['5']]);
        // A Sort lands while the gate's question is out: the positions it asked at now name other rows.
        source.setSorts([{ column: 'Amount', direction: 'descending' }]);
        await settle();
        defined(answers.shift(), 'the gate\'s question')({ rows: all, start: 0, totalCount: 500 });
        await settle();
        expect([listener.pastes, listener.refusals, root.hasAttribute('data-ex-pending-commit')])
            .toEqual([[], [{ kind: 'paste', reason: 'orderMoved' }], false]);
    });

    it('CP-35: columns that moved while the rows were out refuse the write, for the cells it was planned over are no longer those', async () => {
        const listener = heard();
        const all = lines(500, 500);
        const { root, answers, view, source } = await remote(listener, all);
        await selectColumn(root, amount);
        paste(root, [['5']]);
        view.update({ columns: columns.toReversed(), source, rowHeight: 24, viewportHeight: 480, ...listener.options });
        await painted();
        defined(answers.shift(), 'the gate\'s question')({ rows: all, start: 0, totalCount: 500 });
        await settle();
        expect([listener.pastes, listener.refusals, root.hasAttribute('data-ex-pending-commit')])
            .toEqual([[], [{ kind: 'paste', reason: 'targetRowsUnavailable' }], false]);
    });

    it('CP-35 / spine 5: more cells to ask than one copy carries refuse the write as too large, and nothing is read', async () => {
        const listener = heard();
        const { root, answers } = await remote(listener, lines(500, 500), { copyCellCap: 499 });
        await selectColumn(root, amount);
        paste(root, [['5']]);
        expect([listener.pastes, listener.refusals, answers.length]).toEqual([[], [{ kind: 'paste', reason: 'tooLarge' }], 0]);
        // The cap is on the cells to ask: the same rows of a column that asks none are one rectangle, as ever.
        await selectColumn(root, note);
        paste(root, [['x']]);
        expect(listener.pastes.map(intent => intent.cellCount)).toEqual([500]);
    });

    it('CP-35 / ADR-0142: a source replaced while the rows were out refuses the write as the data replaced', async () => {
        const listener = heard();
        const all = lines(500, 500);
        const { root, answers, view } = await remote(listener, all);
        await selectColumn(root, amount);
        paste(root, [['5']]);
        view.update({ columns, source: GridSource.from(lines(20, 10)), rowHeight: 24, viewportHeight: 480, ...listener.options });
        await painted();
        defined(answers.shift(), 'the gate\'s question')({ rows: all, start: 0, totalCount: 500 });
        await settle();
        expect([listener.pastes, listener.refusals]).toEqual([[], [{ kind: 'paste', reason: 'sourceChanged' }]]);
    });

    it('CP-35 / ED-19: a Ctrl+Enter fill waits for its rows with its editor standing, and a refusal for a cell leaves the typing in it', async () => {
        const listener = heard();
        const all = lines(500, 400);
        const { root, answers } = await remote(listener, all);
        await selectColumn(root, amount);
        key('7');
        key('Enter', { ctrlKey: true });
        await painted();
        expect([listener.pastes, listener.refusals, answers.length, editor(root).getAttribute('aria-busy')]).toEqual([[], [], 1, 'true']);
        defined(answers.shift(), 'the gate\'s question')({ rows: all, start: 0, totalCount: 500 });
        await settle();
        expect([listener.pastes, listener.refusals, editor(root).value, editor(root).hasAttribute('aria-busy')]).toEqual([[], [cellRefused], '7', false]);
    });
});

const typeInto = (input: HTMLInputElement, text: string): void => {
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
};
const findField = (root: HTMLElement): HTMLInputElement => q(root, '.ex-popover-find input.ex-find-field') as HTMLInputElement;
const replaceField = (root: HTMLElement): HTMLInputElement => q(root, '.ex-popover-find input.ex-find-replace-field') as HTMLInputElement;
const outcome = (root: HTMLElement): string | null => q(root, '.ex-popover-find .ex-find-outcome').textContent;
const write = (line: Line, column: string, text: string): GridReplaceWrite<Line> => (column === 'Kind' ? { row: { ...line, kind: text } } : { refusal: 'only Kind is replaced here' });

const noted = (line: Line, column: string, text: string): GridReplaceWrite<Line> => (column === 'Note' ? { row: { ...line, note: text } } : { refusal: 'no' });

describe('a Replace over a column that asks the row (ADR-0520 section 5)', () => {
    it('FD-18: Replace names a match in a cell whose row answers no as the cell, writes nothing, and writes the next one that takes it', async () => {
        const listener = heard();
        // Row 0 is a record, whose Kind takes no write; row 1 is a blank line someone has typed "Trade" into.
        const rows = [...lines(1, 1), { id: 'L1', kind: 'Trade', amount: 0, note: '', blank: true }];
        const source = GridSource.from(rows);
        const { root } = mount<Line>({
            columns, source, rowHeight: 24, viewportHeight: 480, findsHeaders: false, ...listener.options,
            // Replace is offered only where the Consumer performs Replace All (ADR-0332 section 3).
            onReplace: request => source.replace(request, write, undefined, columns).result,
        });
        await painted();
        root.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', ctrlKey: true, bubbles: true, cancelable: true }));
        typeInto(findField(root), 'Trade');
        typeInto(replaceField(root), 'Swap');
        q(root, '.ex-popover-find button.ex-find-replace').click();
        await settle();
        q(root, '.ex-popover-find button.ex-find-replace').click();
        await settle();
        expect([listener.edits, outcome(root)]).toEqual([[], 'Nothing was replaced. Row 1, Kind: this cell cannot be edited.']);

        q(root, '.ex-popover-find button.ex-find-next').click();
        await settle();
        q(root, '.ex-popover-find button.ex-find-replace').click();
        await settle();
        expect(listener.edits.map(({ row, column, value }) => [row.id, column, value])).toEqual([['L1', 'Kind', 'Swap']]);
    });

    it('FD-19: a Replace All names the columns that ask the row, and GridSource.from\'s replace, handed the columns, refuses the whole of it for such a cell', async () => {
        const listener = heard();
        const rows = [...lines(2, 2), { id: 'L2', kind: 'Trade', amount: 0, note: '', blank: true }];
        const source = GridSource.from(rows);
        const requests: GridReplaceRequest[] = [];
        const { root } = mount<Line>({
            columns, source, rowHeight: 24, viewportHeight: 480, findsHeaders: false, ...listener.options,
            onReplace: request => {
                requests.push(request);
                return source.replace(request, write, undefined, columns).result;
            },
        });
        await painted();
        root.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', ctrlKey: true, bubbles: true, cancelable: true }));
        typeInto(findField(root), 'Trade');
        typeInto(replaceField(root), 'Swap');
        q(root, '.ex-popover-find button.ex-find-replace-all').click();
        await settle();
        expect(requests.map(request => [request.editableColumns, request.rowEditableColumns])).toEqual([[['Kind', 'Amount', 'Note'], ['Kind', 'Amount']]]);
        expect(outcome(root)).toBe('Nothing was replaced. Row 1, Kind: this cell cannot be edited. Row 2, Kind: this cell cannot be edited.');
        expect(source.snapshot().window.map(line => line.kind)).toEqual(['Trade', 'Trade', 'Trade']);
    });

    it('FD-19: handed no columns, a match in a column that asks the row throws, and one in a column that asks none is written', () => {
        const source = GridSource.from([...lines(1, 1), { id: 'L1', kind: 'Trade', amount: 0, note: 'Trade', blank: true }]);
        source.setColumns(columns);
        const request = (text: string): GridReplaceRequest => ({
            text, matchCase: false, wholeCell: false, replacement: 'x', columns: ['Kind', 'Amount', 'Note', 'Id'],
            editableColumns: ['Kind', 'Amount', 'Note'], rowEditableColumns: ['Kind', 'Amount'], rowSequenceVersion: source.snapshot().rowSequenceVersion,
        });
        expect(() => source.replace(request('Trade'), write)).toThrow(/Column 'Kind' asks the row .* \(ADR-0520\)/u);
        expect(source.replace(request('n0'), noted).result).toEqual({ kind: 'replaced', count: 1, rowSequenceVersion: 0 });
    });
});
