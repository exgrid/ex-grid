import { test, expect, ownContext } from './fixtures.mjs';
import { BASE_URL } from './hosting.mjs';

// Reading a chart's values without a mouse (ADR-0930): from the keyboard on /chart, whose exposure profile is two panels
// on 121 monthly dates, and by a finger on /chart-amounts, which writes the last point clicked. Which place each key goes
// to is layer 2's (packages/chart/test/chart-dom.test.ts); here is what only a browser shows: that Tab gets there with a
// ring to see, that the page does not scroll under a key the chart takes, and what a real touch does.

const exposure = (page) => page.locator('#exposure .ex-chart');
const desks = (page) => page.locator('#by-desk .ex-chart');

test('ADR-0930, CH-59: Tab reaches a chart\'s values after its legend, and the arrow keys read them without scrolling the page @behaviour', async ({ page }) => {
    await page.goto('/chart');
    const chart = exposure(page);
    await expect(chart.locator('g.ex-chart-series')).toHaveCount(5);
    await page.mouse.move(0, 0);
    const reader = chart.getByRole('slider', { name: 'Exposure profile: values, read with the arrow keys' });
    await expect(reader).toHaveAttribute('aria-valuemax', '121');
    await chart.locator('.ex-chart-legend-entry').last().focus();
    await page.keyboard.press('Tab');
    await expect(reader).toBeFocused();
    expect(await reader.evaluate(e => getComputedStyle(e).outlineStyle)).toBe('solid');
    const scrolled = await page.evaluate(() => window.scrollY);
    for (const key of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'End', 'ArrowDown', 'ArrowDown']) {
        await page.keyboard.press(key);
    }
    // The last date, on the panel below: past the third series of the first.
    await expect(reader).toHaveAttribute('aria-valuetext', /^2036-10-30: ENE · Before -?[\d.]+$/);
    await expect(chart.locator('.ex-chart-tooltip-position')).toHaveText('2036-10-30');
    await expect(chart.locator('.ex-chart-tooltip-current')).toContainText('Before');
    expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
    await page.keyboard.press('Shift+Tab');
    await expect(chart.locator('.ex-chart-tooltip')).toHaveCount(0);
});

/** A page on a touch screen, low enough that the page scrolls, and a finger on it, driven with what a browser is told of a
 * touch. */
async function finger(browser, path) {
    const context = await ownContext(browser, { baseURL: BASE_URL, viewport: { width: 800, height: 500 }, hasTouch: true });
    const page = await context.newPage();
    const errors = [];
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto(path);
    const cdp = await context.newCDPSession(page);
    const touch = (type, point) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: point === undefined ? [] : [point] });
    /** The page point at a fraction of a plot, on screen. */
    const within = async (chart, fx, fy) => {
        const plot = chart.locator('.ex-chart-hit').first();
        await plot.scrollIntoViewIfNeeded();
        const box = await plot.boundingBox();
        return { x: Math.round(box.x + (box.width * fx)), y: Math.round(box.y + (box.height * fy)) };
    };
    /** A finger put down at one point and let go at another. */
    const swipe = async (from, to) => {
        await touch('touchStart', from);
        for (let i = 1; i <= 8; i++) {
            await touch('touchMove', { x: from.x + ((to.x - from.x) * i / 8), y: from.y + ((to.y - from.y) * i / 8) });
        }
        await touch('touchEnd');
    };
    return { context, page, touch, within, swipe, errors };
}

test('ADR-0930, CH-60: a tap on a plot shows the values there, raises the click and keeps them until a tap elsewhere @behaviour', async ({ browser }) => {
    const { context, page, touch, within, errors } = await finger(browser, '/chart-amounts');
    const chart = desks(page);
    await expect(chart.locator('g.ex-chart-series').first()).toBeAttached();
    const point = await within(chart, 0.5, 0.5);
    await touch('touchStart', point);
    await touch('touchEnd');
    await expect(chart.locator('.ex-chart-tooltip')).toBeVisible();
    await expect(page.locator('#clicked')).toContainText('Clicked ');
    const read = await chart.locator('.ex-chart-tooltip-position').textContent();
    // The compatibility mouse events a browser sends after a tap take nothing away.
    await expect(chart.locator('.ex-chart-tooltip-position')).toHaveText(read);
    const heading = await page.locator('h1').first().boundingBox();
    await touch('touchStart', { x: Math.round(heading.x + 4), y: Math.round(heading.y + 4) });
    await touch('touchEnd');
    await expect(chart.locator('.ex-chart-tooltip')).toHaveCount(0);
    expect(errors).toEqual([]);
    await context.close();
});

test('ADR-0930, ADR-0273, CH-60: a finger moved up a plot scrolls the page, and one moved along it narrows the range @behaviour', async ({ browser }) => {
    const { context, page, within, swipe, errors } = await finger(browser, '/chart');
    const chart = exposure(page);
    await expect(chart.locator('g.ex-chart-series')).toHaveCount(5);
    const from = await within(chart, 0.5, 0.9);
    const before = await page.evaluate(() => window.scrollY);
    await swipe(from, { x: from.x, y: from.y - 160 });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before + 60);
    await expect(page.locator('#exposure-events')).toHaveText('');
    const along = await within(chart, 0.25, 0.5);
    await swipe(along, { x: along.x + 120, y: along.y });
    await expect(page.locator('#exposure-events')).toHaveText(/^range: \d{4}-\d{2}-\d{2} to \d{4}-\d{2}-\d{2}$/);
    expect(errors).toEqual([]);
    await context.close();
});
