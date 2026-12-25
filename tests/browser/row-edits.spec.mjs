import { test, expect, settled } from './fixtures.mjs';

// Rows added and deleted from the grid (ADR-0858), against /search?edits, whose handler answers an insertion a moment later, as
// over a connection. What layers 1 and 2 cannot see is that the browser hands the grid these keys before it zooms by them, and
// that what is typed at machine speed after one lands in the row it added.

const grid = (page) => page.locator('.ex-grid').first();
const cell = (page, row, column) => page.locator(`.ex-grid .ex-viewport .ex-row[aria-rowindex="${row + 3}"] .ex-cell[aria-colindex="${column}"]`);
const shown = (page, row) => page.evaluate((index) => {
    const found = document.querySelector(`.ex-grid .ex-viewport .ex-row[aria-rowindex="${index}"]`);
    return found === null ? null : [...found.querySelectorAll('.ex-cell')].map((each) => each.textContent.trim());
}, row + 3);

async function addedAndDeleted(page) {
    await page.goto('/search?edits=1');
    await expect(cell(page, 0, 1)).toHaveText('1');
    await settled(grid(page));
    const scale = await page.evaluate(() => globalThis.devicePixelRatio);

    // Two rows asked for above the third, and a Book typed at once: it waits for the rows and goes into the first.
    await cell(page, 2, 2).click({ force: true });
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Control+Shift+Equal');
    await page.keyboard.type('Gilts');
    await page.keyboard.press('Enter');
    await expect(cell(page, 2, 2)).toHaveText('Gilts');
    await settled(grid(page));
    expect((await shown(page, 2)).slice(0, 2)).toEqual(['1201', 'Gilts']);
    expect((await shown(page, 3)).slice(0, 2)).toEqual(['1202', 'New']);
    expect((await shown(page, 4)).slice(0, 2)).toEqual(['3', 'FX']);

    // Enter moved to the next row; Ctrl+Minus takes that one out, and the Focus is on the one that took its place.
    await page.keyboard.press('Control+Minus');
    await expect(cell(page, 3, 1)).toHaveText('3');
    await settled(grid(page));
    await expect(grid(page).locator('.ex-announce')).toHaveText('Rows deleted: 1.');
    await page.keyboard.type('Swaps');
    await page.keyboard.press('Enter');
    await expect(cell(page, 3, 2)).toHaveText('Swaps');
    expect(await page.evaluate(() => globalThis.devicePixelRatio), 'the browser never zoomed').toBe(scale);

    // The menu's command is the same gesture, below the row pressed.
    await settled(grid(page));
    await cell(page, 0, 2).click({ button: 'right', force: true });
    await page.getByRole('menuitem', { name: 'Insert rows below' }).click();
    await expect(cell(page, 1, 1)).toHaveText('1203');
}

test('ED-80, ED-81, ED-82: rows are added and deleted by Excel\'s keys, and typing goes into the new row @behaviour', async ({ page }) => {
    await addedAndDeleted(page);
});

test('ED-80, ED-81, ED-82: rows are added and deleted through .NET, and typing goes into the new row @blazor', async ({ page }) => {
    await addedAndDeleted(page);
});
