import { test, expect, settled } from './fixtures.mjs';

// A Pivot Chart beside its pivot on /pivot-chart (ADR-0752, CH-27 and CH-28). What the chart holds of a report is
// layer 1's, the same cases on both engines, and so is the order of the answers. Here is what only a browser shows: that a
// real press on a bar reaches the report's row through the chart's click, and that the pivot and the chart, each over a
// report source of its own, end on the same report however fast the layout moves.

test.use({ viewport: { width: 1400, height: 1100 } });

const report = (page) => page.locator('.ex-pivot-sheet > .ex-grid');
const names = (page) => page.locator('.ex-chart .ex-chart-tick-x');
const groups = (page) => page.locator('.ex-chart .ex-chart-tick-group');
const legend = (page) => page.locator('.ex-chart .ex-chart-legend-name');
const stripped = (text) => text.replace(/^[^\p{L}]+/u, '');

/** Presses the bar of a series at a position, the first bar of its path being position 0. */
async function pressBar(page, series, position) {
    const svg = await page.locator('.ex-chart svg').first().boundingBox();
    const d = await page.locator(`.ex-chart-series[data-series="${series}"] .ex-chart-bars`).getAttribute('d');
    const [left, top, right, bottom] = [...d.matchAll(/M([\d.]+),([\d.]+)H([\d.]+)V([\d.]+)/g)][position].slice(1).map(Number);
    await page.mouse.click(svg.x + (left + right) / 2, svg.y + (top + bottom) / 2);
}

/** The labels of the report's rows that carry the figures of an Item, the grand total left out. */
async function rowLabels(page) {
    await settled(report(page));
    const labels = await report(page).locator('.ex-row').evaluateAll((rows) => rows.map((row) => row.querySelector('[role=rowheader], [role=gridcell]').textContent));
    return labels.map(stripped).filter((label) => label !== 'Grand Total');
}

test.beforeEach(async ({ page }) => {
    await page.goto('/pivot-chart');
    await expect(names(page)).toHaveText(['Americas', 'APAC', 'EMEA']);
    await settled(report(page));
});

test('ADR-0752, CH-28: a press on a closed region\'s bar opens it in the table and the chart, and one on a desk\'s closes its region @behaviour', async ({ page }) => {
    expect(await rowLabels(page)).toEqual(['Americas', 'APAC', 'EMEA']);

    await pressBar(page, '0/text:BOND', 0);
    await expect(names(page)).toHaveText(['Credit', 'FX', 'Rates', 'APAC', 'EMEA']);
    await expect(groups(page)).toHaveText(['Americas']);
    expect(await rowLabels(page)).toEqual(['Americas', 'Credit', 'FX', 'Rates', 'APAC', 'EMEA']);

    await pressBar(page, '0/text:BOND', 1);
    await expect(names(page)).toHaveText(['Americas', 'APAC', 'EMEA']);
    await expect(groups(page)).toHaveCount(0);
    expect(await rowLabels(page)).toEqual(['Americas', 'APAC', 'EMEA']);
});

test('ADR-0752, CH-27: after layouts given one on another the chart and the table stand on the last @behaviour', async ({ page }) => {
    const fields = page.getByRole('region', { name: 'PivotTable Fields' }).getByRole('list', { name: 'PivotTable Fields' });
    await page.getByRole('checkbox', { name: 'On top of one another' }).check();
    await fields.getByRole('checkbox', { name: 'Product', exact: true }).uncheck();
    await fields.getByRole('checkbox', { name: 'Region', exact: true }).uncheck();
    await fields.getByRole('checkbox', { name: 'Quantity', exact: true }).check();

    await expect(legend(page)).toHaveText(['Sum of P&L', 'Sum of Quantity']);
    await expect(names(page)).toHaveText(['Credit', 'Equities', 'FX', 'Rates']);
    expect(await rowLabels(page)).toEqual(['Credit', 'Equities', 'FX', 'Rates']);
    await expect(page.locator('#failed')).toBeEmpty();
});
