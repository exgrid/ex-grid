import { test, expect } from './fixtures.mjs';
import { sheet, cell, pressAt } from './sheet-helpers.mjs';

// AutoFilter with real keys and the browser's own form (ADR-0733, ADR-0734), on /workbook's Claim (A1 Item, B1 Qty,
// C1 Unit cost, D1 Amount; rows 2 to 4 a claim's lines, row 5 the Total). What the engines judge, the range Filter
// takes, the value list and the conditions, and what is refused are judged by the shared cases and layer 2
// (sheet-autofilter.test.ts, grid-cell-button.test.ts); here, what only a browser shows: that Ctrl+Shift+L reaches the
// Sheet and is not the browser's, that Alt+↓ on a header cell presses its Cell Button and the popover takes the
// keyboard on its search, that Enter there is the form's own submission, that the rows left out leave the Row Headings
// with the Sheet's numbers, and that the keyboard is the grid's again after it.

test.use({ viewport: { width: 1280, height: 1000 } });

const notice = (page) => page.locator('#workbook .ex-sheet-notice');

function headings(grid) {
    return grid.locator('.ex-row-heading');
}

test('SH-103/DC-69: Ctrl+Shift+L puts a Cell Button in each header cell, Alt+↓ opens its filter on the search, Enter filters the rows, and Ctrl+Shift+L shows them again (ADR-0733, ADR-0734) @behaviour', async ({ page }) => {
    await page.goto('/workbook');
    const grid = sheet(page);
    await expect(cell(grid, 'A2')).toHaveText('Flights');

    await pressAt(cell(grid, 'A1'));
    await page.keyboard.press('Control+Shift+L');
    const buttons = grid.locator('.ex-cell-button');
    await expect(buttons).toHaveCount(4);
    await expect(grid.locator('.ex-cell-button[aria-label="Item: filter"]')).toBeVisible();

    // Alt+↓ on the Focus's header cell presses its button: the popover stands under it with the keyboard on its search.
    await page.keyboard.press('Alt+ArrowDown');
    const popover = page.locator('.ex-popover').filter({ has: page.locator('.ex-sheet-filter') });
    await expect(popover).toBeVisible();
    const search = popover.getByRole('searchbox', { name: 'Search' });
    await expect(search).toBeFocused();
    await expect(grid.locator('.ex-cell-button[aria-label="Item: filter"]')).toHaveAttribute('aria-expanded', 'true');

    // Typed in the search, the list keeps Flights alone; Enter is the form's OK.
    await page.keyboard.type('fli');
    await expect(popover.locator('.ex-value-list label')).toHaveText(['Flights']);
    await page.keyboard.press('Enter');

    await expect(popover).toHaveCount(0);
    await expect(grid.locator('.ex-cell-button[aria-label="Item: filter"]')).toHaveAttribute('data-ex-filtered', '');
    // Rows 3 to 5 are left out: the Row Headings keep the Sheet's numbers and go on from 6.
    await expect.poll(async () => (await headings(grid).allInnerTexts()).slice(0, 4)).toEqual(['1', '2', '6', '7']);
    await expect(notice(page)).toHaveText('1 of 4 records found');

    // The keyboard is the grid's again: Ctrl+Shift+L takes the AutoFilter away and every row is shown.
    await page.keyboard.press('Control+Shift+L');
    await expect(buttons).toHaveCount(0);
    await expect.poll(async () => (await headings(grid).allInnerTexts()).slice(0, 5)).toEqual(['1', '2', '3', '4', '5']);
    await expect(cell(grid, 'A5')).toHaveText('Total');
});
