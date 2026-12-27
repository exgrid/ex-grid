import { busyAfter } from './busy.mjs';
import { alterPage, test, expect, ownContext } from './fixtures.mjs';
import { BASE_URL } from './hosting.mjs';

// A chart zoomed about the pointer and moved along its axis (ADR-0933), on /chart-zoom. What a turn of the wheel, two fingers and a key come to, and when the
// page is told, are layer 2's (packages/chart/test/chart-zoom.test.ts); here is what only a browser shows: that a real wheel over a chart scrolls the page
// unless Ctrl is held, that two real fingers zoom the chart and not the page, on plots that move under them, and that one on its names moves it along.

const told = (chart) => chart.locator('.told');
const position = (chart) => chart.locator('.ex-chart-tooltip-position');
const scrolled = (page) => page.evaluate(() => window.scrollY);

/** A page point at a fraction of a part of a chart, on screen. */
async function within(chart, fx, fy, part = '.ex-chart-hit') {
    const box = await chart.locator(part).boundingBox();
    return { x: Math.round(box.x + (box.width * fx)), y: Math.round(box.y + (box.height * fy)) };
}

/** Days between two dates as written. */
const between = (a, b) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

/** The two dates a chart last told its page. */
async function dates(chart) {
    const [, from, to] = /: (\d+) to (\d+)$/.exec(await told(chart).textContent());
    return Number(to) - Number(from);
}

/** Lets nothing rest until the test ends: how soon one notch of a wheel follows another is the machine's, and a slow one is as long about it as a wheel rests. */
const holdRests = (page) => alterPage(page, () => {
    const { setTimeout: own } = window;
    window.setTimeout = (run, wait, ...given) => own.call(window, run, wait > 0 ? 3_600_000 : 0, ...given);
    return () => { window.setTimeout = own; };
});

test('ADR-0933, CH-68, CH-69: with Ctrl held the wheel zooms about what is under the pointer, and a plain wheel scrolls the page from there @behaviour', async ({ page }) => {
    await page.goto('/chart-zoom');
    await holdRests(page);
    const chart = page.locator('#prices');
    const at = await within(chart, 0.3, 0.5);
    await page.mouse.move(at.x, at.y);
    await expect(position(chart)).toHaveCount(1);
    const before = await position(chart).textContent();
    const top = await scrolled(page);
    await page.keyboard.down('Control');
    for (let i = 0; i < 6; i++) {
        await page.mouse.wheel(0, -100);
    }
    await page.keyboard.up('Control');
    await expect(told(chart)).toHaveText(/^Told 1 times: \d+ to \d+$/);
    // Six notches leave three tenths of two years, and what was pointed at is pointed at.
    expect(Math.abs((await dates(chart)) - (729 * Math.exp(-1.2)))).toBeLessThan(6);
    expect(Math.abs(between(before, await position(chart).textContent()))).toBeLessThanOrEqual(4);
    expect(await scrolled(page)).toBe(top);

    await page.mouse.wheel(0, 120);
    await expect.poll(() => scrolled(page)).toBeGreaterThan(top + 60);
    await expect(told(chart)).toHaveText(/^Told 1 times/);
});

test('ADR-0933, CH-68, spine rule 6: a notch made while the page was too busy to hear it is of the same gesture, and the page is told once @behaviour', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'only Chromium tells a busy page that input waits');
    await page.goto('/chart-zoom');
    const chart = page.locator('#prices');
    const at = await within(chart, 0.3, 0.5);
    await page.mouse.move(at.x, at.y);
    await expect(position(chart)).toHaveCount(1);
    await page.keyboard.down('Control');
    // Longer than a wheel rests for. The second notch waits when the timers that ran out are called, and is heard up to three frames after them.
    const busy = await busyAfter(page, 'wheel', 300);
    await page.mouse.wheel(0, -100);
    await busy();
    await page.mouse.wheel(0, -100);
    // Ctrl is still held: it is told as the wheel rests, and what a second telling would say is not said.
    await expect(told(chart)).toHaveText(/^Told \d+ times: \d+ to \d+$/);
    await expect.poll(() => dates(chart)).toBeLessThan((729 * Math.exp(-0.4)) + 6);
    await expect(told(chart)).toHaveText(/^Told 1 times/);
    await page.keyboard.up('Control');
});

test('ADR-0933, CH-69: one that takes the plain wheel keeps the page where it is @behaviour', async ({ page }) => {
    await page.goto('/chart-zoom');
    const own = page.locator('#wheel');
    await own.scrollIntoViewIfNeeded();
    const over = await within(own, 0.5, 0.5);
    await page.mouse.move(over.x, over.y);
    const there = await scrolled(page);
    await page.mouse.wheel(0, -100);
    await expect(told(own)).toHaveText(/^Told 1 times/);
    expect(await scrolled(page)).toBe(there);
});

test('ADR-0933, CH-68: narrowed, a chart is moved along by a hand on its names @behaviour', async ({ page }) => {
    await page.goto('/chart-zoom');
    const chart = page.locator('#desks');
    await chart.scrollIntoViewIfNeeded();
    await expect(chart.locator('.ex-chart-along')).toHaveCount(0);
    const [from, to] = [await within(chart, 0.51, 0.5), await within(chart, 0.74, 0.5)];
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 3 });
    await page.mouse.up();
    await expect(told(chart)).toHaveText('Told 1 times: 20 to 29');
    // The names themselves are what is pressed.
    const name = await chart.locator('.ex-chart-tick', { hasText: 'Desk 26' }).boundingBox();
    await page.mouse.move(name.x + (name.width / 2), name.y + (name.height / 2));
    const names = chart.locator('.ex-chart-along');
    await expect(names).toHaveCSS('cursor', 'grab');
    const { width } = await chart.locator('.ex-chart-hit').boundingBox();
    await page.mouse.down();
    await page.mouse.move(name.x + (name.width / 2) + (width * 0.3), name.y + 40, { steps: 5 });
    await expect(names).toHaveCSS('cursor', 'grabbing');
    // Three names of ten to the right, and what was taken hold of is under the hand still.
    const moved = await chart.locator('.ex-chart-tick', { hasText: 'Desk 26' }).boundingBox();
    expect(Math.abs(moved.x - name.x - (width * 0.3))).toBeLessThan(6);
    await expect(told(chart)).toHaveText(/^Told 1 times/);
    await page.mouse.up();
    await expect(told(chart)).toHaveText('Told 2 times: 17 to 26');
});

/** A page on a touch screen, low enough that it scrolls, and fingers on it, driven with what a browser is told of a touch. */
async function fingers(browser) {
    const context = await ownContext(browser, { baseURL: BASE_URL, viewport: { width: 800, height: 500 }, hasTouch: true });
    const page = await context.newPage();
    const errors = [];
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto('/chart-zoom');
    const cdp = await context.newCDPSession(page);
    const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ ...p, id })) });
    /** Fingers put down at some points and let go at others. */
    const draw = async (from, to) => {
        await touch('touchStart', from.slice(0, 1));
        if (from.length > 1) {
            await touch('touchStart', from);
        }
        for (let i = 1; i <= 8; i++) {
            await touch('touchMove', from.map((p, f) => ({ x: p.x + ((to[f].x - p.x) * i / 8), y: p.y + ((to[f].y - p.y) * i / 8) })));
        }
        await touch('touchEnd', []);
    };
    const zoomed = () => page.evaluate(() => window.visualViewport.scale);
    return { context, page, draw, zoomed, errors };
}

test('ADR-0933, CH-68, CH-69: two fingers zoom the chart and not the page, one on its names moves it along, and where the chart leaves them two are the page\'s @behaviour', async ({ browser }) => {
    const { context, page, draw, zoomed, errors } = await fingers(browser);
    const chart = page.locator('#prices');
    await chart.scrollIntoViewIfNeeded();
    const across = async (scope, fx, fy = 0.5) => within(scope, fx, fy);
    await draw([await across(chart, 0.4), await across(chart, 0.6)], [await across(chart, 0.2), await across(chart, 0.8)]);
    await expect(told(chart)).toHaveText(/^Told 1 times: \d+ to \d+$/);
    // Three times as far apart, a third of it is left.
    expect(Math.abs((await dates(chart)) - (729 / 3))).toBeLessThan(12);
    expect(await zoomed()).toBe(1);

    const width = await dates(chart);
    await draw([await within(chart, 0.3, 0.5, '.ex-chart-along')], [await within(chart, 0.6, 0.5, '.ex-chart-along')]);
    await expect(told(chart)).toHaveText(/^Told 2 times/);
    expect(Math.abs((await dates(chart)) - width)).toBeLessThanOrEqual(4);

    // One finger up the plot is the page's, as before.
    const top = await scrolled(page);
    const from = await within(chart, 0.5, 0.9);
    await draw([from], [{ x: from.x, y: from.y - 150 }]);
    await expect.poll(() => scrolled(page)).toBeGreaterThan(top + 60);
    await expect(told(chart)).toHaveText(/^Told 2 times/);

    const none = page.locator('#none');
    await none.scrollIntoViewIfNeeded();
    await draw([await across(none, 0.4), await across(none, 0.6)], [await across(none, 0.2), await across(none, 0.8)]);
    await expect.poll(zoomed).toBeGreaterThan(1.5);
    await expect(told(none)).toHaveText(/^Told 0 times/);
    expect(errors).toEqual([]);
    await context.close();
});
