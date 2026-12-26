// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a column that says how its cells are written (ADR-0850), in the DOM. A list of choices
// opens with the edit and the marked choice is what is written; a number is read and bounded before the Consumer's
// verdict; a checkbox is written by a press on it or Space, with no editor seen.
import { afterEach, describe, expect, it } from 'vitest';
import type { EditVerdict, GridEditIntent } from '../src/cells/edit-intent';
import type { ColumnEditor } from '../src/dom/column-editor';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
import { defined } from '../src/must';
import { mount, painted, q, unmountAll } from './grid-harness';

interface Order {
    readonly side: string | null;
    readonly quantity: number | null;
    readonly live: boolean | null;
}

const orders: readonly Order[] = [
    { side: 'Buy', quantity: 1200.5, live: true },
    { side: null, quantity: null, live: null },
    { side: 'Short', quantity: 3, live: false },
];

const reject = (message: string): EditVerdict => ({ kind: 'reject', message });

const sides = ['Buy', 'Sell', 'Short', 'Buy to cover'];

function columnsWith(over: { readonly side?: Partial<GridColumn<Order>>; readonly quantity?: Partial<GridColumn<Order>>; readonly live?: Partial<GridColumn<Order>> } = {}): readonly GridColumn<Order>[] {
    return [
        { name: 'Side', type: 'text', value: order => order.side, width: 120, editable: true, editor: { kind: 'choice', choices: sides }, ...over.side },
        {
            name: 'Quantity', type: 'number', value: order => order.quantity, width: 120, editable: true, format: value => `${String(value)} lots`,
            editor: { kind: 'number', min: 0, max: 5000, step: 0.1 }, ...over.quantity,
        },
        { name: 'Live', type: 'boolean', value: order => order.live, width: 120, editable: true, editor: { kind: 'checkbox' }, ...over.live },
    ];
}

function press(root: HTMLElement, row: number, column: number): void {
    for (const name of ['mousedown', 'mouseup']) {
        const event = new MouseEvent(name, { bubbles: true, cancelable: true, button: 0, buttons: name === 'mouseup' ? 0 : 1 });
        Object.defineProperty(event, 'offsetX', { value: (column * 120) + 10 });
        Object.defineProperty(event, 'offsetY', { value: (row * 24) + 5 });
        q(root, '.ex-viewport').dispatchEvent(event);
        if (name === 'mousedown' && !event.defaultPrevented) q(root, '.ex-scroller').focus();
    }
}

function key(name: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init });
    const holder = document.activeElement;
    if (holder === null) throw new Error('Nothing holds the keyboard.');
    holder.dispatchEvent(event);
    return event;
}

function editor(root: HTMLElement): HTMLInputElement {
    const found = q(root, 'input.ex-editor');
    if (!(found instanceof HTMLInputElement)) throw new TypeError('The editor is an input.');
    return found;
}

function write(root: HTMLElement, text: string): void {
    const into = editor(root);
    into.value = text;
    into.setSelectionRange(text.length, text.length);
    into.dispatchEvent(new Event('input', { bubbles: true }));
}

const isOpen = (root: HTMLElement): boolean => root.querySelector('input.ex-editor') !== null;
const labels = (root: HTMLElement): (string | null)[] => [...root.querySelectorAll('.ex-completion-item')].map(item => item.textContent);
const chosen = (root: HTMLElement): string | null | undefined => root.querySelector('.ex-completion-selected')?.textContent;
const boxAt = (root: HTMLElement, row: number): HTMLButtonElement => {
    const found = root.querySelectorAll('.ex-check')[row];
    if (!(found instanceof HTMLButtonElement)) throw new TypeError('A checkbox is a button.');
    return found;
};
const focusOf = (root: HTMLElement): string | null | undefined => root.querySelector('.ex-key-field')?.getAttribute('aria-activedescendant')?.replace(/^.*(?=r\d+c\d+$)/u, '');

type Edit = readonly [column: string, value: string, read: unknown];

async function grid(at: readonly [row: number, column: number], given: Partial<GridOptions<Order>> = {}): Promise<{ readonly root: HTMLElement; readonly edits: Edit[] }> {
    const edits: Edit[] = [];
    const { root } = mount<Order>({
        columns: columnsWith(), rows: orders, rowHeight: 24, viewportHeight: 480,
        onEdit: (intent: GridEditIntent<Order>) => { edits.push([intent.column, intent.value, intent.read]); },
        ...given,
    });
    await painted();
    press(root, at[0], at[1]);
    await painted();
    return { root, edits };
}

afterEach(unmountAll);

describe('A column written from a list of choices (ADR-0850)', () => {
    it('ED-60: F2 opens the whole list with the cell\'s own choice marked, and ↓ then Enter writes the next and moves on', async () => {
        const { root, edits } = await grid([0, 0]);
        key('F2');
        await painted();
        expect([labels(root), chosen(root), editor(root).value]).toEqual([sides, 'Buy', 'Buy']);
        expect(editor(root).getAttribute('aria-activedescendant')).toBe(q(root, '.ex-completion-selected').id);
        key('ArrowDown');
        await painted();
        key('Enter');
        await painted();
        expect(edits).toEqual([['Side', 'Sell', 'Sell']]);
        expect([isOpen(root), root.querySelector('.ex-completion'), focusOf(root)]).toEqual([false, null, 'r1c0']);
    });

    it('ED-61: typing narrows to the choices that begin with it, then those that hold it, and Tab writes the marked one and moves', async () => {
        const { root, edits } = await grid([1, 0]);
        key('s');
        await painted();
        expect([labels(root), chosen(root)]).toEqual([['Sell', 'Short'], 'Sell']);
        write(root, 'co');
        await painted();
        expect([labels(root), chosen(root)]).toEqual([['Buy to cover'], 'Buy to cover']);
        key('Tab');
        await painted();
        expect([edits, focusOf(root)]).toEqual([[['Side', 'Buy to cover', 'Buy to cover']], 'r1c1']);
    });

    it('ED-61: a text that is a choice whole marks that one, before another that begins with it', async () => {
        const { root } = await grid([2, 0]);
        key('b');
        write(root, 'buy to cover');
        await painted();
        expect(chosen(root)).toBe('Buy to cover');
        write(root, 'BUY');
        await painted();
        expect([labels(root), chosen(root)]).toEqual([['Buy', 'Buy to cover'], 'Buy']);
    });

    it('ED-62: a text that is none of the choices is held in the editor with the reason, and nothing is asked of the Consumer', async () => {
        const asked: string[] = [];
        const { root, edits } = await grid([0, 0], { columns: columnsWith({ side: { validate: (_, text) => { asked.push(text); return { kind: 'accept' }; } } }) });
        key('F2');
        write(root, 'Hold');
        await painted();
        expect(root.querySelector('.ex-completion')).toBeNull();
        key('Enter');
        await painted();
        expect([edits, asked, isOpen(root)]).toEqual([[], [], true]);
        expect(q(root, '.ex-message').textContent).toContain('Hold');
    });

    it('ED-62: Escape closes the list and keeps the edit, Alt+↓ shows it again, and an emptied text writes a Blank', async () => {
        const { root, edits } = await grid([0, 0]);
        key('F2');
        await painted();
        key('Escape');
        await painted();
        expect([labels(root), isOpen(root)]).toEqual([[], true]);
        key('ArrowDown', { altKey: true });
        await painted();
        expect(labels(root)).toEqual(sides);
        write(root, '');
        await painted();
        expect([labels(root), chosen(root)]).toEqual([sides, undefined]);
        key('Enter');
        await painted();
        expect(edits).toEqual([['Side', '', null]]);
    });

    it('ED-63: where another text may be written, the list marks nothing until ↓ does, and what was typed is written', async () => {
        const { root, edits } = await grid([0, 0], { columns: columnsWith({ side: { editor: { kind: 'choice', choices: sides, allowOther: true } } }) });
        key('s');
        await painted();
        expect([labels(root), chosen(root)]).toEqual([['Sell', 'Short'], undefined]);
        expect(editor(root).hasAttribute('aria-activedescendant')).toBe(false);
        key('Enter');
        await painted();
        press(root, 0, 0);
        key('s');
        key('ArrowDown');
        await painted();
        expect(chosen(root)).toBe('Sell');
        key('Enter');
        await painted();
        expect(edits).toEqual([['Side', 's', 's'], ['Side', 'Sell', 'Sell']]);
    });

    it('ED-64: a press on a choice writes it, and the Focus stays on its cell', async () => {
        const { root, edits } = await grid([0, 0]);
        key('F2');
        await painted();
        const short = defined(root.querySelectorAll('.ex-completion-item')[2], 'the third choice');
        short.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
        await painted();
        expect([edits, focusOf(root), isOpen(root)]).toEqual([[['Side', 'Short', 'Short']], 'r0c0', false]);
    });

    it('ED-65: choices answered later: a commit made before they come waits for them, and writes what the list then marks', async () => {
        let answer: ((choices: readonly string[]) => void) | undefined;
        const asked: Order[] = [];
        const { root, edits } = await grid([1, 0], {
            columns: columnsWith({
                side: { editor: { kind: 'choice', choices: row => { asked.push(row); return new Promise(resolve => { answer = resolve; }); } } },
            }),
        });
        key('s');
        key('Enter');
        await painted();
        expect([edits, labels(root), isOpen(root)]).toEqual([[], [], true]);
        defined(answer, 'the question')(['Sell', 'Short']);
        await painted();
        await painted();
        expect([edits, asked, focusOf(root)]).toEqual([[['Side', 'Sell', 'Sell']], [orders[1]], 'r2c0']);
    });

    it('ED-65: choices that fail to arrive write nothing and say so, the failure reaches the page, and the next edit asks again', async () => {
        let asked = 0;
        const { root, edits } = await grid([1, 0], {
            columns: columnsWith({ side: { editor: { kind: 'choice', choices: () => { asked += 1; return asked === 1 ? Promise.reject(new Error('down')) : Promise.resolve(sides); } } } }),
        });
        const surfaced: unknown[] = [];
        const hear = (reason: unknown): void => { surfaced.push(reason); };
        process.on('unhandledRejection', hear);
        try {
            key('s');
            key('Enter');
            await new Promise(resolve => { setTimeout(resolve, 0); });
            await painted();
        } finally {
            process.off('unhandledRejection', hear);
        }
        expect([edits, isOpen(root), editor(root).value, surfaced.map(String)]).toEqual([[], true, 's', ['Error: down']]);
        const said = 'The choices for this cell could not be read, so nothing was written. Press Escape and edit the cell again.';
        expect([q(root, '.ex-message').textContent, q(root, '.ex-announce').textContent]).toEqual([said, said]);
        key('Escape');
        await painted();
        key('s');
        key('Enter');
        await painted();
        await painted();
        expect([edits, asked]).toEqual([[['Side', 'Sell', 'Sell']], 2]);
    });

    it('ED-60, ED-62: ↑ marks the choice before, and a second Escape leaves the edit', async () => {
        const { root, edits } = await grid([2, 0]);
        key('F2');
        await painted();
        key('ArrowUp');
        await painted();
        expect(chosen(root)).toBe('Sell');
        key('Escape');
        await painted();
        expect([labels(root), isOpen(root)]).toEqual([[], true]);
        key('Escape');
        await painted();
        expect([isOpen(root), edits]).toEqual([false, []]);
    });

    it('ED-66: a long list holds 200 at once, says how many there are, and holds the marked one', async () => {
        const many = Array.from({ length: 1000 }, (_, i) => `Book ${String(i)}`);
        const { root } = await grid([0, 0], { columns: columnsWith({ side: { value: () => 'Book 700', editor: { kind: 'choice', choices: many } } }) });
        key('F2');
        await painted();
        expect([labels(root).length, chosen(root)]).toEqual([200, 'Book 700']);
        expect(q(root, '.ex-completion-hint').textContent).toMatch(/200.*1,?000/u);
    });
});

describe('A column written as a number (ADR-0850)', () => {
    it('ED-67: the editor opens on the number whole, in the grid\'s culture, and the intent carries it read', async () => {
        const { root, edits } = await grid([0, 1], { locale: 'de-DE' });
        key('F2');
        await painted();
        expect([editor(root).value, editor(root).inputMode]).toEqual(['1200,5', 'decimal']);
        write(root, '1.300,25');
        key('Enter');
        await painted();
        expect(edits).toEqual([['Quantity', '1.300,25', 1300.25]]);
    });

    it.each([['twelve'], ['-1'], ['5001']])('ED-67: %s is held in the editor with the reason, before the Consumer\'s verdict', async text => {
        const { root, edits } = await grid([0, 1], { columns: columnsWith({ quantity: { validate: () => reject('asked') } }) });
        key('F2');
        write(root, text);
        key('Enter');
        await painted();
        expect([edits, isOpen(root)]).toEqual([[], true]);
        expect(q(root, '.ex-message').textContent).not.toBe('asked');
    });

    it('ED-68: ↑ and ↓ step in Edit mode, exactly and within the bounds, and commit and move in Enter mode', async () => {
        const { root, edits } = await grid([2, 1]);
        key('F2');
        for (let i = 0; i < 3; i++) key('ArrowUp');
        expect(editor(root).value).toBe('3.3');
        write(root, '0.05');
        key('ArrowDown');
        expect(editor(root).value).toBe('0');
        write(root, 'x');
        key('ArrowDown');
        expect(editor(root).value).toBe('x');
        key('Escape');
        await painted();
        press(root, 1, 1);
        key('7');
        key('ArrowDown');
        await painted();
        expect([edits, focusOf(root)]).toEqual([[['Quantity', '7', 7]], 'r2c1']);
    });
});

describe('A number stepped to its largest (ADR-0850)', () => {
    it('ED-68: ↑ stops at max', async () => {
        const { root } = await grid([2, 1]);
        key('F2');
        write(root, '4999.95');
        key('ArrowUp');
        expect(editor(root).value).toBe('5000');
        key('ArrowUp');
        expect(editor(root).value).toBe('5000');
    });
});

describe('A column of checkboxes (ADR-0850)', () => {
    it('ED-69: each cell paints its checkbox, a Blank as neither, and is named by its value', async () => {
        const { root } = await grid([0, 0]);
        expect([0, 1, 2].map(row => boxAt(root, row).getAttribute('aria-checked'))).toEqual(['true', 'mixed', 'false']);
        expect(boxAt(root, 0).closest('[role="gridcell"]')?.getAttribute('aria-label')).toBe('True');
    });

    it('ED-69: a press writes the opposite and puts the Focus in the cell; Space writes the opposite too', async () => {
        const { root, edits } = await grid([0, 0]);
        for (const name of ['mousedown', 'mouseup', 'click']) boxAt(root, 0).dispatchEvent(new MouseEvent(name, { bubbles: true, cancelable: true, button: 0 }));
        await painted();
        expect([edits, focusOf(root), isOpen(root)]).toEqual([[['Live', 'false', false]], 'r0c2', false]);
        key('ArrowDown');
        key(' ');
        await painted();
        expect([edits[1], focusOf(root)]).toEqual([['Live', 'true', true], 'r1c2']);
    });

    it('ED-70: neither F2, a typed character nor a double click opens an editor', async () => {
        const { root } = await grid([0, 2]);
        key('F2');
        key('x');
        await painted();
        const twice = new MouseEvent('dblclick', { bubbles: true, cancelable: true, button: 0 });
        Object.defineProperty(twice, 'offsetX', { value: 250 });
        Object.defineProperty(twice, 'offsetY', { value: 5 });
        q(root, '.ex-viewport').dispatchEvent(twice);
        await painted();
        expect(isOpen(root)).toBe(false);
    });

    // The answer to an intent given later, as every answer of .NET's is: the gesture that made the commit was taken again,
    // and a box pressed or spaced was written back and forth without end.
    it.each(['a press', 'Space', 'a press on a choice'])('ED-64, ED-69: %s writes once, however late the Consumer answers', async gesture => {
        const heard: Edit[] = [];
        const { root } = await grid([1, gesture === 'a press on a choice' ? 0 : 2], {
            onEdit: async intent => { heard.push([intent.column, intent.value, intent.read]); await Promise.resolve(); },
        });
        if (gesture === 'Space') key(' ');
        else if (gesture === 'a press') boxAt(root, 1).click();
        else {
            key('F2');
            await painted();
            defined(root.querySelectorAll('.ex-completion-item')[2], 'the third choice')
                .dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
        }
        for (let turn = 0; turn < 5; turn++) await painted();
        expect([heard.length, isOpen(root)]).toEqual([1, false]);
    });

    it('ED-70: while the Consumer\'s answer is out no field is seen over the box, and a Reject leaves the editor with its message', async () => {
        let answer: (() => void) | undefined;
        const { root } = await grid([0, 2], {
            columns: columnsWith({ live: { validate: () => new Promise(resolve => { answer = () => { resolve(reject('Closed for the day.')); }; }) } }),
        });
        key(' ');
        await painted();
        expect(editor(root).classList.contains('ex-editor-unseen')).toBe(true);
        defined(answer, 'the question')();
        await painted();
        await painted();
        expect([editor(root).classList.contains('ex-editor-unseen'), q(root, '.ex-message').textContent]).toEqual([false, 'Closed for the day.']);
        expect(document.activeElement).toBe(editor(root));
    });

    it('ADR-0520: a row that takes no write paints its box disabled, and Space tells the Consumer', async () => {
        const told: unknown[] = [];
        const { root, edits } = await grid([0, 2], {
            columns: columnsWith({ live: { editable: row => row.live !== true } }), onEditNotOpened: at => { told.push(at); },
        });
        expect([boxAt(root, 0).disabled, boxAt(root, 1).disabled]).toEqual([true, false]);
        key(' ');
        await painted();
        expect([edits, told.length]).toEqual([[], 1]);
    });
});

const declared = (editorOf: unknown, type: GridColumn<Order>['type'] = 'text', editable = true): (() => unknown) => () => mount<Order>({
    columns: [{ name: 'A', type, value: () => null, editable, editor: editorOf as ColumnEditor<Order> }], rows: orders, rowHeight: 24, viewportHeight: 480,
});

describe('What a column may declare (ADR-0850)', () => {
    it('refuses by name an editor that could not work', () => {
        expect(declared({ kind: 'choice', choices: ['a', 'a'] })).toThrow(/twice/u);
        expect(declared({ kind: 'choice', choices: [''] })).toThrow(/not empty/u);
        expect(declared({ kind: 'slider' })).toThrow(/ADR-0850/u);
        expect(declared({ kind: 'checkbox' })).toThrow(/a boolean column/u);
        expect(declared({ kind: 'number', min: 2, max: 1 }, 'number')).toThrow(/above its max/u);
        expect(declared({ kind: 'number', step: 0 }, 'number')).toThrow(/above zero/u);
        expect(declared({ kind: 'choice', choices: ['a'] }, 'text', false)).toThrow(/not editable/u);
    });
});
