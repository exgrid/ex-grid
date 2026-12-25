import { test, expect, ownContext } from './fixtures.mjs';
import { BASE_URL } from './hosting.mjs';

// Bars that open into what is under them (ADR-0937), on /chart-open: three regions of desks of traders, on a page that holds what was opened and on a
// Board. What a click, a tap and a key do, what the Trail says and what a Board's link lets through is layer 1's and 2's (packages/chart/test,
// packages/board/test, tests/cases/chart/spec-drill.json); here is what only a browser shows: that the bars drawn are the ones a press goes into, that
// the two clicks of a real double click go in once with the next level drawn between them, and a finger's first tap and its second.

const chart = (page) => page.locator('#page .ex-chart');
const trail = (scope) => scope.locator('.ex-chart-trail');

/** A page point at a fraction of a chart's plot, on screen. */
async function within(scope, fx, fy) {
    const plot = scope.locator('.ex-chart-hit');
    await plot.scrollIntoViewIfNeeded();
    const box = await plot.boundingBox();
    return { x: Math.round(box.x + (box.width * fx)), y: Math.round(box.y + (box.height * fy)) };
}

test('ADR-0937, CH-64: a click on a drawn bar goes into it, a double click goes in once, and the Trail leads back @behaviour', async ({ page }) => {
    await page.goto('/chart-open');
    await expect(trail(chart(page))).toHaveText('All');
    const plotTop = async () => (await chart(page).locator('.ex-chart-hit').boundingBox()).y;
    const before = await plotTop();

    // Three regions across the axis, Americas the first; its four desks stand where it stood, the first of them Rates under the same point.
    const americas = await within(chart(page), 0.12, 0.6);
    await page.mouse.dblclick(americas.x, americas.y);
    await expect(page.locator('#opened')).toHaveText('Americas');
    await expect(trail(chart(page))).toContainText('Americas');
    await expect(chart(page).locator('.ex-chart-svg')).toContainText('Credit');
    // The Trail stood there already, so the bars did not move from under the pointer.
    expect(await plotTop()).toBe(before);

    // Once the double click is over, one more click goes on.
    await expect.poll(async () => {
        await page.mouse.click(americas.x, americas.y);
        return page.locator('#opened').textContent();
    }).toBe('Americas / Rates');
    await expect(chart(page).locator('.ex-chart-svg')).toContainText('Alvarez');
    // A trader's bar goes no further.
    await page.mouse.move(americas.x + 1, americas.y);
    await expect(chart(page).locator('.ex-chart-hit')).not.toHaveCSS('cursor', 'pointer');

    await trail(chart(page)).getByRole('button', { name: 'Americas' }).click();
    await expect(page.locator('#opened')).toHaveText('Americas');
    await trail(chart(page)).getByRole('button', { name: 'All' }).click();
    await expect(page.locator('#opened')).toHaveText('Nothing opened.');
});

test('ADR-0937, CH-64: a finger\'s first tap reads a bar and its second goes into it @behaviour', async ({ browser }) => {
    const context = await ownContext(browser, { baseURL: BASE_URL, viewport: { width: 800, height: 700 }, hasTouch: true });
    const page = await context.newPage();
    const errors = [];
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto('/chart-open');
    const emea = await within(chart(page), 0.5, 0.6);
    await page.touchscreen.tap(emea.x, emea.y);
    await expect(chart(page).locator('.ex-chart-tooltip')).toContainText('Tap again to open');
    await expect(page.locator('#opened')).toHaveText('Nothing opened.');
    await page.touchscreen.tap(emea.x, emea.y);
    await expect(page.locator('#opened')).toHaveText('EMEA');
    await trail(chart(page)).getByRole('button', { name: 'All' }).tap();
    await expect(page.locator('#opened')).toHaveText('Nothing opened.');
    expect(errors).toEqual([]);
    await context.close();
});

test('ADR-0937, CH-65: on a Board the table beside the bars follows what was opened, and what is selected there @behaviour', async ({ page }) => {
    await page.goto('/chart-open');
    const bars = page.locator('[data-ex-view="byRegion"]');
    const desks = () => page.locator('[data-ex-view="rows"] .ex-row').evaluateAll(rows => [...new Set(rows.map(row => row.querySelectorAll('[role="gridcell"]')[1]?.textContent))]);
    await expect.poll(desks).toEqual(['Rates', 'Credit', 'Equities', 'FX', 'Commodities']);

    const emea = await within(bars, 0.5, 0.6);
    await page.mouse.click(emea.x, emea.y);
    await expect.poll(desks).toEqual(['Rates', 'Credit', 'Commodities']);
    // EMEA's own three desks, Commodities the last: Ctrl selects it where a plain click would go in.
    const commodities = await within(bars, 0.85, 0.6);
    await page.keyboard.down('Control');
    await page.mouse.click(commodities.x, commodities.y);
    await page.keyboard.up('Control');
    await expect.poll(desks).toEqual(['Commodities']);

    await trail(bars).getByRole('button', { name: 'All' }).click();
    await expect.poll(desks).toEqual(['Rates', 'Credit', 'Equities', 'FX', 'Commodities']);
});
