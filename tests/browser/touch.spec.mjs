import { busyAfter } from './busy.mjs';
import { test, expect, ownContext, settled } from './fixtures.mjs';
import { BASE_URL } from './hosting.mjs';
import { inVisualViewport, phone } from './touch.mjs';
import { expectActiveDescendant } from './keyboard.mjs';

// The touch path's base (ADR-0045 Q4/Q5, ADR-0700): a phone's touch, as Chrome's touch emulation makes it with
// Input.dispatchTouchEvent, on /editable-rows. What only a browser shows: that a tap's compatibility events still
// select, that the field the grid then focuses asks for no software keyboard, that a double tap's own compatibility
// events are stopped, and that a long press's menu copies and pastes through the real clipboard. What a real phone
// does with the keyboard, the paste callout and native panning is the real-device record's (RT-18), not this file's.

const KIND = 1;
const QUANTITY = 3;

test('RT-2 / ADR-0700 section 4: a tap selects its cell and the field it focuses asks for no software keyboard; a double tap edits @behaviour', async ({ browser }) => {
    const { context, page, grid, tap, doubleTap, errors } = await phone(browser);
    try {
        await tap(2, QUANTITY);
        await expectActiveDescendant(grid, /r2c3$/u);
        const field = grid.locator('input.ex-key-field');
        await expect(field).toBeFocused();
        await expect(field).toHaveAttribute('inputmode', 'none');
        await doubleTap(3, QUANTITY);
        const editor = grid.locator('.ex-editor');
        await expect(editor).toBeFocused();
        await expect(editor).not.toHaveAttribute('inputmode', 'none');
        await settled(grid);
        // One edit, at the double-tapped cell: the second lift's compatibility click did not move the Focus.
        await expectActiveDescendant(grid, /r3c3$/u);
        await expect(page.locator('#edit-status')).toHaveText('Edited: —');
        expect(errors).toEqual([]);
    } finally {
        await context.close();
    }
});

test('RT-3 / ADR-0700 section 6, spine rule 6: a tap whose lift the page was too busy to hear for longer than a long press selects its cell and opens no menu @behaviour', async ({ browser }) => {
    const { context, page, grid, centre, touch, errors } = await phone(browser);
    try {
        const point = await centre(2, QUANTITY);
        const busy = await busyAfter(page, 'pointerdown', 700);
        const pressed = Date.now() / 1000;
        await touch('touchStart', point, pressed);
        await busy();
        // Lifted a tenth of a second later, which the page hears once it is free, behind the timers that ran out.
        await touch('touchEnd', undefined, pressed + 0.1);
        await expectActiveDescendant(grid, /r2c3$/u);
        await settled(grid);
        await expect(grid.locator(':scope > .ex-popover[role=menu]')).toHaveCount(0);
        expect(errors).toEqual([]);
    } finally {
        await context.close();
    }
});

test('ADR-0700 section 5: a long press opens the Selection\'s actions, whose Copy and Paste go through the real clipboard @behaviour', async ({ browser }) => {
    const { context, page, grid, longPress, errors } = await phone(browser);
    try {
        await longPress(1, QUANTITY);
        const menu = grid.locator(':scope > .ex-popover[role=menu]');
        await expect(menu.getByRole('menuitem')).toHaveText(['Copy', 'Copy with headers', 'Paste', 'Edit']);
        await expectActiveDescendant(grid, /r1c3$/u);
        await menu.getByRole('menuitem', { name: 'Copy', exact: true }).tap();
        await expect(menu).toBeHidden();
        // The copy's plain text is the cell as shown, ended as a row of a copy is (ADR-0005).
        await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/^2500\s*$/u);
        await longPress(2, QUANTITY);
        await menu.getByRole('menuitem', { name: 'Paste', exact: true }).tap();
        await expect(page.locator('#paste-status')).toHaveText('Pasted: 3:Quantity');
        await expect(grid.locator(`[id$='r2c${QUANTITY}']`)).toHaveText('2500');
        // A long press on a line whose Kind takes no write still opens the actions: the menu writes nothing.
        await longPress(0, KIND);
        await expect(menu).toBeVisible();
        expect(errors).toEqual([]);
    } finally {
        await context.close();
    }
});

test('RT-5 / ADR-0045 Q6: the Selection Handle a tap shows moves the Extent under the finger, and a long press copies the range it made @behaviour', async ({ browser }) => {
    const { context, page, grid, tap, longPress, centre, touch, errors } = await phone(browser);
    try {
        await tap(1, KIND);
        const handle = grid.locator('.ex-selection-handle');
        await expect(handle).toHaveCount(1);
        const box = await handle.boundingBox();
        const from = { x: Math.round(box.x + (box.width / 2)), y: Math.round(box.y + (box.height / 2)) };
        // The handle's corner keeps its place against the finger, and reaches a cell once it is half a row into it:
        // a finger a little below a cell's middle has taken the corner there.
        const to = await centre(3, QUANTITY);
        await touch('touchStart', from);
        await touch('touchMove', { x: Math.round((from.x + to.x) / 2), y: Math.round((from.y + to.y) / 2) });
        await touch('touchMove', { x: to.x, y: to.y + 4 });
        await touch('touchEnd');
        await settled(grid);
        // The Focus still on line 1's Kind; the range, Kind to Quantity on lines 1 to 3, is what the copy below holds.
        await expectActiveDescendant(grid, new RegExp(`r1c${KIND}$`, 'u'));
        await expect(handle).toHaveCount(1);
        // Inside the Selection, a long press keeps it and copies all of it.
        await longPress(2, KIND + 1);
        const menu = grid.locator(':scope > .ex-popover[role=menu]');
        await menu.getByRole('menuitem', { name: 'Copy', exact: true }).tap();
        await expect(menu).toBeHidden();
        await expect.poll(async () => (await page.evaluate(() => navigator.clipboard.readText())).trimEnd().split(/\r?\n/u)
            .map(line => line.split('\t').length)).toEqual([3, 3, 3]);
        expect(errors).toEqual([]);
    } finally {
        await context.close();
    }
});

test('RT-3 / ADR-0700 section 14: the Selection\'s actions button opens its menu over the range as it stands, whose Clear contents and Edit need no key @behaviour', async ({ browser }) => {
    const { context, page, grid, tap, centre, touch, errors } = await phone(browser, undefined, '/features');
    try {
        const TRADER = 1;
        await tap(2, TRADER);
        // The handle dragged a row down makes a range of two cells, the Focus on line 2's Trader.
        const handle = grid.locator('.ex-selection-handle');
        const box = await handle.boundingBox();
        const from = { x: Math.round(box.x + (box.width / 2)), y: Math.round(box.y + (box.height / 2)) };
        const to = await centre(3, TRADER);
        await touch('touchStart', from);
        await touch('touchMove', { x: from.x, y: Math.round((from.y + to.y) / 2) });
        await touch('touchMove', { x: from.x, y: to.y + 4 });
        await touch('touchEnd');
        await settled(grid);
        const actions = grid.locator('.ex-selection-actions');
        await expect(actions).toHaveCount(1);
        const tapActions = async () => {
            const at = await actions.boundingBox();
            const point = { x: Math.round(at.x + (at.width / 2)), y: Math.round(at.y + (at.height / 2)) };
            await touch('touchStart', point);
            await touch('touchEnd');
        };
        await tapActions();
        const menu = grid.locator(':scope > .ex-popover[role=menu]');
        await expect(menu).toBeVisible();
        expect((await menu.getByRole('menuitem').allTextContents()).slice(0, 5)).toEqual(['Copy', 'Copy with headers', 'Paste', 'Edit', 'Clear contents']);
        // The menu stands over the range as it was: the Consumer's own command still counts both cells.
        await menu.getByRole('menuitem', { name: 'open-trade' }).tap();
        await expect(page.locator('#context-status')).toContainText('(2 cells selected');
        await expectActiveDescendant(grid, new RegExp(`r2c${TRADER}$`, 'u'));
        await tapActions();
        await menu.getByRole('menuitem', { name: 'Clear contents', exact: true }).tap();
        await expect(page.locator('#clear-status')).toContainText('2 cells, 2 applied');
        await expect(grid.locator(`[id$='r2c${TRADER}']`)).toHaveText('');
        await expect(grid.locator(`[id$='r3c${TRADER}']`)).toHaveText('');
        // Edit opens the edit a double tap would, on the Focus, in this gesture.
        await tap(1, TRADER);
        await tapActions();
        await menu.getByRole('menuitem', { name: 'Edit', exact: true }).tap();
        await expect(grid.locator('.ex-editor')).toBeFocused();
        await expect(actions).toHaveCount(0);
        expect(errors).toEqual([]);
    } finally {
        await context.close();
    }
});

test('ADR-0045 Q11 / ADR-0262: on a phone narrower than the grid, a long press\'s menu stands inside the screen, not where the grid\'s box would put it @behaviour', async ({ browser }) => {
    const width = 412;
    const { context, grid, longPress, errors } = await phone(browser, { width, height: 839 });
    try {
        const cell = grid.locator(`[id$='r3c2']`);
        await cell.scrollIntoViewIfNeeded();
        // The cell reaches past the screen's right half, where a menu opened to the finger's right would not fit.
        const box = await cell.boundingBox();
        expect(box.x + box.width).toBeGreaterThan(width / 2);
        await longPress(3, 2);
        const menu = grid.locator(':scope > .ex-popover[role=menu]');
        await expect.poll(() => inVisualViewport(menu)).toBe('inside');
        await menu.getByRole('menuitem', { name: 'Copy', exact: true }).tap();
        await expect(menu).toBeHidden();
        expect(errors).toEqual([]);
    } finally {
        await context.close();
    }
});

test('RT-7 / ADR-0045 Q11: on a phone, a double tap edits in a dialog inside the screen, and its OK commits what was typed @behaviour', async ({ browser }) => {
    const width = 412;
    const { context, page, grid, bring, doubleTap, errors } = await phone(browser, { width, height: 839 });
    try {
        await bring(3, QUANTITY);
        await doubleTap(3, QUANTITY);
        const dialog = grid.locator(':scope > .ex-edit-dialog[role=dialog]');
        await expect(dialog).toBeVisible();
        // Named by its cell, with the field focused and asking for the keyboard, and its two buttons.
        await expect(dialog).toHaveAccessibleName(/, row 4$/u);
        const field = dialog.locator('input.ex-editor');
        await expect(field).toBeFocused();
        await expect(field).not.toHaveAttribute('inputmode', 'none');
        // The frame stands inside what the phone shows, though the grid's box is wider than the screen.
        await expect.poll(() => inVisualViewport(dialog)).toBe('inside');
        await field.fill('250');
        await dialog.getByRole('button', { name: 'OK', exact: true }).tap();
        await expect(dialog).toBeHidden();
        await settled(grid);
        await expect(page.locator('#edit-status')).toHaveText(/Quantity=250$/u);
        await expectActiveDescendant(grid, /r3c3$/u);
        expect(errors).toEqual([]);
    } finally {
        await context.close();
    }
});

// The harness's own guards (touch.mjs, fixtures.mjs): Chrome's emulation takes a touch no finger could make, and what the
// test reads after it may be on its way elsewhere.
test('ADR-0451: a touch off the screen is refused, and so is a tap on a cell the phone shows only part of until it is brought there @behaviour', async ({ browser }) => {
    const { context, page, bring, centre, doubleTap, touch, errors } = await phone(browser, { width: 412, height: 839 });
    try {
        await expect(touch('touchStart', { x: 412, y: 400 })).rejects.toThrow('a touch at 412, 400 is off the screen, 412 by 839');
        await expect(touch('touchStart', { x: -54, y: 251 })).rejects.toThrow('a touch at -54, 251 is off the screen');
        await expect(page.touchscreen.tap(200, 839)).rejects.toThrow('a touch at 200, 839 is off the screen');
        // Quantity's middle is on the screen and its right edge is not: Chrome would pan the page to it after the tap.
        await expect(doubleTap(3, QUANTITY)).rejects.toThrow('the cell at row 3, column 3 is not wholly on the phone\'s screen');
        await bring(3, QUANTITY);
        const { x } = await centre(3, QUANTITY);
        expect(x).toBeLessThan(412);
        expect(errors).toEqual([]);
    } finally {
        await context.close();
    }
});

// The column menu's items by touch on /features: the ▾ brought into what the phone shows, tapped, the item brought into
// the menu, which the grid's box holds (ADR-0040) and which scrolls, and tapped. Chrome sends no click for a tap that
// comes within about 100 ms of a finger lifted from a drag, whatever the page does, so a test runs no tap after a
// drag: each drag below has a test of its own.
function columnMenuByTouch(grid, touch) {
    const header = (name) => grid.locator('.ex-header-cell', { hasText: name }).first();
    const centreOf = async (locator) => {
        const box = await locator.boundingBox();
        return { x: Math.round(box.x + (box.width / 2)), y: Math.round(box.y + (box.height / 2)) };
    };
    const tapAt = async (point) => { await touch('touchStart', point); await touch('touchEnd'); };
    const runFromMenu = async (column, label) => {
        const button = header(column).locator('.ex-menu-button');
        await button.evaluate((element) => { element.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
        await tapAt(await centreOf(button));
        const menu = grid.locator(':scope > .ex-popover');
        await expect(menu).toBeVisible();
        const item = menu.getByRole('menuitem', { name: label, exact: true });
        await item.evaluate((element) => { element.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
        await tapAt(await centreOf(item));
        await expect(menu).toBeHidden();
    };
    return { header, centreOf, runFromMenu, handle: grid.locator('.ex-spacer > .ex-column-handle') };
}

test('RT-11 / ADR-0700 section 10: by touch, Resize by dragging stands a handle whose drag reports the width once @behaviour', async ({ browser }) => {
    const { context, page, grid, touch, errors } = await phone(browser, { width: 412, height: 839 }, '/features');
    try {
        const { centreOf, runFromMenu, handle } = columnMenuByTouch(grid, touch);
        await runFromMenu('Book', 'Resize by dragging');
        await expect(handle).toBeVisible();
        const grip = await centreOf(handle);
        await touch('touchStart', grip);
        for (const step of [10, 25, 40]) await touch('touchMove', { x: grip.x + step, y: grip.y });
        await expect(grid.locator('.ex-spacer > .ex-resize-guide')).toBeVisible();
        await touch('touchEnd');
        await expect(handle).toHaveCount(0);
        await expect(page.locator('#width-status')).toHaveText(/^Width: Book=\d+$/u);
        const width = Number((await page.locator('#width-status').textContent()).split('=')[1]);
        expect(width).toBeGreaterThan(100);
        expect(errors).toEqual([]);
    } finally {
        await context.close();
    }
});

test('RT-11 / ADR-0700 section 10: by touch, Move by dragging stands a handle whose drag reports the order, and a header swipe pans without sorting @behaviour', async ({ browser }) => {
    const { context, page, grid, touch, errors } = await phone(browser, { width: 412, height: 839 }, '/features');
    try {
        const { header, centreOf, runFromMenu, handle } = columnMenuByTouch(grid, touch);
        const order = page.locator('#order-status');
        const was = (await order.textContent()).replace('Order: ', '').split(',');
        await runFromMenu('Book', 'Move by dragging');
        await expect(handle).toBeVisible();
        const lifted = await centreOf(handle);
        const past = await header('Notional').boundingBox();
        await touch('touchStart', lifted);
        for (const x of [lifted.x + 20, Math.round(past.x + past.width - 10)]) await touch('touchMove', { x, y: lifted.y });
        await expect(grid.locator('.ex-spacer > .ex-drop-indicator')).toBeVisible();
        await touch('touchEnd');
        await expect(handle).toHaveCount(0);
        const book = was.indexOf('Book');
        const moved = [...was.slice(0, book), was[book + 1], 'Book', ...was.slice(book + 2)];
        await expect(order).toHaveText(`Order: ${moved.join(',')}`);

        // A swipe across the header pans, the grid's scroller or the page, whichever has room, and sorts nothing: the
        // browser sends no click after a pan.
        await settled(grid);
        const panned = () => page.evaluate(() => [document.querySelector('.ex-scroller').scrollLeft, visualViewport.pageLeft].join(' '));
        const before = await panned();
        const start = await centreOf(header('Notional'));
        await touch('touchStart', start);
        for (const step of [20, 60, 120, 180]) await touch('touchMove', { x: start.x - step, y: start.y });
        await touch('touchEnd');
        await expect.poll(panned).not.toBe(before);
        await expect(grid.locator('.ex-header-cell[aria-sort=ascending], .ex-header-cell[aria-sort=descending]')).toHaveCount(0);
        expect(errors).toEqual([]);
    } finally {
        await context.close();
    }
});

test('RT-6 / ADR-0700 section 11: on a Sheet, Fill from a long press previews under the handle, writes nothing on the lift, and Apply fills once, one Undo step @behaviour', async ({ browser }) => {
    const { context, page, grid, tap, longPress, centre, touch, errors } = await phone(browser, undefined, '/sheet');
    // The middle of an element, read where it stands now.
    const middle = async (locator) => {
        const box = await locator.boundingBox();
        return { x: Math.round(box.x + (box.width / 2)), y: Math.round(box.y + (box.height / 2)) };
    };
    const column = async (sheetColumn) => grid.evaluate((root, c) => [1, 2, 3]
        .map(row => root.querySelector(`[id$='-r${row}c${c}']`)?.textContent), sheetColumn);
    try {
        // D2:D4, the Amounts, chosen by the Selection Handle.
        await tap(1, 3);
        const handle = grid.locator('.ex-selection-handle');
        await expect(handle).toHaveCount(1);
        let from = await middle(handle);
        const to = await centre(3, 3);
        await touch('touchStart', from);
        await touch('touchMove', { x: from.x, y: Math.round((from.y + to.y) / 2) });
        await touch('touchMove', { x: from.x, y: to.y + 4 });
        await touch('touchEnd');
        await settled(grid);
        await longPress(2, 3);
        const menu = grid.locator(':scope > .ex-popover[role=menu]');
        await touch('touchStart', await middle(menu.getByRole('menuitem', { name: 'Fill', exact: true })));
        await touch('touchEnd');
        const bar = grid.locator(':scope > .ex-fill-bar');
        await expect(bar).toBeVisible();
        await expect(bar.getByRole('button', { name: 'Apply' })).toBeDisabled();
        // The handle dragged one column across, into E, and lifted: the preview stands and nothing is written.
        from = await middle(handle);
        const across = await centre(3, 4);
        await touch('touchStart', from);
        await touch('touchMove', { x: Math.round((from.x + across.x) / 2), y: from.y });
        await touch('touchMove', { x: across.x + 4, y: from.y });
        await touch('touchEnd');
        await expect(grid.locator('.ex-fill-target')).toHaveCount(1);
        expect(await column(4)).toEqual(['', '', '']);
        await touch('touchStart', await middle(bar.getByRole('button', { name: 'Apply' })));
        await touch('touchEnd');
        await expect(bar).toHaveCount(0);
        // =C2*D2 and its two below, the Formulas with their References shifted one column.
        await expect.poll(() => column(4)).toEqual(['3', '3.9375', '0.8']);
        await page.locator('#sheet-undo').click();
        await expect.poll(() => column(4)).toEqual(['', '', '']);
        expect(errors).toEqual([]);
    } finally {
        await context.close();
    }
});

// Choosing a Reference by touch (ADR-0045 Q14/Q21, ADR-0700 section 12): the editing dialog's Select cells, a tap and the
// outline's handle, Done and Cancel, on a Sheet, as only a browser's touches, focus and Formulas show them.
test('RT-9 / ADR-0700 section 12: on a Sheet, Select cells points by tap and handle inside the same edit; Done goes back to it, Cancel puts its text back @behaviour', async ({ browser }) => {
    const { context, page, grid, tap, doubleTap, centre, touch, errors } = await phone(browser, undefined, '/sheet');
    const middle = async (locator) => {
        const box = await locator.boundingBox();
        return { x: Math.round(box.x + (box.width / 2)), y: Math.round(box.y + (box.height / 2)) };
    };
    const press = async (locator) => {
        await touch('touchStart', await middle(locator));
        await touch('touchEnd');
    };
    const cell = (row, column) => grid.locator(`[id$='-r${row}c${column}']`);
    try {
        const amounts = await grid.evaluate(root => [1, 2, 3].map(row => Number(root.querySelector(`[id$='-r${row}c3']`)?.textContent)));
        await doubleTap(1, 4);
        const dialog = grid.locator(':scope > .ex-edit-dialog[role=dialog]');
        const field = dialog.locator('input.ex-editor');
        await expect(field).toBeFocused();
        await page.keyboard.type('=SUM(');
        await press(dialog.getByRole('button', { name: 'Select cells', exact: true }));
        await expect(dialog).toHaveAttribute('data-ex-stage', 'point');
        // The field keeps the keyboard and asks for no software keyboard while the cells are chosen.
        await expect(field).toBeFocused();
        await expect(field).toHaveAttribute('inputmode', 'none');
        await tap(1, 3);
        await expect(field).toHaveValue('=SUM(D2');
        const handle = grid.locator('.ex-selection-handle');
        await expect(handle).toHaveCount(1);
        const from = await middle(handle);
        const to = await centre(3, 3);
        await touch('touchStart', from);
        await touch('touchMove', { x: from.x, y: Math.round((from.y + to.y) / 2) });
        await touch('touchMove', { x: from.x, y: to.y + 4 });
        await touch('touchEnd');
        await expect(field).toHaveValue('=SUM(D2:D4');
        // Done straight after the drag's lift: the finger lifted on it presses it, though Chrome sends no click then.
        await press(dialog.getByRole('button', { name: 'Done', exact: true }));
        await expect(dialog).not.toHaveAttribute('data-ex-stage', 'point');
        await expect(field).toBeFocused();
        await expect(field).not.toHaveAttribute('inputmode', 'none');
        await page.keyboard.type(')');
        await press(dialog.getByRole('button', { name: 'OK', exact: true }));
        await expect(dialog).toHaveCount(0);
        await expect(cell(1, 4)).toHaveText(String(amounts.reduce((sum, amount) => sum + amount, 0)));
        // Cancel puts back the text the stage began with, and the edit goes on.
        await doubleTap(2, 4);
        await expect(field).toBeFocused();
        await page.keyboard.type('=');
        await press(dialog.getByRole('button', { name: 'Select cells', exact: true }));
        await tap(2, 3);
        await expect(field).toHaveValue('=D3');
        await press(dialog.getByRole('button', { name: 'Cancel', exact: true }));
        await expect(dialog).not.toHaveAttribute('data-ex-stage', 'point');
        await expect(field).toHaveValue('=');
        await expect(field).toBeFocused();
        await press(dialog.getByRole('button', { name: 'Cancel', exact: true }));
        await expect(dialog).toHaveCount(0);
        await expect(cell(2, 4)).toHaveText('');
        expect(errors).toEqual([]);
    } finally {
        await context.close();
    }
});

test('RT-9 / ADR-0058: Select cells reaches another grid of the Pointing Scope, a tap there writing what reads its row by key @behaviour', async ({ browser }) => {
    const { context, page, grid, doubleTap, touch, errors } = await phone(browser, { width: 1000, height: 900 }, '/pointing');
    const middle = async (locator) => {
        const box = await locator.boundingBox();
        return { x: Math.round(box.x + (box.width / 2)), y: Math.round(box.y + (box.height / 2)) };
    };
    const press = async (locator) => {
        await touch('touchStart', await middle(locator));
        await touch('touchEnd');
    };
    try {
        await doubleTap(2, 1);
        const dialog = grid.locator(':scope > .ex-edit-dialog[role=dialog]');
        const field = dialog.locator('input.ex-editor');
        await expect(field).toBeFocused();
        await page.keyboard.type('=');
        await press(dialog.getByRole('button', { name: 'Select cells', exact: true }));
        await expect(dialog).toHaveAttribute('data-ex-stage', 'point');
        const positions = page.locator('#pointing-positions .ex-grid');
        await press(positions.locator("[id$='-r0c2']"));
        await expect(field).toHaveValue('=XLOOKUP("R-1", Positions[Id], Positions[PV])');
        await press(dialog.getByRole('button', { name: 'Done', exact: true }));
        await expect(dialog).not.toHaveAttribute('data-ex-stage', 'point');
        await press(dialog.getByRole('button', { name: 'OK', exact: true }));
        await expect(dialog).toHaveCount(0);
        await expect(grid.locator("[id$='-r2c1']")).toHaveText('10');
        expect(errors).toEqual([]);
    } finally {
        await context.close();
    }
});

// The Field List by touch (ADR-0045 Q8/Q12, ADR-0263, ADR-0700 section 13), on a phone's width, where the pane is a
// surface of its own over the report: a field dragged by its grip into Rows lands where the insertion mark said, and an
// entry dragged back onto the list of fields leaves the report.
test('RT-10 / ADR-0700 section 13: on a phone, the Field List covers the report, and its grips drag a field into Rows and an entry back out @behaviour', async ({ browser }) => {
    const context = await ownContext(browser, { baseURL: BASE_URL, viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const errors = [];
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('pageerror', (error) => errors.push(String(error)));
    try {
        await page.goto('/pivot');
        const pivot = page.locator('.ex-pivot').first();
        await expect(pivot.locator('.ex-row').first()).toBeAttached();
        const pane = pivot.locator('.ex-pivot-field-list');
        await pane.evaluate(element => element.scrollIntoView({ block: 'start' }));
        // The pane stands over the report, as wide as the pivot.
        const [paneBox, pivotBox] = await Promise.all([pane.boundingBox(), pivot.boundingBox()]);
        expect([Math.round(paneBox.x), Math.round(paneBox.width)]).toEqual([Math.round(pivotBox.x), Math.round(pivotBox.width)]);
        const cdp = await context.newCDPSession(page);
        const touch = (type, point) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: point === undefined ? [] : [point] });
        const middle = async (locator) => {
            const box = await locator.boundingBox();
            return { x: Math.round(box.x + (box.width / 2)), y: Math.round(box.y + (box.height / 2)) };
        };
        const drag = async (from, to) => {
            await touch('touchStart', from);
            await touch('touchMove', { x: Math.round((from.x + to.x) / 2), y: Math.round((from.y + to.y) / 2) });
            await touch('touchMove', to);
            await touch('touchEnd');
        };
        const rows = pane.locator('.ex-pivot-area[data-ex-area="rows"]');
        const rowEntries = () => rows.locator('.ex-pivot-entry-caption').allTextContents();
        expect(await rowEntries()).toEqual(['Region', 'Desk']);
        // Book, by its grip, onto Desk's entry: it goes before Desk, as the mouse's drop there puts it.
        const book = pane.locator('.ex-pivot-field[data-ex-field="Book"] .ex-pivot-grip');
        const desk = rows.locator('.ex-pivot-entry').nth(1);
        await drag(await middle(book), await middle(desk.locator('.ex-pivot-entry-button')));
        await expect.poll(rowEntries).toEqual(['Region', 'Book', 'Desk']);
        // Desk, by its entry's grip, onto the list of fields: it leaves the report.
        await drag(await middle(rows.locator('.ex-pivot-entry').nth(2).locator('.ex-pivot-grip')), await middle(pane.locator('.ex-pivot-field[data-ex-field="Region"]')));
        await expect.poll(rowEntries).toEqual(['Region', 'Book']);
        await expect(pivot.locator('.ex-pivot-dragging')).toHaveCount(0);
        expect(errors).toEqual([]);
    } finally {
        await context.close();
    }
});
