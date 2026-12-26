// @vitest-environment happy-dom
// Layer 2 (ADR-0390 section 7): the Cell Editor's Chrome slot, as the core holds it. The box over the cell, the keys
// and the uncommitted text stay the core's (ADR-0010): the contents draw a field in the box, the core reads and
// writes it, and the keyboard owed at the opening is given once the contents hand the field over. The contents here
// are a plain Chrome written against the context alone.
import { afterEach, describe, expect, it } from 'vitest';
import { defined } from '../src/must';
import type { GridEditIntent } from '../src/cells/edit-intent';
import type { CellEditorView, GridCellEditorSlotContext, GridChromeSlot } from '../src/dom/grid-chrome';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
import { cell } from '../src/selection/cell';
import { selectionRange } from '../src/selection/range';
import { editorFieldAttribute, wireCellEditor } from '../src/dom/slot-wiring';
import { mount, painted, q, trades, unmountAll, type Trade } from './grid-harness';

afterEach(unmountAll);

const columns: readonly GridColumn<Trade>[] = [
    { name: 'Book', type: 'text', value: trade => trade.book, width: 120, editable: true },
    {
        name: 'Notional', type: 'number', value: trade => trade.notional, width: 100, editable: true,
        validate: (_row, text) => (Number.isNaN(Number(text)) ? { kind: 'reject', message: `'${text}' is not a number` } : { kind: 'accept' }),
    },
];

interface Drawn {
    readonly contexts: GridCellEditorSlotContext[];
    readonly views: CellEditorView[];
    cleanups: number;
}

/** An editor drawn as one plain field holding the opening text, handed to the core at once, or once `later`
 * resolves, as a framework that renders after the task does. */
function plainEditor(drawn: Drawn, later?: Promise<void>): GridChromeSlot<GridCellEditorSlotContext> {
    return (slot, context) => {
        drawn.contexts.push(context);
        const field = document.createElement('input');
        field.className = 'plain-editor';
        field.defaultValue = context.initialText;
        const stop = context.subscribe(() => { drawn.views.push(context.view()); });
        const draw = (): void => {
            slot.append(field);
            context.takeFocus(field);
        };
        if (later === undefined) draw();
        else void later.then(draw);
        return () => {
            drawn.cleanups += 1;
            stop();
            field.remove();
        };
    };
}

function grid(drawn: Drawn, later?: Promise<void>, options: Partial<GridOptions<Trade>> = {}): {
    readonly root: HTMLElement; readonly edits: GridEditIntent<Trade>[];
} {
    const edits: GridEditIntent<Trade>[] = [];
    const { root, view } = mount<Trade>({
        columns, rows: trades(20), rowHeight: 24, viewportHeight: 480, onEdit: intent => { edits.push(intent); },
        chrome: { cellEditor: plainEditor(drawn, later) }, ...options,
    });
    expect(view.placeSelection(selectionRange(0, 1, 1, 1), cell(0, 1), view.readView().rowSequenceVersion)).toBe(true);
    root.focus();
    return { root, edits };
}

function key(name: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const target = document.activeElement;
    if (target === null) throw new Error('Nothing holds the keyboard.');
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
}

/** Text typed into the field: what the field does with a key the grid leaves to it. */
function typeInto(field: HTMLInputElement, text: string): void {
    field.value += text;
    field.dispatchEvent(new Event('input', { bubbles: true }));
}

function active(): Element {
    const holder = document.activeElement;
    if (holder === null) throw new Error('Nothing holds the keyboard.');
    return holder;
}

const field = (root: HTMLElement): HTMLInputElement => q(root, '.ex-viewport .ex-editor > input.plain-editor') as HTMLInputElement;
const fresh = (): Drawn => ({ contexts: [], views: [], cleanups: 0 });

describe('the Cell Editor\'s slot', () => {
    it('ADR-0010 / ADR-0390: typing opens the editor in the core\'s box, the field takes the keyboard with the caret at its end, and Enter commits what the field holds', async () => {
        const drawn = fresh();
        const { root, edits } = grid(drawn);
        await painted();
        key('1');
        const context = defined(drawn.contexts[0], 'the editor drawn');
        const box = q(root, '.ex-viewport > .ex-editor');
        expect([context.column, context.columnType, context.initialText, context.focusRequest, box.tagName]).toEqual(['Notional', 'number', '1', 1, 'DIV']);
        expect([document.activeElement, field(root).selectionStart]).toEqual([field(root), 1]);
        typeInto(field(root), '25');
        key('Enter');
        await painted();
        expect([edits.map(intent => intent.value), root.querySelector('.ex-editor'), drawn.cleanups]).toEqual([['125'], null, 1]);
    });

    it('ADR-0010 / ADR-0220: contents drawn after the task that opened the editor are handed the keyboard then, and keys typed meanwhile are in their field', async () => {
        let draw: (() => void) | undefined;
        const drawn = fresh();
        const { root, edits } = grid(drawn, new Promise(resolve => { draw = resolve; }));
        await painted();
        key('7');
        expect(root.querySelector('input.plain-editor')).toBeNull();
        defined(draw, 'the draw')();
        await painted();
        expect([document.activeElement, field(root).value]).toEqual([field(root), '7']);
        key('Enter');
        expect(edits.map(intent => intent.value)).toEqual(['7']);
    });

    it('ADR-0051 / ADR-0390: Point writes its Reference into the Chrome\'s field, the contents hear Point as the mode, and typing ends it', async () => {
        const drawn = fresh();
        const { root } = grid(drawn, undefined, {
            pointAt: (text, caret) => text.startsWith('=') && '=+('.includes(text.charAt(caret - 1)),
            referenceText: range => `R${String(range.topRow + 1)}C${String(range.leftColumn + 1)}`,
        });
        await painted();
        key('=');
        const context = defined(drawn.contexts[0], 'the editor drawn');
        key('ArrowDown');
        await painted();
        expect([field(root).value, field(root).selectionStart, context.view().mode, document.activeElement]).toEqual(['=R2C2', 5, 'point', field(root)]);
        expect(drawn.views.at(-1)?.mode).toBe('point');
        typeInto(field(root), '+');
        await painted();
        expect([field(root).value, context.view().mode]).toEqual(['=R2C2+', 'overwrite']);
    });

    it('ADR-0034: a Reject marks the field and describes it by the message, and the contents hear the error; F2 is heard as the mode', async () => {
        const drawn = fresh();
        const { root } = grid(drawn);
        await painted();
        key('a');
        const context = defined(drawn.contexts[0], 'the editor drawn');
        expect(context.view()).toEqual({ mode: 'overwrite', error: undefined, pending: false, lines: false });
        key('Enter');
        await painted();
        expect([field(root).getAttribute('aria-invalid'), field(root).getAttribute('aria-describedby'), document.activeElement])
            .toEqual(['true', q(root, '.ex-message').id, field(root)]);
        expect(drawn.views.at(-1)).toEqual({ mode: 'overwrite', error: '\'a\' is not a number', pending: false, lines: false });
        key('F2');
        expect(context.view().mode).toBe('caret');
        // The Chrome's field carries the core's name and mode as the core's own does (ADR-0580).
        await painted();
        expect([field(root).getAttribute('aria-label')?.endsWith(', row 1'), field(root).getAttribute('aria-description')]).toEqual([true, 'Edit mode']);
        const held = field(root);
        key('Escape');
        await painted();
        expect([root.querySelector('.ex-editor'), drawn.cleanups, document.activeElement === held]).toEqual([null, 1, false]);
    });

    it('ADR-0051: text typed in the Formula Bar is the editor\'s, and shows in the contents\' field', async () => {
        const drawn = fresh();
        const { root } = grid(drawn, undefined, { showFormulaBar: true });
        await painted();
        key('1');
        await painted();
        const bar = q(root, '.ex-formula-bar-text') as HTMLInputElement;
        expect(bar.value).toBe('1');
        typeInto(field(root), '2');
        expect(bar.value).toBe('12');
        bar.value = '345';
        bar.dispatchEvent(new Event('input', { bubbles: true }));
        expect(field(root).value).toBe('345');
    });

    it('ADR-0010 / ADR-0380: a field the contents draw anew is handed what was typed and the keyboard, and takes no input while a commit is pending', async () => {
        let redraw: (() => HTMLInputElement) | undefined;
        let answer: ((verdict: { readonly kind: 'accept' }) => void) | undefined;
        const pendingColumns: readonly GridColumn<Trade>[] = [columns[0] as GridColumn<Trade>, {
            name: 'Notional', type: 'number', value: trade => trade.notional, width: 100, editable: true,
            validate: () => new Promise(resolve => { answer = resolve; }),
        }];
        const { edits } = grid(fresh(), undefined, {
            columns: pendingColumns,
            chrome: {
                cellEditor: (slot, context) => {
                    const draw = (): HTMLInputElement => {
                        const drawn = document.createElement('input');
                        drawn.defaultValue = context.initialText;
                        slot.replaceChildren(drawn);
                        context.takeFocus(drawn);
                        return drawn;
                    };
                    draw();
                    redraw = draw;
                    return () => { slot.replaceChildren(); };
                },
            },
        });
        await painted();
        key('1');
        const first = active() as HTMLInputElement;
        typeInto(first, '23');
        const second = defined(redraw, 'the contents')();
        expect([second.value, active()]).toEqual(['123', second]);
        key('Enter');
        await painted();
        const third = defined(redraw, 'the contents')();
        expect([third.value, third.readOnly, active()]).toEqual(['123', true, third]);
        defined(answer, 'the verdict')({ kind: 'accept' });
        await new Promise(resolve => { setTimeout(resolve, 0); });
        expect(edits.map(intent => intent.value)).toEqual(['123']);
    });

    it('ADR-0390: contents that hand over no text field are named', async () => {
        const { root } = grid(fresh(), undefined, {
            chrome: { cellEditor: (slot, context) => { context.takeFocus(slot); return () => undefined; } },
        });
        await painted();
        expect(() => { key('1'); }).toThrow('takeFocus is handed the field chrome.cellEditor drew, or an element holding it, inside the slot.');
        expect(root.querySelector('.ex-editor')).toBeNull();
    });
});

/** A grid whose editor's contents are drawn by the test, as a Blazor adapter's arrive later than their slot: the editor
 * is opened on the Book of the first row by typing `a`. */
async function editorDrawnLater(edits: GridEditIntent<Trade>[] = []): Promise<{ readonly root: HTMLElement; readonly slot: HTMLElement; readonly context: GridCellEditorSlotContext }> {
    let opened: { readonly slot: HTMLElement; readonly context: GridCellEditorSlotContext } | undefined;
    const { root, view } = mount<Trade>({
        columns, rows: trades(20), rowHeight: 24, viewportHeight: 480, onEdit: intent => { edits.push(intent); },
        chrome: { cellEditor: (slot, context) => { opened = { slot, context }; return () => undefined; } },
    });
    expect(view.placeSelection(selectionRange(0, 0, 1, 1), cell(0, 0), view.readView().rowSequenceVersion)).toBe(true);
    root.focus();
    await painted();
    key('a');
    return { root, ...defined(opened, 'the editor opened') };
}

/** Draws a field of `tag` marked for {@link wireCellEditor} in `slot`, in place of what stood there, and wires it. */
function drawMarked<Tag extends 'input' | 'textarea'>(slot: HTMLElement, context: GridCellEditorSlotContext, tag: Tag, answered: boolean): HTMLElementTagNameMap[Tag] {
    const marked = document.createElement(tag);
    marked.defaultValue = context.initialText;
    marked.setAttribute(editorFieldAttribute, '');
    slot.replaceChildren(marked);
    wireCellEditor(slot, context, answered);
    return marked;
}

describe('the Cell Editor\'s contents wired from their attribute', () => {
    it('ADR-0410 section 2: the marked field is handed to the core and takes the keyboard once; one drawn anew is handed the text and keeps it', async () => {
        const edits: GridEditIntent<Trade>[] = [];
        const { slot, context } = await editorDrawnLater(edits);
        const input = drawMarked(slot, context, 'input', false);
        expect([document.activeElement, input.value]).toEqual([input, 'a']);
        typeInto(input, 'b');
        // Wired again on the same field, as a render that changed only the view is: the keyboard is not asked again, so
        // the caret stays where the user put it.
        input.setSelectionRange(0, 0);
        wireCellEditor(slot, context, true);
        expect([document.activeElement, input.selectionStart]).toEqual([input, 0]);
        const area = drawMarked(slot, context, 'textarea', true);
        expect([document.activeElement, area.value]).toEqual([area, 'ab']);
        key('Enter');
        expect(edits.map(intent => intent.value)).toEqual(['ab']);
    });

    it('ADR-0410 section 5: contents not yet the ones the opening is for take nothing, and the contents that are take the keyboard', async () => {
        const { root, slot, context } = await editorDrawnLater();
        const early = drawMarked(slot, context, 'input', true);
        expect(document.activeElement).not.toBe(early);
        expect(root.contains(document.activeElement)).toBe(true);
        const input = drawMarked(slot, context, 'input', false);
        expect([document.activeElement, input.value]).toEqual([input, 'a']);
    });

    it('ADR-0410 section 2: contents with no marked field, two, or a mark on an element holding the field are refused by name', async () => {
        const { slot, context } = await editorDrawnLater();
        expect(() => wireCellEditor(slot, context)).toThrow('drew 0 fields marked data-ex-editor-field');
        for (const _ of [0, 1]) slot.appendChild(document.createElement('input')).setAttribute(editorFieldAttribute, '');
        expect(() => wireCellEditor(slot, context)).toThrow('drew 2 fields marked data-ex-editor-field');
        const holder = document.createElement('div');
        holder.setAttribute(editorFieldAttribute, '');
        holder.append(document.createElement('input'));
        slot.replaceChildren(holder);
        expect(() => wireCellEditor(slot, context)).toThrow('marked a div with data-ex-editor-field: mark the input or the textarea itself');
    });
});
