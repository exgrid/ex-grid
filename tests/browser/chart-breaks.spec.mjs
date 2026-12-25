import { test, expect } from './fixtures.mjs';
import { exactColour, painted, paints } from './pixels.mjs';

// ExChart's Axis Breaks on /chart-breaks (ADR-0945, CH-91). What is left out, where the break ends and what the chart says of it are layer 1's, the same cases
// on both engines, and that the band comes after the series is layer 2's. Here is what only a browser shows: that a bar passing through is painted as cut.

test('ADR-0945, CH-91: a bar that passes through a break is painted on both sides of it and is the chart\'s background inside it @behaviour', async ({ page }) => {
    await page.goto('/chart-breaks');
    const chart = page.locator('#desks .ex-chart');
    await expect(chart.locator('.ex-chart-left-out')).toBeAttached();
    await chart.scrollIntoViewIfNeeded();
    const tokens = await chart.evaluate((root) => {
        const style = getComputedStyle(root);
        return { ground: style.getPropertyValue('--_ex-chart-background'), series: style.getPropertyValue('--_ex-chart-colour-0') };
    });
    const [ground, series] = [await exactColour(page, tokens.ground), await exactColour(page, tokens.series)];

    const svg = await chart.locator('svg').first().boundingBox();
    const bars = [...(await chart.locator('g.ex-chart-series .ex-chart-bars').getAttribute('d')).matchAll(/M([\d.]+),([\d.]+)H([\d.]+)V([\d.]+)/g)];
    const [left, top, right, foot] = bars.at(-1).slice(1).map(Number);
    const band = [...(await chart.locator('.ex-chart-left-out').getAttribute('d')).matchAll(/[ML][\d.]+,([\d.]+)/g)].map((m) => Number(m[1]));
    const [over, under] = [Math.min(...band), Math.max(...band)];
    expect(top).toBeLessThan(over);
    expect(under).toBeLessThan(foot);

    const at = async (y) => {
        const x = svg.x + left + (right - left) / 4;
        return (await painted(page, { x: Math.floor(x) - 1, y: Math.floor(svg.y + y) - 1, width: 3, height: 3 })).at(x, svg.y + y);
    };
    expect(paints(await at((top + over) / 2), series), 'above the break').toBe(true);
    expect(paints(await at((over + under) / 2), ground), 'inside it').toBe(true);
    expect(paints(await at((under + foot) / 2), series), 'below it').toBe(true);
});
