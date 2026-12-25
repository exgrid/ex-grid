import { test, expect } from './fixtures.mjs';

// Flows between names (ADR-0951, and around a ring ADR-0953), on /chart-flows: a bank's year from its income to what is kept of it, notional from region through product
// to desk, and what banks lend one another. How wide each band is, where it runs, what the pointer reads and what a click chooses are layer 1's and 2's (packages/chart/test). Here is what only a browser shows: that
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

    await page.locator('#book').click();
    await expect(page.locator('.ex-chart-flow-labels text', { hasText: 'Region' })).toBeAttached();
    const book = await drawn(page);
    expect(book.bars.length).toBe(14);
    expect(book.texts.length).toBeGreaterThan(20);
    expect(crowded(book)).toEqual([]);
});

/** The ring as it is painted: every text with the paint it lies over, and for each series places that lie on it and on no other. */
const ring = (page) => page.locator('.ex-chart-svg').first().evaluate((svg) => {
    const paths = [...svg.querySelectorAll('.ex-chart-series .ex-chart-flow')];
    const nodes = svg.querySelector('.ex-chart-flow-node');
    const isIn = (path, x, y) => path.isPointInFill(new DOMPoint(x, y));
    // From the window's pixels to the drawing's.
    const own = svg.getScreenCTM().inverse();
    const over = [...svg.querySelectorAll('.ex-chart-flow-labels text')].flatMap((t) => {
        const box = t.getBoundingClientRect();
        const places = [];
        for (let x = box.left; x <= box.right; x += 2) {
            for (let y = box.top + 3; y <= box.bottom - 3; y += 2) {
                places.push(new DOMPoint(x, y).matrixTransform(own));
            }
        }
        return places.some(({ x, y }) => [nodes, ...paths].some(p => isIn(p, x, y))) ? [t.textContent] : [];
    });
    const { x, y, width, height } = nodes.getBBox();
    const alone = paths.map(path => ({ series: path.closest('[data-series]').getAttribute('data-series'), places: [] }));
    for (let i = 1; i < 60; i++) {
        for (let j = 1; j < 60; j++) {
            const [px, py] = [x + width * i / 60, y + height * j / 60];
            // A place on one series alone, and well on it: its neighbours are on it too.
            const near = [[px, py], [px - 2, py], [px + 2, py], [px, py - 2], [px, py + 2]];
            const on = paths.flatMap((path, k) => (near.some(([a, b]) => isIn(path, a, b)) ? [k] : []));
            if (on.length === 1 && near.every(([a, b]) => isIn(paths[on[0]], a, b)) && !isIn(nodes, px, py)) {
                const { x: left, y: top } = new DOMPoint(px, py).matrixTransform(svg.getScreenCTM());
                alone[on[0]].places.push({ left, top });
            }
        }
    }
    return { over, alone };
});

test('ADR-0953, CH-114, CH-115: around a ring the names stand clear of it, and the pointer reads the ribbon that is painted under it @behaviour', async ({ page }) => {
    await page.goto('/chart-flows');
    await page.locator('#ring').click();
    await expect(page.locator('.ex-chart-flow-labels text', { hasText: 'Aldgate' })).toBeAttached();
    const { width, height, texts } = await drawn(page);
    expect(texts.length).toBeGreaterThanOrEqual(7);
    expect(crowded({ width, height, texts, bars: [] })).toEqual([]);

    const { over, alone } = await ring(page);
    expect(over).toEqual([]);
    // A series is what one bank lends, so every ribbon in its colour begins at it.
    expect(alone.length).toBe(7);
    for (const { series, places } of alone) {
        expect(places.length, series).toBeGreaterThan(2);
        for (const { left, top } of [places[0], places[Math.floor(places.length / 2)], places.at(-1)]) {
            await page.mouse.move(left, top);
            await expect(page.locator('.ex-chart-tooltip-position')).toHaveText(new RegExp(`^${series} → `, 'u'));
        }
    }
});
