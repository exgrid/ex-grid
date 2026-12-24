import { test, expect } from './fixtures.mjs';
import { exactColour, painted, paints } from './pixels.mjs';

// ExChart's Changes on /chart-walk (ADR-0751, CH-22). Where bars, lines and totals stand and what the chart says of them
// are layer 1's, the same cases on both engines; the markup is layer 2's. Here is what only a browser shows: how full a
// rise, a fall and a total are painted, and that a line of one series goes under the bars of another.

/** Each bar of a path, first position first, in the page's pixels. */
async function bars(chart, series, fill) {
    const svg = await chart.locator('svg').first().boundingBox();
    const d = await chart.locator(`g.ex-chart-series[data-series="${series}"] ${fill}`).getAttribute('d');
    return [...d.matchAll(/M([\d.]+),([\d.]+)H([\d.]+)V([\d.]+)/g)].map((m) => {
        const [left, top, right, bottom] = m.slice(1).map(Number);
        return { left: svg.x + left, right: svg.x + right, top: svg.y + top, bottom: svg.y + bottom };
    });
}

/** What is painted at a quarter of the bar's width and half its height, clear of its outline and of the grid's lines. */
async function inside(page, { left, right, top, bottom }) {
    const x = left + (right - left) / 4;
    const y = (top + bottom) / 2;
    return (await painted(page, { x: Math.floor(x) - 1, y: Math.floor(y) - 1, width: 3, height: 3 })).at(x, y);
}

const solid = '.ex-chart-bars:not(.ex-chart-bars-rise, .ex-chart-bars-fall)';

test.beforeEach(async ({ page }) => {
    await page.goto('/chart-walk');
    await expect(page.locator('#beside .ex-chart-bars').first()).toBeAttached();
});

test('ADR-0751, CH-22, CH-29: a rise is painted hollow, a fall half filled and a total solid, in the plot as in the legend, which says which is which @behaviour', async ({ page }) => {
    const chart = page.locator('#explain .ex-chart');
    await chart.scrollIntoViewIfNeeded();
    const tokens = await chart.evaluate((root) => {
        const style = getComputedStyle(root);
        return { ground: style.getPropertyValue('--_ex-chart-background'), series: style.getPropertyValue('--_ex-chart-colour-0') };
    });
    const ground = await exactColour(page, tokens.ground);
    const series = await exactColour(page, tokens.series);
    const half = series.map((channel, i) => (channel + ground[i]) / 2);

    const [rise] = await bars(chart, 'npv', '.ex-chart-bars-rise');
    const [fall] = await bars(chart, 'npv', '.ex-chart-bars-fall');
    const [opening, closing] = await bars(chart, 'npv', solid);
    expect(paints(await inside(page, rise), ground), 'a rise is hollow').toBe(true);
    expect(paints(await inside(page, fall), half), 'a fall is half filled').toBe(true);
    expect(paints(await inside(page, opening), series), 'the opening is solid').toBe(true);
    expect(paints(await inside(page, closing), series), 'the closing is solid').toBe(true);

    const legend = await chart.locator('.ex-chart-legend-entry .ex-chart-bars').evaluateAll((parts) => parts.map((part) => getComputedStyle(part).fill));
    const swatches = await Promise.all(legend.map((fill) => exactColour(page, fill)));
    expect(swatches.map((swatch) => [series, ground, half].findIndex((fill) => paints(swatch.map(Math.round), fill))), 'the legend shows a total, a rise and a fall').toEqual([0, 1, 2]);

    // And says which is which, each box painted as the bars it speaks of (CH-29).
    const key = chart.locator('.ex-chart-change-key-entry');
    await expect(key).toHaveText(['Increase', 'Decrease', 'Total']);
    for (const [i, fill] of [ground, half, series].entries()) {
        const box = await key.nth(i).locator('.ex-chart-bars').boundingBox();
        expect(paints(await inside(page, { left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height }), fill), `box ${i}`).toBe(true);
    }
});

test('ADR-0270: at the last position the tooltip opens to the left as wide as its words ask, its long note on one line @behaviour', async ({ page }) => {
    const chart = page.locator('#explain .ex-chart');
    await chart.scrollIntoViewIfNeeded();
    const closing = (await bars(chart, 'npv', solid)).at(-1);
    await page.mouse.move((closing.left + closing.right) / 2, closing.bottom - 40);
    const note = chart.locator('.ex-chart-tooltip-note');
    await expect(note).toHaveText('total, the changes bring it to 113.2');
    const lines = await note.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getClientRects().length;
    });
    expect(lines).toBe(1);
    const tooltip = await chart.locator('.ex-chart-tooltip').boundingBox();
    const svg = await chart.locator('svg').first().boundingBox();
    expect(tooltip.x + tooltip.width, 'it ends before the guide').toBeLessThan((closing.left + closing.right) / 2);
    expect(tooltip.x).toBeGreaterThanOrEqual(svg.x);
});

test('ADR-0751, CH-22: the line that joins one book\'s steps goes under the other book\'s bars @behaviour', async ({ page }) => {
    const chart = page.locator('#beside .ex-chart');
    await chart.scrollIntoViewIfNeeded();
    const flow = await exactColour(page, await chart.evaluate((root) => getComputedStyle(root).getPropertyValue('--_ex-chart-colour-0')));
    const closing = (await bars(chart, 'flow', solid)).at(-1);
    const exotics = (await bars(chart, 'exotics', solid)).at(-1);
    // Exotics' last line runs at the height its closing bar ends, across Flow's closing bar.
    expect(exotics.top).toBeGreaterThan(closing.top + 4);
    const x = (closing.left + closing.right) / 2;
    const image = await painted(page, { x: Math.floor(x) - 1, y: Math.floor(exotics.top) - 4, width: 3, height: 8 });
    const down = image.down(x, Math.floor(exotics.top) - 4, Math.floor(exotics.top) + 3);
    expect(down.length).toBeGreaterThanOrEqual(8);
    for (const pixel of down) {
        expect(paints(pixel, flow), `painted ${pixel.join(', ')} on Flow's bar`).toBe(true);
    }
});
