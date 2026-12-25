import { test, expect, chromeHost, setTicked, settled, stylesheetsLoaded } from './fixtures.mjs';

// Group… and Ungroup (ADR-0783, PV-72) on /pivot, under ExPivot's own markup and under ExPivot.MudBlazor's Chrome. What
// the groups are, what they are called and what the panel makes of the layout are the shared cases' and the view's own
// tests. What only a browser says is here: that the panel's boxes are the browser's own date inputs, filled in once the
// source has said the field's first and last date, that a date typed in one and a unit ticked are what OK groups by, that
// the keyboard goes back to the field it was opened from, and that the report's own Context Menu takes the groups away.

test.use({ viewport: { width: 1400, height: 1100 } });

const pivot = (page) => page.locator('.ex-pivot');
const report = (page) => pivot(page).locator('.ex-pivot-sheet > .ex-grid');
const rows = (page) => report(page).locator('.ex-viewport .ex-row');
const pane = (page) => page.getByRole('region', { name: 'PivotTable Fields' });
const entry = (page, caption) => pane(page).getByRole('button', { name: `Options for ${caption}`, exact: true });
const labels = (page) => rows(page).evaluateAll((drawn) => drawn.map((row) => row.firstElementChild.textContent.trim().replace(/^[−+]/, '')));

for (const chrome of ['builtin', 'mud']) {
    test(`PV-72 / ADR-0783: Group… opens on the dates the source holds, groups by the units ticked up to the date typed, and Ungroup in the report's Context Menu shows the dates again (${chrome}) ${chromeHost(chrome)}`, async ({ page }) => {
        await page.goto(`/pivot?chrome=${chrome}`);
        await expect(rows(page).first()).toBeVisible({ timeout: 30_000 });
        await stylesheetsLoaded(page);
        for (const caption of ['Region', 'Desk']) await setTicked(pane(page).getByRole('checkbox', { name: caption, exact: true }), false);
        await setTicked(pane(page).getByRole('checkbox', { name: 'Trade date', exact: true }));
        await settled(report(page));

        await entry(page, 'Trade date').click();
        await page.getByRole('menuitem', { name: 'Group…' }).click();
        const panel = page.getByRole('dialog', { name: 'Group…' });
        await expect(panel.getByLabel('Starting at')).toHaveValue('2026-01-02');
        await expect(panel.getByLabel('Starting at')).toBeFocused();
        await expect(panel.getByLabel('Ending at')).toHaveValue(/^2026-09-\d\d$/);
        await expect(panel.getByRole('checkbox', { name: 'Months' })).toBeChecked();
        await expect(panel.getByLabel('Number of days')).toBeDisabled();

        await panel.getByLabel('Ending at').fill('2026-06-30');
        await panel.getByRole('checkbox', { name: 'Quarters' }).check();
        await panel.getByRole('button', { name: 'OK', exact: true }).click();
        await expect(panel).toHaveCount(0);
        await expect(entry(page, 'Trade date')).toBeFocused();
        await expect(entry(page, 'Quarters (Trade date)')).toBeVisible();
        await settled(report(page));
        const grouped = await labels(page);
        expect(grouped.slice(0, 8)).toEqual(['Qtr1', 'Jan', 'Feb', 'Mar', 'Qtr2', 'Apr', 'May', 'Jun']);
        // What came after the date typed stands apart, under both units, and is not left out.
        expect(grouped.slice(8)).toEqual([expect.stringMatching(/^>/), expect.stringMatching(/^>/), 'Grand Total']);

        await rows(page).nth(1).locator('.ex-cell').first().click({ button: 'right', force: true });
        await page.getByRole('menuitem', { name: 'Ungroup' }).click();
        await expect(entry(page, 'Quarters (Trade date)')).toHaveCount(0);
        await settled(report(page));
        expect((await labels(page)).slice(0, 2)).toEqual(['2026-01-02', '2026-01-03']);
    });
}
