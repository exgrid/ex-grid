import { test, expect, scrollRowToTop, setTicked, settled, stylesheetsLoaded } from './fixtures.mjs';
import { dragAndDrop } from './drag.mjs';
import { gridElement } from './keyboard.mjs';

// Σ Values at any place among its axis' fields (ADR-0782, PV-68, PV-69) on /pivot. What each drop makes of the layout and
// how the report lays the blocks out are the engine's cases and the view's own tests, over a stand-in for the grid; what
// only a browser says is here: that its own drag of Σ Values lands before the entry it is dropped on and a field's on the
// Area's empty part lands under Σ Values, and that the Focus stands in the block an Item was toggled in, in the report
// the toggle brings.

test.use({ viewport: { width: 1400, height: 1100 } });

const pivot = (page) => page.locator('.ex-pivot');
const report = (page) => pivot(page).locator('.ex-pivot-sheet > .ex-grid');
const rows = (page) => report(page).locator('.ex-viewport .ex-row');
const pane = (page) => page.getByRole('region', { name: 'PivotTable Fields' });
const field = (page, caption) => pane(page).getByRole('listitem').filter({ has: page.getByRole('checkbox', { name: caption, exact: true }) });
const areaList = (page, title) => pane(page).getByRole('list', { name: title, exact: true });
const entry = (page, caption) => pane(page).getByRole('button', { name: `Options for ${caption}`, exact: true });
const entriesOf = (page, title) => areaList(page, title).locator('.ex-pivot-entry-caption').allTextContents();

/** The row the Focus is on: its place among the rows drawn, and its label without its button. */
async function focused(page) {
    const id = await gridElement(report(page)).getAttribute('aria-activedescendant');
    return report(page).locator(`[id="${id}"]`).evaluate((cell) => {
        const row = cell.closest('.ex-row');
        return { at: [...row.parentElement.querySelectorAll(':scope > .ex-row')].indexOf(row), label: row.firstElementChild.textContent.trim().replace(/^[−+]/, '') };
    });
}

test('PV-68, PV-69 / ADR-0782: a field dropped under Σ Values and Σ Values dropped over the row fields stand there, and an Item toggled in the second block keeps the Focus in it @behaviour', async ({ page }) => {
    await page.goto('/pivot?chrome=builtin');
    await expect(rows(page).first()).toBeVisible({ timeout: 30_000 });
    await stylesheetsLoaded(page);
    await settled(report(page));
    // A second Value Field brings Σ Values, innermost in Columns.
    await setTicked(pane(page).getByRole('checkbox', { name: 'Quantity', exact: true }));
    await settled(report(page));
    expect(await entriesOf(page, 'Columns')).toEqual(['Product', 'Σ Values']);

    // On the Area's heading, which puts it after the Area's entries: under Σ Values.
    await dragAndDrop(page, field(page, 'Confirmed'), areaList(page, 'Columns').locator('xpath=..'), { targetPosition: { x: 12, y: 8 } });
    await settled(report(page));
    expect(await entriesOf(page, 'Columns')).toEqual(['Product', 'Σ Values', 'Confirmed']);
    const block = report(page).getByRole('columnheader', { name: 'Sum of P&L', exact: true }).first();
    expect(Number(await block.getAttribute('aria-colspan'))).toBe(2);

    await dragAndDrop(page, entry(page, 'Σ Values'), entry(page, 'Region'));
    await settled(report(page));
    expect(await entriesOf(page, 'Rows')).toEqual(['Σ Values', 'Region', 'Desk']);
    expect(await entriesOf(page, 'Columns')).toEqual(['Product', 'Confirmed']);
    const captionAt = async (caption) => (await rows(page).evaluateAll((drawn) => drawn.map((row) => row.firstElementChild.textContent.trim()))).indexOf(caption);
    expect(await captionAt('Sum of P&L')).toBe(0);

    // The first region stands in both blocks: collapsed from the second one's button, it is collapsed in both.
    const collapse = report(page).getByRole('button', { name: 'Collapse Americas', exact: true });
    // The report opens with the second block's first region at the very last row drawn, which a scrollbar's height
    // decides (CI's Edge, 2026-12-24): the second block is brought to the top before its button is pressed.
    await scrollRowToTop(report(page), 14);
    await collapse.last().click();
    await settled(report(page));
    const expand = report(page).getByRole('button', { name: 'Expand Americas', exact: true });
    await expect(expand.last()).toBeVisible();
    expect(await focused(page)).toEqual({ at: await captionAt('Sum of Quantity') + 1, label: 'Americas' });
    await page.keyboard.press('Control+Home');
    await settled(report(page));
    // Row 0 is the first block's caption, and its first region is collapsed with the second's.
    await expect(rows(page).nth(1).locator('.ex-pivot-toggle')).toHaveAccessibleName('Expand Americas');
});
