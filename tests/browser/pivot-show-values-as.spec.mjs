import { test, expect, chromeHost, settled, stylesheetsLoaded } from './fixtures.mjs';

// Value Field Settings…' Base field and Base item (ADR-0780, PV-63) on /pivot, under ExPivot's own markup and under
// ExPivot.MudBlazor's Chrome. What each calculation shows is the shared cases' (tests/cases/pivot/show-values-as.json),
// and which lists the dialog gives is the view's own test. What only a browser says is here: that the two native
// selects come and go with the calculation chosen in the third, that the Base Field's Items reach the list from the
// source while the dialog is open, and that what is chosen there is what the report then shows.

test.use({ viewport: { width: 1400, height: 1100 } });

const pivot = (page) => page.locator('.ex-pivot');
const report = (page) => pivot(page).locator('.ex-pivot-sheet > .ex-grid');
const rows = (page) => report(page).locator('.ex-viewport .ex-row');

/** The report's figures at the Regions, which head their Desks under the Compact form: each Region's, by its caption,
 *  at its row's Grand Total. A figure is read as a number, the empty cell as null. */
async function regions(page) {
    const read = await rows(page).evaluateAll((all) => all.map((row) => {
        const cells = [...row.querySelectorAll('[role=gridcell], [role=rowheader]')].map((cell) => cell.textContent.trim());
        return [cells[0], cells.at(-1)];
    }));
    const figure = (text) => (text === '' ? null : Number(text.replaceAll(',', '')));
    return new Map(read.map(([caption, text]) => [caption.replace(/^[−+-]/, ''), figure(text)]));
}

for (const chrome of ['builtin', 'mud']) {
    test(`PV-63 / ADR-0780: Base field and Base item stand while the calculation takes them, list the source's Items, and OK compares every Region with the one chosen (${chrome}) ${chromeHost(chrome)}`, async ({ page }) => {
        await page.goto(`/pivot?chrome=${chrome}`);
        await expect(rows(page).first()).toBeVisible({ timeout: 30_000 });
        await stylesheetsLoaded(page);
        await settled(report(page));
        const before = await regions(page);

        await pivot(page).getByRole('button', { name: 'Options for Sum of P&L', exact: true }).click();
        await page.getByRole('menuitem', { name: 'Value Field Settings…' }).click();
        const panel = page.getByRole('dialog', { name: 'Value Field Settings…' });
        const choice = (name) => panel.getByRole('combobox', { name, exact: true });
        await expect(choice('Show values as')).toBeVisible();
        await expect(choice('Base field')).toHaveCount(0);
        await expect(choice('Base item')).toHaveCount(0);

        // A running total is along a field and against no Item.
        await choice('Show values as').selectOption({ label: 'Running Total In' });
        await expect(choice('Base field').locator('option:checked')).toHaveText('Region');
        await expect(choice('Base item')).toHaveCount(0);

        await choice('Show values as').selectOption({ label: 'Difference From' });
        await expect(choice('Base item').locator('option:checked')).toHaveText('(previous)');
        await expect(choice('Base item').locator('option')).toContainText(['(previous)', '(next)', 'Americas', 'APAC', 'EMEA']);
        await choice('Base item').selectOption({ label: 'APAC' });
        await panel.getByRole('button', { name: 'OK', exact: true }).click();
        await expect(panel).toHaveCount(0);
        await settled(report(page));

        const after = await regions(page);
        expect(after.get('APAC')).toBeNull();
        for (const region of ['Americas', 'EMEA']) {
            // Three figures as painted, each rounded on its own.
            expect(Math.abs(after.get(region) - (before.get(region) - before.get('APAC')))).toBeLessThanOrEqual(1);
        }
    });
}
