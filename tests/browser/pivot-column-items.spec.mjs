import { test, expect, settled, stylesheetsLoaded } from './fixtures.mjs';
import { gridElement } from './keyboard.mjs';

// An outer column Item collapsed from its Header Group's toggle (ADR-0781, PV-64, PV-65) on /pivot. What each press
// makes of the layout and the header is the view's own test, over a stand-in for the grid; what only a browser says is
// here, with the real grid under the pivot: that a press on the toggle and the two keys reach the pivot, and that the
// Focus stands on its row in the report the toggle brings, though that report's rows are a source of their own.

test.use({ viewport: { width: 1400, height: 1100 } });

const pivot = (page) => page.locator('.ex-pivot');
const report = (page) => pivot(page).locator('.ex-pivot-sheet > .ex-grid');
const rows = (page) => report(page).locator('.ex-viewport .ex-row');

/** The cell the Focus is on, by its row's label and its text, and the column header it stands under. */
async function focused(page) {
    const id = await gridElement(report(page)).getAttribute('aria-activedescendant');
    return report(page).locator(`[id="${id}"]`).evaluate((cell) => ({
        row: cell.closest('.ex-row').firstElementChild.textContent.trim().replace(/^[−+]/, ''),
        text: cell.textContent.trim(),
    }));
}

test('PV-64, PV-65 / ADR-0781: an outer column Item collapses from its toggle and expands from the keys, and the Focus keeps its row @behaviour', async ({ page }) => {
    await page.goto('/pivot?chrome=builtin');
    await expect(rows(page).first()).toBeVisible({ timeout: 30_000 });
    await stylesheetsLoaded(page);
    await settled(report(page));
    // Region under Product: each Product is an outer Item over its Regions, and the rows are the Desks.
    await pivot(page).getByRole('button', { name: 'Options for Region', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Move to Column Labels' }).click();
    await settled(report(page));

    const collapse = report(page).getByRole('button', { name: /^Collapse / });
    const product = (await collapse.first().getAttribute('aria-label')).slice('Collapse '.length);
    const open = await collapse.count();

    // The Product's subtotal at the second Desk, which its one column shows once it is collapsed.
    const header = report(page).getByRole('columnheader', { name: `${product} Total`, exact: true });
    const at = Number(await header.getAttribute('aria-colindex')) - 1;
    const subtotal = rows(page).nth(1).locator('[role=gridcell]').nth(at);
    const total = await subtotal.textContent();
    await subtotal.click({ force: true });
    const before = await focused(page);
    expect(before.text).toBe(total.trim());

    await report(page).getByRole('button', { name: `Collapse ${product}`, exact: true }).click();
    await settled(report(page));
    await expect(collapse).toHaveCount(open - 1);
    await expect(header).toHaveCount(0);
    // The subtotal's column went with the Item: the Focus is in the Item's one column, on its row, over the same total.
    expect(await focused(page)).toEqual(before);

    await page.keyboard.press('Alt+Shift+ArrowDown');
    await settled(report(page));
    await expect(collapse).toHaveCount(open);
    await expect(header).toHaveCount(1);
    expect((await focused(page)).row).toBe(before.row);
    await page.keyboard.press('Alt+Shift+ArrowUp');
    await settled(report(page));
    await expect(report(page).getByRole('button', { name: `Expand ${product}`, exact: true })).toHaveCount(1);
    expect(await focused(page)).toEqual(before);
});
