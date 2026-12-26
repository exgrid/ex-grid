// @vitest-environment happy-dom
// Layer 2 (ADR-0350 section 13): a text of lines edited (ADR-0879). It opens in a text area, in the Cell Editor and in the
// Formula Bar, which keep its line breaks; Alt+Enter adds one; the editor stands as tall as its text by the core's own
// count; and a Chrome that draws an input loses no break.
// Every character is 10px wide here and the padding 8px, so a column of 117px holds ten characters; a line is 20px.
import { afterEach, describe, expect, it } from 'vitest';
import type { GridEditIntent } from '../src/cells/edit-intent';
import { CellTextMetrics } from '../src/columns/cell-text-metrics';
import type { GridCellEditorSlotContext, GridChromeSlot, GridFormulaBarTextSlotContext } from '../src/dom/grid-chrome';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
import { keyDefault } from '../src/dom/pending-commit';
import { cell } from '../src/selection/cell';
import { selectionRange } from '../src/selection/range';
import { mount, painted, q, unmountAll } from './grid-harness';

afterEach(unmountAll);

interface Note { readonly id: number; readonly plain: string; readonly note: string }

const columns: readonly GridColumn<Note>[] = [
    { name: 'Id', type: 'number', value: row => row.id, width: 60, editable: true },
    { name: 'Plain', type: 'text', value: row => row.plain, width: 117, editable: true },
    { name: 'Note', type: 'text', value: row => row.note, width: 117, wrap: true, editable: true },
];

const rows: readonly Note[] = [
    { id: 0, plain: 'one\r\ntwo', note: 'aaaa bbbb cccc' },
    { id: 1, plain: 'short', note: 'short' },
    ...Array.from({ length: 20 }, (_, i) => ({ id: i + 2, plain: '', note: '' })),
];

function grid(options: Partial<GridOptions<Note>> = {}): {
    readonly root: HTMLElement; readonly edits: GridEditIntent<Note>[]; readonly focusOn: (row: number, column: number) => void;
} {
    const edits: GridEditIntent<Note>[] = [];
    const { root, view } = mount<Note>({
        columns, rows, cellMetrics: new CellTextMetrics({ digitWidthPx: 10, cellHorizontalPaddingPx: 8 }), viewportWidth: 600, viewportHeight: 228,
        showSelectionSummary: false, showFormulaBar: true, onEdit: intent => { edits.push(intent); }, ...options,
    });
    root.focus();
    return {
        root, edits,
        focusOn: (row, column) => { expect(view.placeSelection(selectionRange(row, column, 1, 1), cell(row, column), view.readView().rowSequenceVersion)).toBe(true); },
    };
}

function key(name: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
}

const editor = (root: HTMLElement): HTMLElement => q(root, '.ex-viewport .ex-editor');
const area = (root: HTMLElement): HTMLTextAreaElement => q(root, '.ex-viewport textarea.ex-editor') as HTMLTextAreaElement;
const bar = (root: HTMLElement): HTMLInputElement | HTMLTextAreaElement => q(root, '.ex-formula-bar-text') as HTMLInputElement | HTMLTextAreaElement;

function type(field: HTMLInputElement | HTMLTextAreaElement, text: string): void {
    field.value = text;
    field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
}

// A plain Chrome that has never heard of lines: an input in each of its slots, its text as the context gives it.
const inputEditor: GridChromeSlot<GridCellEditorSlotContext> = (slot, context) => {
    const field = document.createElement('input');
    field.defaultValue = context.initialText;
    slot.append(field);
    context.takeFocus(field);
    return () => { field.remove(); };
};
const barOf = (element: 'input' | 'textarea'): GridChromeSlot<GridFormulaBarTextSlotContext> => (slot, context) => {
    const field = document.createElement(element);
    slot.append(field);
    context.takeField(field);
    return () => { field.remove(); };
};

describe('A text of lines, edited (ADR-0879)', () => {
    it('ADR-0879: a text with line breaks is edited in a text area, and committed with them', async () => {
        const { root, edits, focusOn } = grid();
        focusOn(0, 1);
        key('F2');
        await painted();
        expect(area(root).value).toBe('one\ntwo');
        expect(area(root).classList.contains('ex-editor-lines')).toBe(true);
        area(root).setSelectionRange(7, 7);
        type(area(root), 'one\ntwo!');
        key('Enter');
        expect(edits.map(edit => edit.value)).toEqual(['one\ntwo!']);
    });

    it('ADR-0879: a cell that takes no lines is edited in an input, and Alt+Enter is not the grid\'s there', async () => {
        const { root, edits, focusOn } = grid();
        focusOn(1, 1);
        key('F2');
        await painted();
        expect(editor(root).tagName).toBe('INPUT');
        expect(editor(root).classList.contains('ex-editor-lines')).toBe(false);
        expect(key('Enter', { altKey: true }).defaultPrevented).toBe(false);
        expect(edits).toEqual([]);
        key('Escape');
        // A number in the row of a wrapped cell is one line too.
        focusOn(1, 0);
        key('F2');
        await painted();
        expect(editor(root).tagName).toBe('INPUT');
    });

    it('ADR-0879 / ADR-0850: a choice in a wrapped column is one line, its list under it, and a value of lines keeps them', async () => {
        const chosen: readonly GridColumn<Note>[] = columns.map(column => (column.name === 'Note'
            ? { ...column, editor: { kind: 'choice', choices: ['short', 'long'], allowOther: true } } : column));
        const { root, focusOn } = grid({ columns: chosen, rows: [{ id: 0, plain: '', note: 'one\ntwo' }, ...rows.slice(1)] });
        focusOn(1, 2);
        key('F2');
        await painted();
        expect(editor(root).tagName).toBe('INPUT');
        key('Escape');
        focusOn(0, 2);
        key('F2');
        await painted();
        expect(area(root).value).toBe('one\ntwo');
    });

    it('ADR-0879: Alt+Enter breaks the line, and Enter still commits', async () => {
        const { root, edits, focusOn } = grid();
        focusOn(1, 2);
        key('F2');
        area(root).setSelectionRange(2, 2);
        expect(key('Enter', { altKey: true }).defaultPrevented).toBe(true);
        await painted();
        expect(area(root).value).toBe('sh\nort');
        expect(bar(root).value).toBe('sh\nort');
        // One step of the edit's own history (ADR-0380).
        key('z', { ctrlKey: true });
        expect(area(root).value).toBe('short');
        key('y', { ctrlKey: true });
        key('Enter');
        expect(edits.map(edit => edit.value)).toEqual(['sh\nort']);
        expect(root.querySelector('.ex-viewport .ex-editor')).toBe(null);
    });

    it('ADR-0879: the editor is as tall as its text, counted by the core, and grows as it is typed in', async () => {
        const { root, focusOn } = grid();
        focusOn(1, 2);
        key('F2');
        await painted();
        expect([area(root).style.height, area(root).style.getPropertyValue('--ex-line-pitch'), area(root).style.getPropertyValue('--ex-lines-top')]).toEqual(['28px', '20px', '4px']);
        type(area(root), 'aaaa bbbb cccc dddd eeee');
        await painted();
        expect(area(root).style.height).toBe('68px');
        type(area(root), 'aaaa\n');
        await painted();
        expect(area(root).style.height).toBe('48px');
    });

    it('ADR-0879: past the bottom edge it grows up, and past the Viewport it scrolls', async () => {
        const { root, focusOn } = grid();
        // The header and the bar leave 172 px: row 0 is 48 tall, and row 4 starts at 48 + 3 × 28.
        focusOn(4, 2);
        key('F2');
        type(area(root), 'a\nb\nc');
        await painted();
        expect([area(root).style.height, area(root).style.marginTop]).toEqual(['68px', '-28px']);
        type(area(root), 'a\nb\nc\nd\ne\nf\ng\nh\ni\nj\nk');
        await painted();
        expect([area(root).style.height, area(root).style.marginTop]).toEqual(['172px', '-132px']);
    });

    it('ADR-0879 / ADR-0051: the Formula Bar shows a text of lines in a text area, and one in a line in an input', async () => {
        const { root, edits, focusOn } = grid();
        focusOn(0, 1);
        await painted();
        expect([bar(root).tagName, bar(root).value]).toEqual(['TEXTAREA', 'one\ntwo']);
        bar(root).focus();
        await painted();
        expect(area(root).value).toBe('one\ntwo');
        type(bar(root), 'one\ntwo\nthree');
        expect(area(root).value).toBe('one\ntwo\nthree');
        key('Enter');
        expect(edits.map(edit => edit.value)).toEqual(['one\ntwo\nthree']);
        focusOn(1, 1);
        await painted();
        expect([bar(root).tagName, bar(root).value]).toEqual(['INPUT', 'short']);
    });

    it('ADR-0879 / ADR-0700: in the editing dialog Enter breaks the line, and OK commits', async () => {
        const { root, edits } = grid({ showFormulaBar: false });
        await painted();
        // Two taps on row 1's Note, past Id and Plain, under a row of 48.
        for (const time of [1000, 1160]) {
            for (const [name, after] of [['pointerdown', 0], ['pointerup', 40]] as const) {
                const event = new PointerEvent(name, { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 1, clientX: 200, clientY: 60, button: 0 });
                for (const [fact, value] of Object.entries({ offsetX: 200, offsetY: 60, timeStamp: time + after })) Object.defineProperty(event, fact, { value });
                q(root, '.ex-viewport').dispatchEvent(event);
            }
        }
        await painted();
        const field = q(root, '.ex-edit-dialog-field > textarea.ex-editor') as HTMLTextAreaElement;
        expect([field.value, field.classList.contains('ex-editor-lines'), field.getAttribute('style')]).toEqual(['short', true, null]);
        expect(key('Enter').defaultPrevented).toBe(true);
        expect([field.value, edits]).toEqual(['short\n', []]);
        q(root, '.ex-edit-dialog-actions button:last-child').click();
        expect(edits.map(edit => edit.value)).toEqual(['short\n']);
    });

    it('ADR-0879 / ADR-0390: a Chrome\'s input shows the lines in one, and commits them as they are, typed in or not', async () => {
        const { root, edits, focusOn } = grid({ chrome: { cellEditor: inputEditor, formulaBarText: barOf('input') } });
        focusOn(0, 1);
        await painted();
        expect((q(root, '.ex-formula-bar-text > input') as HTMLInputElement).value).toBe('one two');
        key('F2');
        await painted();
        const field = q(root, '.ex-viewport .ex-editor > input') as HTMLInputElement;
        expect(field.value).toBe('one two');
        key('Enter');
        focusOn(0, 1);
        key('F2');
        // Typed in, the break it shows as a space is still a break.
        type(q(root, '.ex-viewport .ex-editor > input') as HTMLInputElement, 'one two!');
        type(q(root, '.ex-viewport .ex-editor > input') as HTMLInputElement, 'One two!');
        key('Enter');
        expect(edits.map(edit => edit.value)).toEqual(['one\ntwo', 'One\ntwo!']);
    });

    it('ADR-0879: lines pasted into a Chrome\'s text area in the bar are one line where the cell takes one', async () => {
        const { root, edits, focusOn } = grid({ chrome: { cellEditor: inputEditor, formulaBarText: barOf('textarea') } });
        focusOn(1, 1);
        await painted();
        const field = q(root, '.ex-formula-bar-text > textarea') as HTMLTextAreaElement;
        field.focus();
        field.value = 'a\nb rest';
        field.setSelectionRange(3, 3);
        field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
        expect([field.value, field.selectionStart]).toEqual(['a b rest', 3]);
        key('Enter');
        expect(edits.map(edit => edit.value)).toEqual(['a b rest']);
    });

    it('ADR-0879 / ADR-0390: a Chrome is told whether to draw lines', () => {
        const told: boolean[] = [];
        const { focusOn } = grid({
            chrome: {
                cellEditor: (slot, context) => {
                    told.push(context.view().lines);
                    const field = document.createElement(context.view().lines ? 'textarea' : 'input');
                    slot.append(field);
                    context.takeFocus(field);
                    return () => { field.remove(); };
                },
            },
        });
        for (const [row, column] of [[0, 1], [1, 1], [1, 2]] as const) {
            focusOn(row, column);
            key('F2');
            key('Escape');
        }
        expect(told).toEqual([true, false, true]);
    });

    it('ADR-0879 / ADR-0380: Home and End held behind a pending commit reach the ends of the line the text breaks, and with Ctrl the text\'s', () => {
        const field = document.createElement('textarea');
        field.value = 'one\ntwo\nthree';
        const reached = (at: number, name: string, init: KeyboardEventInit = {}): number => {
            field.setSelectionRange(at, at);
            expect(keyDefault(field, new KeyboardEvent('keydown', { key: name, ...init }), false)).toBe('done');
            return field.selectionStart;
        };
        expect([reached(5, 'Home'), reached(5, 'End'), reached(4, 'Home'), reached(9, 'End'), reached(0, 'Home')]).toEqual([4, 7, 4, 13, 0]);
        expect([reached(5, 'Home', { ctrlKey: true }), reached(5, 'End', { ctrlKey: true })]).toEqual([0, 13]);
    });

    describe('Alt+Enter where the Consumer wraps the cell that takes a break (ADR-0873)', () => {
        it('ADR-0873: the editor of one line becomes one of lines, with the caret after the break and the keyboard still in it', async () => {
            const { root, edits, focusOn } = grid({ breaksLines: true });
            focusOn(1, 1);
            key('F2');
            await painted();
            const input = editor(root) as HTMLInputElement;
            input.setSelectionRange(2, 3);
            expect(key('Enter', { altKey: true }).defaultPrevented).toBe(true);
            const field = area(root);
            expect([field.value, field.classList.contains('ex-editor-lines'), document.activeElement === field, input.isConnected]).toEqual(['sh\nrt', true, true, false]);
            expect(root.querySelectorAll('.ex-viewport .ex-editor')).toHaveLength(1);
            expect(bar(root).value).toBe('sh\nrt');
            await painted();
            // Two lines of 20px in a row of 28: the editor is a pitch taller than its cell.
            expect(field.style.height).toBe('48px');
            type(field, 'sh\nrt!');
            await painted();
            expect(area(root)).toBe(field);
            key('Enter');
            expect(edits.map(edit => edit.value)).toEqual(['sh\nrt!']);
        });

        it('ADR-0873 / ADR-0380: the break is undone as one step, in the editor of lines', async () => {
            const { root, focusOn } = grid({ breaksLines: true });
            focusOn(1, 1);
            key('F2');
            key('Enter', { altKey: true });
            key('Enter', { altKey: true });
            expect(area(root).value).toBe('short\n\n');
            key('z', { ctrlKey: true });
            key('z', { ctrlKey: true });
            await painted();
            expect(area(root).value).toBe('short');
        });

        it('ADR-0873 / ADR-0051: typed in the Formula Bar, the bar\'s own field takes the break and keeps the keyboard', async () => {
            const { root, edits, focusOn } = grid({ breaksLines: true });
            focusOn(1, 1);
            await painted();
            const input = bar(root);
            input.focus();
            input.setSelectionRange(5, 5);
            key('Enter', { altKey: true });
            const field = bar(root);
            expect([field.tagName, field.value, document.activeElement === field, input.isConnected]).toEqual(['TEXTAREA', 'short\n', true, false]);
            expect(area(root).value).toBe('short\n');
            await painted();
            expect(bar(root)).toBe(field);
            key('Enter');
            expect(edits.map(edit => edit.value)).toEqual(['short\n']);
        });

        it('ADR-0873 / ADR-0390: a Chrome is told in the turn of the key, and its text area goes on where its input stood', async () => {
            let drawn = 0;
            const either: GridChromeSlot<GridCellEditorSlotContext> = (slot, context) => {
                let field: HTMLInputElement | HTMLTextAreaElement | undefined;
                const draw = (): void => {
                    const made = document.createElement(context.view().lines ? 'textarea' : 'input');
                    if (made.tagName === field?.tagName) return;
                    drawn += 1;
                    if (field === undefined) slot.append(made);
                    else field.replaceWith(made);
                    field = made;
                    context.takeFocus(made);
                };
                draw();
                return context.subscribe(draw);
            };
            const { root, edits, focusOn } = grid({ breaksLines: true, chrome: { cellEditor: either } });
            focusOn(1, 1);
            key('F2');
            await painted();
            (q(root, '.ex-viewport .ex-editor > input') as HTMLInputElement).setSelectionRange(2, 2);
            key('Enter', { altKey: true });
            const field = q(root, '.ex-viewport .ex-editor > textarea') as HTMLTextAreaElement;
            expect([drawn, field.value, field.selectionStart, document.activeElement === field]).toEqual([2, 'sh\nort', 3, true]);
            key('Enter');
            expect(edits.map(edit => edit.value)).toEqual(['sh\nort']);
        });

        it('ADR-0873, the spine\'s sixth rule: what is typed before a Chrome has drawn its text area keeps the break', () => {
            const { root, edits, focusOn } = grid({ breaksLines: true, chrome: { cellEditor: inputEditor } });
            focusOn(1, 1);
            key('F2');
            key('Enter', { altKey: true });
            const field = q(root, '.ex-viewport .ex-editor > input') as HTMLInputElement;
            expect(field.value).toBe('short ');
            type(field, 'short x');
            key('Enter');
            expect(edits.map(edit => edit.value)).toEqual(['short\nx']);
        });

        it('ADR-0873: a grid that does not say so takes nothing from the key, and one that says anything else is refused', async () => {
            const { root, focusOn } = grid();
            focusOn(1, 1);
            key('F2');
            await painted();
            key('Enter', { altKey: true });
            expect((editor(root) as HTMLInputElement).value).toBe('short');
            expect(() => grid({ breaksLines: 'yes' as unknown as boolean })).toThrow('breaksLines is true or false (ADR-0873).');
        });
    });
});
