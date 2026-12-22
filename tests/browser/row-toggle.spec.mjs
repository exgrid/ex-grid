import { test, expect, circuitQuiet, holdAnswers, settled } from './fixtures.mjs';
import { SERVER } from './hosting.mjs';
import { gridElement } from './keyboard.mjs';

// A row's toggle (ADR-0710) on /row-groups: what only a browser shows of it. A real press reaches the button through a
// row that takes no pointer, is heard once, and selects its cell; Space opens again; and over a circuit two presses before
// the answer ask for the same thing. The arrangement is layer 1's (packages/core/test/row-groups.test.ts,
// dotnet/tests/ExGrid.Tests/RowGroupsTests.cs) and the DOM's layer 2's (packages/core/test/grid-row-toggle.test.ts).

test.beforeEach(async ({ page }) => {
    await page.goto('/row-groups');
    await expect(rows(page).first()).toBeVisible();
    await answered(page);
});

const grid = (page) => page.locator('.ex-grid');
const rows = (page) => grid(page).locator('.ex-viewport .ex-row');
const toggle = (page, name) => rows(page).filter({ has: page.getByRole('gridcell', { name, exact: true }) }).locator('.ex-row-toggle');
const heard = (page) => page.locator('#row-toggled');
const names = async (page) => (await rows(page).locator('.ex-cell:first-child').allInnerTexts()).map((text) => text.trim());
const focus = (page) => gridElement(grid(page)).getAttribute('aria-activedescendant');

async function answered(page) {
    await settled(grid(page));
    await circuitQuiet();
}

test('VZ-30, VZ-31 / ADR-0710: a press closes a desk and Space opens it again, the Focus on its row throughout @behaviour', async ({ page }) => {
    expect(await names(page)).toEqual(['Credit', 'London', 'Tokyo', 'Total Credit', 'FX', 'London', 'Tokyo', 'Total FX', 'Rates', 'London', 'Tokyo', 'Total Rates']);

    await toggle(page, 'FX').click();
    await expect(heard(page)).toHaveText('Toggled: FX closed');
    await answered(page);
    expect(await names(page)).toEqual(['Credit', 'London', 'Tokyo', 'Total Credit', 'FX', 'Rates', 'London', 'Tokyo', 'Total Rates']);
    expect(await focus(page)).toMatch(/r4c0$/);

    await page.keyboard.press('Space');
    await expect(heard(page)).toHaveText('Toggled: FX closed; FX open');
    await answered(page);
    expect(await names(page)).toHaveLength(12);
    expect(await focus(page)).toMatch(/r4c0$/);
});

test('VZ-30 / ADR-0710, principle 6: two presses before the answer ask to close twice, and the rows are those of one @blazor', async ({ page }) => {
    test.skip(!SERVER, 'an answer a round trip away is the Server host\'s; elsewhere the Consumer answers within the press');
    await holdAnswers(true);
    await toggle(page, 'FX').click();
    await toggle(page, 'FX').click();
    await holdAnswers(false);

    await expect(heard(page)).toHaveText('Toggled: FX closed; FX closed');
    await answered(page);
    await expect(toggle(page, 'FX')).toHaveAttribute('aria-expanded', 'false');
    expect(await names(page)).toHaveLength(9);
    expect(await focus(page)).toMatch(/r4c0$/);
});
