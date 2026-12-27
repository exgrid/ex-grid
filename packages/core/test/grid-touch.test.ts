// @vitest-environment happy-dom
// Layer 2: the touch path in the grid (ADR-0045 Q4/Q5, ADR-0260, ADR-0700). A touch contact's facts reach the
// recogniser; a long press opens the Selection's actions where it was pressed, a double tap edits, a tap leaves the
// browser's compatibility events to select and opens no software keyboard, and the menu pastes from the clipboard.
import { describe, expect, it } from 'vitest';
import { defined } from '../src/must';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
import type { GridPasteIntent } from '../src/clipboard/paste-intent';
import type { GridRefusal } from '../src/dom/grid-refusal';
import type { GridSelection } from '../src/selection/selection';
import { touchParameters } from '../src/dom/touch-gestures';
import { EditorCompletion } from '../src/cells/editor-text';
import { mount, painted, q, styleOf, trades, type Told, type Trade } from './grid-harness';

const editable: readonly GridColumn<Trade>[] = [
    { name: 'Book', type: 'text', value: trade => trade.book, width: 120, editable: true },
    { name: 'Notional', type: 'number', value: trade => trade.notional, width: 100, editable: true },
];

// Rows of 24 px under a header of 24; Book is 120 px wide and Notional 100.
const rowY = (row: number): number => (row * 24) + 5;

let time = 1000;

// A touch pointer event on the Viewport, with its offsets into it, as the browser makes one.
function touch(root: HTMLElement, type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel', x: number, y: number, pointerId = 1): PointerEvent {
    const event = new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'touch', pointerId, clientX: x, clientY: y, button: 0 });
    Object.defineProperty(event, 'offsetX', { value: x });
    Object.defineProperty(event, 'offsetY', { value: y });
    Object.defineProperty(event, 'timeStamp', { value: time });
    q(root, '.ex-viewport').dispatchEvent(event);
    return event;
}
// The lift's touchend, which the grid cancels when it answered the contact itself.
function touchEnd(root: HTMLElement): Event {
    const event = new Event('touchend', { bubbles: true, cancelable: true });
    q(root, '.ex-viewport').dispatchEvent(event);
    return event;
}
function mousePress(root: HTMLElement): void {
    q(root, '.ex-viewport').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'mouse', button: 0 }));
}

const menu = (root: HTMLElement): HTMLElement | null => root.querySelector<HTMLElement>(':scope > .ex-popover[role=menu]');
const labels = (root: HTMLElement): (string | null)[] => [...root.querySelectorAll('.ex-popover button[role=menuitem]')].map(item => item.textContent);
const keyField = (root: HTMLElement): HTMLInputElement => q(root, 'input.ex-key-field') as HTMLInputElement;
const hasEditor = (root: HTMLElement): boolean => root.querySelector('.ex-editor') !== null;
// A double tap at a Viewport offset, as two quick touches.
function doubleTap(root: HTMLElement, x: number, y: number): void {
    time += 1000;
    touch(root, 'pointerdown', x, y);
    time += 40;
    touch(root, 'pointerup', x, y);
    time += 120;
    touch(root, 'pointerdown', x, y);
    time += 40;
    touch(root, 'pointerup', x, y);
}
// The editing dialog when one is open, as null when none is, and its parts, which throw when missing.
const dialog = (root: HTMLElement): HTMLElement | null => root.querySelector<HTMLElement>(':scope > .ex-edit-dialog');
const dialogField = (root: HTMLElement): HTMLInputElement => q(root, '.ex-edit-dialog-field > input.ex-editor') as HTMLInputElement;
const button = (root: HTMLElement, name: string): HTMLButtonElement =>
    defined([...root.querySelectorAll<HTMLButtonElement>('.ex-edit-dialog button')].find(found => found.textContent === name), name);

function edited(): { readonly root: HTMLElement; readonly told: Told; readonly edits: unknown[] } {
    const edits: unknown[] = [];
    const { root, told } = mount<Trade>({
        columns: editable, rows: trades(100), rowHeight: 24, viewportHeight: 320, viewportWidth: 720, onEdit: edit => { edits.push(edit); },
    });
    return { root, told, edits };
}

const settle = (): Promise<void> => new Promise(resolve => { setTimeout(resolve, 0); });

function heard(options: Partial<GridOptions<Trade>> = {}, pastes = true): {
    readonly root: HTMLElement; readonly told: Told; readonly selection: () => GridSelection;
    readonly intents: GridPasteIntent[]; readonly refusals: GridRefusal[];
} {
    let selection: GridSelection | undefined;
    const intents: GridPasteIntent[] = [];
    const refusals: GridRefusal[] = [];
    const { root, told } = mount<Trade>({
        columns: editable, rows: trades(100), rowHeight: 24, viewportHeight: 320, viewportWidth: 720,
        onSelectionChanged: next => { selection = next; }, onEdit: () => undefined, ...(pastes ? { onPaste: (intent: GridPasteIntent) => { intents.push(intent); } } : {}),
        onRefused: refusal => { refusals.push(refusal); }, ...options,
    });
    return { root, told, selection: () => defined(selection, 'the Selection heard'), intents, refusals };
}

describe('the touch path (ADR-0700)', () => {
    it('RT-3 / ADR-0045 Q5: a long press outside the Selection selects its cell and opens the actions; the lift\'s compatibility events are stopped', async () => {
        expect.hasAssertions();
        const { root, told, selection } = heard();
        await painted();
        touch(root, 'pointerdown', 150, rowY(4));
        told.clock.pass(touchParameters.longPressMs - 1);
        expect(menu(root)).toBeNull();
        told.clock.pass(1);
        expect(menu(root)).not.toBeNull();
        await painted();
        expect([selection().ranges, selection().focus]).toEqual([[{ topRow: 4, leftColumn: 1, rowCount: 1, columnCount: 1 }], { row: 4, column: 1 }]);
        expect(labels(root)).toEqual(['Copy', 'Copy with headers', 'Paste', 'Edit']);
        time += 600;
        touch(root, 'pointerup', 150, rowY(4));
        expect(touchEnd(root).defaultPrevented).toBe(true);
    });

    it('RT-3, spine rule 6: a finger that only tapped opens nothing on a page too busy to hear it lifted, and one held for a long press opens the actions as it lifts', async () => {
        expect.hasAssertions();
        const { root, told } = heard();
        await painted();
        touch(root, 'pointerdown', 150, rowY(4));
        told.clock.advance(2000);
        time += 80;
        touch(root, 'pointerup', 150, rowY(4));
        expect(touchEnd(root).defaultPrevented).toBe(false);
        told.clock.pass(2000);
        expect(menu(root)).toBeNull();
        time += 2000;
        touch(root, 'pointerdown', 150, rowY(4));
        told.clock.advance(2000);
        time += touchParameters.longPressMs;
        touch(root, 'pointerup', 150, rowY(4));
        expect([menu(root) === null, touchEnd(root).defaultPrevented]).toEqual([false, true]);
    });

    it('RT-3: a long-press candidate that becomes a scroll opens nothing when its time runs out (ADR-0045)', async () => {
        expect.hasAssertions();
        const { root, told } = heard();
        await painted();
        touch(root, 'pointerdown', 150, rowY(4));
        touch(root, 'pointermove', 150, rowY(4) + touchParameters.slopPx + 1);
        told.clock.pass(touchParameters.longPressMs * 2);
        touch(root, 'pointerdown', 20, rowY(2), 2);
        touch(root, 'pointercancel', 20, rowY(2), 2);
        told.clock.pass(touchParameters.longPressMs * 2);
        expect(menu(root)).toBeNull();
        expect(touchEnd(root).defaultPrevented).toBe(false);
    });

    it('ADR-0700: the browser\'s own menu for a held touch is the grid\'s long press, opened once', async () => {
        expect.hasAssertions();
        const { root, told } = heard();
        await painted();
        touch(root, 'pointerdown', 20, rowY(1));
        const context = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 0 });
        Object.defineProperty(context, 'offsetX', { value: 20 });
        Object.defineProperty(context, 'offsetY', { value: rowY(1) });
        q(root, '.ex-viewport').dispatchEvent(context);
        expect(context.defaultPrevented).toBe(true);
        expect(menu(root)).not.toBeNull();
        const opened = menu(root);
        told.clock.pass(touchParameters.longPressMs * 2);
        expect(menu(root)).toBe(opened);
    });

    it('RT-2 / ADR-0045 Q4: a double tap on an editable cell opens its edit, and stops the second lift\'s compatibility events', async () => {
        expect.hasAssertions();
        const { root } = heard();
        await painted();
        time += 1000;
        touch(root, 'pointerdown', 20, rowY(2));
        time += 40;
        touch(root, 'pointerup', 20, rowY(2));
        expect(touchEnd(root).defaultPrevented).toBe(false);
        time += 120;
        touch(root, 'pointerdown', 22, rowY(2));
        time += 40;
        touch(root, 'pointerup', 22, rowY(2));
        expect(touchEnd(root).defaultPrevented).toBe(true);
        expect(hasEditor(root)).toBe(true);
    });

    it('RT-2 / ADR-0700 section 4: a touch puts the Keyboard Field in inputmode none, and an actual mouse press takes it off', async () => {
        expect.hasAssertions();
        const { root } = heard();
        await painted();
        expect(keyField(root).getAttribute('inputmode')).toBeNull();
        touch(root, 'pointerdown', 20, rowY(1));
        expect(keyField(root).getAttribute('inputmode')).toBe('none');
        touch(root, 'pointercancel', 20, rowY(1));
        mousePress(root);
        expect(keyField(root).getAttribute('inputmode')).toBeNull();
    });

    it('ADR-0700 section 5: the menu\'s Paste reads the clipboard and pastes it as Ctrl+V does', async () => {
        expect.hasAssertions();
        const { root, told, intents } = heard();
        await painted();
        told.readable = { text: 'X-1', html: '' };
        touch(root, 'pointerdown', 20, rowY(3));
        told.clock.pass(touchParameters.longPressMs);
        const paste = [...root.querySelectorAll<HTMLButtonElement>('.ex-popover button[role=menuitem]')].find(item => item.textContent === 'Paste');
        defined(paste, 'the Paste item').click();
        await settle();
        expect(intents).toHaveLength(1);
        const intent = defined(intents[0], 'the intent');
        expect([intent.values, intent.plan.targets]).toEqual([[['X-1']], [{ topRow: 3, leftColumn: 0, rowCount: 1, columnCount: 1 }]]);
    });

    it('ADR-0700 section 5: a clipboard the browser refuses to read is a paste refused as unreadable, and nothing is pasted', async () => {
        expect.hasAssertions();
        const { root, told, intents, refusals } = heard();
        await painted();
        told.readable = undefined;
        touch(root, 'pointerdown', 20, rowY(3));
        told.clock.pass(touchParameters.longPressMs);
        const paste = [...root.querySelectorAll<HTMLButtonElement>('.ex-popover button[role=menuitem]')].find(item => item.textContent === 'Paste');
        defined(paste, 'the Paste item').click();
        await settle();
        expect(intents).toEqual([]);
        expect(refusals).toEqual([{ kind: 'paste', reason: 'unreadable' }]);
    });

    it('ADR-0700 section 5: a grid that takes no paste offers none', async () => {
        expect.hasAssertions();
        const { root, told } = heard({}, false);
        await painted();
        touch(root, 'pointerdown', 20, rowY(3));
        told.clock.pass(touchParameters.longPressMs);
        expect(labels(root)).toEqual(['Copy', 'Copy with headers', 'Edit']);
    });

    it('ADR-0045 Q11 / ADR-0262: a long press\'s menu stands in a frame held inside the visual viewport, follows it while it stands, and stops hearing of it once closed', async () => {
        expect.hasAssertions();
        const { root, told } = heard();
        await painted();
        // A phone's screen, 412 px wide: the finger at 380 would put a menu opened to its right past the edge.
        touch(root, 'pointerdown', 380, rowY(4));
        told.clock.pass(touchParameters.longPressMs);
        const shown = q(root, ':scope > .ex-popover[role=menu]');
        // Too little room right of the finger for the menu's least width (200): it opens to the finger's left, hanging
        // from it by its own width, at the finger's height.
        expect(styleOf(shown)).toBe('position: fixed; left: 380px; top: 101px; transform: translate(-100%, 0); min-width: 200px; max-width: 320px; max-height: 691px');
        // On the frame layer, above the page's own fixed bars (ADR-0700 section 9).
        expect(shown.hasAttribute('data-ex-framed')).toBe(true);
        // A software keyboard takes the lower half: the menu keeps its place, bounded by the room left above the keyboard.
        told.visualMoved({ left: 0, top: 0, width: 412, height: 400 });
        expect(styleOf(shown)).toBe('position: fixed; left: 380px; top: 101px; transform: translate(-100%, 0); min-width: 200px; max-width: 320px; max-height: 291px');
        touch(root, 'pointerup', 380, rowY(4));
        q(root, '.ex-popover').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        expect(menu(root)).toBeNull();
        expect(told.visualHeard).toBeUndefined();
    });

    it('RT-15 / ADR-0262: a grid destroyed while a frame stands against the visual viewport stops hearing of it', async () => {
        expect.hasAssertions();
        const { root, view, told } = mount<Trade>({ columns: editable, rows: trades(100), rowHeight: 24, viewportHeight: 320, viewportWidth: 720, onEdit: () => undefined });
        await painted();
        touch(root, 'pointerdown', 380, rowY(4));
        told.clock.pass(touchParameters.longPressMs);
        expect(menu(root)).not.toBeNull();
        expect(told.visualHeard).toBeDefined();
        view.destroy();
        expect(told.visualHeard).toBeUndefined();
    });

    it('ADR-0040: a menu opened by the mouse stays in the grid\'s box', async () => {
        expect.hasAssertions();
        const { root, told } = heard();
        await painted();
        const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 380, clientY: 101 });
        Object.defineProperty(event, 'offsetX', { value: 380 });
        Object.defineProperty(event, 'offsetY', { value: rowY(4) });
        q(root, '.ex-viewport').dispatchEvent(event);
        const shown = q(root, ':scope > .ex-popover[role=menu]');
        expect(styleOf(shown)).not.toContain('position: fixed');
        expect(shown.hasAttribute('data-ex-framed')).toBe(false);
        expect(told.visualHeard).toBeUndefined();
    });

    describe('the editing dialog (ADR-0045 Q11, ADR-0700 section 9)', () => {
        it('RT-7: a double tap opens the edit in a dialog across the top of the visual viewport, named by its cell, with the field, Cancel and OK', async () => {
            expect.hasAssertions();
            const { root } = edited();
            await painted();
            // The first tap's compatibility press puts the keyboard on the grid, as a browser's does.
            keyField(root).focus();
            doubleTap(root, 20, rowY(2));
            await painted();
            const shown = q(root, ':scope > .ex-edit-dialog');
            expect([shown.getAttribute('role'), shown.querySelector('.ex-edit-dialog-title')?.textContent, styleOf(shown)])
                .toEqual(['dialog', 'Book, row 3', 'position: fixed; left: 8px; top: 8px; width: 396px; max-height: 784px']);
            const field = dialogField(root);
            expect([document.activeElement === field, field.getAttribute('inputmode'), field.getAttribute('style')]).toEqual([true, null, null]);
            expect([...shown.querySelectorAll('button')].map(found => found.textContent)).toEqual(['Cancel', 'OK']);
            // Nothing over the cell.
            expect(root.querySelector('.ex-viewport .ex-editor')).toBeNull();
        });

        it('RT-7: OK commits what was typed and closes the dialog; the visual viewport is no longer heard', async () => {
            expect.hasAssertions();
            const { root, told, edits } = edited();
            await painted();
            doubleTap(root, 20, rowY(2));
            await painted();
            const field = dialogField(root);
            field.value = 'Typed';
            field.dispatchEvent(new Event('input', { bubbles: true }));
            const ok = button(root, 'OK');
            const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
            ok.dispatchEvent(press);
            ok.click();
            await painted();
            expect([press.defaultPrevented, edits.length, dialog(root), told.visualHeard]).toEqual([true, 1, null, undefined]);
        });

        it('RT-14 / ADR-0045 Q27: Cancel closes the dialog and writes nothing', async () => {
            expect.hasAssertions();
            const { root, edits } = edited();
            await painted();
            doubleTap(root, 20, rowY(2));
            await painted();
            const field = dialogField(root);
            field.value = 'Typed';
            field.dispatchEvent(new Event('input', { bubbles: true }));
            button(root, 'Cancel').click();
            await painted();
            expect([edits.length, dialog(root), hasEditor(root)]).toEqual([0, null, false]);
        });

        it('RT-14 / ADR-0045 Q27: in the dialog, Escape closes an open completion list first; the next Escape cancels the edit, writing nothing', async () => {
            expect.hasAssertions();
            const edits: unknown[] = [];
            const { root, told } = mount<Trade>({
                columns: editable, rows: trades(100), rowHeight: 24, viewportHeight: 320, viewportWidth: 720, onEdit: edit => { edits.push(edit); },
                completeEditorText: (text: string, caret: number) => (text.endsWith('S')
                    ? new EditorCompletion({ candidates: [{ label: 'Sell', start: caret - 1, length: 1, insert: 'Sell' }] })
                    : undefined),
            });
            await painted();
            doubleTap(root, 20, rowY(2));
            await painted();
            const field = dialogField(root);
            field.value = 'S';
            field.setSelectionRange(1, 1);
            field.dispatchEvent(new Event('input', { bubbles: true }));
            field.dispatchEvent(new KeyboardEvent('keyup', { key: 'S', bubbles: true }));
            await painted();
            expect(root.querySelector('.ex-completion')).not.toBeNull();
            const escape = (): void => {
                field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
                field.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true }));
            };
            escape();
            await painted();
            expect([root.querySelector('.ex-completion'), dialog(root) !== null, field.value]).toEqual([null, true, 'S']);
            escape();
            await painted();
            expect([edits.length, dialog(root), told.visualHeard]).toEqual([0, null, undefined]);
        });

        it('RT-7: a software keyboard that shrinks the visual viewport moves the dialog with it, its text kept', async () => {
            expect.hasAssertions();
            const { root, told } = edited();
            await painted();
            doubleTap(root, 20, rowY(2));
            await painted();
            const field = dialogField(root);
            field.value = 'Half';
            field.dispatchEvent(new Event('input', { bubbles: true }));
            told.visualMoved({ left: 0, top: 120, width: 412, height: 300 });
            await painted();
            expect([styleOf(q(root, ':scope > .ex-edit-dialog')), field.value, field.isConnected])
                .toEqual(['position: fixed; left: 8px; top: 128px; width: 396px; max-height: 284px', 'Half', true]);
        });
    });
});
