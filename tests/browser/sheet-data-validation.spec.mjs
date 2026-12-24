import { test, expect } from './fixtures.mjs';
import { sheet, cell, expectFocusAt, pressAt } from './sheet-helpers.mjs';

// Data validation with real presses and keys and the browser's own form (ADR-0773, ADR-0774), on /workbook?rules=1, whose
// toolbar holds the item, over Claim: Qty in B2:B4, and E empty. What each rule lets in is judged by the shared cases, and
// what each alert, list and dialog does by layer 2 (sheet-data-validation.test.ts); here, what only a browser shows: that the
// question has the keyboard before the next key and gives it back, and where the button, the list and the message stand.

test.use({ viewport: { width: 1280, height: 1000 } });

function popover(page) {
    return page.locator('#workbook .ex-popover');
}

function alert(page) {
    return page.locator('#workbook').getByRole('alertdialog');
}

/** Opens the Data Validation dialog from the toolbar on the cells from `at` and `down` below it. */
async function openDialog(page, grid, at, down) {
    await pressAt(cell(grid, at));
    for (let i = 0; i < down; i++) await page.keyboard.press('Shift+ArrowDown');
    await pressAt(page.locator('#workbook .ex-sheet-toolbar').getByRole('button', { name: 'Data Validation' }));
    await expect(popover(page).getByRole('menuitemradio', { name: 'Data Validation…' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(popover(page).getByRole('combobox', { name: 'Allow' })).toBeFocused();
}

test('SH-165/SH-168: a Warning set by the keys has the keyboard before the next key, and the gesture goes on after its answer (ADR-0773) @behaviour', async ({ page }) => {
    await page.goto('/workbook?rules=1');
    const grid = sheet(page);
    await openDialog(page, grid, 'B2', 2);
    await popover(page).getByRole('combobox', { name: 'Allow' }).selectOption('whole');
    await popover(page).getByRole('textbox', { name: 'Minimum' }).fill('1');
    await popover(page).getByRole('textbox', { name: 'Maximum' }).fill('10');
    await pressAt(popover(page).getByRole('tab', { name: 'Error Alert' }));
    await popover(page).getByRole('combobox', { name: 'Style' }).selectOption('warning');
    await popover(page).getByRole('textbox', { name: 'Title' }).fill('Quantity');
    // Enter in a field of the form is its OK, and the keyboard is the grid's again.
    await page.keyboard.press('Enter');
    await expect(popover(page)).toHaveCount(0);

    // Typed without a pause: y is the question's, and the 7 after it goes into the cell Enter went on to.
    await pressAt(cell(grid, 'B2'));
    await page.keyboard.type('12');
    await page.keyboard.press('Enter');
    await page.keyboard.press('y');
    await page.keyboard.type('7');
    await page.keyboard.press('Enter');
    await expect(cell(grid, 'B2')).toHaveText('12');
    await expect(cell(grid, 'B3')).toHaveText('7');
    await expect(alert(page)).toHaveCount(0);

    // A press on another cell waits behind the question, which stands inside the Sheet, and goes on after Yes.
    await page.keyboard.type('99');
    await pressAt(cell(grid, 'D2'));
    await expect(alert(page)).toHaveAccessibleName('Quantity');
    await expect(alert(page).getByRole('button', { name: 'No' })).toBeFocused();
    const insideTheSheet = async () => {
        const [box, whole] = [await alert(page).boundingBox(), await page.locator('#workbook .ex-sheet').boundingBox()];
        for (const part of [box, await alert(page).getByRole('button', { name: 'Cancel' }).boundingBox()]) {
            expect(part.x).toBeGreaterThanOrEqual(whole.x);
            expect(part.x + part.width).toBeLessThanOrEqual(whole.x + whole.width);
            expect(part.y).toBeGreaterThanOrEqual(whole.y);
            expect(part.y + part.height).toBeLessThanOrEqual(whole.y + whole.height);
        }
        return whole.width;
    };
    await insideTheSheet();
    // And inside one as narrow as a phone, its three buttons with it.
    await page.locator('#workbook .ex-sheet').evaluate((element) => { element.style.width = '300px'; });
    expect(await insideTheSheet()).toBe(300);
    await page.locator('#workbook .ex-sheet').evaluate((element) => { element.style.width = ''; });
    await pressAt(alert(page).getByRole('button', { name: 'Yes' }));
    await expect(cell(grid, 'B4')).toHaveText('99');
    await expectFocusAt(grid, 'D2');

    // The keyboard is the grid's again.
    await page.keyboard.press('ArrowDown');
    await expectFocusAt(grid, 'D3');
});

test('SH-166/SH-167/DC-72: a list\'s button stands beside the Focus\'s cell and its list under it, the message making way (ADR-0773, ADR-0774) @behaviour', async ({ page }) => {
    await page.goto('/workbook?rules=1');
    const grid = sheet(page);
    await openDialog(page, grid, 'E2', 2);
    await popover(page).getByRole('combobox', { name: 'Allow' }).selectOption('list');
    await popover(page).getByRole('textbox', { name: 'Source' }).fill('open,held,closed');
    await pressAt(popover(page).getByRole('tab', { name: 'Input Message' }));
    await popover(page).getByRole('textbox', { name: 'Input message' }).fill('How the claim stands.');
    await pressAt(popover(page).getByRole('button', { name: 'OK' }));
    await expect(popover(page)).toHaveCount(0);

    // The button is past the cell's right edge, over the next cell, and follows the Focus.
    const button = grid.locator('.ex-cell-button');
    const beside = async (at) => {
        const box = await cell(grid, at).boundingBox();
        await expect.poll(async () => {
            const stood = await button.boundingBox();
            return stood !== null && stood.x >= box.x + box.width - 1 && stood.x < box.x + box.width + 4 && stood.y >= box.y && stood.y + stood.height <= box.y + box.height;
        }, `the button stands beside ${at}`).toBe(true);
    };
    await pressAt(cell(grid, 'E2'));
    await beside('E2');
    await page.keyboard.press('ArrowDown');
    await beside('E3');
    const message = grid.locator('.ex-message');
    await expect(message).toHaveText('How the claim stands.');

    // Its press opens the list under the cell, in the message's place; a press on a line enters it.
    await pressAt(button);
    const list = popover(page).getByRole('listbox');
    await expect(list).toBeFocused();
    await expect(message).toBeHidden();
    const [from, stands] = [await cell(grid, 'E3').boundingBox(), await popover(page).boundingBox()];
    expect(Math.abs(stands.y - (from.y + from.height))).toBeLessThanOrEqual(2);
    await pressAt(list.getByRole('option', { name: 'held' }));
    await expect(cell(grid, 'E3')).toHaveText('held');
    await expect(popover(page)).toHaveCount(0);

    // Alt+↓ typed straight after the Focus moved opens the next cell's, whatever has been painted, and a letter chooses.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Alt+ArrowDown');
    await page.keyboard.press('c');
    await page.keyboard.press('Enter');
    await expect(cell(grid, 'E4')).toHaveText('closed');
    await expect(cell(grid, 'E2')).toHaveText('');
});
