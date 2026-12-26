import { test, expect, ownContext } from './fixtures.mjs';
import { BASE_URL } from './hosting.mjs';

// The Crosshair (ADR-0818), on /chart-crosshair. Which step a height is written to and when a drag, a key or a synced chart changes what is drawn are layers 1's and
// 2's (packages/chart/test/crosshair.test.ts and chart-crosshair.test.ts); here is what only a browser shows: that the value written is the one at the real pointer's
// height, that each box holds its text and lies whole on the chart, legibly over the ticks, and that a finger's tap reads a level too.

/** What the axes say, and where each box and its text are seen. */
const boxes = (chart) => chart.locator('.ex-chart-crosshair').evaluateAll(all => all.flatMap((crosshair) => {
    const seen = (node) => { const { left, top, right, bottom } = node.getBoundingClientRect(); return { left, top, right, bottom }; };
    const texts = [...crosshair.querySelectorAll('.ex-chart-crosshair-text')];
    return [...crosshair.querySelectorAll('.ex-chart-crosshair-box')].map((box, i) => ({ text: texts[i].textContent, box: seen(box), inside: seen(texts[i]) }));
}));
const said = async (chart) => (await boxes(chart)).map(({ text }) => text);
const plot = (chart, panel = 0) => chart.locator(`.ex-chart-hit[data-ex-panel="${panel}"]`).boundingBox();

/** Every box holds its text and lies on the chart, and neither runs into another. */
async function legible(chart) {
    const svg = await chart.locator('.ex-chart-svg').boundingBox();
    const all = await boxes(chart);
    for (const { text, box, inside } of all) {
        expect(inside.left, text).toBeGreaterThanOrEqual(box.left);
        expect(inside.right, text).toBeLessThanOrEqual(box.right);
        expect(box.left, text).toBeGreaterThanOrEqual(svg.x - 0.5);
        expect(box.right, text).toBeLessThanOrEqual(svg.x + svg.width + 0.5);
        expect(box.top, text).toBeGreaterThanOrEqual(svg.y - 0.5);
        expect(box.bottom, text).toBeLessThanOrEqual(svg.y + svg.height + 0.5);
    }
    for (const [i, a] of all.entries()) {
        for (const b of all.slice(i + 1)) {
            expect(a.box.right <= b.box.left || b.box.right <= a.box.left || a.box.bottom <= b.box.top || b.box.bottom <= a.box.top, `${a.text} and ${b.text}`).toBe(true);
        }
    }
}

/** The left axis of the first panel as it is seen: what a height on the screen is worth, and a pixel, by its labels, whose middles stand at their values. */
async function priceAxis(chart) {
    const labels = await chart.locator('.ex-chart-svg').evaluate(svg => [...svg.querySelectorAll('text')].filter(text => /^\d{2,3}\.\d{2}$/.test(text.textContent)).map((text) => {
        const { top, bottom } = text.getBoundingClientRect();
        return { value: Number(text.textContent), middle: (top + bottom) / 2 };
    }));
    const [a, b] = [labels[0], labels.at(-1)];
    const pixel = (b.value - a.value) / (a.middle - b.middle);
    return { pixel, valueAt: top => a.value + (a.middle - top) * pixel };
}

test('ADR-0818, CH-75: the value written on each axis is the one at the pointer\'s height, and the date the one read @behaviour', async ({ page }) => {
    await page.goto('/chart-crosshair');
    const chart = page.locator('#year');
    const { x, y, width, height } = await plot(chart);
    const { pixel, valueAt } = await priceAxis(chart);

    for (const [across, down] of [[0.3, 0.2], [0.3, 0.45], [0.7, 0.8]]) {
        const top = Math.round(y + height * down);
        await page.mouse.move(Math.round(x + width * across), top);
        const [price, rate, date] = await said(chart);
        // To the pixel, with the step it is written to.
        expect(Math.abs(Number(price) - valueAt(top))).toBeLessThan(pixel * 2.5);
        expect(price).toMatch(/^\d{3}\.\d{2}$/);
        expect(rate).toMatch(/^\d\.\d{2}%$/);
        // The date is the tooltip's own.
        await expect(chart.locator('.ex-chart-tooltip')).toContainText(date);
        await legible(chart);
    }

    // Under it, in the panel of positions, the height is of that panel's axis alone.
    const under = await plot(chart, 1);
    await page.mouse.move(Math.round(under.x + under.width * 0.5), Math.round(under.y + under.height * 0.5));
    expect(await said(chart)).toHaveLength(2);
    await legible(chart);
    await page.mouse.move(5, 5);
    await expect(chart.locator('.ex-chart-crosshair')).toHaveCount(0);
});

test('ADR-0818: the lines go through a scatter\'s mark, and the value stands along the foot where the bars lie across @behaviour', async ({ page }) => {
    await page.goto('/chart-crosshair');
    const cloud = page.locator('#cloud');
    await cloud.scrollIntoViewIfNeeded();
    const mark = await cloud.locator('.ex-chart-markers').first().boundingBox();
    const plotted = await plot(cloud);
    // The last mark is the rightmost: 1 + 39 × 0.7 years.
    const reading = async () => { await expect(cloud.locator('.ex-chart-tooltip')).toBeVisible(); return said(cloud); };
    await page.mouse.move(mark.x + mark.width - 4, mark.y + 6);
    const [, years] = await reading();
    expect(Number(years)).toBeGreaterThan(27);
    await legible(cloud);
    // Beside the marks the lines are the pointer's.
    await page.mouse.move(Math.round(plotted.x + plotted.width / 2), Math.round(plotted.y + plotted.height - 10));
    await expect(cloud.locator('.ex-chart-tooltip')).toBeHidden();
    expect(await said(cloud)).toHaveLength(2);
    await expect(cloud.locator('.ex-chart-crosshair-line')).toHaveCount(2);

    const across = page.locator('#across');
    await across.scrollIntoViewIfNeeded();
    const lying = await plot(across);
    await page.mouse.move(Math.round(lying.x + lying.width * 0.6), Math.round(lying.y + lying.height * 0.3));
    const [value] = await boxes(across);
    expect(await said(across)).toHaveLength(1);
    expect(value.box.top).toBeGreaterThanOrEqual(lying.y + lying.height);
    expect(Math.abs((value.box.left + value.box.right) / 2 - (lying.x + lying.width * 0.6))).toBeLessThan(1.5);
    await legible(across);
});

test('ADR-0818: a tap reads the level of the line it is on, at a phone\'s width @behaviour', async ({ browser }) => {
    const context = await ownContext(browser, { baseURL: BASE_URL, viewport: { width: 380, height: 700 }, hasTouch: true });
    const page = await context.newPage();
    await page.goto('/chart-crosshair');
    const chart = page.locator('#narrow');
    await chart.scrollIntoViewIfNeeded();
    const { x, y } = await chart.locator('.ex-chart-series[data-series="price"] .ex-chart-path').evaluate((path) => {
        const { x: left, y: top } = path.getPointAtLength(path.getTotalLength() * 0.5).matrixTransform(path.getScreenCTM());
        return { x: left, y: top };
    });
    await page.touchscreen.tap(x, y);
    await expect(chart.locator('.ex-chart-crosshair-box')).toHaveCount(3);
    const [price] = await said(chart);
    // Exactly the value the tooltip gives the price.
    await expect(chart.locator('.ex-chart-tooltip-current')).toContainText(price);
    await legible(chart);
    await context.close();
});
