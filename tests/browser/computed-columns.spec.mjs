import { test, expect } from './fixtures.mjs';

// Columns a user computes (ADR-0894) against /computed-columns. Layers 1 and 2 hold the formula, its refusals and what
// the grid reports; here is what only the whole path shows: keys typed into the form in the popover, the page answering
// with other columns, and a figure that never ends (2 / 3) painted, which on Blazor crosses to the browser on the wire.

const grid = page => page.locator('.ex-grid').first();
const headers = async page => (await grid(page).locator('.ex-header-cell').allInnerTexts()).map(text => text.replace(/[^\w].*$/su, ''));
const cell = (page, row, column) => grid(page).locator(`[id$='r${row}c${column}']`);
const status = page => page.locator('#computed-status');
const menuItem = (page, name) => grid(page).getByRole('menuitem', { name });

const openMenu = async (page, header) => {
    await grid(page).locator('.ex-header-cell').filter({ hasText: header }).locator('.ex-menu-button').click();
    await expect(grid(page).locator('.ex-popover [role=menu]')).toBeVisible();
};

for (const host of ['@behaviour', '@blazor']) {
    test(`a user adds a column by a formula, is told of one not finished, and changes and removes it (FN-22a, ADR-0894) ${host}`, async ({ page }) => {
        await page.goto('/computed-columns');
        await expect(cell(page, 0, 0)).toHaveText('Bond 1');

        await openMenu(page, 'Cost');
        await menuItem(page, 'Add computed column…').click();
        const formula = grid(page).locator('.ex-popover .ex-computed-form-formula');
        const form = grid(page).locator('.ex-popover .ex-width-form');
        await expect(grid(page).locator('.ex-popover .ex-width-form-field').first()).toBeFocused();
        await page.keyboard.type('Gain');
        // A press on a column's button writes its reference and leaves the keyboard in the formula.
        await form.getByRole('button', { name: 'Price', exact: true }).click();
        await page.keyboard.type('/');
        await form.getByRole('button', { name: 'Cost', exact: true }).click();
        await page.keyboard.type('-');
        await page.keyboard.press('Enter');
        await expect(grid(page).locator('.ex-popover .ex-width-form-message')).toHaveText('The formula is not finished.');
        await expect(formula).toBeFocused();
        await page.keyboard.type('1');
        await expect(grid(page).locator('.ex-popover .ex-width-form-message')).toBeHidden();
        await form.locator('.ex-computed-form-format').selectOption({ label: '12.3%' });
        await form.getByRole('button', { name: 'OK' }).click();

        await expect(status(page)).toHaveText('Computed: Gain =[@Price]/[@Cost]-1');
        await expect.poll(() => headers(page)).toEqual(['Instrument', 'Quantity', 'Cost', 'Gain', 'Price']);
        await expect(cell(page, 0, 3)).toHaveText(/^[-−]33\.3%$/u);
        await expect(cell(page, 1, 3)).toHaveText('0.0%');

        await openMenu(page, 'Gain');
        await menuItem(page, 'Edit computed column…').click();
        await expect(formula).toHaveValue('=[@Price]/[@Cost]-1');
        await formula.fill('=([@Price]-[@Cost])*[@Quantity]');
        await form.locator('.ex-computed-form-format').selectOption({ index: 0 });
        await page.keyboard.press('Tab');
        await form.getByRole('button', { name: 'OK' }).click();
        await expect(cell(page, 2, 3)).toHaveText('300');

        await openMenu(page, 'Gain');
        await menuItem(page, 'Remove computed column').click();
        await expect(status(page)).toHaveText('Computed: none');
        await expect.poll(() => headers(page)).toEqual(['Instrument', 'Quantity', 'Cost', 'Price']);
    });
}
