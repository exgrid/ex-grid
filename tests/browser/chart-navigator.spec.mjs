import { test, expect, ownContext } from './fixtures.mjs';
import { BASE_URL } from './hosting.mjs';

// The whole drawn small under a chart's plots and the frame on it (ADR-0934), on /chart-navigator. What a drag, a press and a key come to, and when the page is
// told, are layer 2's (packages/chart/test/chart-navigator.test.ts); here is what only a browser shows: that a real pointer keeps the frame it took hold of
// wherever it goes, that the frame lies over what the plots show, that a finger up or down the strip scrolls the page, and that all of it keeps inside a chart as
// narrow as a phone.

const told = (chart) => chart.locator('.told');
const strip = (chart, part) => chart.locator(`.ex-chart-navigator-${part}`);
const handles = (chart) => chart.getByRole('group', { name: 'Range shown' }).getByRole('slider');
const ends = (chart) => handles(chart).evaluateAll(all => all.map(handle => handle.getAttribute('aria-valuetext')));
const scrolled = (page) => page.evaluate(() => window.scrollY);

/** The date at the pointer, as the tooltip names it. */
const pointed = (chart) => chart.locator('.ex-chart-tooltip-position');

/** The pointer at the plot's left edge, 0, or its right one, 1. */
async function toEdge(page, chart, side) {
    const { x, y, width, height } = await chart.locator('.ex-chart-hit').first().boundingBox();
    await page.mouse.move(side === 0 ? x + 0.2 : x + width - 0.2, y + (height / 2));
}

/** That the plot's two edges are at these dates. */
async function expectEdges(page, chart, dates) {
    for (const [side, date] of dates.entries()) {
        await toEdge(page, chart, side);
        await expect(pointed(chart)).toHaveText(date);
    }
}

/** The middle of a part of the strip, on screen. */
async function middle(chart, part) {
    const { x, y, width, height } = await strip(chart, part).boundingBox();
    return { x: x + (width / 2), y: y + (height / 2) };
}

test('ADR-0934, CH-72: the frame is dragged along the whole with the pointer far off it, stretched by a handle and brought by a press, and the plots show what it holds @behaviour', async ({ page }) => {
    await page.goto('/chart-navigator');
    const chart = page.locator('#desks');
    expect(await ends(chart)).toEqual(['2026-09-25', '2026-12-24']);

    // Held in its middle, and carried down over the next chart and back: it follows from side to side alone.
    const held = await middle(chart, 'frame');
    await page.mouse.move(held.x, held.y);
    await page.mouse.down();
    await page.mouse.move(held.x - 150, held.y + 200, { steps: 6 });
    await page.mouse.move(held.x - 300, held.y + 90, { steps: 6 });
    await expect(told(chart)).toHaveText('Told 0 times: 3 months');
    await page.mouse.up();
    await expect(told(chart)).toContainText('Told 1 times: ');
    const moved = await ends(chart);
    expect(moved[1] < '2026-09-25').toBe(true);
    await expectEdges(page, chart, moved);

    // One end by its handle, to the end of the strip and past it.
    const to = await middle(chart, 'to');
    const { x, width } = await strip(chart, 'hit').boundingBox();
    await page.mouse.move(to.x, to.y);
    await page.mouse.down();
    await page.mouse.move(x + width + 60, to.y, { steps: 6 });
    await page.mouse.up();
    await expect.poll(() => ends(chart)).toEqual([moved[0], '2026-12-24']);
    await expectEdges(page, chart, [moved[0], '2026-12-24']);

    // A press beside the frame brings its middle there.
    const at = x + (width * 0.3);
    await page.mouse.click(at, to.y);
    await expect(told(chart)).toContainText('Told 3 times: ');
    expect(Math.abs((await middle(chart, 'frame')).x - at)).toBeLessThan(2);

    await strip(chart, 'frame').dblclick();
    await expect(told(chart)).toContainText('the whole');
    await expect(strip(chart, 'frame')).toBeHidden();
});

test('ADR-0934, CH-73: Tab goes from one end of the frame to the other, and a key held on a handle steps it and tells the page once @behaviour', async ({ page }) => {
    await page.goto('/chart-navigator');
    const chart = page.locator('#books');
    await handles(chart).first().focus();
    await page.keyboard.press('Tab');
    await expect(handles(chart).nth(1)).toBeFocused();
    expect(await ends(chart)).toEqual(['Book 5', 'Book 16']);
    // Held down, a key says so again and again until it is let go.
    for (let i = 0; i < 4; i++) {
        await page.keyboard.down('ArrowRight');
    }
    expect(await ends(chart)).toEqual(['Book 5', 'Book 20']);
    await expect(told(chart)).toHaveText('Told 0 times: 4 to 15');
    await page.keyboard.up('ArrowRight');
    await expect(told(chart)).toHaveText('Told 1 times: 4 to 19');
    await expect(handles(chart).nth(1)).toBeFocused();
});

test('ADR-0934, CH-73: a chart read through a Chart Source keeps the whole on its strip while it holds its range alone @behaviour', async ({ page }) => {
    await page.goto('/chart-navigator');
    const chart = page.locator('#served');
    await expect(told(chart)).toContainText('the whole');
    await strip(chart, 'hit').scrollIntoViewIfNeeded();
    const drawn = () => strip(chart, 'marks').innerHTML();
    const whole = await drawn();
    const read = /^\d+ points/.exec(await told(chart).textContent())[0];
    const { x, y, width, height } = await strip(chart, 'hit').boundingBox();
    await page.mouse.move(x + (width * 0.4), y + (height / 2));
    await page.mouse.down();
    await page.mouse.move(x + (width * 0.6), y + (height / 2), { steps: 6 });
    await page.mouse.up();
    await expect(told(chart)).toContainText(' to ');
    // The answer for the range is drawn: a dozen days of ticks a minute apart, some of them in every pixel.
    await expect(told(chart)).not.toContainText(read);
    const minutes = (text) => Date.parse(`${text.replace(' ', 'T')}Z`) / 60_000;
    for (const [side, end] of (await ends(chart)).entries()) {
        await toEdge(page, chart, side);
        await expect.poll(async () => Math.abs(minutes(await pointed(chart).textContent()) - minutes(end))).toBeLessThan(15);
    }
    expect(await drawn()).toBe(whole);
    const frame = await strip(chart, 'frame').boundingBox();
    expect(Math.abs(frame.x - (x + (width * 0.4)))).toBeLessThan(2);
    expect(Math.abs(frame.width - (width * 0.2))).toBeLessThan(3);
});

test('ADR-0934, CH-72: on a touch screen a finger along the strip moves the frame, one up or down it scrolls the page, and a phone\'s width holds it with handles a finger finds @behaviour', async ({ browser }) => {
    const context = await ownContext(browser, { baseURL: BASE_URL, viewport: { width: 380, height: 560 }, hasTouch: true });
    const page = await context.newPage();
    await page.goto('/chart-navigator');
    const chart = page.locator('#narrow');
    await strip(chart, 'hit').scrollIntoViewIfNeeded();
    const cdp = await context.newCDPSession(page);
    const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    const finger = async (from, to) => {
        await touch('touchStart', [from]);
        for (let i = 1; i <= 8; i++) {
            await touch('touchMove', [{ x: from.x + ((to.x - from.x) * i / 8), y: from.y + ((to.y - from.y) * i / 8) }]);
        }
        await touch('touchEnd', []);
    };

    const outer = await chart.locator('.ex-chart').boundingBox();
    for (const handle of await handles(chart).all()) {
        const box = await handle.boundingBox();
        expect(box.width).toBeGreaterThanOrEqual(24);
        expect(box.x).toBeGreaterThanOrEqual(outer.x);
        expect(box.x + box.width).toBeLessThanOrEqual(outer.x + outer.width);
    }

    const from = await middle(chart, 'frame');
    const stands = await scrolled(page);
    await finger(from, { x: from.x - 80, y: from.y + 4 });
    await expect(told(chart)).toContainText('Told 1 times: ');
    expect((await middle(chart, 'frame')).x).toBeLessThan(from.x - 70);
    expect(await scrolled(page)).toBe(stands);

    // Beside the frame, up the page: nothing is brought there on the way.
    const { x, y, width, height } = await strip(chart, 'hit').boundingBox();
    const shown = await ends(chart);
    await finger({ x: x + (width * 0.95), y: y + (height / 2) }, { x: x + (width * 0.95), y: y + (height / 2) - 120 });
    await expect.poll(() => scrolled(page)).toBeGreaterThan(stands);
    expect(await ends(chart)).toEqual(shown);
    await expect(told(chart)).toContainText('Told 1 times: ');
    await context.close();
});
