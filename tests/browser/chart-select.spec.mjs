import { test, expect, ownContext } from './fixtures.mjs';
import { BASE_URL } from './hosting.mjs';

// Points chosen on a chart (ADR-0935), on /chart-select: forty bonds, five a year from the first year to the eighth, whose page says which are
// chosen. Which points a box, a click and a key choose is layer 1's and 2's (packages/chart/test); here is what only a browser shows: that a drag
// with Shift held selects none of the page's text, what the drawing looks like under a selection, and that a finger's drag draws a box in place of
// scrolling the page.

const bonds = (page) => page.locator('#bonds .ex-chart');

/** The page point at a fraction of the bonds' plot, on screen. */
async function within(page, fx, fy) {
    const plot = bonds(page).locator('.ex-chart-hit');
    await plot.scrollIntoViewIfNeeded();
    const box = await plot.boundingBox();
    return { x: Math.round(box.x + (box.width * fx)), y: Math.round(box.y + (box.height * fy)) };
}

const opacityOf = (locator) => locator.evaluate(e => Number(getComputedStyle(e).opacity));

test('ADR-0935, CH-61, CH-62: a drag with Shift held chooses the points in its box and none of the page\'s text, and pales the rest @behaviour', async ({ page }) => {
    await page.goto('/chart-select');
    const chart = bonds(page);
    const series = chart.locator('.ex-chart-svg > g.ex-chart-series');
    await expect(series).toHaveCount(1);
    expect(await opacityOf(series)).toBe(1);
    const box = async (from, to) => {
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(to.x, to.y, { steps: 4 });
        await page.mouse.up();
    };
    // The caret a click leaves in the page's text: a browser extends a selection from it to where Shift is held and pressed.
    await page.getByRole('heading', { name: 'Points chosen on a chart' }).click();
    await page.keyboard.down('Shift');
    // The middle of the axis lies between the fourth year and the fifth.
    await box(await within(page, 0.01, 0.01), await within(page, 0.5, 0.99));
    await expect(page.locator('#chosen')).toHaveText(/^20 chosen: B01 B02 B03 B04 B09 /);
    // Past the plot's foot, over the axis and the page's own text under it.
    await box(await within(page, 0.8, 0.01), await within(page, 0.99, 1.4));
    await page.keyboard.up('Shift');
    await expect(page.locator('#chosen')).toHaveText(/^10 chosen: B07 B08 B15 /);
    expect(await page.evaluate(() => String(getSelection()))).toBe('');
    await expect(chart.locator('.ex-chart-selected path').first()).toBeAttached();
    expect(await opacityOf(series)).toBeLessThan(0.5);
    expect(await opacityOf(chart.locator('.ex-chart-selected').first())).toBe(1);
    await chart.getByRole('button', { name: 'Clear selection' }).click();
    await expect(page.locator('#chosen')).toHaveText('No bond chosen.');
    expect(await opacityOf(series)).toBe(1);
});

test('ADR-0935, CH-61: with Select points on, a finger draws a box whichever way it goes and the page stays, and with it off the page scrolls @behaviour', async ({ browser }) => {
    const context = await ownContext(browser, { baseURL: BASE_URL, viewport: { width: 800, height: 500 }, hasTouch: true });
    const page = await context.newPage();
    const errors = [];
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto('/chart-select');
    const cdp = await context.newCDPSession(page);
    const swipe = async (from, to) => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
        for (let i = 1; i <= 8; i++) {
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + ((to.x - from.x) * i / 8), y: from.y + ((to.y - from.y) * i / 8) }] });
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const select = bonds(page).getByRole('button', { name: 'Select points' });
    await select.click();
    await expect(select).toHaveAttribute('aria-pressed', 'true');
    const scrolled = async () => page.evaluate(() => window.scrollY);
    // Mostly up the plot, which is how a finger scrolls a page.
    const [low, high] = [await within(page, 0.01, 0.99), await within(page, 0.5, 0.01)];
    const before = await scrolled();
    await swipe(low, high);
    await expect(page.locator('#chosen')).toHaveText(/^20 chosen: /);
    expect(await scrolled()).toBe(before);
    await select.click();
    await expect(select).toHaveAttribute('aria-pressed', 'false');
    const from = await within(page, 0.5, 0.9);
    const still = await scrolled();
    await swipe(from, { x: from.x, y: from.y - 160 });
    await expect.poll(scrolled).toBeGreaterThan(still + 60);
    await expect(page.locator('#chosen')).toHaveText(/^20 chosen: /);
    expect(errors).toEqual([]);
    await context.close();
});
