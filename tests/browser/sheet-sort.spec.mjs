import { test, expect } from './fixtures.mjs';
import { sheet, cell, pressAt } from './sheet-helpers.mjs';

// Sorting with a real pointer, real keys and the browser's own select boxes (ADR-0732), on /workbook's Claim (A1 Item,
// B1 Qty, C1 Unit cost, D1 Amount, its rows 2 to 4 each Amount =Bn*Cn, row 5 the Total). What the engines order, the
// range a command takes, the Sort Warning and what is refused are judged by the shared cases and layer 2
// (sheet-sort.test.ts); here, what only a browser shows: that the Context Menu's Custom Sort… opens the Sort dialog
// with the keyboard on its first column, that the native selects set a level, that Enter is OK, and that the keyboard
// is the grid's again after it, so Ctrl+Z reaches the Sheet.

test.use({ viewport: { width: 1280, height: 1000 } });

test('SH-96/SH-98: Custom Sort… from the Context Menu opens the Sort dialog on its first column; a level set in the selects and Enter sort the rows as one step, and Ctrl+Z puts them back (ADR-0732) @behaviour', async ({ page }) => {
    await page.goto('/workbook');
    const grid = sheet(page);
    await expect(cell(grid, 'A2')).toHaveText('Flights');

    // The claim's rows with their header, A1:D4, as a user selects them, and a right press inside.
    await pressAt(cell(grid, 'A1'));
    await pressAt(cell(grid, 'D4'), { modifiers: ['Shift'] });
    await pressAt(cell(grid, 'D4'), { button: 'right' });
    await page.getByRole('menuitem', { name: 'Custom Sort…', exact: true }).click();

    const dialog = page.getByRole('dialog', { name: 'Sort' });
    await expect(dialog).toBeVisible();
    const column = dialog.locator('.ex-sheet-sort-column').first();
    await expect(column).toBeFocused();
    await expect(dialog.getByRole('checkbox', { name: 'My data has headers' })).toBeChecked();
    await expect(column.locator('option:checked')).toHaveText('Item');

    await column.selectOption({ label: 'Qty' });
    const order = dialog.locator('.ex-sheet-sort-order').first();
    await expect(order.locator('option:checked')).toHaveText('Smallest to Largest');
    await order.selectOption('descending');
    await order.focus();
    await page.keyboard.press('Enter');

    await expect(dialog).toHaveCount(0);
    await expect(cell(grid, 'A2')).toHaveText('Taxis');
    await expect(cell(grid, 'A3')).toHaveText('Hotel, nights');
    await expect(cell(grid, 'A4')).toHaveText('Flights');
    // Each Amount followed its row, and the Total below the range still reads the three.
    await expect(cell(grid, 'D2')).toHaveText('344.25');
    await expect(cell(grid, 'A5')).toHaveText('Total');

    await page.keyboard.press('Control+z');
    await expect(cell(grid, 'A2')).toHaveText('Flights');
    await expect(cell(grid, 'A4')).toHaveText('Taxis');
});
