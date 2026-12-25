import { test, expect, circuitQuiet, settled, stylesheetsLoaded } from './fixtures.mjs';
import { gridElement } from './keyboard.mjs';

// The dropdowns on a report's headers (ADR-0912, PV-112, PV-113), which are ExGrid's Header Buttons (ADR-0911, DC-76), on
// /pivot and /script-pivot. What each command makes of the layout is the view's own test, over a stand-in for the grid; what
// only a browser says is here: that a press lands on the button and not on the header around it, that the menu stands at that
// header's foot, over the report and in front of it, and that the keyboard goes there and back to the grid.

test.use({ viewport: { width: 1400, height: 1100 } });

const pivot = (page) => page.locator('.ex-pivot');
const report = (page) => pivot(page).locator('.ex-pivot-sheet > .ex-grid');
const rows = (page) => report(page).locator('.ex-viewport .ex-row');
const dropdown = (page, name) => report(page).getByRole('button', { name: `Options for ${name}`, exact: true });
const labels = (page) => rows(page).evaluateAll((all) => all.map((row) => row.firstElementChild.textContent.trim().replace(/^[−+]/, '')));

async function open(page, path) {
    await page.goto(path);
    await expect(rows(page).first()).toBeVisible({ timeout: 30_000 });
    await stylesheetsLoaded(page);
    await settled(report(page));
}

test('DC-76, PV-112, PV-113 / ADR-0911, ADR-0912: a header\'s dropdown opens at its foot, sorts and filters the report, and gives the keyboard back @behaviour', async ({ page }) => {
    await open(page, '/pivot?chrome=builtin');
    const menu = page.getByRole('menu', { name: /^Options for / });

    // Over the label column, inside the grid: the press reaches the button, and selects nothing.
    await dropdown(page, 'Row Labels').click();
    await expect(menu).toBeVisible();
    await expect(dropdown(page, 'Row Labels')).toHaveAttribute('aria-expanded', 'true');
    await expect(report(page).locator('[aria-selected=true]')).toHaveCount(0);
    const [header, box] = await Promise.all([
        report(page).getByRole('columnheader', { name: 'Row Labels', exact: true }).boundingBox(), menu.boundingBox(),
    ]);
    expect(Math.abs(box.x - header.x)).toBeLessThanOrEqual(1);
    expect(box.y - (header.y + header.height)).toBeGreaterThanOrEqual(-1);
    expect(box.y - (header.y + header.height)).toBeLessThanOrEqual(6);

    // In front of the report: a command under the pointer takes the press.
    const before = await labels(page);
    await menu.getByRole('menuitem', { name: 'Sort Z to A' }).click();
    await settled(report(page));
    const after = await labels(page);
    expect(after).not.toEqual(before);
    expect([...after].sort()).toEqual([...before].sort());
    await expect(gridElement(report(page))).toBeFocused();

    // From the keyboard, on a label: Alt+Down opens it, and Escape gives the grid back.
    await rows(page).first().locator('[role=gridcell]').first().click({ force: true });
    await page.keyboard.press('Alt+ArrowDown');
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(gridElement(report(page))).toBeFocused();

    // The column fields', over the label column: one Item left, and its button shows the funnel.
    await dropdown(page, 'Column Labels').click();
    await menu.getByRole('menuitem', { name: 'Top 10…' }).click();
    const panel = pivot(page).getByRole('dialog');
    await panel.getByRole('spinbutton').or(panel.getByRole('textbox')).first().fill('1');
    await panel.getByRole('button', { name: 'OK', exact: true }).click();
    await settled(report(page));
    await expect(dropdown(page, 'Column Labels')).toHaveAttribute('data-ex-filtered', '');
    await expect(gridElement(report(page))).toBeFocused();

    // Over two fields' tiers, with a tier of two values under them, it stands level with its caption, in the header's middle.
    await pivot(page).getByRole('button', { name: 'Options for Region', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Move to Column Labels' }).click();
    await settled(report(page));
    await pivot(page).getByRole('checkbox', { name: 'Quantity', exact: true }).check();
    await settled(report(page));
    const [tall, button] = await Promise.all([dropdown(page, 'Column Labels').locator('..').boundingBox(), dropdown(page, 'Column Labels').boundingBox()]);
    expect(tall.height).toBeGreaterThan(2 * button.height);
    expect(Math.abs((button.y + button.height / 2) - (tall.y + tall.height / 2))).toBeLessThanOrEqual(1);
});

test('PV-112 / ADR-0912, ADR-0410: a header\'s dropdown opens MudBlazor\'s menu over the report, and its sort is the report\'s @blazor', async ({ page }) => {
    await open(page, '/script-pivot?chrome=mud');
    await circuitQuiet();
    const before = await labels(page);
    await dropdown(page, 'Row Labels').click();
    const menu = page.getByRole('menu', { name: /^Options for / });
    await menu.getByRole('menuitem', { name: 'Sort Z to A' }).click();
    await settled(report(page));
    await circuitQuiet();
    await expect(menu).toHaveCount(0);
    const after = await labels(page);
    expect(after).not.toEqual(before);
    expect([...after].sort()).toEqual([...before].sort());
    await expect(gridElement(report(page))).toBeFocused();
});
