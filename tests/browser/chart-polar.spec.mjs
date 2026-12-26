import { test, expect } from './fixtures.mjs';

// Names around a middle (ADR-0960), on /chart-polar: three funds' ratings, the orders of each hour and two desks' results by month. How far out each value stands, what
// the pointer reads and what a click chooses are layer 1's and 2's (packages/chart/test). Here is what only a browser shows: that the names and the numbers of the rings
// the layout found room for, by widths it is told and never measures (ADR-0251), stand clear of one another and in the drawing in the font the page really has.

/** Every text written in the drawing that stands over another or beyond the drawing, and how many there are of each. */
const written = (page) => page.locator('.ex-chart-svg').first().evaluate((svg) => {
    const { left, top, width, height } = svg.getBoundingClientRect();
    const texts = [...svg.querySelectorAll('.ex-chart-polar-name, .ex-chart-polar-scale')].map((t) => {
        const box = t.getBoundingClientRect();
        // Without the room above and below its letters.
        const spare = box.height * 0.18;
        return { text: t.textContent, isName: t.classList.contains('ex-chart-polar-name'), left: box.left - left, right: box.right - left, top: box.top - top + spare, bottom: box.bottom - top - spare };
    });
    const over = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    return {
        crowded: texts.flatMap((a, i) => [
            ...texts.slice(i + 1).filter(b => over(a, b)).map(b => `${a.text} / ${b.text}`),
            ...(a.left >= -1 && a.top >= -1 && a.right <= width + 1 && a.bottom <= height + 1 ? [] : [`${a.text} beyond the drawing`]),
        ]),
        names: texts.filter(t => t.isName).map(t => t.text),
        scale: texts.filter(t => !t.isName).map(t => t.text),
    };
});

test('ADR-0960, CH-130: every name and every ring\'s number stands in the drawing as the browser writes it, over no other @behaviour', async ({ page }) => {
    await page.goto('/chart-polar');
    const names = page.locator('.ex-chart-polar-name');
    await expect(names).toHaveText(['Return', 'Risk control', 'Liquidity', 'Cost', 'Governance', 'Track record']);
    expect(await written(page)).toMatchObject({ crowded: [], scale: ['0.0', '1.0', '2.0', '3.0', '4.0', '5.0'] });

    // Four times as many names, and the numbers between the bars of the last hour and of the first.
    await page.locator('#hours').click();
    await expect(names).toHaveCount(24);
    const hours = await written(page);
    expect(hours).toMatchObject({ crowded: [] });
    expect(hours.scale[0]).toBe('0');
    expect(hours.scale.length).toBeGreaterThan(2);

    // Bars inward from the ring at zero, where a loss is.
    await page.locator('#results').click();
    await expect(names).toHaveCount(12);
    const results = await written(page);
    expect(results).toMatchObject({ crowded: [] });
    expect(results.scale.map(Number)).toContain(0);
});
