import { test, expect } from './fixtures.mjs';

// Gauges (ADR-0959), on /chart-gauge: how much of its limit each desk uses. How long each arc is, what the pointer reads and what a click chooses are layer 1's and
// 2's (packages/chart/test). Here is what only a browser shows: that the names, the values and the numbers of the scale the layout found room for, by widths it is
// told and never measures (ADR-0251), stand clear of one another and of every arc in the font the page really has.

/** Every text written in the drawing that stands over another, beyond the drawing or over an arc's track, and how many there are of each. */
const written = (page) => page.locator('.ex-chart-svg').first().evaluate((svg) => {
    const { left, top, width, height } = svg.getBoundingClientRect();
    const texts = [...svg.querySelectorAll('.ex-chart-gauge-labels text')].map((t) => {
        const box = t.getBoundingClientRect();
        // Without the room above and below its letters.
        const spare = box.height * 0.18;
        return { text: t.textContent, says: t.getAttribute('class').replace('ex-chart-gauge-', ''), left: box.left - left, right: box.right - left, top: box.top - top + spare, bottom: box.bottom - top - spare };
    });
    const over = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    const arcs = [...svg.querySelectorAll('.ex-chart-gauge-track, .ex-chart-gauge-band')];
    // Places a pixel within a text's edge, all along it.
    const edge = ({ left: l, right: r, top: t, bottom: b }) => Array.from({ length: 21 }, (_, i) => i / 20)
        .flatMap(k => [[l + 1 + k * (r - l - 2), t + 1], [l + 1 + k * (r - l - 2), b - 1], [l + 1, t + 1 + k * (b - t - 2)], [r - 1, t + 1 + k * (b - t - 2)]]);
    return {
        crowded: texts.flatMap((a, i) => [
            ...texts.slice(i + 1).filter(b => over(a, b)).map(b => `${a.text} / ${b.text}`),
            ...(a.left >= -1 && a.top >= -1 && a.right <= width + 1 && a.bottom <= height + 1 ? [] : [`${a.text} beyond the drawing`]),
            ...(edge(a).some(([x, y]) => arcs.some(arc => arc.isPointInFill(new DOMPoint(x, y)))) ? [`${a.text} over an arc`] : []),
        ]),
        names: texts.filter(t => t.says === 'name').map(t => t.text),
        values: texts.filter(t => t.says === 'value').map(t => t.text),
        under: texts.filter(t => t.says === 'under').map(t => t.text),
        scale: texts.filter(t => t.says === 'scale').length,
    };
});

const desks = ['Equities', 'Credit', 'FX', 'Rates', 'Commodities', 'Repo'];

test('ADR-0959, CH-125: every name, value and number of the scale stands in the drawing as the browser writes it, over no other and over no arc @behaviour', async ({ page }) => {
    await page.goto('/chart-gauge');
    const value = page.locator('.ex-chart-gauge-value');
    await expect(value.filter({ hasText: '84%' })).toBeAttached();
    const dials = await written(page);
    expect(dials).toMatchObject({ crowded: [], names: desks, values: ['84%', '110%', '15.5%', '31,500', '0%'] });
    // In one line or in two, as the font's widths have it.
    expect(dials.under.join(' ')).toBe('42,000 of 50,000 66,000 of 60,000 12,400 of 80,000 no Limit no value 0 of 40,000');
    // The two ends of the scale at every dial.
    expect(dials.scale).toBeGreaterThanOrEqual(2 * desks.length);

    // As rings of one dial the names and the values stand one under another, where the rings begin, and no value among shares is without one.
    await page.locator('#form').click();
    await expect(value).toHaveText(['84%', '110%', '15.5%', '0%']);
    expect(await written(page)).toMatchObject({ crowded: [], names: desks, under: ['no share', 'no value'] });

    // A profit and a loss leave zero either way.
    await page.locator('#results').click();
    await expect(value).toHaveText(['4.2', '-2.6', '0.8', '3.1', '-0.4']);
    expect(await written(page)).toMatchObject({ crowded: [], names: desks });
    await page.locator('#form').click();
    await expect(page.locator('.ex-chart-gauge-track')).toHaveAttribute('d', /(M[^M]+){6}/);
    expect(await written(page)).toMatchObject({ crowded: [], names: desks, values: ['4.2', '-2.6', '0.8', '3.1', '-0.4'] });

    // A needle's value stands clear of its foot, and the numbers of the scale around it.
    await page.locator('#level').click();
    await expect(value).toHaveText('0.62');
    const level = await written(page);
    expect(level).toMatchObject({ crowded: [], names: ['Term spread'] });
    expect(level.scale).toBeGreaterThan(2);
});
