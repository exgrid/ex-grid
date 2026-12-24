import { test, expect } from './fixtures.mjs';

// A Board narrowed from its charts (ADR-0936), on /board-click: bars by desk, a stack a month and a histogram over thirty-two trades, each chart
// starting a link. What a point's rows are and what a link lets through is layer 1's and 2's (tests/cases/chart/spec-rows.json, packages/board/test),
// where each view is a stand-in; here is that a press on a drawn bar reaches the views beside it, as grids and charts really drawn, and leaves the
// chart drawn with its selection.

const view = (page, id) => page.locator(`[data-ex-view="${id}"]`);

/** What a column of the trades shows, once each. */
const column = (page, index) => view(page, 'trades').locator('.ex-row').evaluateAll(
    (rows, at) => [...new Set(rows.map(row => row.querySelectorAll('[role="gridcell"]')[at]?.textContent))], index);

/** A page point at a fraction of a chart's plot, on screen. */
async function within(page, id, fx, fy) {
    const plot = view(page, id).locator('.ex-chart-hit');
    await plot.scrollIntoViewIfNeeded();
    const box = await plot.boundingBox();
    return { x: Math.round(box.x + (box.width * fx)), y: Math.round(box.y + (box.height * fy)) };
}

test('ADR-0936, CH-63: a click on a bar and a box over a histogram narrow the grid and the charts beside them, and Clear selection gives the whole back @behaviour', async ({ page }) => {
    await page.goto('/board-click');
    await expect.poll(() => column(page, 1)).toEqual(['Equity', 'Rates', 'Credit', 'FX']);

    // Four desks across the axis, Credit's bar the first.
    const credit = await within(page, 'byDesk', 0.125, 0.5);
    await page.mouse.click(credit.x, credit.y);
    await expect.poll(() => column(page, 1)).toEqual(['Credit']);
    await expect(view(page, 'byDesk').locator('.ex-chart-selected path').first()).toBeAttached();
    // The stack a month is drawn again from Credit's rows alone.
    await expect(view(page, 'byMonth').locator('.ex-chart-svg > g.ex-chart-series')).toHaveCount(1);

    await view(page, 'byDesk').getByRole('button', { name: 'Clear selection' }).click();
    await expect.poll(() => column(page, 1)).toEqual(['Equity', 'Rates', 'Credit', 'FX']);
    await expect(view(page, 'byDesk').locator('.ex-chart-selected path')).toHaveCount(0);

    // The losses: every bin left of 0, from -100k to 175k in twenty-fives.
    const from = await within(page, 'sizes', 0.01, 0.02);
    const to = await within(page, 'sizes', 0.35, 0.98);
    await page.keyboard.down('Shift');
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up('Shift');
    await expect.poll(async () => (await column(page, 3)).every(text => /^\(.*\)$/.test(text))).toBe(true);
    // The rows in them, not their bins: the other charts, which no link of the histogram reaches, stay whole.
    await expect(view(page, 'byMonth').locator('.ex-chart-svg > g.ex-chart-series')).toHaveCount(4);
});
