import { test, expect, settled } from './fixtures.mjs';

// The Search Box (ADR-0852), driven with a real keyboard against /search. What layers 1 and 2 cannot see is here: that
// typing at machine speed reaches the rows whole however late a circuit answers, that Tab comes to the box before the
// grid, and that the band is painted in the root's own room, the rows scrolling under the header and never under it.

const grid = (page) => page.locator('.ex-grid').first();
const box = (page) => page.locator('.ex-grid .ex-search-box input');
const rows = (page) => page.locator('.ex-grid .ex-viewport .ex-row');

async function searchByKeyboard(page) {
    await page.goto('/search');
    await expect(rows(page).first()).toBeVisible();
    await page.locator('h1').click();
    await page.locator('.ex-grid').evaluate((root) => root.querySelector('.ex-search-box input').focus());

    // Every word, in any column: Novak trades every third row and Credit every fourth, 100 of 1,200.
    await page.keyboard.type('novak credit');
    await settled(grid(page));
    await expect(page.locator('.ex-table')).toHaveAttribute('aria-rowcount', '101');
    await expect(box(page), 'what was typed stands whole').toHaveValue('novak credit');

    // A number is found as it is displayed, and ↓ asks at once and takes the keyboard to the rows.
    await box(page).fill('1,111,000');
    await page.keyboard.press('ArrowDown');
    await settled(grid(page));
    await expect(page.locator('.ex-table')).toHaveAttribute('aria-rowcount', '2');
    await expect(rows(page)).toHaveText(['1111FXNovak1,111,000']);
    expect(await box(page).evaluate((input) => input === document.activeElement), 'the keyboard is the grid\'s').toBe(false);

    await box(page).click();
    await page.keyboard.press('Escape');
    await settled(grid(page));
    await expect(page.locator('.ex-table')).toHaveAttribute('aria-rowcount', '1201');
}

test('@behaviour FL-18 / ADR-0852: words typed at machine speed narrow the rows across the columns, as displayed', async ({ page }) => {
    await searchByKeyboard(page);
});

test('@blazor FL-22 / ADR-0852: the Search Box asks .NET\'s source the same', async ({ page }) => {
    await searchByKeyboard(page);
});

test('@behaviour FL-17 / ADR-0852: Tab comes to the box before the grid, and the band keeps its own room', async ({ page }) => {
    await page.goto('/search');
    await expect(rows(page).first()).toBeVisible();
    await box(page).click();
    await page.keyboard.press('Tab');
    await settled(grid(page));
    expect(await page.evaluate(() => document.activeElement.closest('.ex-scroller') !== null), 'the grid is next').toBe(true);
    const [band, header] = [await page.locator('.ex-search-box').boundingBox(), await page.locator('.ex-header').boundingBox()];
    expect(Math.abs(header.y - (band.y + band.height)), 'the header starts where the band ends').toBeLessThan(1);
    const scroller = await page.locator('.ex-grid .ex-scroller').first().boundingBox();
    expect(band.height + scroller.height, 'the band comes off the declared height').toBe(360);
});
