import { test, expect, settled } from './fixtures.mjs';

// What is cut read whole, and a grid with no rows (ADR-0859), on /search?cut=1. What layers 1 and 2 cannot see is here: that the
// browser aims a resting pointer at the header and the rows as the grid reads it, that the box stands clear of what it speaks
// for, and that the button over the empty rows takes a real press.

const shown = (page) => page.locator('.ex-grid .ex-message');

/** The middle of the cell `column` in `within`, read as one. */
const middle = (page, within, column) => page.locator(within).first().evaluate((row, at) => {
    const box = row.children[at].getBoundingClientRect();
    return { x: box.x + box.width / 3, y: box.y + box.height / 2, bottom: box.bottom };
}, column);

async function readsWhatIsCut(page) {
    await page.goto('/search?cut=1');
    const grid = page.locator('.ex-grid').first();
    await expect(page.locator('.ex-grid .ex-viewport .ex-row').first()).toBeVisible();
    await settled(grid);

    const cell = await middle(page, '.ex-grid .ex-viewport .ex-row', 3);
    await page.mouse.move(cell.x, cell.y);
    await expect(shown(page)).toHaveText('1,000');
    expect((await shown(page).boundingBox()).y, 'below the cell it speaks for').toBeGreaterThanOrEqual(cell.bottom - 1);

    const header = await middle(page, '.ex-grid .ex-header-row, .ex-grid .ex-header', 3);
    await page.mouse.move(header.x, header.y);
    await expect(shown(page)).toHaveText('Notional in euros');
    await page.keyboard.press('Escape');
    await expect(shown(page)).toHaveCount(0);

    await page.locator('.ex-grid .ex-search-box input').click();
    await page.keyboard.type('nobody');
    await settled(grid);
    await expect(page.locator('.ex-grid .ex-empty-words')).toHaveText('No row matches the filter.');
    await page.getByRole('button', { name: 'Clear the filter' }).click();
    await settled(grid);
    await expect(page.locator('.ex-table')).toHaveAttribute('aria-rowcount', '1202');
    await expect(page.locator('.ex-grid .ex-search-box input')).toHaveValue('');
}

test('@behaviour FN-23 / FL-49 / ADR-0859: a cut figure and a cut header are read whole, and a filter that left no row is cleared where it says so', async ({ page }) => {
    await readsWhatIsCut(page);
});

test('@blazor FN-23 / FL-49 / ADR-0859: the same over the bridge', async ({ page }) => {
    await readsWhatIsCut(page);
});
