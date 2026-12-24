import { test, expect, ownContext } from './fixtures.mjs';
import { BASE_URL } from './hosting.mjs';

// The Followed Series (ADR-0931), on /chart-followed. Which part of a chart the pointer is on, what outranks what and when the page is told are layer 2's
// (packages/chart/test/chart-followed.test.ts); here is what only a browser shows: that the line under a real pointer is the one that stays as it was and the
// others are seen pale, that an entry reached by Tab counts and one pressed with the mouse does not stay, that a table beside the chart is tied to it both ways,
// and that a finger's tap picks a line out.

/** How opaque each series is seen, by its id, every part of it alike. Its legend entry stays as it is. */
const seen = (chart) => chart.evaluate((root) => {
    const all = {};
    for (const part of root.querySelectorAll('.ex-chart-svg > [data-series]')) {
        const id = part.getAttribute('data-series');
        const opacity = Number(getComputedStyle(part).opacity);
        if (all[id] !== undefined && all[id] !== opacity) throw new Error(`${id} is drawn at ${all[id]} and at ${opacity}.`);
        all[id] = opacity;
    }
    return all;
});
const bold = async (chart) => Object.entries(await seen(chart)).filter(([, opacity]) => opacity === 1).map(([id]) => id);
const entry = (chart, name) => chart.locator('.ex-chart-legend').getByRole('button', { name, exact: true });

/** Where on screen a share of the way along a series' line is. */
const onLine = (chart, id, share) => chart.locator(`.ex-chart-series[data-series="${id}"] .ex-chart-path`).evaluate((path, along) => {
    const { x, y } = path.getPointAtLength(path.getTotalLength() * along).matrixTransform(path.getScreenCTM());
    return { x, y };
}, share);

test('ADR-0931, CH-74: the line under the pointer stays as it was drawn and the others are pale, its row is marked, and a row picks its line out @behaviour', async ({ page }) => {
    await page.goto('/chart-followed');
    const chart = page.locator('#year');
    const told = chart.locator('.told');
    const drawn = () => chart.locator('.ex-chart-path').evaluateAll(all => all.map(path => path.getAttribute('d')));
    const before = await drawn();
    expect(await bold(chart)).toHaveLength(12);

    // Macro is alone at the top of the right half, and Swaps at the bottom.
    for (const [id, name] of [['macro', 'Macro'], ['swaps', 'Swaps']]) {
        const { x, y } = await onLine(chart, id, 0.95);
        await page.mouse.move(x, y);
        await expect(told).toContainText(`times: ${id}`);
        expect(await seen(chart)).toMatchObject({ [id]: 1, rates: 0.2, munis: 0.2 });
        expect(await bold(chart)).toEqual([id]);
        await expect(chart.locator('.ex-chart-tooltip-current')).toContainText(name);
        await expect(chart.locator(`[data-desk="${id}"]`)).toHaveCSS('background-color', 'rgb(219, 234, 254)');
    }
    await expect(told).toHaveText('Told 2 times: swaps');

    // In the empty space over the lines the tooltip reads them all, and none is followed.
    const { x, y } = await onLine(chart, 'macro', 0.95);
    await page.mouse.move(x, y - 30);
    await expect(told).toHaveText('Told 3 times: none');
    expect(await bold(chart)).toHaveLength(12);
    await expect(chart.locator('.ex-chart-tooltip')).toBeVisible();

    // The table's row, which the page follows, and which it is not told of as if the user had pointed at the line.
    await chart.locator('[data-desk="fx"]').hover();
    await expect.poll(() => bold(chart)).toEqual(['fx']);
    await expect(told).toHaveText('Told 3 times: none');
    await page.mouse.move(5, 5);
    await expect.poll(() => bold(chart)).toHaveLength(12);
    expect(await drawn()).toEqual(before);
});

test('ADR-0931, CH-74: a name in the legend picks its line out under the pointer and when Tab reaches it, and a press on it hides the line and leaves none pale @behaviour', async ({ page }) => {
    await page.goto('/chart-followed');
    const chart = page.locator('#year');
    await entry(chart, 'Equities').hover();
    expect(await bold(chart)).toEqual(['equities']);

    // Hidden by the press: its line is gone and the others are whole again, though the entry holds the pointer and the focus.
    await entry(chart, 'Equities').click();
    await expect(entry(chart, 'Equities')).toHaveAttribute('aria-pressed', 'false');
    expect(await bold(chart)).toHaveLength(11);
    await entry(chart, 'Equities').click();
    await expect(entry(chart, 'Equities')).toHaveAttribute('aria-pressed', 'true');
    await page.mouse.move(5, 5);
    await expect.poll(() => bold(chart)).toHaveLength(12);

    await page.keyboard.press('Tab');
    await expect(entry(chart, 'Commodities')).toBeFocused();
    expect(await bold(chart)).toEqual(['commodities']);
    await page.keyboard.press('Tab');
    expect(await bold(chart)).toEqual(['emerging']);
    await entry(chart, 'Emerging').blur();
    expect(await bold(chart)).toHaveLength(12);
});

test('ADR-0931, CH-74: a bar of a Stack pales the others with their values and the totals, and a slice of a ring the other slices @behaviour', async ({ page }) => {
    await page.goto('/chart-followed');
    const quarters = page.locator('#quarters');
    await quarters.scrollIntoViewIfNeeded();
    // The four bars of Rates, which stand on zero: just inside the foot of the first.
    const bars = await quarters.locator('.ex-chart-series[data-series="rates"] .ex-chart-bars').boundingBox();
    await page.mouse.move(bars.x + 4, bars.y + bars.height - 4);
    await expect.poll(() => bold(quarters)).toEqual(['rates']);
    const labels = await quarters.locator('.ex-chart-svg text').evaluateAll(all => all
        .filter(text => ['4.1', '2.4', '8.1'].includes(text.textContent))
        .map((text) => {
            let opacity = 1;
            for (let node = text; node !== null; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
            return [text.textContent, Math.round(opacity * 100) / 100];
        }));
    expect(Object.fromEntries(labels)).toEqual({ 4.1: 1, 2.4: 0.2, 8.1: 0.2 });

    const books = page.locator('#books');
    await books.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await books.locator('.ex-chart-series[data-series="rates"]').boundingBox();
    // The first slice goes from the top over the right to just past the bottom: its middle is on the right, under the ring's centre.
    await page.mouse.move(x + width - 8, y + (height * 0.55));
    await expect.poll(() => bold(books)).toEqual(['rates']);
    await page.mouse.move(5, 5);
    await expect.poll(() => bold(books)).toHaveLength(5);
});

test('ADR-0931, CH-74: a tap on a line picks it out until the next press elsewhere, at a phone\'s width @behaviour', async ({ browser }) => {
    const context = await ownContext(browser, { baseURL: BASE_URL, viewport: { width: 380, height: 700 }, hasTouch: true });
    const page = await context.newPage();
    await page.goto('/chart-followed');
    const chart = page.locator('#narrow');
    await chart.scrollIntoViewIfNeeded();
    const { x, y } = await onLine(chart, 'macro', 0.85);
    await page.touchscreen.tap(x, y);
    await expect.poll(() => bold(chart)).toEqual(['macro']);
    await expect(chart.locator('.ex-chart-tooltip-current')).toContainText('Macro');
    const box = await chart.boundingBox();
    await page.touchscreen.tap(box.x + 20, box.y + box.height + 60);
    await expect.poll(() => bold(chart)).toHaveLength(12);
    await context.close();
});
