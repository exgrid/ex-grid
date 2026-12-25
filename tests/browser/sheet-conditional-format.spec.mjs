import { test, expect } from './fixtures.mjs';
import { sheet, cell, pressAt } from './sheet-helpers.mjs';

// Conditional formatting with real presses and keys and the browser's own form (ADR-0770), on /workbook?rules=1, whose
// toolbar holds the item, over Claim's Amounts: D2 2480, D3 1737, D4 344.25, each a Formula of its row's Qty and Unit
// cost. What each rule holds on is judged by the shared cases, and what the dialog and the manager take and refuse by
// layer 2 (sheet-conditional-format.test.ts); here, what only a browser shows: that the lists walk and the dialog
// submits by the keys alone, that the look is what the cell is painted with, and that the keyboard is the grid's again.

test.use({ viewport: { width: 1280, height: 1000 } });

const lightRed = 'rgb(255, 199, 206)';
const darkRed = 'rgb(156, 0, 6)';
const noFill = 'rgba(0, 0, 0, 0)';

function popover(page) {
    return page.locator('#workbook .ex-popover');
}

/** Presses the toolbar's item, then a choice of its list by the keys: `down` presses of ↓ from the first, and Enter. */
async function choose(page, down) {
    await pressAt(page.locator('#workbook .ex-sheet-toolbar').getByRole('button', { name: 'Conditional Formatting' }));
    await expect(popover(page).getByRole('menuitemradio', { name: 'Highlight Cells Rules' })).toBeFocused();
    for (let i = 0; i < down; i++) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
}

test('SH-116/SH-117: a rule chosen, written and moved by the keys paints the cells it holds on, follows an edit and is undone (ADR-0770) @behaviour', async ({ page }) => {
    await page.goto('/workbook?rules=1');
    const grid = sheet(page);
    await expect(cell(grid, 'D2')).toHaveText('2480');

    // D2:D4, Highlight Cells Rules, Greater Than…: the dialog's Value has the keyboard, and Enter is the form's OK.
    await pressAt(cell(grid, 'D2'));
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+ArrowDown');
    await choose(page, 0);
    await expect(popover(page).getByRole('menuitemradio', { name: 'Greater Than…' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(popover(page).getByLabel('Applies to')).toHaveValue('D2:D4');
    await expect(popover(page).getByLabel('Value', { exact: true })).toBeFocused();
    await page.keyboard.type('1000');
    await page.keyboard.press('Enter');
    await expect(popover(page)).toHaveCount(0);
    for (const at of ['D2', 'D3']) {
        await expect(cell(grid, at)).toHaveCSS('background-color', lightRed);
        await expect(cell(grid, at)).toHaveCSS('color', darkRed);
    }
    await expect(cell(grid, 'D4')).toHaveCSS('background-color', noFill);

    // A colour scale over the same cells, the sixth list row's first choice: added first, its Fill wins and the first
    // rule's Font colour stays.
    await choose(page, 2);
    await expect(popover(page).getByRole('menuitemradio', { name: 'Green - Yellow - Red', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(cell(grid, 'D2')).toHaveCSS('background-color', 'rgb(99, 190, 123)');
    await expect(cell(grid, 'D2')).toHaveCSS('color', darkRed);
    await expect(cell(grid, 'D4')).toHaveCSS('background-color', 'rgb(248, 105, 107)');

    // Manage Rules…: ↓ goes to the second rule, Move Up puts it first, and nothing is painted again before OK.
    await choose(page, 6);
    const rows = popover(page).getByRole('option');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(rows.nth(1)).toBeFocused();
    await pressAt(popover(page).getByRole('button', { name: 'Move Up' }));
    await expect(rows.first()).toContainText('Cell Value > 1000');
    await expect(cell(grid, 'D2')).toHaveCSS('background-color', 'rgb(99, 190, 123)');
    await pressAt(popover(page).getByRole('button', { name: 'OK' }));
    await expect(popover(page)).toHaveCount(0);
    await expect(cell(grid, 'D2')).toHaveCSS('background-color', lightRed);
    await expect(cell(grid, 'D4')).toHaveCSS('background-color', 'rgb(248, 105, 107)');

    // The keyboard is the grid's: typed over B4, the quantity takes D4 over 1000 and its look with it.
    await pressAt(cell(grid, 'B4'));
    await page.keyboard.type('90');
    await page.keyboard.press('Enter');
    await expect(cell(grid, 'D4')).toHaveText('3442.5');
    await expect(cell(grid, 'D4')).toHaveCSS('background-color', lightRed);

    // Four steps: the entry, the order, the scale and the first rule.
    for (let i = 0; i < 4; i++) await page.keyboard.press('Control+Z');
    await expect(cell(grid, 'D4')).toHaveText('344.25');
    for (const at of ['D2', 'D3', 'D4']) await expect(cell(grid, at)).toHaveCSS('background-color', noFill);
});
