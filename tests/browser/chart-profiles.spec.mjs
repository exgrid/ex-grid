import { test, expect } from './fixtures.mjs';

// Rows read on several columns (ADR-0949), on /chart-profiles: sixty trades on five measures, whose page says which are chosen. Which rows a box
// holds, which row is nearest a pixel and what a finger's drag does are layer 1's and 2's (packages/chart/test) and chart-select.spec.mjs'; here is
// what only a browser shows: that a drag begun over the text beside a scale is the chart's and selects none of that text, and that the lines left out
// go pale behind those chosen.

const chartOf = (page) => page.locator('.ex-chart').first();

/** The page points at fractions of what takes the pointer on the drawing: the scales with the text beside them, or the first plot of a matrix. */
async function fractions(page) {
    const plot = chartOf(page).locator('.ex-chart-hit').first();
    await plot.scrollIntoViewIfNeeded();
    const box = await plot.boundingBox();
    return (fx, fy) => ({ x: Math.round(box.x + (box.width * fx)), y: Math.round(box.y + (box.height * fy)) });
}

/** Where the scale of a column stands across, as a fraction of the plot, from the middle of its name. */
async function scaleOf(page, name) {
    const plot = await chartOf(page).locator('.ex-chart-hit').boundingBox();
    // From the page: Playwright's own box of a text in an SVG is not where Safari's engine paints it.
    const title = await chartOf(page).locator('.ex-chart-row-title', { hasText: name }).evaluate((e) => {
        const { x, width } = e.getBoundingClientRect();
        return { x, width };
    });
    return (title.x + (title.width / 2) - plot.x) / plot.width;
}

const opacityOf = (locator) => locator.evaluate(e => Number(getComputedStyle(e).opacity));

test('ADR-0949, CH-99: a drag along a scale leaves the rows there and one along another those of them that are there too, and selects none of the page\'s text @behaviour', async ({ page }) => {
    await page.goto('/chart-profiles');
    const chart = chartOf(page);
    const lines = chart.locator('.ex-chart-svg > g.ex-chart-series').first();
    await expect(lines).toBeAttached();
    expect(await opacityOf(lines)).toBe(1);
    const drag = async (from, to) => {
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(to.x, to.y, { steps: 4 });
        await page.mouse.up();
    };
    const delta = await scaleOf(page, 'Delta');
    const rating = await scaleOf(page, 'Rating');
    // Begun over the text beside the first scale, from its top to just above its middle: every trade of a delta from 1 up.
    const within = await fractions(page);
    await drag(within(delta - 0.025, 0.05), within(delta + 0.02, 0.494));
    await expect(page.locator('#chosen')).toHaveText(/^29 chosen: /);
    // The rating at the top, AAA: every fifth trade has it.
    await drag(within(rating - 0.02, 0.05), within(rating + 0.02, 0.18));
    await expect(page.locator('#chosen')).toHaveText('5 chosen: T36 T41 T46 T51 T56');
    expect(await page.evaluate(() => String(getSelection()))).toBe('');
    await expect(chart.locator('.ex-chart-selected path').first()).toBeAttached();
    expect(await opacityOf(lines)).toBeLessThan(0.5);
    expect(await opacityOf(chart.locator('.ex-chart-selected').first())).toBe(1);
});
