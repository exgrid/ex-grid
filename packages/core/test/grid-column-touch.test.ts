// @vitest-environment happy-dom
// Layer 2: column operations by touch (ADR-0045 Q16, ADR-0700 section 10). The column menu selects a whole column for
// every input, and while touch is the input it stands a column handle a drag resizes or moves the column by, as the
// mouse's grip and header drag would, through the same notifications. A cancelled contact, Escape and a contact
// anywhere else take the handle away and apply nothing.
import { describe, expect, it } from 'vitest';
import { defined } from '../src/must';
import type { GridColumnWidthChange } from '../src/dom/column-gestures';
import type { GridColumn } from '../src/dom/grid-column';
import type { GridOptions } from '../src/dom/grid-options';
import type { GridSelection } from '../src/selection/selection';
import { mount, painted, q, styleOf, trades, type Trade } from './grid-harness';

// Book 110, Notional 140 and Quantity 120 wide, under a header of 28.
const columns: readonly GridColumn<Trade>[] = [
    { name: 'Book', type: 'text', value: trade => trade.book, width: 110 },
    { name: 'Notional', type: 'number', value: trade => trade.notional, width: 140 },
    { name: 'Quantity', type: 'number', value: trade => trade.notional / 10, width: 120 },
];

const base = { columns, rows: trades(100), rowHeight: 24, headerHeight: 28, viewportHeight: 320, viewportWidth: 720 } as const;

function mouse(target: Element, type: string): void {
    target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
}
function pointer(target: Element, type: string, clientX: number, pointerId = 1): PointerEvent {
    const event = new PointerEvent(type, {
        bubbles: true, cancelable: true, pointerType: 'touch', pointerId, clientX, clientY: 14, button: 0, buttons: type === 'pointerup' ? 0 : 1,
    });
    target.dispatchEvent(event);
    return event;
}
// The ▾ of a column pressed and clicked, which opens its menu, and an item of it run.
function runFromMenu(root: HTMLElement, column: number, label: string): void {
    const button = defined(root.querySelectorAll('.ex-header-cell > .ex-menu-button')[column], `column ${column}'s ▾`);
    mouse(button, 'mousedown');
    mouse(button, 'click');
    const item = defined([...root.querySelectorAll<HTMLButtonElement>('.ex-popover button[role=menuitem]')].find(found => found.textContent === label), label);
    expect(item.disabled).toBe(false);
    item.click();
}
const labels = (root: HTMLElement): string[] => [...root.querySelectorAll<HTMLButtonElement>('.ex-popover button[role=menuitem]')]
    .map(found => (found.disabled ? `${found.textContent} (disabled)` : found.textContent));
const handle = (root: HTMLElement): HTMLElement | null => root.querySelector<HTMLElement>('.ex-spacer > .ex-column-handle');
const line = (root: HTMLElement, className: string): string | null | undefined => styleOf(root.querySelector(`.ex-spacer > .${className}`));

// Touch is the input from the start: the device reports no fine, hovering pointer.
function touchGrid(options: Partial<GridOptions<Trade>> = {}): {
    readonly root: HTMLElement; readonly widths: GridColumnWidthChange[]; readonly orders: (readonly string[])[]; readonly selections: GridSelection[];
} {
    const widths: GridColumnWidthChange[] = [];
    const orders: (readonly string[])[] = [];
    const selections: GridSelection[] = [];
    const { root } = mount<Trade>({
        ...base, ...options,
        onColumnWidthChanged: change => { widths.push(change); },
        onColumnOrderChanged: order => { orders.push(order); },
        onSelectionChanged: selection => { selections.push(selection); },
    }, { finely: false });
    return { root, widths, orders, selections };
}

describe('column operations by touch', () => {
    it('ADR-0700 section 10: the column menu selects the whole column, and while touch is the input offers the drags', async () => {
        expect.hasAssertions();
        const { root, selections } = touchGrid();
        await painted();
        runFromMenu(root, 1, 'Select column');
        await painted();
        const selection = defined(selections.at(-1), 'the selection heard');
        expect([selection.cellCount, selection.focus?.column]).toEqual([100, 1]);
        const button = defined(root.querySelectorAll('.ex-header-cell > .ex-menu-button')[1], 'the ▾');
        mouse(button, 'mousedown');
        mouse(button, 'click');
        expect(labels(root).slice(-3)).toEqual(['Select column', 'Resize by dragging', 'Move by dragging']);
    });

    it('ADR-0700 section 10: a mouse\'s menu has no drags, the grip and the header being its own', async () => {
        expect.hasAssertions();
        const widths: GridColumnWidthChange[] = [];
        const { root } = mount<Trade>({ ...base, onColumnWidthChanged: change => { widths.push(change); } }, { finely: true });
        await painted();
        const button = defined(root.querySelectorAll('.ex-header-cell > .ex-menu-button')[1], 'the ▾');
        mouse(button, 'mousedown');
        mouse(button, 'click');
        expect(labels(root).slice(-2)).toEqual(['Column width…', 'Select column']);
    });

    it('RT-11: Resize by dragging stands a handle on the column\'s edge; its drag moves the guide, and the release reports the width once', async () => {
        expect.hasAssertions();
        const { root, widths } = touchGrid();
        await painted();
        runFromMenu(root, 1, 'Resize by dragging');
        await painted();
        // On Notional's right edge (110 + 140), centred on the 28 px band, a 40 px box.
        expect(styleOf(handle(root))).toBe('left: 230px; top: -6px; width: 40px; height: 40px; --ex-selection-handle-dot: 14px');
        const grabbed = q(root, '.ex-spacer > .ex-column-handle');
        expect(pointer(grabbed, 'pointerdown', 250).defaultPrevented).toBe(true);
        expect(line(root, 'ex-resize-guide')).toBe('left: 250px');
        pointer(q(root, '.ex-viewport'), 'pointermove', 290);
        expect([line(root, 'ex-resize-guide'), styleOf(handle(root))?.startsWith('left: 270px;'), widths]).toEqual(['left: 290px', true, []]);
        pointer(grabbed, 'pointerup', 290);
        await painted();
        expect([widths, handle(root), root.querySelector('.ex-resize-guide')]).toEqual([[{ column: 'Notional', widthPx: 180 }], null, null]);
    });

    it('ADR-0700 section 10: under Header Groups the handle stands on the column\'s own leaf, not on its group\'s label', async () => {
        expect.hasAssertions();
        const { root } = touchGrid({ headerGroups: [{ label: 'Money', columns: ['Notional', 'Quantity'] }] });
        await painted();
        // The band is two tiers of 28; Notional's leaf is the lower one, whose middle is 42 px down.
        runFromMenu(root, 1, 'Resize by dragging');
        await painted();
        expect(styleOf(handle(root))).toBe('left: 230px; top: 22px; width: 40px; height: 40px; --ex-selection-handle-dot: 14px');
        // Book stands under no group, so its leaf is the whole band.
        mouse(q(root, '.ex-viewport'), 'mousedown');
        runFromMenu(root, 0, 'Move by dragging');
        await painted();
        expect(styleOf(handle(root))).toBe('left: 35px; top: 8px; width: 40px; height: 40px; --ex-selection-handle-dot: 14px');
    });

    it('RT-12: a cancelled contact, Escape, or a contact elsewhere takes the handle away and reports nothing', async () => {
        expect.hasAssertions();
        const { root, widths, orders } = touchGrid();
        await painted();
        runFromMenu(root, 1, 'Resize by dragging');
        await painted();
        pointer(q(root, '.ex-spacer > .ex-column-handle'), 'pointerdown', 250);
        pointer(q(root, '.ex-viewport'), 'pointermove', 300);
        pointer(q(root, '.ex-viewport'), 'pointercancel', 300);
        await painted();
        expect([handle(root), root.querySelector('.ex-resize-guide')]).toEqual([null, null]);

        runFromMenu(root, 1, 'Move by dragging');
        await painted();
        // The menu gave the keyboard back to the grid, where Escape is typed.
        const holder = document.activeElement;
        if (holder === null || !root.contains(holder)) throw new Error('The grid does not hold the keyboard.');
        holder.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        await painted();
        expect(handle(root)).toBeNull();

        runFromMenu(root, 1, 'Resize by dragging');
        await painted();
        pointer(q(root, '.ex-viewport'), 'pointerdown', 40, 2);
        await painted();
        expect([handle(root), widths, orders]).toEqual([null, [], []]);
    });

    it('RT-11: Move by dragging stands a handle on the column\'s middle; its drag shows the drop indicator, and the release reports the order', async () => {
        expect.hasAssertions();
        const { root, orders } = touchGrid();
        await painted();
        runFromMenu(root, 0, 'Move by dragging');
        await painted();
        // On Book's middle (55).
        expect(styleOf(handle(root))?.startsWith('left: 35px;')).toBe(true);
        const grabbed = q(root, '.ex-spacer > .ex-column-handle');
        pointer(grabbed, 'pointerdown', 55);
        // Past the threshold, nearer the boundary after Notional (250) than any other.
        pointer(q(root, '.ex-viewport'), 'pointermove', 240);
        expect(line(root, 'ex-drop-indicator')).toBe('left: 250px');
        pointer(grabbed, 'pointerup', 240);
        await painted();
        expect([orders, handle(root)]).toEqual([[['Notional', 'Book', 'Quantity']], null]);
    });
});
