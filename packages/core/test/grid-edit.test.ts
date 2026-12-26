// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): the Cell Editor (ADR-0010) and the Keyboard Field (ADR-0080). Typing onto a
// cell that edits opens the editor holding what was typed; a commit raises one Edit Intent and the grid writes
// nothing (ADR-0007); a verdict or the Consumer may hold it (ADR-0034, ADR-0142); and the rows or columns
// moving under it are answered by the row the commit goes to (ADR-0011, ADR-0142).
import { describe, expect, it } from 'vitest';
import { defined } from '../src/must';
import type { EditDiscardReason, GridEditIntent, GridOverwriteNotice } from '../src/cells/edit-intent';
import type { GridClearIntent } from '../src/clipboard/clear-intent';
import type { GridPasteIntent } from '../src/clipboard/paste-intent';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridView } from '../src/dom/grid-view';
import type { GridOptions } from '../src/dom/grid-options';
import type { GridRefusal } from '../src/dom/grid-refusal';
import type { CellPosition } from '../src/selection/cell';
import type { GridSelection } from '../src/selection/selection';
import type { GridPage } from '../src/source/fetching-source';
import { GridSource } from '../src/source/grid-source';
import type { RowKey } from '../src/source/row-key';
import { mount, painted, q, scrollTo, trades, type Trade } from './grid-harness';

// Book and Notional edit; the Desk does not. Notional's verdict rejects what is not a number and flags a
// negative one, as the Features page's does.
const columns: readonly GridColumn<Trade>[] = [
    { name: 'Book', type: 'text', value: trade => trade.book, width: 120, editable: true },
    {
        name: 'Notional', type: 'number', value: trade => trade.notional, width: 100, editable: true,
        validate: (_row, text) => (Number.isNaN(Number(text)) ? { kind: 'reject', message: `'${text}' is not a number` }
            : Number(text) < 0 ? { kind: 'flag', message: 'a negative notional needs approval' } : { kind: 'accept' }),
    },
    { name: 'Desk', type: 'text', value: trade => trade.book, width: 100 },
];

// Rows of 24 px under a header of 24; the columns' left edges.
const rowY = (row: number): number => (row * 24) + 5;
const book = 10;
const notional = 130;
const desk = 230;

function mouse(root: HTMLElement, name: string, x: number, y: number): MouseEvent {
    const event = new MouseEvent(name, { bubbles: true, cancelable: true, button: 0, buttons: name === 'mouseup' ? 0 : 1 });
    Object.defineProperty(event, 'offsetX', { value: x });
    Object.defineProperty(event, 'offsetY', { value: y });
    q(root, '.ex-viewport').dispatchEvent(event);
    return event;
}

/** A press on the rows, as the browser lands it: the scroller takes DOM focus by default, unless prevented. */
function press(root: HTMLElement, x: number, y: number): MouseEvent {
    const down = mouse(root, 'mousedown', x, y);
    if (!down.defaultPrevented) q(root, '.ex-scroller').focus();
    mouse(root, 'mouseup', x, y);
    return down;
}

/** A key typed where the keyboard is. */
function key(name: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init });
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    target.dispatchEvent(event);
    return event;
}

/** Text typed into the editor: what the field does with a key the grid leaves to it. */
function type(root: HTMLElement, text: string): void {
    const field = editor(root);
    field.value += text;
    field.dispatchEvent(new Event('input', { bubbles: true }));
}

const editor = (root: HTMLElement): HTMLInputElement => q(root, 'input.ex-editor') as HTMLInputElement;
const keyField = (root: HTMLElement): HTMLInputElement => q(root, '.ex-viewport > .ex-key-field-layer > input.ex-key-field') as HTMLInputElement;
const hasEditor = (root: HTMLElement): boolean => root.querySelector('.ex-editor') !== null;

/** What the Consumer hears. `refuse` refuses every edit with its sentence. */
function heard(refuse?: string): {
    readonly edits: GridEditIntent<Trade>[]; readonly refusals: GridRefusal[]; readonly discards: EditDiscardReason[];
    readonly editing: boolean[]; readonly selections: GridSelection[]; readonly doubleClicks: CellPosition[];
    readonly options: Pick<GridOptions<Trade>, 'onEdit' | 'onRefused' | 'onEditDiscarded' | 'onEditingChanged' | 'onSelectionChanged' | 'onCellDoubleClick'>;
} {
    const edits: GridEditIntent<Trade>[] = [];
    const refusals: GridRefusal[] = [];
    const discards: EditDiscardReason[] = [];
    const editing: boolean[] = [];
    const selections: GridSelection[] = [];
    const doubleClicks: CellPosition[] = [];
    return {
        edits, refusals, discards, editing, selections, doubleClicks,
        options: {
            onEdit: intent => {
                edits.push(intent);
                if (refuse !== undefined) intent.refuse(refuse);
            },
            onRefused: refusal => { refusals.push(refusal); },
            onEditDiscarded: reason => { discards.push(reason); },
            onEditingChanged: open => { editing.push(open); },
            onSelectionChanged: selection => { selections.push(selection); },
            onCellDoubleClick: cell => { doubleClicks.push(cell); },
        },
    };
}

const settle = (): Promise<void> => new Promise(resolve => { setTimeout(resolve, 0); });

const focusOf = (selections: readonly GridSelection[]): CellPosition | undefined => defined(selections.at(-1), 'a Selection heard').focus;

async function grid(listener: ReturnType<typeof heard>, options: Partial<GridOptions<Trade>> = {}): Promise<HTMLElement> {
    const { root } = mount({ columns, rows: trades(20), rowHeight: 24, viewportHeight: 480, ...listener.options, ...options });
    await painted();
    return root;
}

describe('the Keyboard Field', () => {
    it('ADR-0080 / A11Y-4: on a grid that edits it is the one tab stop, carries aria-activedescendant and is read-only over a cell that does not edit', async () => {
        const root = await grid(heard());
        const field = keyField(root);
        expect([field.getAttribute('tabindex'), root.querySelector('.ex-table')?.getAttribute('tabindex')]).toEqual(['0', '-1']);
        // It stands first among the Viewport's children, ahead of the selection layers.
        expect(q(root, '.ex-viewport').firstElementChild).toBe(field.parentElement);

        press(root, desk, rowY(2));
        await painted();
        expect(document.activeElement).toBe(field);
        expect(field.getAttribute('aria-activedescendant')).toMatch(/r2c2$/);
        expect(root.querySelector('.ex-table')?.hasAttribute('aria-activedescendant')).toBe(false);
        expect(field.hasAttribute('readonly')).toBe(true);
        // A press is no keyboard's arrival: the root's ring is not drawn (KB-12).
        expect(root.hasAttribute('data-ex-focus-visible')).toBe(false);

        press(root, book, rowY(2));
        await painted();
        expect(field.hasAttribute('readonly')).toBe(false);
    });

    it('ADR-0080 / A11Y-5: a grid nobody hears an edit from has none, and keeps the keyboard on its root', async () => {
        const listener = heard();
        const { onEdit: _unheard, ...rest } = listener.options;
        const root = await grid({ ...listener, options: rest });
        expect(root.querySelector('.ex-key-field')).toBe(null);
        expect(root.querySelector('.ex-table')?.getAttribute('tabindex')).toBe('0');
        press(root, book, rowY(1));
        await painted();
        expect(document.activeElement).toBe(root.querySelector('.ex-table'));
        key('x');
        await painted();
        expect(hasEditor(root)).toBe(false);
    });

    it('ADR-0080: focus put on the root goes on to the field, and text put into it that is no key is removed', async () => {
        const root = await grid(heard());
        root.focus();
        expect(document.activeElement).toBe(keyField(root));
        keyField(root).value = 'dropped';
        keyField(root).dispatchEvent(new InputEvent('input', { bubbles: true }));
        expect(keyField(root).value).toBe('');
    });
});

describe('the Cell Editor', () => {
    it('ADR-0204: the editor a character opens is followed into the window, as the cell an arrow reaches is', async () => {
        const listener = heard();
        const { root, told } = mount({ columns, rows: trades(20), rowHeight: 24, viewportHeight: 480, ...listener.options });
        await painted();
        press(root, book, rowY(0));
        await painted();
        const follows = (): string | null => root.getAttribute('data-ex-follow');
        const before = follows();
        key('X');
        await painted();
        told.frame();
        told.clock.advance(0);
        expect([hasEditor(root), before, follows()]).toEqual([true, '0', '1']);
    });

    it('ED-2 / ED-4: a character opens Overwrite holding it; Enter commits one intent and moves down, and the grid writes nothing', async () => {
        const listener = heard();
        const root = await grid(listener);
        press(root, book, rowY(0));
        await painted();
        const typed = key('X');
        expect(typed.defaultPrevented).toBe(true);
        await painted();
        expect([editor(root).value, document.activeElement === editor(root)]).toEqual(['X', true]);
        expect(editor(root).getAttribute('data-ex-cell')).toBe('0 0');
        expect(listener.editing).toEqual([true]);

        type(root, 'yz');
        key('Enter');
        await painted();
        const intent = defined(listener.edits[0], 'the intent');
        expect([listener.edits.length, intent.row.book, intent.column, intent.value, intent.seenText, intent.replacedText])
            .toEqual([1, 'Book-0', 'Book', 'Xyz', 'Book-0', 'Book-0']);
        expect(hasEditor(root)).toBe(false);
        expect(q(root, '[id$="r0c0"]').textContent).toBe('Book-0');
        expect(focusOf(listener.selections)).toEqual({ row: 1, column: 0 });
        // The keyboard is back in the field, and Enter came by the keyboard (KB-12).
        expect(document.activeElement).toBe(keyField(root));
        expect(root.hasAttribute('data-ex-focus-visible')).toBe(true);
        expect(listener.editing).toEqual([true, false]);
    });

    it('ED-13 / ADR-0010: Control and Alt together type a character; either alone opens nothing, and nothing opens over a cell that does not edit', async () => {
        const root = await grid(heard());
        press(root, book, rowY(0));
        await painted();
        key('q', { altKey: true });
        key('q', { ctrlKey: true });
        await painted();
        expect(hasEditor(root)).toBe(false);
        key('q', { ctrlKey: true, altKey: true });
        await painted();
        expect(editor(root).value).toBe('q');
        key('Escape');
        press(root, desk, rowY(0));
        await painted();
        expect(key('x').defaultPrevented).toBe(false);
        await painted();
        expect(hasEditor(root)).toBe(false);
    });

    it('ED-2: F2 opens Caret on the cell\'s text, where the arrows are the field\'s; F2 again is Overwrite, where an arrow commits and moves', async () => {
        const listener = heard();
        const root = await grid(listener);
        press(root, book, rowY(3));
        await painted();
        key('F2');
        await painted();
        expect([editor(root).value, editor(root).selectionStart]).toEqual(['Book-3', 6]);
        expect(key('ArrowLeft').defaultPrevented).toBe(false);
        expect(key('Home', { shiftKey: true }).defaultPrevented).toBe(false);
        expect(listener.edits).toEqual([]);

        key('F2');
        key('ArrowRight');
        await painted();
        expect(defined(listener.edits[0], 'the intent').value).toBe('Book-3');
        expect(focusOf(listener.selections)).toEqual({ row: 3, column: 1 });
    });

    it('ticket 32 / ADR-0010: in Caret, PageUp and PageDown are taken and do nothing, so no browser scrolls the grid from the field', async () => {
        const listener = heard();
        const root = await grid(listener);
        press(root, book, rowY(3));
        await painted();
        key('F2');
        await painted();
        expect([key('PageUp').defaultPrevented, key('PageDown').defaultPrevented]).toEqual([true, true]);
        await painted();
        expect([editor(root).value, editor(root).selectionStart, listener.edits, focusOf(listener.selections)])
            .toEqual(['Book-3', 6, [], { row: 3, column: 0 }]);
    });

    it('ticket 32 / ADR-0010: in Caret where Command is the primary key, Home and End place the caret and Shift extends, where the browser would scroll', async () => {
        const listener = heard();
        const { root } = mount({ columns, rows: trades(20), rowHeight: 24, viewportHeight: 480, ...listener.options }, { primaryIsMeta: true });
        await painted();
        press(root, book, rowY(3));
        await painted();
        key('F2');
        await painted();
        expect(key('Home').defaultPrevented).toBe(true);
        expect([editor(root).selectionStart, editor(root).selectionEnd]).toEqual([0, 0]);
        expect(key('End', { shiftKey: true }).defaultPrevented).toBe(true);
        expect([editor(root).selectionStart, editor(root).selectionEnd]).toEqual([0, 6]);
        expect(listener.edits).toEqual([]);
    });

    it('ADR-0029: ex-editing joins the root while the Cell Editor stands, and goes with it', async () => {
        const root = await grid(heard());
        press(root, book, rowY(3));
        await painted();
        key('F2');
        await painted();
        const open = root.className;
        key('Escape');
        await painted();
        expect([open, root.className]).toEqual(['ex-grid ex-editing', 'ex-grid']);
    });

    it('ADR-0006: an unformatted number shows 15 digits, and the editor opens on it whole, so a commit unchanged writes the same number', async () => {
        const listener = heard();
        const rows = trades(20).map((trade, index) => (index === 3 ? { ...trade, notional: 0.1 + 0.2 } : trade));
        const root = await grid(listener, { rows });
        expect(q(root, '[id$="r3c1"]').textContent).toBe('0.3');
        press(root, notional, rowY(3));
        await painted();
        key('F2');
        await painted();
        expect(editor(root).value).toBe('0.30000000000000004');
        key('Enter');
        await painted();
        expect(Number(defined(listener.edits[0], 'the intent').value)).toBe(0.1 + 0.2);
    });

    it('ED-2: in Overwrite Shift+↓ commits and extends the Selection, as it does with no edit open', async () => {
        const listener = heard();
        const root = await grid(listener);
        press(root, book, rowY(2));
        await painted();
        key('A');
        key('ArrowDown', { shiftKey: true });
        await painted();
        expect(defined(listener.edits[0], 'the intent').value).toBe('A');
        const selection = defined(listener.selections.at(-1), 'the Selection');
        expect([selection.ranges, selection.focus]).toEqual([[{ topRow: 2, leftColumn: 0, rowCount: 2, columnCount: 1 }], { row: 2, column: 0 }]);
    });

    it('ED-3: Escape cancels with no intent; Backspace opens an empty Overwrite; a key with nothing selected opens on the first cell on screen', async () => {
        const listener = heard();
        const root = await grid(listener);
        root.focus();
        key('Q');
        await painted();
        expect([editor(root).value, editor(root).getAttribute('data-ex-cell')]).toEqual(['Q', '0 0']);
        key('Escape');
        await painted();
        expect([hasEditor(root), listener.edits.length, document.activeElement === keyField(root)]).toEqual([false, 0, true]);
        expect(focusOf(listener.selections)).toEqual({ row: 0, column: 0 });

        key('Backspace');
        await painted();
        expect(editor(root).value).toBe('');
        // While an edit stands, an Escape on the root would cancel it, not leave (ADR-0230).
        expect(q(root, '[data-ex-answered]').hasAttribute('data-ex-escape-leaves')).toBe(false);
    });

    it('ADR-0010: a press on another cell commits and selects it; a double click on a cell that edits opens Caret on its text', async () => {
        const listener = heard();
        const root = await grid(listener);
        press(root, book, rowY(0));
        await painted();
        key('Z');
        await painted();
        press(root, notional, rowY(4));
        await painted();
        expect(defined(listener.edits[0], 'the intent').value).toBe('Z');
        expect(focusOf(listener.selections)).toEqual({ row: 4, column: 1 });
        expect(document.activeElement).toBe(keyField(root));

        mouse(root, 'dblclick', notional, rowY(4));
        await painted();
        expect([editor(root).value, document.activeElement === editor(root)]).toEqual(['4000', true]);
        key('Escape');
        mouse(root, 'dblclick', desk, rowY(5));
        await painted();
        expect([hasEditor(root), listener.doubleClicks]).toEqual([false, [{ row: 5, column: 2 }]]);
    });

    it('ADR-0034 ED-15: a Reject holds every commit gesture, shows and says the Consumer\'s sentence, and Escape is the way out', async () => {
        const listener = heard();
        const root = await grid(listener);
        press(root, notional, rowY(0));
        await painted();
        key('a');
        type(root, 'bc');
        key('Enter');
        await painted();
        expect([editor(root).value, editor(root).getAttribute('aria-invalid')]).toEqual(['abc', 'true']);
        const message = q(root, '.ex-message');
        expect([message.textContent, editor(root).getAttribute('aria-describedby')]).toEqual(['\'abc\' is not a number', message.id]);
        expect(q(root, '.ex-announce').textContent).toBe('\'abc\' is not a number');
        key('Tab');
        key('ArrowDown', { shiftKey: true });
        // A press past the editor keeps the keyboard in it and selects nothing.
        expect(press(root, book, rowY(5)).defaultPrevented).toBe(true);
        await painted();
        expect([listener.edits.length, hasEditor(root), focusOf(listener.selections)]).toEqual([0, true, { row: 0, column: 1 }]);

        key('Escape');
        await painted();
        expect([hasEditor(root), root.querySelector('.ex-message')]).toEqual([false, null]);
        // A Flag raises the intent unchanged.
        key('-');
        type(root, '5');
        key('Enter');
        expect(defined(listener.edits[0], 'the flagged intent').value).toBe('-5');
    });

    it('ADR-0142: an intent the Consumer refuses holds the editor with its sentence; a refusal after onEdit returned throws', async () => {
        const listener = heard('Locked by the desk.');
        const root = await grid(listener);
        press(root, book, rowY(1));
        await painted();
        key('N');
        key('Enter');
        await painted();
        expect([listener.edits.length, editor(root).value, q(root, '.ex-message').textContent]).toEqual([1, 'N', 'Locked by the desk.']);
        expect(focusOf(listener.selections)).toEqual({ row: 1, column: 0 });
        expect(() => { defined(listener.edits[0], 'the intent').refuse('Too late.'); }).toThrow(/answered when onEdit returned/);
    });

    it('ADR-0035 ADR-0007: Ctrl+Enter fills the Selection with one paste intent naming the cell typed in; over a column that does not edit it is refused and the editor stays', async () => {
        const pastes: GridPasteIntent[] = [];
        const listener = heard();
        const root = await grid(listener, { onPaste: intent => { pastes.push(intent); } });
        press(root, book, rowY(1));
        key('ArrowDown', { shiftKey: true });
        key('ArrowRight', { shiftKey: true });
        await painted();
        key('7');
        key('Enter', { ctrlKey: true });
        await painted();
        const fill = defined(pastes[0], 'the fill');
        expect([fill.cellCount, fill.values, fill.enteredAt, listener.edits.length, hasEditor(root)]).toEqual([4, [['7']], { row: 1, column: 0 }, 0, false]);

        key('ArrowRight', { shiftKey: true });
        await painted();
        key('8');
        key('Enter', { ctrlKey: true });
        await painted();
        expect([pastes.length, editor(root).value]).toEqual([1, '8']);
        expect(listener.refusals).toEqual([{ kind: 'paste', reason: 'targetNotEditable' }]);
    });
});

/** What the root's live region says now (ADR-0033). */
const said = (root: HTMLElement): string | null => q(root, '.ex-announce').textContent;

describe('the Cell Editor\'s ARIA contract (ADR-0580)', () => {
    it('ADR-0580 A11Y-22: the field is named by its column\'s header and its row, and described by its mode', async () => {
        const root = await grid(heard());
        press(root, notional, rowY(4));
        await painted();
        key('7');
        await painted();
        expect([editor(root).getAttribute('aria-label'), editor(root).getAttribute('aria-description')]).toEqual(['Notional, row 5', 'Enter mode']);
        key('Escape');
        await painted();
        key('F2');
        await painted();
        expect([editor(root).getAttribute('aria-label'), editor(root).getAttribute('aria-description')]).toEqual(['Notional, row 5', 'Edit mode']);
        // Opening says nothing in the live region: the field's own name and description are read as it takes the keyboard.
        expect(said(root)).toBe('');
    });

    it('ADR-0580 A11Y-23: F2 says the mode it switched to once in the live region, and the sentence goes with the editor', async () => {
        const root = await grid(heard());
        press(root, book, rowY(2));
        await painted();
        key('x');
        await painted();
        key('F2');
        await painted();
        expect([editor(root).getAttribute('aria-description'), said(root)]).toEqual(['Edit mode', 'Edit mode']);
        key('F2');
        await painted();
        expect([editor(root).getAttribute('aria-description'), said(root)]).toEqual(['Enter mode', 'Enter mode']);
        key('Escape');
        await painted();
        expect([hasEditor(root), said(root)]).toEqual([false, '']);
    });

    it('ADR-0580: a Reject\'s message describes the field beside its mode, and F2 changes the mode without displacing the sentence', async () => {
        const root = await grid(heard());
        press(root, notional, rowY(0));
        await painted();
        key('a');
        key('Enter');
        await painted();
        const message = q(root, '.ex-message');
        expect([editor(root).getAttribute('aria-describedby'), editor(root).getAttribute('aria-description'), said(root)])
            .toEqual([message.id, 'Enter mode', '\'a\' is not a number']);
        key('F2');
        await painted();
        expect([editor(root).getAttribute('aria-description'), said(root)]).toEqual(['Edit mode', '\'a\' is not a number']);
    });

    it('ADR-0580 A11Y-23: a refusal said while the edit stands is not displaced by F2\'s mode sentence', async () => {
        const listener = heard();
        const { root, view } = mount({ columns, rows: trades(20), rowHeight: 24, viewportHeight: 480, ...listener.options });
        await painted();
        press(root, book, rowY(2));
        await painted();
        key('x');
        await painted();
        view.announce('Input was lost. Make it again.');
        key('F2');
        await painted();
        expect([editor(root).getAttribute('aria-description'), said(root)]).toEqual(['Edit mode', 'Input was lost. Make it again.']);
        key('Escape');
        await painted();
        expect(said(root)).toBe('Input was lost. Make it again.');
    });

    it('ADR-0580: the words are the Consumer\'s where commandLabel answers them', async () => {
        const words: Readonly<Record<string, string>> = { 'cell-editor': '{column}、{row} 行目', 'editor-mode-enter': '入力モード' };
        const root = await grid(heard(), { commandLabel: id => words[id] });
        press(root, book, rowY(9));
        await painted();
        key('q');
        await painted();
        expect([editor(root).getAttribute('aria-label'), editor(root).getAttribute('aria-description')]).toEqual(['Book、10 行目', '入力モード']);
    });
});

describe('keys that open an edit, and keys that do not', () => {
    it('ADR-0037 ADR-0010: Space opens Overwrite onto a Focus the user has seen; Shift+Space selects the rows; with nothing selected Space opens nothing', async () => {
        const listener = heard();
        const root = await grid(listener);
        root.focus();
        key(' ');
        await painted();
        expect(hasEditor(root)).toBe(false);

        press(root, book, rowY(2));
        await painted();
        key(' ', { shiftKey: true });
        await painted();
        expect([hasEditor(root), defined(listener.selections.at(-1), 'the Selection').ranges])
            .toEqual([false, [{ topRow: 2, leftColumn: 0, rowCount: 1, columnCount: 3 }]]);
        key(' ');
        await painted();
        expect(editor(root).value).toBe(' ');
    });

    it('ADR-0142: typing aimed at a Selection the order took away before it was painted opens nothing, said once; once painted, a key starts on the first cell', async () => {
        const listener = heard();
        const source = GridSource.from(trades(20));
        const { root } = mount({ columns, source, rowHeight: 24, viewportHeight: 480, ...listener.options });
        await painted();
        press(root, book, rowY(7));
        await painted();
        source.setSorts([{ column: 'Notional', direction: 'descending' }]);
        key('5');
        key('6');
        expect([hasEditor(root), listener.discards]).toEqual([false, ['orderMoved']]);
        await painted();
        key('7');
        await painted();
        expect([editor(root).value, editor(root).getAttribute('data-ex-cell'), listener.discards]).toEqual(['7', '0 0', ['orderMoved']]);
    });

    it('ADR-0080 ADR-0050: a grid that stops editing hands the keyboard to its root; one destroyed with an edit open says the edit ended', async () => {
        const listener = heard();
        const rows = trades(20);
        const { root, view } = mount({ columns, rows, rowHeight: 24, viewportHeight: 480, ...listener.options });
        await painted();
        press(root, book, rowY(1));
        await painted();
        expect(document.activeElement).toBe(keyField(root));
        view.update({ columns, rows, rowHeight: 24, viewportHeight: 480 });
        await painted();
        expect([document.activeElement === root.querySelector('.ex-table'), root.querySelector('.ex-table')?.getAttribute('tabindex')]).toEqual([true, '0']);

        view.update({ columns, rows, rowHeight: 24, viewportHeight: 480, ...listener.options });
        await painted();
        key('Q');
        await painted();
        view.destroy();
        expect(listener.editing).toEqual([true, false]);
    });
});

/** An IME's composition on the Keyboard Field: the field holds `text` once it ends, as the IME leaves it. */
function compose(field: HTMLInputElement, text: string, told = false): void {
    field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    // The key the IME takes is told to the page as 229 while it composes.
    if (told) field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Process', keyCode: 229, bubbles: true, cancelable: true }));
    field.value = text;
    field.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
}

/** The keyup the root hears after the key the IME took has been told whole. */
function keyUp(target: Element): void {
    target.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
}

describe('an IME composing on the Keyboard Field', () => {
    it('ADR-0080 / ED-30: the field is drawn while it composes, and its text opens Overwrite, which takes the keyboard once the IME\'s key is told whole', async () => {
        const root = await grid(heard());
        press(root, book, rowY(1));
        await painted();
        const field = keyField(root);
        field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Process', keyCode: 229, bubbles: true, cancelable: true }));
        field.value = '日本';
        await painted();
        expect([field.classList.contains('ex-key-field-composing'), hasEditor(root)]).toEqual([true, false]);
        field.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
        await painted();
        // The editor is open and holds the text; DOM focus stays in the field until the key's keyup.
        expect([editor(root).value, editor(root).getAttribute('data-ex-cell'), document.activeElement === field]).toEqual(['日本', '1 0', true]);
        keyUp(field);
        expect([document.activeElement === editor(root), field.value, field.classList.contains('ex-key-field-composing')])
            .toEqual([true, '', false]);
    });

    it('ADR-0080 / ED-30: a second composition finished before the editor took the keyboard carries only its own text into it', async () => {
        const root = await grid(heard());
        press(root, book, rowY(1));
        await painted();
        const field = keyField(root);
        compose(field, 'かな', true);
        // The key that ended the first started the next: its keyup has not come yet.
        compose(field, 'かな漢字', true);
        await painted();
        expect([editor(root).value, document.activeElement === field]).toEqual(['かな漢字', true]);
        keyUp(field);
        expect([document.activeElement === editor(root), editor(root).value]).toEqual([true, 'かな漢字']);
    });

    it('ADR-0080: a key the IME did not take, typed before the keyup of the one it did, hands the keyboard to the editor and is the editor\'s', async () => {
        const root = await grid(heard());
        press(root, book, rowY(1));
        await painted();
        compose(keyField(root), '日本', true);
        const escape = key('Escape');
        await painted();
        // Escape is the editor's own key: the edit is cancelled, and the keyboard is back in the field.
        expect([escape.defaultPrevented, hasEditor(root), document.activeElement === keyField(root)]).toEqual([true, false, true]);
    });

    it('ADR-0080: a composition no key told — text a script commits — hands the keyboard to the editor as it ends; a cancelled one opens an empty edit', async () => {
        const root = await grid(heard());
        press(root, book, rowY(1));
        await painted();
        compose(keyField(root), '日本');
        expect([editor(root).value, document.activeElement === editor(root)]).toEqual(['日本', true]);
        key('Escape');
        await painted();
        compose(keyField(root), '');
        expect([editor(root).value, document.activeElement === editor(root)]).toEqual(['', true]);
    });

    it('ADR-0080: text an IME inserts without composing it is carried as a composition\'s is; anything else put there goes', async () => {
        const root = await grid(heard());
        press(root, book, rowY(1));
        await painted();
        const field = keyField(root);
        field.value = '　';
        field.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: '　', bubbles: true }));
        expect([editor(root).value, document.activeElement === editor(root)]).toEqual(['　', true]);
    });

    it('ADR-0080 / ADR-0142: a composition aimed at a Selection the order moved under is thrown away, though a paint came between', async () => {
        const listener = heard();
        const source = GridSource.from(trades(20));
        const { root } = mount({ columns, source, rowHeight: 24, viewportHeight: 480, ...listener.options });
        await painted();
        press(root, book, rowY(1));
        await painted();
        const field = keyField(root);
        field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
        source.setSorts([{ column: 'Notional', direction: 'descending' }]);
        await painted();
        field.value = '日本';
        field.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
        await painted();
        expect([hasEditor(root), listener.discards, field.value]).toEqual([false, ['orderMoved'], '']);
    });

    it('ADR-0080: a press while it composes ends the composition first, so its text is committed where it was typed and the press moves on', async () => {
        const listener = heard();
        const root = await grid(listener);
        press(root, book, rowY(1));
        await painted();
        const field = keyField(root);
        // The browser ends a composition its field loses the keyboard in.
        field.addEventListener('blur', () => {
            field.value = '日本';
            field.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
        }, { once: true });
        field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
        press(root, book, rowY(3));
        await painted();
        expect(listener.edits.map(edit => [edit.row.book, edit.value])).toEqual([['Book-1', '日本']]);
        expect([hasEditor(root), listener.selections.at(-1)?.focus]).toEqual([false, { row: 3, column: 0 }]);
        // The keyboard came back by the press, so the root shows no ring (KB-12).
        expect([document.activeElement === field, root.hasAttribute('data-ex-focus-visible')]).toEqual([true, false]);
    });

    it('ADR-0080 / ADR-0142: one begun on a Selection the order dropped before any paint showed it is thrown away too', async () => {
        const listener = heard();
        const source = GridSource.from(trades(20));
        const { root } = mount({ columns, source, rowHeight: 24, viewportHeight: 480, ...listener.options });
        await painted();
        press(root, book, rowY(1));
        await painted();
        source.setSorts([{ column: 'Notional', direction: 'descending' }]);
        compose(keyField(root), '日本');
        await painted();
        expect([hasEditor(root), listener.discards]).toEqual([false, ['orderMoved']]);
    });

    it('ADR-0080: a composition the field took with it as editing was turned off leaves no request waiting once editing is back', async () => {
        const listener = heard();
        const rows = trades(20);
        const { root, view } = mount({ columns, rows, rowHeight: 24, viewportHeight: 480, ...listener.options });
        await painted();
        press(root, book, rowY(1));
        await painted();
        keyField(root).dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
        view.update({ columns, rows, rowHeight: 24, viewportHeight: 480 });
        await painted();
        view.update({ columns, rows, rowHeight: 24, viewportHeight: 480, ...listener.options });
        await painted();
        keyField(root).focus();
        key('a');
        await painted();
        expect([editor(root).value, document.activeElement === editor(root), keyField(root).classList.contains('ex-key-field-composing')])
            .toEqual(['a', true, false]);
    });

    it('ADR-0080: a composition starting with the Focus scrolled away reveals it', async () => {
        const { root } = mount({ columns, rows: trades(1000), rowHeight: 24, viewportHeight: 480, ...heard().options });
        await painted();
        press(root, book, rowY(1));
        await painted();
        const scroller = q(root, '.ex-scroller');
        scroller.scrollTop = 12_000;
        scroller.dispatchEvent(new Event('scroll'));
        await painted();
        keyField(root).dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
        await painted();
        // Row 1 stands at the Viewport's top, under the header.
        expect(scroller.scrollTop).toBe(24);
    });
});

/** A grid over a fetching source answered at once, scrolled far enough that its Window leaves the first rows. */
async function scrolledAway(open: (root: HTMLElement) => void): Promise<{ readonly root: HTMLElement; readonly listener: ReturnType<typeof heard> }> {
    const all = trades(1000);
    const source = GridSource.fetch<Trade>(({ range }) => Promise.resolve({ rows: all.slice(range.start, range.start + range.count), start: range.start, totalCount: 1000 }), { readAheadRows: 0 });
    const listener = heard();
    const { root, told } = mount({ columns, source, rowHeight: 24, viewportHeight: 480, ...listener.options });
    await painted();
    await settle();
    press(root, book, rowY(2));
    await painted();
    open(root);
    await painted();
    await scrollTo(root, 20_000);
    // The fling lands, the rows it landed on are asked for, and the answer comes in.
    told.clock.advance(150);
    await painted();
    await settle();
    await painted();
    return { root, listener };
}

describe('an edit under rows and columns that move', () => {
    it('ADR-0142 LV-20: without a Row Key, a commit after the order moved is refused, and the editor stays with the typing', async () => {
        const listener = heard();
        const source = GridSource.from(trades(20));
        const { root } = mount({ columns, source, rowHeight: 24, viewportHeight: 480, ...listener.options });
        await painted();
        press(root, book, rowY(2));
        await painted();
        key('W');
        source.setSorts([{ column: 'Notional', direction: 'descending' }]);
        await painted();
        expect(editor(root).value).toBe('W');
        key('Enter');
        await painted();
        expect(listener.refusals).toEqual([{ kind: 'commit', reason: 'orderMoved', cell: { row: 2, column: 0 }, column: 'Book' }]);
        expect([listener.edits.length, editor(root).value]).toEqual([0, 'W']);
    });

    it('ADR-0011 ADR-0142: with a Row Key the editor and the Focus follow their row, and the commit lands on it', async () => {
        const listener = heard();
        const source = GridSource.from(trades(20), { rowKey: trade => trade.book });
        const { root } = mount({ columns, source, rowHeight: 24, viewportHeight: 480, ...listener.options });
        await painted();
        press(root, book, rowY(2));
        await painted();
        key('W');
        source.setSorts([{ column: 'Notional', direction: 'descending' }]);
        await painted();
        expect(editor(root).getAttribute('data-ex-cell')).toBe('17 0');
        expect(focusOf(listener.selections)).toEqual({ row: 17, column: 0 });
        key('Enter');
        await painted();
        expect(defined(listener.edits[0], 'the intent').row.book).toBe('Book-2');
    });

    it('ADR-0440 section 5 / LV-20: over a source that hands over a slice, the key an edit follows is told, and its row beyond the slice is followed and lands', async () => {
        const listener = heard();
        const inner = GridSource.from(trades(20), { rowKey: trade => trade.book });
        const told: (RowKey | undefined)[] = [];
        let heldKey: RowKey | undefined;
        // Hands over the first ten rows of its Window, and names the held key's row wherever the Window holds it past them.
        const source: GridSource<Trade> = {
            subscribe: hear => inner.subscribe(hear),
            snapshot: () => {
                const state = inner.snapshot();
                const at = state.window.findIndex(row => row.book === heldKey);
                return {
                    ...state, window: state.window.slice(0, 10),
                    ...(at >= 10 ? { beyond: [{ position: state.windowStart + at, row: defined(state.window[at], 'the held row') }] } : {}),
                };
            },
            setColumns: declared => { inner.setColumns(declared); },
            setSorts: sorts => { inner.setSorts(sorts); },
            setFilter: filter => { inner.setFilter(filter); },
            needRange: range => inner.needRange(range),
            rows: (range, signal) => inner.rows(range, signal),
            distinctValues: (column, signal) => inner.distinctValues(column, signal),
            rowKey: inner.rowKey,
            holdKey: held => {
                told.push(held);
                heldKey = held;
            },
        };
        const { root } = mount({ columns, source, rowHeight: 24, viewportHeight: 480, ...listener.options });
        await painted();
        press(root, book, rowY(2));
        await painted();
        key('W');
        expect(told).toEqual(['Book-2']);
        inner.setSorts([{ column: 'Notional', direction: 'descending' }]);
        await painted();
        expect(editor(root).getAttribute('data-ex-cell')).toBe('17 0');
        expect(focusOf(listener.selections)).toEqual({ row: 17, column: 0 });
        key('Enter');
        await painted();
        expect(defined(listener.edits[0], 'the intent').row.book).toBe('Book-2');
        expect(told).toEqual(['Book-2', undefined]);
    });

    it('ADR-0011: other columns or another source discard the edit, said by its reason, and the keyboard comes back', async () => {
        const listener = heard();
        const rows = trades(20);
        const { root, view } = mount({ columns, rows, rowHeight: 24, viewportHeight: 480, ...listener.options });
        await painted();
        press(root, book, rowY(2));
        await painted();
        key('W');
        await painted();
        view.update({ columns: columns.slice(0, 2), rows, rowHeight: 24, viewportHeight: 480, ...listener.options });
        await painted();
        expect([hasEditor(root), listener.discards, listener.edits.length]).toEqual([false, ['columnsChanged'], 0]);
        expect(document.activeElement).toBe(keyField(root));

        key('V');
        await painted();
        view.update({ columns: columns.slice(0, 2), rows: trades(5), rowHeight: 24, viewportHeight: 480, ...listener.options });
        await painted();
        expect(listener.discards).toEqual(['columnsChanged', 'sourceChanged']);
        expect(listener.editing).toEqual([true, false, true, false]);
    });

    it('ADR-0035: a column no longer Editable at the commit discards the edit', async () => {
        const listener = heard();
        const rows = trades(20);
        const { root, view } = mount({ columns, rows, rowHeight: 24, viewportHeight: 480, ...listener.options });
        await painted();
        press(root, book, rowY(2));
        await painted();
        key('W');
        await painted();
        view.update({ columns: columns.map(column => ({ ...column, editable: false })), rows, rowHeight: 24, viewportHeight: 480, ...listener.options });
        // Other column objects under the same names are the same columns: the edit stands until it commits.
        await painted();
        expect(editor(root).value).toBe('W');
        key('Enter');
        await painted();
        expect([hasEditor(root), listener.discards, listener.edits.length]).toEqual([false, ['columnNoLongerEditable'], 0]);
    });

    it('ST-2 (ADR-0007): an edit opened with F2 and not typed into closes when the Window leaves its row, and the keyboard comes back', async () => {
        const { root, listener } = await scrolledAway(() => { key('F2'); });
        expect([hasEditor(root), document.activeElement === keyField(root), listener.editing, listener.edits.length]).toEqual([false, true, [true, false], 0]);
    });

    it('ST-2 (ADR-0007): an edit with typing in it stays when the Window leaves its row (ADR-0142)', async () => {
        const typed = await scrolledAway(() => { key('W'); });
        expect([hasEditor(typed.root), typed.listener.editing]).toEqual([true, [true]]);
        const added = await scrolledAway(root => { key('F2'); type(root, '9'); });
        expect([editor(added.root).value, added.listener.editing]).toEqual(['Book-29', [true]]);
    });
});

/** A grid over a source the test changes, hearing the notice beside the rest. Every edit heard is written at
 * once, unless `defer` holds the writes in `pending` for the test to make later. */
async function live(defer = false, options: Partial<GridOptions<Trade>> = {}): Promise<{
    readonly root: HTMLElement; readonly source: ReturnType<typeof GridSource.from<Trade>>; readonly rows: Trade[];
    readonly listener: ReturnType<typeof heard>; readonly notices: GridOverwriteNotice[]; readonly pending: (() => void)[];
    readonly view: GridView<Trade>;
}> {
    const listener = heard();
    const rows = [...trades(20)];
    const source = GridSource.from(rows);
    const notices: GridOverwriteNotice[] = [];
    const pending: (() => void)[] = [];
    const write = (intent: GridEditIntent<Trade>): void => {
        const at = rows.indexOf(intent.row);
        const next = { ...intent.row, book: intent.value };
        source.replaceRow(intent.row, next);
        rows[at] = next;
    };
    const { root, view } = mount({
        columns, source, rowHeight: 24, viewportHeight: 480, ...listener.options,
        onEdit: intent => {
            listener.edits.push(intent);
            if (defer) pending.push(() => { write(intent); });
            else write(intent);
        },
        onOverwriteNotice: notice => { notices.push(notice); },
        ...options,
    });
    await painted();
    return { root, source, rows, listener, notices, pending, view };
}

/** A change upstream to the Book of `row`, as a live feed brings it. */
function amend(feed: Pick<Awaited<ReturnType<typeof live>>, 'source' | 'rows'>, row: number, text: string): void {
    const was = defined(feed.rows[row], 'the amended row');
    const next = { ...was, book: text };
    feed.source.replaceRow(was, next);
    feed.rows[row] = next;
}

describe('the Overwrite Notice', () => {
    it('ADR-0142 LV-11: a commit over a cell that changed under the editor lands, and the notice names what was seen and what was replaced', async () => {
        const feed = await live();
        press(feed.root, book, rowY(1));
        await painted();
        key('X');
        amend(feed, 1, 'Moved');
        await painted();
        key('Enter');
        await painted();
        const intent = defined(feed.listener.edits[0], 'the intent');
        expect([intent.value, intent.seenText, intent.replacedText]).toEqual(['X', 'Book-1', 'Moved']);
        expect(feed.notices).toEqual([{ cell: { row: 1, column: 0 }, column: 'Book', seenText: 'Book-1', replacedText: 'Moved' }]);
    });

    it('ADR-0142 LV-11: Escape over a changed cell tells nothing, and neither does a commit over a cell nothing changed', async () => {
        const feed = await live();
        press(feed.root, book, rowY(1));
        await painted();
        key('X');
        amend(feed, 1, 'Moved');
        key('Escape');
        await painted();
        key('Y');
        key('Enter');
        await painted();
        expect([feed.notices, feed.listener.edits.map(intent => intent.value)]).toEqual([[], ['Y']]);
    });

    it('ADR-0142 LV-13: a Ctrl+Enter fill over a cell that changed under the editor lands, and is told', async () => {
        const fills: GridPasteIntent[] = [];
        const feed = await live(false, { onPaste: intent => { fills.push(intent); } });
        press(feed.root, book, rowY(1));
        await painted();
        key('X');
        amend(feed, 1, 'Moved');
        await painted();
        key('Enter', { ctrlKey: true });
        await painted();
        expect([fills.length, feed.notices.map(notice => [notice.seenText, notice.replacedText])]).toEqual([1, [['Book-1', 'Moved']]]);
    });

    it('ADR-0142 LV-32 / ED-21: a commit whose handler hands over other columns ends as committed, with no notice', async () => {
        const handOver: { view?: GridView<Trade>; source?: GridSource<Trade> } = {};
        const feed = await live(false, {
            onEdit: intent => {
                feed.listener.edits.push(intent);
                // The columns in another order; the grid still hears the edits and tells the notices.
                defined(handOver.view, 'the grid').update({
                    columns: columns.toReversed(), source: defined(handOver.source, 'the source'), rowHeight: 24, viewportHeight: 480,
                    onEdit: next => { feed.listener.edits.push(next); },
                    onOverwriteNotice: notice => { feed.notices.push(notice); },
                });
            },
        });
        handOver.view = feed.view;
        handOver.source = feed.source;
        press(feed.root, book, rowY(1));
        await painted();
        key('X');
        amend(feed, 1, 'Moved');
        await painted();
        key('Enter');
        await painted();
        expect([hasEditor(feed.root), feed.listener.discards, feed.notices, feed.listener.edits.length]).toEqual([false, [], [], 1]);
    });

    it('ADR-0142 D1 / LV-17: the user\'s own write that settles under a later editor is what it saw; a change after that is told', async () => {
        const feed = await live(true);
        press(feed.root, book, rowY(1));
        await painted();
        key('A');
        key('Enter');
        await painted();
        // The Consumer writes the first commit only now, with a second editor open over the same cell.
        key('ArrowUp');
        key('B');
        await painted();
        for (const write of feed.pending.splice(0)) write();
        await painted();
        key('Enter');
        await painted();
        expect(feed.notices).toEqual([]);
        expect(defined(feed.listener.edits[1], 'the second intent').seenText).toBe('A');
        for (const write of feed.pending.splice(0)) write();
        await painted();

        // Settled, the user's value is what the next editor saw: a change upstream under it is told.
        key('ArrowUp');
        key('C');
        amend(feed, 1, 'Moved');
        await painted();
        key('Enter');
        await painted();
        expect(feed.notices.map(notice => [notice.seenText, notice.replacedText])).toEqual([['B', 'Moved']]);
    });

    it('ADR-0142 D1: without the user\'s own write in flight, the same keys tell its arrival as a change', async () => {
        const feed = await live(true);
        press(feed.root, book, rowY(1));
        await painted();
        // Another user's write reaches the cell while this editor covers it.
        key('B');
        amend(feed, 1, 'A');
        await painted();
        key('Enter');
        await painted();
        expect(feed.notices.map(notice => [notice.seenText, notice.replacedText])).toEqual([['Book-1', 'A']]);
    });
});

describe('Delete and the fill keys', () => {
    it('ADR-0054: Delete raises one Clear Intent over the Selection; over a column that does not edit it is refused whole; with nothing selected it places the Focus', async () => {
        const clears: GridClearIntent[] = [];
        const listener = heard();
        const root = await grid(listener, { onClear: intent => { clears.push(intent); } });
        root.focus();
        key('Delete');
        await painted();
        expect([clears.length, focusOf(listener.selections)]).toEqual([0, { row: 0, column: 0 }]);

        press(root, book, rowY(1));
        key('ArrowDown', { shiftKey: true });
        key('ArrowRight', { shiftKey: true });
        expect(key('Delete').defaultPrevented).toBe(true);
        const clear = defined(clears[0], 'the Clear Intent');
        expect([clear.targets, clear.cellCount]).toEqual([[{ topRow: 1, leftColumn: 0, rowCount: 2, columnCount: 2 }], 4]);

        key('ArrowRight', { shiftKey: true });
        key('Delete');
        await painted();
        expect([clears.length, listener.refusals]).toEqual([1, [{ kind: 'paste', reason: 'targetNotEditable' }]]);
    });

    it('ADR-0007 KB-39: Ctrl+Z and Ctrl+Y are forwarded while the Consumer listens, and never while an edit is open; unheard they are the browser\'s', async () => {
        const history: string[] = [];
        const listener = heard();
        const root = await grid(listener, { onUndo: () => { history.push('undo'); }, onRedo: () => { history.push('redo'); } });
        press(root, book, rowY(1));
        await painted();
        expect([key('z', { ctrlKey: true }).defaultPrevented, key('y', { ctrlKey: true }).defaultPrevented]).toEqual([true, true]);
        key('Z', { ctrlKey: true, shiftKey: true });
        key('Q');
        await painted();
        // With an edit open the key is the edit's own history's (ADR-0380 section 3's note of 2026-11-07), not the
        // Consumer's.
        expect(key('z', { ctrlKey: true }).defaultPrevented).toBe(true);
        expect(history).toEqual(['undo', 'redo', 'redo']);

        const quiet = await grid(heard());
        press(quiet, book, rowY(1));
        await painted();
        expect(key('z', { ctrlKey: true }).defaultPrevented).toBe(false);
    });

    it('ADR-0054: without onClear, Delete is the browser\'s', async () => {
        const root = await grid(heard());
        press(root, book, rowY(1));
        await painted();
        expect(key('Delete').defaultPrevented).toBe(false);
    });

    it('ADR-0035: Ctrl+D and Ctrl+R fill from the range\'s top row and left column, as raw values, naming the source; a range one deep fills from beyond it, and the first row has nothing to fill from', async () => {
        const pastes: GridPasteIntent[] = [];
        const listener = heard();
        const root = await grid(listener, { onPaste: intent => { pastes.push(intent); } });
        press(root, notional, rowY(3));
        key('ArrowDown', { shiftKey: true });
        key('ArrowDown', { shiftKey: true });
        key('d', { ctrlKey: true });
        const down = defined(pastes[0], 'Ctrl+D\'s intent');
        expect([down.values, down.fillSource, down.plan.targets, down.enteredAt])
            .toEqual([[['3000']], { topRow: 3, leftColumn: 1, rowCount: 1, columnCount: 1 }, [{ topRow: 4, leftColumn: 1, rowCount: 2, columnCount: 1 }], undefined]);

        // One cell deep, Ctrl+R fills from the column to its left.
        press(root, notional, rowY(6));
        key('r', { ctrlKey: true });
        const right = defined(pastes[1], 'Ctrl+R\'s intent');
        expect([right.values, right.fillSource, right.plan.targets])
            .toEqual([[['Book-6']], { topRow: 6, leftColumn: 0, rowCount: 1, columnCount: 1 }, [{ topRow: 6, leftColumn: 1, rowCount: 1, columnCount: 1 }]]);

        press(root, book, rowY(0));
        key('d', { ctrlKey: true });
        await painted();
        expect([pastes.length, listener.refusals]).toEqual([2, [{ kind: 'paste', reason: 'nothingToFillFrom' }]]);
    });

    it('ADR-0035: a fill whose source runs past the Window asks the source for it, and fills only from the whole of it', async () => {
        const answers: ((page: GridPage<Trade>) => void)[] = [];
        const all = trades(500);
        const source = GridSource.fetch<Trade>(() => new Promise(resolve => { answers.push(resolve); }), { readAheadRows: 0 });
        const pastes: GridPasteIntent[] = [];
        const listener = heard();
        const { root } = mount({ columns, source, rowHeight: 24, viewportHeight: 480, ...listener.options, onPaste: intent => { pastes.push(intent); } });
        await painted();
        defined(answers.shift(), 'the first question')({ rows: all.slice(0, 40), start: 0, totalCount: 500 });
        await settle();
        press(root, book, rowY(0));
        key('ArrowRight', { shiftKey: true });
        key('ArrowDown', { ctrlKey: true, shiftKey: true });
        await painted();
        answers.length = 0;

        key('r', { ctrlKey: true });
        expect(pastes).toEqual([]);
        defined(answers.shift(), 'the fill\'s question')({ rows: all, start: 0, totalCount: 500 });
        await settle();
        const fill = defined(pastes[0], 'the fill');
        expect([fill.values.length, fill.values[499], fill.fillSource]).toEqual([500, ['Book-499'], { topRow: 0, leftColumn: 0, rowCount: 500, columnCount: 1 }]);
        // Raw values, read as written: never under the Consumer's culture (ADR-0050, item 10).
        expect(fill.originFor({ row: 3, column: 1 })).toBe('invariant');

        key('r', { ctrlKey: true });
        defined(answers.shift(), 'the second fill\'s question')({ rows: all.slice(0, 300), start: 0, totalCount: 500 });
        await settle();
        expect([pastes.length, listener.refusals]).toEqual([1, [{ kind: 'paste', reason: 'sourceUnavailable' }]]);
    });

    it('spine 6: a write raised while a fill\'s rows are asked for gives the fill up aloud, so the newer write stands', async () => {
        const answers: ((page: GridPage<Trade>) => void)[] = [];
        const all = trades(500);
        const source = GridSource.fetch<Trade>(() => new Promise(resolve => { answers.push(resolve); }), { readAheadRows: 0 });
        const pastes: GridPasteIntent[] = [];
        const clears: GridClearIntent[] = [];
        const listener = heard();
        const { root } = mount({
            columns, source, rowHeight: 24, viewportHeight: 480, ...listener.options,
            onPaste: intent => { pastes.push(intent); }, onClear: intent => { clears.push(intent); },
        });
        await painted();
        defined(answers.shift(), 'the first question')({ rows: all.slice(0, 40), start: 0, totalCount: 500 });
        await settle();
        press(root, book, rowY(0));
        key('ArrowRight', { shiftKey: true });
        key('ArrowDown', { ctrlKey: true, shiftKey: true });
        await painted();
        answers.length = 0;

        key('r', { ctrlKey: true });
        key('Delete');
        defined(answers.shift(), 'the fill\'s question')({ rows: all, start: 0, totalCount: 500 });
        await settle();
        expect([pastes.length, clears.length, listener.refusals]).toEqual([0, 1, [{ kind: 'paste', reason: 'cancelled' }]]);
    });

    it('ADR-0142: a write key aimed at a Selection the order took away before it was painted is refused aloud and writes nothing', async () => {
        const clears: GridClearIntent[] = [];
        const listener = heard();
        const source = GridSource.from(trades(20));
        const { root } = mount({ columns, source, rowHeight: 24, viewportHeight: 480, ...listener.options, onClear: intent => { clears.push(intent); } });
        await painted();
        press(root, book, rowY(4));
        await painted();
        source.setSorts([{ column: 'Notional', direction: 'descending' }]);
        key('Delete');
        await painted();
        expect([clears.length, listener.refusals]).toEqual([0, [{ kind: 'paste', reason: 'orderMoved' }]]);
    });
});

/** Text typed at the editor's caret, one character an input, as the field types a key the grid leaves to it. */
/** Where a text field's selection starts or ends: a field the grid edits in always has one. */
function caretOf(at: number | null): number {
    if (at === null) throw new Error('The editor has no selection.');
    return at;
}

function typeAtCaret(root: HTMLElement, text: string): void {
    const field = editor(root);
    for (const character of text) {
        const at = caretOf(field.selectionStart);
        field.value = field.value.slice(0, at) + character + field.value.slice(caretOf(field.selectionEnd));
        field.setSelectionRange(at + 1, at + 1);
        field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: character }));
    }
}

/** What the browser asks before its own undo or redo in a field: answered by the grid, the field's own is not made. */
function askHistory(field: HTMLInputElement, inputType: 'historyUndo' | 'historyRedo'): InputEvent {
    const event = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType });
    field.dispatchEvent(event);
    return event;
}

describe('the open edit\'s own undo history (ADR-0380 section 3\'s note of 2026-11-07)', () => {
    it('ADR-0380: Ctrl+Z undoes the characters typed together, whatever the page changed beside them', async () => {
        const root = await grid(heard());
        const elsewhere = document.body.appendChild(document.createElement('p'));
        elsewhere.textContent = 'before';
        press(root, book, rowY(1));
        await painted();
        key('7');
        await painted();
        typeAtCaret(root, '.5');
        // The page repaints beside the typing, as a commit's answer did in the Hunt of 2026-11-07: the field's own
        // history would close its run here.
        elsewhere.textContent = 'after';
        typeAtCaret(root, 'Bravo 2');
        const asked = askHistory(editor(root), 'historyUndo');
        expect([asked.defaultPrevented, editor(root).value, editor(root).selectionStart]).toEqual([true, '7', 1]);
        elsewhere.remove();
    });

    it('ADR-0380: the history gives back what it undid, and has nothing to undo past the text the edit opened on', async () => {
        const root = await grid(heard());
        press(root, book, rowY(1));
        await painted();
        key('a');
        await painted();
        typeAtCaret(root, 'bc');
        askHistory(editor(root), 'historyUndo');
        askHistory(editor(root), 'historyUndo');
        expect(editor(root).value).toBe('a');
        askHistory(editor(root), 'historyRedo');
        expect(editor(root).value).toBe('abc');
    });

    it('ADR-0380: a caret moved by a key between two deletions makes them two steps', async () => {
        const root = await grid(heard());
        press(root, book, rowY(1));
        await painted();
        key('a');
        await painted();
        typeAtCaret(root, 'bcd');
        const field = editor(root);
        const deleted = (value: string, caret: number, inputType: string): void => {
            field.value = value;
            field.setSelectionRange(caret, caret);
            field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
        };
        deleted('abc', 3, 'deleteContentBackward');
        // ArrowLeft, which the field carries out alone: heard as its key comes up.
        field.setSelectionRange(2, 2);
        field.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowLeft', bubbles: true }));
        deleted('ab', 2, 'deleteContentForward');
        key('z', { ctrlKey: true });
        expect([field.value, field.selectionStart]).toEqual(['abc', 2]);
        key('z', { ctrlKey: true });
        expect(field.value).toBe('abcd');
    });

    it('ADR-0380: Ctrl+Z and Ctrl+Y typed in the editor walk its history, where the browser would ask for no redo', async () => {
        const root = await grid(heard());
        press(root, book, rowY(1));
        await painted();
        key('a');
        await painted();
        typeAtCaret(root, 'bc');
        // The browser asks through beforeinput only while its own history has a step, and the grid's undo left its
        // redo empty: the keys themselves are the history's.
        const undo = key('z', { ctrlKey: true });
        expect([undo.defaultPrevented, editor(root).value]).toEqual([true, 'a']);
        const redo = key('y', { ctrlKey: true });
        expect([redo.defaultPrevented, editor(root).value]).toEqual([true, 'abc']);
        key('z', { ctrlKey: true });
        key('Z', { ctrlKey: true, shiftKey: true });
        expect(editor(root).value).toBe('abc');
    });
});
