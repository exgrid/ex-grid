import { test, expect } from './fixtures.mjs';

// Stages (ADR-0952), on /chart-stages: requests for a price, and how far they got, by kind of client. How wide each bar is, what the pointer reads and what a click
// chooses are layer 1's and 2's (packages/chart/test). Here is what only a browser shows: that the names, the values and the shares the layout found room for, by
// widths it is told and never measures (ADR-0251), stand clear of one another in the font the page really has, whichever way the stages run.

/** Every text written in the drawing, and the bars, in the drawing's pixels as the browser drew them. */
const drawn = (page) => page.locator('.ex-chart-svg').first().evaluate((svg) => {
    const { left, top, width, height } = svg.getBoundingClientRect();
    return {
        width, height,
        texts: [...svg.querySelectorAll('.ex-chart-stage-labels text')].map((t) => {
            const box = t.getBoundingClientRect();
            // Without the room above and below its letters.
            return { text: t.textContent, says: t.getAttribute('class'), left: box.left - left, right: box.right - left, top: box.top - top + 3, bottom: box.bottom - top - 3 };
        }),
        bars: [...svg.querySelectorAll('.ex-chart-series .ex-chart-stage-bar')].flatMap(p => [...p.getAttribute('d').matchAll(/M([\d.]+),([\d.]+)H([\d.]+)V([\d.]+)H[\d.]+Z/g)]
            .map(([, x, y, right, bottom]) => ({ left: Number(x), top: Number(y), right: Number(right), bottom: Number(bottom) }))),
    };
});

const over = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
const within = (a, b) => a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1;

/** The texts that stand over another, beyond the drawing, or partly in a bar: one is in a bar whole or clear of it. */
const crowded = ({ width, height, texts, bars }) => texts.flatMap((a, i) => [
    ...texts.slice(i + 1).filter(b => over(a, b)).map(b => `${a.text} / ${b.text}`),
    ...bars.filter(b => over(a, b) && !within(a, b)).map(b => `${a.text} half in the bar at ${b.left}, ${b.top}`),
    ...(within(a, { left: 0, top: 0, right: width, bottom: height }) ? [] : [`${a.text} beyond the drawing`]),
]);

test('ADR-0952, CH-108: every name, value and share stands in the drawing as the browser writes it, over no other and in a bar whole or clear of it @behaviour', async ({ page }) => {
    await page.goto('/chart-stages');
    const names = page.locator('.ex-chart-stage-name');
    await expect(names.filter({ hasText: 'Settled' })).toBeAttached();
    const check = async () => {
        const chart = await drawn(page);
        // Five stages of three series: a value each, and at all but the first a share of the one before.
        expect(chart.bars.length).toBe(15);
        expect(chart.texts.filter(t => t.says === 'ex-chart-stage-value').length).toBe(15);
        expect(chart.texts.filter(t => t.says === 'ex-chart-stage-share').length).toBe(12);
        expect(crowded(chart)).toEqual([]);
        return chart;
    };
    const [asked] = (await check()).texts;

    // Turned over, the first stage stands at the foot.
    await page.locator('#form').click();
    await expect.poll(async () => (await drawn(page)).texts[0].top).toBeGreaterThan(asked.bottom);
    await check();

    // And run across, the names stand under the bars.
    await page.locator('#way').click();
    await expect(names.first()).toHaveAttribute('text-anchor', 'middle');
    await check();
});
