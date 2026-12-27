// @vitest-environment happy-dom
// Layer 2: choosing a Reference by touch (ADR-0045 Q14/Q21, ADR-0700 section 12). Where the grid points, the editing
// dialog offers Select cells while a Reference can go at the caret. Its stage keeps the same edit open, the Focus on
// its cell and the keyboard in its field, which asks for no software keyboard; a tap points at a cell, the outline's
// handle extends it, and nothing else a touch makes opens meanwhile. Done goes back to the edit with the Reference
// written; Cancel and Escape put back the text and caret the stage began with, and the edit goes on (RT-9).
import { afterEach, describe, expect, it } from 'vitest';
import { defined } from '../src/must';
import type { GridColumn } from '../src/dom/grid-column';
import type { SelectionRange } from '../src/selection/range';
import { touchParameters } from '../src/dom/touch-gestures';
import { mount, painted, q, styleOf, trades, unmountAll, type Told, type Trade } from './grid-harness';

const columns: readonly GridColumn<Trade>[] = [
    { name: 'Book', type: 'text', value: trade => trade.book, width: 120, editable: true },
    { name: 'Notional', type: 'number', value: trade => trade.notional, width: 100, editable: true },
    { name: 'Desk', type: 'text', value: trade => trade.book, width: 100, editable: true },
];

// As a Sheet names cells: a column letter from A, a row number from 1.
const cellName = (row: number, column: number): string => `${String.fromCharCode(65 + column)}${String(row + 1)}`;
const referenceText = (range: SelectionRange): string => (range.rowCount === 1 && range.columnCount === 1
    ? cellName(range.topRow, range.leftColumn)
    : `${cellName(range.topRow, range.leftColumn)}:${cellName(range.topRow + range.rowCount - 1, range.leftColumn + range.columnCount - 1)}`);
// A Reference can go after `=`, an operator, `(` or `,` in a Formula.
const pointAt = (text: string, caret: number): boolean => text.startsWith('=') && '=+-*/(,'.includes(text.charAt(caret - 1));

const rowY = (row: number): number => (row * 24) + 5;
const columnX = (column: number): number => (column === 0 ? 10 : 30 + (column * 100));

let time = 1000;

function touch(root: HTMLElement, kind: string, x: number, y: number, target?: Element, client?: { readonly x: number; readonly y: number }): void {
    const event = new PointerEvent(kind, {
        bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 7, clientX: client?.x ?? x, clientY: client?.y ?? y, button: 0,
    });
    Object.defineProperty(event, 'offsetX', { value: x });
    Object.defineProperty(event, 'offsetY', { value: y });
    Object.defineProperty(event, 'timeStamp', { value: time });
    (target ?? q(root, '.ex-viewport')).dispatchEvent(event);
}
function mouse(root: HTMLElement, kind: 'mousedown' | 'mouseup', x: number, y: number): MouseEvent {
    const event = new MouseEvent(kind, { bubbles: true, cancelable: true, button: 0, buttons: kind === 'mouseup' ? 0 : 1 });
    Object.defineProperty(event, 'offsetX', { value: x });
    Object.defineProperty(event, 'offsetY', { value: y });
    q(root, '.ex-viewport').dispatchEvent(event);
    return event;
}
// A tap on a cell, as the browser makes one: the touch, then its compatibility press.
function tap(root: HTMLElement, row: number, column: number): MouseEvent {
    time += 1000;
    touch(root, 'pointerdown', columnX(column), rowY(row));
    time += 40;
    touch(root, 'pointerup', columnX(column), rowY(row));
    const down = mouse(root, 'mousedown', columnX(column), rowY(row));
    mouse(root, 'mouseup', columnX(column), rowY(row));
    return down;
}
function doubleTap(root: HTMLElement, row: number, column: number): void {
    time += 1000;
    for (let i = 0; i < 2; i++) {
        time += 120;
        touch(root, 'pointerdown', columnX(column), rowY(row));
        time += 40;
        touch(root, 'pointerup', columnX(column), rowY(row));
    }
}

const dialog = (root: HTMLElement): HTMLElement | null => root.querySelector<HTMLElement>(':scope > .ex-edit-dialog');
const field = (root: HTMLElement): HTMLInputElement => q(root, '.ex-edit-dialog-field > input.ex-editor') as HTMLInputElement;
const buttons = (root: HTMLElement): string[] => [...q(root, ':scope > .ex-edit-dialog').querySelectorAll<HTMLButtonElement>('button')]
    .map(found => (found.disabled ? `${found.textContent} (disabled)` : found.textContent));
const button = (root: HTMLElement, name: string): HTMLButtonElement =>
    defined([...root.querySelectorAll<HTMLButtonElement>('.ex-edit-dialog button')].find(found => found.textContent === name), name);
const handle = (root: HTMLElement): HTMLElement | null => root.querySelector<HTMLElement>('.ex-viewport > .ex-selection > .ex-selection-handle');
function handleBox(root: HTMLElement): { readonly left: number; readonly top: number } {
    const found = /left: (-?[\d.]+)px; top: (-?[\d.]+)px/u.exec(String(styleOf(defined(handle(root), 'the handle'))));
    if (found === null) throw new Error('The handle has no place.');
    return { left: Number(found[1]), top: Number(found[2]) };
}

// Typed at the caret, as the field types a character the grid leaves to it.
function type(root: HTMLElement, text: string): void {
    const typed = field(root);
    const at = typed.selectionStart ?? typed.value.length;
    typed.setRangeText(text, at, typed.selectionEnd ?? at, 'end');
    typed.dispatchEvent(new Event('input', { bubbles: true }));
}

interface Mounted {
    readonly root: HTMLElement;
    readonly told: Told;
    readonly edits: unknown[];
}

// A grid that points, with an edit open by touch on Book, row 6, its text `=` typed, and the visual viewport reported.
async function opened(points = true): Promise<Mounted> {
    const edits: unknown[] = [];
    const { root, told } = mount<Trade>({
        columns, rows: trades(40), rowHeight: 24, viewportHeight: 320, viewportWidth: 720, onEdit: edit => { edits.push(edit); },
        ...(points ? { pointAt, referenceText } : {}),
    }, { finely: false });
    await painted();
    doubleTap(root, 5, 0);
    await painted();
    told.visualMoved({ left: 0, top: 0, width: 412, height: 800 });
    field(root).value = '';
    return { root, told, edits };
}

afterEach(unmountAll);

describe('choosing a Reference by touch (ADR-0700 section 12)', () => {
    it('ADR-0045 Q14: where the grid points, the dialog offers Select cells, on only while a Reference can go at the caret', async () => {
        expect.hasAssertions();
        const { root } = await opened();
        type(root, 'x');
        await painted();
        expect(buttons(root)).toEqual(['Select cells (disabled)', 'Cancel', 'OK']);
        field(root).value = '';
        type(root, '=');
        await painted();
        expect(buttons(root)).toEqual(['Select cells', 'Cancel', 'OK']);
        unmountAll();
        const { root: plain } = await opened(false);
        expect(buttons(plain)).toEqual(['Cancel', 'OK']);
    });

    it('RT-9: the stage keeps the same edit and the keyboard in its field, asks for no software keyboard, and stands across the bottom', async () => {
        expect.hasAssertions();
        const { root } = await opened();
        type(root, '=');
        button(root, 'Select cells').click();
        await painted();
        const shown = q(root, ':scope > .ex-edit-dialog');
        expect([shown.getAttribute('data-ex-stage'), shown.querySelector('.ex-edit-dialog-title')?.textContent, buttons(root), styleOf(shown)]).toEqual([
            'point', 'Tap a cell, or drag its handle over a range', ['Cancel', 'Done'],
            'position: fixed; left: 8px; top: 792px; transform: translateY(-100%); width: 396px',
        ]);
        expect([document.activeElement === field(root), field(root).getAttribute('inputmode'), field(root).value]).toEqual([true, 'none', '=']);
    });

    it('RT-9: an edit opened in the lower half of what the screen shows has the stage across the top instead, clear of the cells about it', async () => {
        expect.hasAssertions();
        const { root, told } = await opened();
        // The double tap was made 125 px down; a visual viewport 200 px tall puts that in its lower half.
        told.visualMoved({ left: 0, top: 0, width: 412, height: 200 });
        type(root, '=');
        button(root, 'Select cells').click();
        await painted();
        expect(styleOf(q(root, ':scope > .ex-edit-dialog'))).toBe('position: fixed; left: 8px; top: 8px; width: 396px; max-height: 184px');
    });

    it('RT-9: a tap points at its cell and commits nothing; the outline\'s handle extends it; Done goes back to the edit, which OK commits', async () => {
        expect.hasAssertions();
        const { root, edits } = await opened();
        type(root, '=');
        button(root, 'Select cells').click();
        await painted();
        const down = tap(root, 1, 1);
        await painted();
        expect([down.defaultPrevented, field(root).value, edits.length, dialog(root)?.getAttribute('data-ex-stage')]).toEqual([true, '=B2', 0, 'point']);
        // The handle on the outline's corner (220, 48), its box a grab wide around it.
        const box = handleBox(root);
        expect(box).toEqual({ left: 200, top: 28 });
        touch(root, 'pointerdown', 20, 20, q(root, '.ex-viewport > .ex-selection > .ex-selection-handle'), { x: box.left + 20, y: box.top + 20 });
        touch(root, 'pointermove', 220, 97);
        touch(root, 'pointerup', 220, 97);
        await painted();
        expect([field(root).value, edits.length]).toEqual(['=B2:B4', 0]);
        button(root, 'Done').click();
        await painted();
        expect([dialog(root)?.hasAttribute('data-ex-stage'), buttons(root), field(root).getAttribute('inputmode'), document.activeElement === field(root)])
            .toEqual([false, ['Select cells', 'Cancel', 'OK'], null, true]);
        expect(q(root, ':scope > .ex-edit-dialog').querySelector('.ex-edit-dialog-title')?.textContent).toBe('Book, row 6');
        expect(styleOf(q(root, ':scope > .ex-edit-dialog'))).toBe('position: fixed; left: 8px; top: 8px; width: 396px; max-height: 784px');
        type(root, '+1');
        button(root, 'OK').click();
        await painted();
        expect([edits.length, dialog(root)]).toEqual([1, null]);
    });

    it('ADR-0045 Q21: Cancel puts back the text and caret the stage began with, and the edit goes on in its dialog', async () => {
        expect.hasAssertions();
        const { root, edits } = await opened();
        type(root, '=SUM(');
        button(root, 'Select cells').click();
        tap(root, 2, 1);
        tap(root, 3, 2);
        await painted();
        expect(field(root).value).toBe('=SUM(C4');
        button(root, 'Cancel').click();
        await painted();
        expect([field(root).value, field(root).selectionStart, field(root).getAttribute('inputmode'), buttons(root), edits.length])
            .toEqual(['=SUM(', 5, null, ['Select cells', 'Cancel', 'OK'], 0]);
        expect(root.querySelector('.ex-viewport .ex-point')).toBeNull();
    });

    it('ADR-0045 Q21: Escape ends the stage as its Cancel does, and only the stage', async () => {
        expect.hasAssertions();
        const { root } = await opened();
        type(root, '=');
        button(root, 'Select cells').click();
        tap(root, 1, 1);
        field(root).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        await painted();
        expect([field(root).value, dialog(root)?.hasAttribute('data-ex-stage'), buttons(root)]).toEqual(['=', false, ['Select cells', 'Cancel', 'OK']]);
    });

    it('RT-9: while the stage stands a long press opens no menu and a double tap opens no edit: both point, as a tap does', async () => {
        expect.hasAssertions();
        const { root, told, edits } = await opened();
        type(root, '=');
        button(root, 'Select cells').click();
        time += 1000;
        touch(root, 'pointerdown', columnX(1), rowY(4));
        told.clock.pass(touchParameters.longPressMs);
        time += 600;
        touch(root, 'pointerup', columnX(1), rowY(4));
        await painted();
        expect([root.querySelector(':scope > .ex-popover[role=menu]'), edits.length, dialog(root)?.getAttribute('data-ex-stage')]).toEqual([null, 0, 'point']);
        doubleTap(root, 2, 2);
        mouse(root, 'mousedown', columnX(2), rowY(2));
        mouse(root, 'mouseup', columnX(2), rowY(2));
        await painted();
        expect([field(root).value, edits.length, dialog(root)?.getAttribute('data-ex-stage')]).toEqual(['=C3', 0, 'point']);
    });
});
