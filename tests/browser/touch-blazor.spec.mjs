import { test, expect, settled, setRoundTrip, circuitQuiet } from './fixtures.mjs';
import { inVisualViewport, phone } from './touch.mjs';

// Touch on both Blazor hosts (ADR-0700, RT-2, RT-6, RT-8, RT-10, RT-13): what touch.spec.mjs holds on the React host,
// where it passes through Blazor. On the Server host every write a touch makes crosses a circuit with a round trip of
// its own, so these tests are where a touch's outcome is shown not to depend on that timing: text typed the moment a
// double tap lands goes whole into its edit, Fill's Apply writes once, and a Field List drag reaches the layout .NET
// binds. The gestures themselves are the Script Core's and are judged on the React host.

const KIND = 1;
const QUANTITY = 3;

test.afterEach(async () => {
    await setRoundTrip(0);
});

const middle = async (locator) => {
    const box = await locator.boundingBox();
    return { x: Math.round(box.x + (box.width / 2)), y: Math.round(box.y + (box.height / 2)) };
};

test('RT-8 / ADR-0045 Q25: over a slow circuit, text typed the moment a double tap lands goes into that edit whole and once, and a double tap on a cell that takes no write opens nothing @blazor', async ({ browser }) => {
    const { context, page, grid, bring, doubleTap, errors } = await phone(browser, { width: 412, height: 839 });
    try {
        // Line 4's Quantity reaches past the screen's edge. Brought onto it here, so that nothing waits between the taps below.
        await bring(3, QUANTITY);
        await setRoundTrip(150);
        const dialog = grid.locator(':scope > .ex-edit-dialog[role=dialog]');
        // A record's Kind takes no write (ADR-0520): two taps there open nothing, and the key typed after them lands
        // nowhere. What shows it is read after the next edit has been seen, as the keys are taken in order.
        await doubleTap(0, KIND);
        await page.keyboard.type('x');
        // Line 4's Quantity, double tapped, and typed on at once: no wait for the dialog, nor for the circuit.
        await doubleTap(3, QUANTITY);
        await page.keyboard.type('250');
        await page.keyboard.press('Enter');
        // A double tap edits the text that is there, as a double click does (ADR-0045 Q4): what was typed follows it.
        await expect(page.locator('#edit-status')).toHaveText('Edited: line 4 Quantity=8000250');
        await expect(dialog).toHaveCount(0);
        await circuitQuiet();
        await settled(grid);
        await expect(grid.locator(`[id$='r3c${QUANTITY}']`)).toHaveText('8000250');
        await expect(grid.locator(`[id$='r0c${KIND}']`)).toHaveText('Buy');
        await expect(page.locator('#edit-discarded-status')).toHaveText('Edit discarded: —');
        expect(errors).toEqual([]);
    } finally {
        await context.close();
    }
});

test('RT-13 / ADR-0700 section 9: on the MudBlazor Chrome, a double tap edits in a frame inside the screen, and its OK commits through .NET @blazor', async ({ browser }) => {
    const { context, page, grid, doubleTap, errors } = await phone(browser, { width: 412, height: 839 }, '/script-grid-mud');
    try {
        const TRADER = 1;
        await doubleTap(0, TRADER);
        const dialog = grid.locator(':scope > .ex-edit-dialog[role=dialog]');
        await expect(dialog).toBeVisible();
        await expect.poll(() => inVisualViewport(dialog)).toBe('inside');
        const field = dialog.locator('input').first();
        await expect(field).toBeFocused();
        await field.fill('Zed');
        await dialog.getByRole('button', { name: 'OK', exact: true }).tap();
        await expect(dialog).toBeHidden();
        // The page's handler is told the edit in .NET (it records it, and writes no row back).
        await expect(page.locator('#script-mud-edited')).toHaveText('Edited: Trader = Zed');
        expect(errors).toEqual([]);
    } finally {
        await context.close();
    }
});

test('RT-6 / ADR-0700 section 11: on a Blazor Sheet over a slow circuit, Fill\'s Apply writes once, and .NET\'s Undo takes the whole Fill back @blazor', async ({ browser }) => {
    const { context, page, grid, tap, longPress, centre, touch, errors } = await phone(browser, undefined, '/script-sheet');
    const column = async (sheetColumn) => grid.evaluate((root, c) => [0, 1]
        .map(row => root.querySelector(`[id$='-r${row}c${c}']`)?.textContent), sheetColumn);
    try {
        await setRoundTrip(150);
        // A1:A2, 2 and 3, chosen by the Selection Handle.
        await tap(0, 0);
        const handle = grid.locator('.ex-selection-handle');
        await expect(handle).toHaveCount(1);
        let from = await middle(handle);
        const down = await centre(1, 0);
        await touch('touchStart', from);
        await touch('touchMove', { x: from.x, y: Math.round((from.y + down.y) / 2) });
        await touch('touchMove', { x: from.x, y: down.y + 4 });
        await touch('touchEnd');
        await settled(grid);
        await longPress(1, 0);
        const menu = grid.locator(':scope > .ex-popover[role=menu]');
        await touch('touchStart', await middle(menu.getByRole('menuitem', { name: 'Fill', exact: true })));
        await touch('touchEnd');
        const bar = grid.locator(':scope > .ex-fill-bar');
        await expect(bar).toBeVisible();
        // The handle dragged one column across, into B, and lifted: the preview stands and nothing is written.
        from = await middle(handle);
        const across = await centre(1, 1);
        await touch('touchStart', from);
        await touch('touchMove', { x: Math.round((from.x + across.x) / 2), y: from.y });
        await touch('touchMove', { x: across.x + 4, y: from.y });
        await touch('touchEnd');
        await expect(grid.locator('.ex-fill-target')).toHaveCount(1);
        await touch('touchStart', await middle(bar.getByRole('button', { name: 'Apply' })));
        await touch('touchEnd');
        await expect(bar).toHaveCount(0);
        await expect.poll(() => column(1)).toEqual(['2', '3']);
        await expect(page.locator('#script-sheet-editing')).toHaveText('Editing: no');
        await circuitQuiet();
        // One step: .NET's Undo, asked once, takes both cells back.
        await page.locator('#script-sheet-undo').click();
        await expect(page.locator('#script-sheet-undone')).toHaveText('Undone');
        await expect.poll(() => column(1)).toEqual(['', '']);
        await expect.poll(() => column(0)).toEqual(['2', '3']);
        expect(errors).toEqual([]);
    } finally {
        await context.close();
    }
});

for (const chrome of ['builtin', 'mud']) {
    test(`RT-10 / ADR-0700 section 13: on a phone, a grip drags a field of the ${chrome === 'mud' ? 'MudBlazor' : 'Built-in'} Field List into Rows, and the layout .NET binds follows @blazor`, async ({ browser }) => {
        const { context, page, touch, errors } = await phone(browser, { width: 412, height: 860 }, `/script-pivot${chrome === 'mud' ? '?chrome=mud' : ''}`);
        try {
            await setRoundTrip(150);
            const pivot = page.locator('.ex-pivot').first();
            const pane = pivot.locator('.ex-pivot-field-list');
            await pane.evaluate(element => element.scrollIntoView({ block: 'start' }));
            const status = page.locator('#script-pivot-layout');
            const before = await status.textContent();
            // The Built-in pane marks its parts data-ex-field and data-ex-area, a Razor Chrome's slots data-ex-pivot-field
            // and data-ex-pivot-area (PivotScriptSlotAttributes).
            const [fieldMark, areaMark] = chrome === 'mud' ? ['data-ex-pivot-field', 'data-ex-pivot-area'] : ['data-ex-field', 'data-ex-area'];
            const rows = pane.locator(`[${areaMark}="rows"]`);
            const field = pane.locator(`[${fieldMark}]`).filter({ has: page.locator('.ex-pivot-grip') });
            // The first field of the list that is not in Rows yet, by its grip, onto Rows' last entry: it goes before that
            // entry, as the mouse's drop there puts it.
            const names = await field.evaluateAll((elements, mark) => elements.map(element => element.getAttribute(mark)), fieldMark);
            const inRows = (before ?? '').replace(/^Rows: /u, '').split(', ').filter(name => name !== '');
            const name = names.find(candidate => !inRows.includes(candidate));
            expect(name, `a field not in Rows among ${JSON.stringify(names)}`).toBeDefined();
            // The list shows two or three fields of its own on a phone: the grip is brought into it first, as a finger does.
            const grip = pane.locator(`[${fieldMark}="${name}"] .ex-pivot-grip`).first();
            await grip.scrollIntoViewIfNeeded();
            const from = await middle(grip);
            const to = await middle(rows.locator(chrome === 'mud' ? '[data-ex-pivot-entry]' : '.ex-pivot-entry').last());
            await touch('touchStart', from);
            await touch('touchMove', { x: Math.round((from.x + to.x) / 2), y: Math.round((from.y + to.y) / 2) });
            await touch('touchMove', to);
            await touch('touchEnd');
            await expect(status).toHaveText(`Rows: ${[...inRows.slice(0, -1), name, ...inRows.slice(-1)].join(', ')}`);
            await expect(pivot.locator('.ex-pivot-dragging')).toHaveCount(0);
            expect(errors).toEqual([]);
        } finally {
            await context.close();
        }
    });
}
