import { test, expect, ownContext } from './fixtures.mjs';
import { BASE_URL } from './hosting.mjs';

// What the user draws on a chart (ADR-0942), on /chart-sketches, whose page prints the list it keeps. Which kind a gesture makes, where its ends go and what a
// key does is layer 1's and 2's (packages/chart/test); here is what only a browser shows: where a real press puts the keyboard, that keys typed right after it
// are the note's, that a drag selects none of the page's text, and that a finger's drag draws or moves in place of scrolling the page.

const prices = (page) => page.locator('#prices .ex-chart');
const kept = async (page) => JSON.parse(await page.locator('#kept').innerText());

/** The page point at a fraction of the prices' plot, on screen. */
async function within(page, fx, fy) {
    const box = await prices(page).locator('.ex-chart-hit').boundingBox();
    return { x: Math.round(box.x + (box.width * fx)), y: Math.round(box.y + (box.height * fy)) };
}

async function choose(page, kind) {
    const chart = prices(page);
    const draw = chart.getByRole('button', { name: 'Draw', exact: true });
    if (await draw.getAttribute('aria-expanded') === 'false') {
        await draw.click();
    }
    await chart.getByRole('button', { name: kind, exact: true }).click();
}

const middleOf = async (locator) => {
    const box = await locator.boundingBox();
    return { x: box.x + (box.width / 2), y: box.y + (box.height / 2) };
};

test('ADR-0942, CH-84, CH-85: a note typed right after its click is the note\'s, and an end pressed keeps the keyboard, which then moves it @behaviour', async ({ page }) => {
    await page.goto('/chart-sketches');
    const chart = prices(page);
    // The page's text under the plot is in the window: Firefox sends a pointer held past the window's foot to nobody.
    await chart.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await choose(page, 'Note');
    const place = await within(page, 0.3, 0.3);
    await page.mouse.click(place.x, place.y);
    await page.keyboard.type('Ask Sato');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await kept(page)).map(s => s.text)).toEqual(['Ask Sato']);

    await choose(page, 'Line');
    const [from, to] = [await within(page, 0.5, 0.8), await within(page, 0.8, 0.3)];
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 3 });
    await page.mouse.up();
    await expect.poll(async () => (await kept(page)).length).toBe(2);
    const drawn = (await kept(page))[1];

    // The end is where it was drawn, and goes with the pointer past the foot of the plot, over the page's own text.
    const end = chart.locator('.ex-chart-sketch-handle-to');
    const at = await middleOf(end);
    expect(Math.hypot(at.x - to.x, at.y - to.y)).toBeLessThan(12);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    const foot = await within(page, 0.7, 1.3);
    await page.mouse.move(foot.x, foot.y, { steps: 3 });
    await page.mouse.up();
    await expect(end).toBeFocused();
    const moved = (await kept(page))[1];
    expect([moved.from, moved.to.at < drawn.to.at, moved.to.value < drawn.from.value]).toEqual([drawn.from, true, true]);
    expect(await page.evaluate(() => String(getSelection()))).toBe('');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Shift+ArrowUp');
    await expect(end).toBeFocused();
    const nudged = (await kept(page))[1];
    expect([nudged.from, nudged.to.at < moved.to.at, nudged.to.value > moved.to.value]).toEqual([drawn.from, true, true]);
    // And the page, which keeps the list, takes the last step back.
    await page.locator('#undo').click();
    await expect.poll(async () => (await kept(page))[1].to.value).toBe(moved.to.value);
});

test('ADR-0942, CH-84, CH-85: a finger draws with a kind chosen and moves an end it presses, the page staying, and otherwise scrolls the page @behaviour', async ({ browser }) => {
    const context = await ownContext(browser, { baseURL: BASE_URL, viewport: { width: 900, height: 620 }, hasTouch: true });
    const page = await context.newPage();
    const errors = [];
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto('/chart-sketches');
    const cdp = await context.newCDPSession(page);
    const swipe = async (from, to) => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
        for (let i = 1; i <= 8; i++) {
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + ((to.x - from.x) * i / 8), y: from.y + ((to.y - from.y) * i / 8) }] });
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const scrolled = async () => page.evaluate(() => window.scrollY);
    await choose(page, 'Line');
    await prices(page).locator('.ex-chart-hit').scrollIntoViewIfNeeded();
    const before = await scrolled();
    // Mostly up the plot, which is how a finger scrolls a page.
    await swipe(await within(page, 0.4, 0.9), await within(page, 0.5, 0.2));
    await expect.poll(async () => (await kept(page)).length).toBe(1);
    const [drawn] = await kept(page);
    const end = await middleOf(prices(page).locator('.ex-chart-sketch-handle-to'));
    await swipe(end, { x: end.x + 60, y: end.y + 120 });
    await expect.poll(async () => (await kept(page))[0].to.value).toBeLessThan(drawn.to.value);
    expect([(await kept(page))[0].from, await scrolled()]).toEqual([drawn.from, before]);
    const from = await within(page, 0.8, 0.9);
    await swipe(from, { x: from.x, y: from.y - 160 });
    await expect.poll(scrolled).toBeGreaterThan(before + 60);
    expect(await kept(page)).toHaveLength(1);
    expect(errors).toEqual([]);
    await context.close();
});
