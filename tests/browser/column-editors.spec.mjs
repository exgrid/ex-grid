import { test, expect, settled, twoFrames } from './fixtures.mjs';
import { phone, inVisualViewport } from './touch.mjs';

// The editors of a column (ADR-0850), driven with real keys, presses and touches against /column-editors. What layers 1
// and 2 cannot see is here: that the list stands at its cell and a real press on a choice reaches it before the editor
// loses the keyboard, that a checkbox takes a real press through rows that take none, and that an empty box is
// seen. On Blazor, that the choices a row decides are asked of .NET and the value read there arrives with its type.

const open = async (page) => {
    await page.goto('/column-editors');
    await expect(page.locator('.ex-grid').first().locator('.ex-row').first()).toBeVisible();
};

const grid = (page) => page.locator('.ex-grid').first();
const cell = (page, row, column) => grid(page).locator(`[id$='r${row}c${column}']`);
// Cells are pointer-events: none by design (ADR-0004): the press is hit-tested through to the Viewport.
const clickCell = (page, row, column) => cell(page, row, column).click({ force: true, position: { x: 8, y: 14 } });
const choices = (page) => grid(page).locator('.ex-completion-item');
const edited = (page) => page.locator('#edit-status');

const SIDE = 1;
const VENUE = 2;
const QUANTITY = 3;
const LIVE = 4;
const SETTLES = 5;

/** A choice pressed, a row's own choices typed into, a number refused and then written, all with real input. */
async function writeThroughTheEditors(page) {
    await clickCell(page, 0, SIDE);
    await page.keyboard.press('F2');
    await expect(choices(page)).toHaveText(['Buy', 'Sell', 'Sell short', 'Buy to cover']);
    const [under, list] = [await cell(page, 0, SIDE).boundingBox(), await grid(page).locator('.ex-completion').boundingBox()];
    expect(Math.abs(list.x - under.x), 'the list stands at its cell\'s left edge').toBeLessThan(3);
    expect(Math.abs(list.y - (under.y + under.height)), 'and at its bottom edge').toBeLessThan(3);
    await choices(page).nth(2).click();
    await expect(edited(page)).toHaveText('Edited: 1 Side string Sell short');
    await expect(cell(page, 0, SIDE)).toHaveText('Sell short');

    // The keys go in at machine speed, before the row's choices are answered: the commit waits for them.
    await clickCell(page, 1, VENUE);
    await page.keyboard.type('trade');
    await page.keyboard.press('Enter');
    await expect(edited(page)).toHaveText('Edited: 2 Venue string Tradeweb');

    await clickCell(page, 0, QUANTITY);
    await page.keyboard.type('50');
    await page.keyboard.press('Enter');
    await expect(grid(page).locator('.ex-message-error')).toHaveText('50 is below the smallest number allowed, 100.');
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('7,500');
    await page.keyboard.press('Enter');
    await expect(edited(page)).toHaveText('Edited: 1 Quantity number 7500');
}

/** A checkbox pressed and spaced, and a filled order's, whose press only selects its cell. */
async function tickTheBoxes(page) {
    const box = (row) => cell(page, row, LIVE).locator('.ex-check');
    // An empty box is seen: its edge is the text's colour, not the tick's, which is the Canvas's in a light page.
    const edge = await box(1).evaluate((element) => {
        const style = getComputedStyle(element);
        return { edge: style.borderTopColor, text: getComputedStyle(element.parentElement).color, inside: style.backgroundColor };
    });
    expect(edge.edge).toBe(edge.text);
    expect(edge.edge).not.toBe(edge.inside);

    await box(1).click();
    await expect(edited(page)).toHaveText('Edited: 2 Live boolean true');
    await expect(box(1)).toHaveAttribute('aria-checked', 'true');
    await expect(box(3)).toHaveAttribute('aria-checked', 'mixed');
    await clickCell(page, 3, LIVE);
    await page.keyboard.press('Space');
    await expect(edited(page)).toHaveText('Edited: 4 Live boolean true');

    await box(2).click({ force: true });
    await page.keyboard.press('Space');
    await clickCell(page, 0, LIVE);
    await page.keyboard.press('Space');
    // The keys are taken in order, so the filled order's have been handled by the time order 1's is written.
    await expect(edited(page)).toHaveText('Edited: 1 Live boolean false');
    await settled(grid(page));
    await expect(box(2)).toHaveAttribute('aria-checked', 'false');
    await expect(grid(page).locator('input.ex-editor')).toHaveCount(0);
}

/** A day pressed in the calendar, and one chosen by key, from the day the cell holds. */
async function chooseDays(page) {
    const calendar = grid(page).locator('.ex-calendar');
    await clickCell(page, 0, SETTLES);
    await page.keyboard.press('F2');
    await expect(calendar.locator('[aria-selected=true]')).toHaveAttribute('data-ex-day', '2026-12-24');
    const [under, box] = [await cell(page, 0, SETTLES).boundingBox(), await calendar.boundingBox()];
    expect(Math.abs(box.y - (under.y + under.height)), 'the calendar stands under its cell').toBeLessThan(3);
    // Every week is within the box's own height, which the grid's is enough for here: none is scrolled out of sight.
    expect(await calendar.evaluate((element) => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(0);
    await calendar.locator('[data-ex-turn="1"]').click();
    await calendar.locator('[data-ex-day="2027-01-15"]').click();
    await expect(edited(page)).toHaveText('Edited: 1 Settles day 2027-01-15');
    await expect(cell(page, 0, SETTLES)).toHaveText('2027-01-15');
    await expect(calendar).toHaveCount(0);

    await page.keyboard.press('F2');
    await page.keyboard.press('Alt+ArrowDown');
    for (const key of ['ArrowRight', 'ArrowDown', 'PageUp', 'Enter']) await page.keyboard.press(key);
    await expect(edited(page)).toHaveText('Edited: 1 Settles day 2026-12-23');
}

test('ED-71, ED-73: a day is pressed in the calendar under the cell, and chosen by key, and arrives as a day (ADR-0851) @behaviour', async ({ page }) => {
    await open(page);
    await chooseDays(page);
});

test('ED-71, ED-75: a day chosen in the browser arrives in .NET as the DateOnly it is (ADR-0851) @blazor', async ({ page }) => {
    await open(page);
    await chooseDays(page);
});

test('ED-60, ED-64, ED-65, ED-67, ED-69: a list, a row\'s own list, a number and a checkbox are written with real input, and hand over values (ADR-0850) @behaviour', async ({ page }) => {
    await open(page);
    await writeThroughTheEditors(page);
    await tickTheBoxes(page);
});

test('ED-65, ED-67, ED-69: a row\'s choices are asked of .NET, a commit made first waits for them, and what was read arrives with its type (ADR-0850) @blazor', async ({ page }) => {
    await open(page);
    await writeThroughTheEditors(page);
    await tickTheBoxes(page);
});

test('ED-64: the list stands in the touch editor\'s own frame, inside what the phone shows, and a tap writes a choice (ADR-0850, ADR-0262) @behaviour', async ({ browser }) => {
    const { context, page, grid: root, doubleTap, errors } = await phone(browser, { width: 412, height: 860 }, '/column-editors');
    try {
        await doubleTap(0, SIDE);
        const list = root.locator('.ex-completion-framed');
        await expect(list).toBeVisible();
        await expect.poll(() => inVisualViewport(list)).toBe('inside');
        await list.locator('.ex-completion-item').nth(1).tap();
        await expect(edited(page)).toHaveText('Edited: 1 Side string Sell');
        expect(errors).toEqual([]);
    } finally {
        await context.close();
    }
});

test('ED-71: the calendar stands in the touch editor\'s own frame, inside what the phone shows, and a tap writes a day (ADR-0851, ADR-0262) @behaviour', async ({ browser }) => {
    const { context, page, grid: root, doubleTap, touch, errors } = await phone(browser, { width: 412, height: 860 }, '/column-editors');
    try {
        // Settles is past the phone's right edge.
        await root.locator('.ex-scroller').first().evaluate((scroller) => { scroller.scrollLeft = scroller.scrollWidth; });
        await twoFrames(page);
        await settled(root);
        await doubleTap(0, SETTLES);
        const calendar = root.locator(':scope > .ex-edit-dialog .ex-calendar');
        await expect(calendar).toBeVisible();
        await expect.poll(() => inVisualViewport(calendar)).toBe('inside');
        // The page is panned by now, where Playwright's own tap aims beside the day.
        const day = await calendar.locator('[data-ex-day="2026-12-09"]').boundingBox();
        await touch('touchStart', { x: Math.round(day.x + (day.width / 2)), y: Math.round(day.y + (day.height / 2)) });
        await touch('touchEnd');
        await expect(edited(page)).toHaveText('Edited: 1 Settles day 2026-12-09');
        expect(errors).toEqual([]);
    } finally {
        await context.close();
    }
});
