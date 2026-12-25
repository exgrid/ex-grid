import { test, expect } from './fixtures.mjs';

// Flows between names (ADR-0951), on /chart-flows: a bank's year from its income to what is kept of it, and notional from region through product to desk. How wide
// each band is, where it runs, what the pointer reads and what a click chooses are layer 1's and 2's (packages/chart/test). Here is what only a browser shows: that
// the names the layout found room for, by widths it is told and never measures (ADR-0251), stand clear of one another in the font the page really has.

/** Every text written in the drawing, and the Nodes' bars, in the drawing's pixels as the browser drew them. */
const drawn = (page) => page.locator('.ex-chart-svg').first().evaluate((svg) => {
    const { left, top, width, height } = svg.getBoundingClientRect();
    return {
        width, height,
        texts: [...svg.querySelectorAll('.ex-chart-flow-labels text')].map((t) => {
            const box = t.getBoundingClientRect();
            // Without the room above and below its letters.
            return { text: t.textContent, left: box.left - left, right: box.right - left, top: box.top - top + 3, bottom: box.bottom - top - 3 };
        }),
        bars: [...svg.querySelectorAll('.ex-chart-flow-node')].flatMap(p => [...p.getAttribute('d').matchAll(/M([\d.]+),([\d.]+)H([\d.]+)V([\d.]+)H[\d.]+Z/g)]
            .map(([, x, y, right, bottom]) => ({ left: Number(x), top: Number(y), right: Number(right), bottom: Number(bottom) }))),
    };
});

const over = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;

/** The texts that stand over another, over a bar, or beyond the drawing. */
const crowded = ({ width, height, texts, bars }) => texts.flatMap((a, i) => [
    ...texts.slice(i + 1).filter(b => over(a, b)).map(b => `${a.text} / ${b.text}`),
    ...bars.filter(b => over(a, b)).map(b => `${a.text} over the bar at ${b.left}, ${b.top}`),
    ...(a.left >= -1 && a.right <= width + 1 && a.top >= -1 && a.bottom <= height + 1 ? [] : [`${a.text} beyond the drawing`]),
]);

test('ADR-0951, CH-104: every name written beside a bar stands in the drawing as the browser writes it, over no other and over no bar @behaviour', async ({ page }) => {
    await page.goto('/chart-flows');
    await expect(page.locator('.ex-chart-flow-labels text', { hasText: 'Net interest' })).toBeAttached();
    const year = await drawn(page);
    // Fifteen names, and what each comes to.
    expect(year.bars.length).toBe(15);
    expect(year.texts.length).toBeGreaterThan(20);
    expect(crowded(year)).toEqual([]);

    await page.locator('#data').click();
    await expect(page.locator('.ex-chart-flow-labels text', { hasText: 'Region' })).toBeAttached();
    const book = await drawn(page);
    expect(book.bars.length).toBe(14);
    expect(book.texts.length).toBeGreaterThan(20);
    expect(crowded(book)).toEqual([]);
});
