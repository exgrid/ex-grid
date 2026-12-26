import { test, expect } from './fixtures.mjs';

// Names on a map (ADR-0961), on /chart-map: a rate and a sum by country, the rate alone, and a sum at places around the globe. Where each region and disc stands and what is
// read there are layer 1's and 2's (packages/chart/test). Here is what only a browser shows: that the names the layout found room for, by widths it is told and never measures
// (ADR-0251), stand clear of one another, of the discs and of their borders in the font the page really has, and that a real pointer on a country's island reads the country.

/** Every name written on the map that stands over another, over a disc, past the map or, where it is within a region, over its border; and the names. */
const written = (page) => page.locator('.ex-chart-svg').first().evaluate((svg) => {
    const map = svg.querySelector('.ex-chart-map-ground').getBoundingClientRect();
    const texts = [...svg.querySelectorAll('.ex-chart-map-labels text')].map((t) => {
        const box = t.getBoundingClientRect();
        // Without the room above and below its letters.
        const spare = box.height * 0.18;
        return { text: t.textContent, isBeside: t.classList.contains('ex-chart-map-name'), left: box.left, right: box.right, top: box.top + spare, bottom: box.bottom - spare };
    });
    const discs = [...svg.querySelectorAll('.ex-chart-map-disc')].map(d => d.getBoundingClientRect());
    const over = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    const regions = [...svg.querySelectorAll('.ex-chart-map-region')];
    const isIn = (region, x, y) => region.isPointInFill(new DOMPoint(x, y).matrixTransform(region.getScreenCTM().inverse()));
    const crosses = ({ left, right, top, bottom }) => {
        const own = regions.find(region => isIn(region, (left + right) / 2, (top + bottom) / 2));
        return own === undefined || ![[left, top], [right, top], [left, bottom], [right, bottom]].every(([x, y]) => isIn(own, x, y));
    };
    return {
        crowded: texts.flatMap((a, i) => [
            ...texts.slice(i + 1).filter(b => over(a, b)).map(b => `${a.text} / ${b.text}`),
            ...(discs.some(d => over(a, d)) ? [`${a.text} over a disc`] : []),
            ...(a.left >= map.left - 1 && a.top >= map.top - 1 && a.right <= map.right + 1 && a.bottom <= map.bottom + 1 ? [] : [`${a.text} beyond the map`]),
            ...(!a.isBeside && crosses(a) ? [`${a.text} over a border`] : []),
        ]),
        names: texts.map(t => t.text),
    };
});

test('ADR-0961, CH-135: every name on a map stands on it as the browser writes it, over no other, no disc and no border of its region @behaviour', async ({ page }) => {
    await page.goto('/chart-map');
    const names = page.locator('.ex-chart-map-labels text');
    await expect(names.filter({ hasText: 'Portugal' })).toBeVisible();
    const both = await written(page);
    expect(both.crowded).toEqual([]);
    expect(both.names.length).toBeGreaterThan(8);

    // Without discs, each within its region.
    await page.locator('#change').click();
    await expect(page.locator('.ex-chart-map-disc')).toHaveCount(0);
    const change = await written(page);
    expect(change.crowded).toEqual([]);
    expect(change.names).toEqual(expect.arrayContaining(['France', 'Spain', 'Poland']));

    await page.locator('#offices').click();
    await expect(names.filter({ hasText: 'Tokyo' })).toBeVisible();
    const offices = await written(page);
    expect(offices.crowded).toEqual([]);
    expect(offices.names).toEqual(expect.arrayContaining(['New York', 'São Paulo', 'Sydney']));
});

test('ADR-0961, CH-136: a real pointer on a country\'s island reads the country, and the sea between them reads nothing @behaviour', async ({ page }) => {
    await page.goto('/chart-map');
    await page.locator('#change').click();
    await expect(page.locator('.ex-chart-map-disc')).toHaveCount(0);
    // The middle of Corsica, and a place in the sea west of it.
    const at = await page.locator('.ex-chart-svg').first().evaluate((svg) => {
        const name = [...svg.querySelectorAll('.ex-chart-map-labels text')].find(t => t.textContent === 'France').getBoundingClientRect();
        const regions = [...svg.querySelectorAll('.ex-chart-map-region')];
        const isIn = (region, x, y) => region.isPointInFill(new DOMPoint(x, y).matrixTransform(region.getScreenCTM().inverse()));
        const france = regions.find(region => isIn(region, name.x + name.width / 2, name.y + name.height / 2));
        // France's one island in the file is Corsica: the ring that does not hold the country's name.
        const rings = france.getAttribute('d').split('Z').filter(d => d !== '').map(d => d.slice(1).split(/[L ]/u).map(p => p.split(',').map(Number)));
        const middles = rings.map(ring => [0, 1].map(axis => (Math.min(...ring.map(p => p[axis])) + Math.max(...ring.map(p => p[axis]))) / 2));
        const [island] = middles.map(([x, y]) => new DOMPoint(x, y).matrixTransform(france.getScreenCTM())).filter(({ x, y }) => isIn(france, x, y) && Math.hypot(x - name.x, y - name.y) > 80);
        const sea = [40, 50, 60].map(left => ({ x: island.x - left, y: island.y + 4 })).find(({ x, y }) => !regions.some(region => isIn(region, x, y)));
        return { island: { x: island.x, y: island.y }, sea };
    });
    const read = page.locator('.ex-chart-tooltip .ex-chart-tooltip-position');
    await page.mouse.move(at.island.x, at.island.y);
    await expect(read).toHaveText('France');
    await page.mouse.move(at.sea.x, at.sea.y);
    await expect(read).toHaveCount(0);
    await page.mouse.move(at.island.x, at.island.y);
    await page.mouse.down();
    await page.mouse.up();
    await expect(page.locator('#chosen')).toHaveText('1 chosen: France');
});
