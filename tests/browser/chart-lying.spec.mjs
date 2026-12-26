import { test, expect } from './fixtures.mjs';

// ExChart's positions down its side on /chart-lying (ADR-0753, CH-19, CH-20). Where names, bars and axes stand and what is
// cut are layer 1's, the same cases on both engines; the markup and the gestures' meaning are layer 2's. Here is what only
// a browser shows: the chart decides by the widths it holds for the font and by a line of text's height, and the browser
// paints the labels and the tooltip.

/** The boxes painted for what `selector` matches in the chart, in the chart's own pixels, with their text. */
const boxes = (chart, selector) => chart.evaluate((root, selected) => {
    const origin = root.querySelector('svg').getBoundingClientRect();
    return [...root.querySelectorAll(selected)].map((element) => {
        const box = element.getBoundingClientRect();
        return { text: element.textContent, left: box.left - origin.left, right: box.right - origin.left, top: box.top - origin.top, bottom: box.bottom - origin.top };
    });
}, selector);

/** Each bar of a series, first position first, in the chart's own pixels: its path draws them one after another. */
const bars = (chart, series) => chart.locator(`g.ex-chart-series[data-series="${series}"] .ex-chart-bars`).evaluate((path) =>
    [...path.getAttribute('d').matchAll(/M([\d.]+),([\d.]+)H([\d.]+)V([\d.]+)/g)].map((m) => {
        const [from, top, to, bottom] = m.slice(1).map(Number);
        return { left: Math.min(from, to), right: Math.max(from, to), top, bottom };
    }));

const middle = (box) => (box.top + box.bottom) / 2;

/** The page's pixels of a place in the chart's own. */
async function at(chart, x, y) {
    const svg = await chart.locator('svg').first().boundingBox();
    return [svg.x + x, svg.y + y];
}

test.beforeEach(async ({ page }) => {
    await page.goto('/chart-lying');
    await expect(page.locator('#strikes .ex-chart-bars').first()).toBeAttached();
});

test('ADR-0753, CH-19: sixteen names are painted whole, each beside its own bar, none over another and none past the chart @behaviour', async ({ page }) => {
    const chart = page.locator('#exposure .ex-chart');
    const names = await boxes(chart, '.ex-chart-tick-x');
    const [plot] = await boxes(chart, '.ex-chart-plot');
    const lying = await bars(chart, 'exposure');
    expect(names).toHaveLength(16);
    expect(names.some((name) => name.text.includes('…'))).toBe(false);
    for (const [i, name] of names.entries()) {
        expect(name.left, `${name.text} starts in the chart`).toBeGreaterThanOrEqual(0);
        expect(name.right, `${name.text} ends before the plot`).toBeLessThan(plot.left);
        expect(middle(name), `${name.text} stands beside its bar`).toBeGreaterThan(lying[i].top);
        expect(middle(name), `${name.text} stands beside its bar`).toBeLessThan(lying[i].bottom);
        if (i > 0) {
            expect(name.top, `${name.text} stands clear of ${names[i - 1].text}`).toBeGreaterThanOrEqual(names[i - 1].bottom);
        }
    }
});

test('ADR-0753, CH-19: a narrow, low chart cuts its names and leaves some out, says how many, and paints no label over another @behaviour', async ({ page }) => {
    const chart = page.locator('#low .ex-chart');
    const names = await boxes(chart, '.ex-chart-tick-x');
    const values = await boxes(chart, '.ex-chart-tick:not(.ex-chart-tick-x)');
    const [plot] = await boxes(chart, '.ex-chart-plot');
    const { width, height } = await chart.locator('svg').first().boundingBox();
    expect(names.length).toBeGreaterThan(4);
    expect(names.some((name) => name.text.endsWith('…'))).toBe(true);
    await expect(chart).toContainText(`${16 - names.length} of 16 names do not fit beside the plot; the tooltip says each.`);
    for (const [i, name] of names.entries()) {
        expect(name.left, `${name.text} starts in the chart`).toBeGreaterThanOrEqual(0);
        expect(name.right, `${name.text} ends before the plot`).toBeLessThan(plot.left);
        if (i > 0) {
            expect(name.top, `${name.text} stands clear of ${names[i - 1].text}`).toBeGreaterThanOrEqual(names[i - 1].bottom);
        }
    }
    expect(values.length).toBeGreaterThan(1);
    for (const [i, value] of values.entries()) {
        expect(value.right, `${value.text} ends in the chart`).toBeLessThanOrEqual(width);
        expect(value.bottom, `${value.text} stands in the chart`).toBeLessThanOrEqual(height);
        if (i > 0) {
            expect(value.left, `${value.text} stands clear of ${values[i - 1].text}`).toBeGreaterThan(values[i - 1].right);
        }
    }
});

test('ADR-0753, ADR-0270: the tooltip opens under its row\'s bar, and over it near the foot, never on it @behaviour', async ({ page }) => {
    const chart = page.locator('#exposure .ex-chart');
    const lying = await bars(chart, 'exposure');
    const tooltip = chart.locator('.ex-chart-tooltip');
    for (const [row, name, side] of [[1, 'Harbour Pension Fund', 'under'], [14, 'Delta Rail', 'over'], [15, 'Summit Asset Management', 'over']]) {
        await page.mouse.move(...await at(chart, lying[row].right - 4, middle(lying[row])));
        await expect(tooltip.locator('.ex-chart-tooltip-position')).toHaveText(name);
        const [box] = await boxes(chart, '.ex-chart-tooltip');
        if (side === 'under') {
            expect(box.top, `${name}'s tooltip`).toBeGreaterThanOrEqual(lying[row].bottom);
        } else {
            expect(box.bottom, `${name}'s tooltip`).toBeLessThanOrEqual(lying[row].top);
        }
    }
});

test('ADR-0753, CH-20: a click on a lying bar names it, and a drag down the rows narrows to them @behaviour', async ({ page }) => {
    const chart = page.locator('#exposure .ex-chart');
    const lying = await bars(chart, 'exposure');
    await page.mouse.click(...await at(chart, lying[12].left + 8, middle(lying[12])));
    await expect(page.locator('#clicked')).toHaveText('Clicked exposure at Willow Real Estate Investment Trust.');

    await page.mouse.move(...await at(chart, lying[2].left + 30, middle(lying[2])));
    await page.mouse.down();
    await page.mouse.move(...await at(chart, lying[7].left + 40, middle(lying[7])));
    await page.mouse.up();
    await expect(page.locator('#range')).toHaveText('Shown from 2 to 7.');
    const names = await boxes(chart, '.ex-chart-tick-x');
    expect([names.length, names[0].text, names.at(-1).text]).toEqual([6, 'Alder Insurance Group', 'Lark Aviation Leasing']);
});

test('ADR-0955, CH-111: puts and calls lie on either side of zero, a value written past each bar\'s end and on no bar, and a click names the side it is on @behaviour', async ({ page }) => {
    const chart = page.locator('#strikes .ex-chart');
    await chart.scrollIntoViewIfNeeded();
    const [puts, calls] = [await bars(chart, 'puts'), await bars(chart, 'calls')];
    const labels = await boxes(chart, '.ex-chart-labels text');
    // Nine strikes, a bar and a value on each side of all of them, both sides from one zero.
    expect([puts.length, calls.length, labels.length]).toEqual([9, 9, 18]);
    const zero = puts[0].right;
    expect([...puts.map(b => b.right), ...calls.map(b => b.left)].every(x => x === zero)).toBe(true);
    for (const [side, own] of [['puts', puts], ['calls', calls]]) {
        for (const [i, bar] of own.entries()) {
            const beside = labels.filter(l => middle(l) > bar.top && middle(l) < bar.bottom && (side === 'puts' ? l.right <= bar.left : l.left >= bar.right));
            expect(beside.length, `the ${side}' value at strike ${80 + 5 * i} stands past its bar`).toBe(1);
        }
    }

    // The axis writes a length on both sides, and no sign.
    const ticks = (await boxes(chart, '.ex-chart-tick:not(.ex-chart-tick-x)')).map(t => t.text);
    expect(ticks).toEqual(ticks.toReversed());
    expect(ticks.some(t => /[-\u2212]/.test(t))).toBe(false);

    await page.mouse.click(...await at(chart, zero - 3, middle(puts[8])));
    await expect(page.locator('#strike')).toHaveText('Clicked puts at 120.');
    await page.mouse.click(...await at(chart, zero + 3, middle(calls[0])));
    await expect(page.locator('#strike')).toHaveText('Clicked calls at 80.');
});
