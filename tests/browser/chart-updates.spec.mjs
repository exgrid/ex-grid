import { test, expect, circuitQuiet } from './fixtures.mjs';

// Charts of a stream (ADR-0938), on /chart-updates. What an update makes of a chart and what of it is marked are layers 1's and 2's (tests/cases/chart/updates.json,
// packages/chart/test/chart-updates.test.ts); here is what only a browser shows: that a real press outlives the drawing it was made on, pointer capture and all, that
// the mark is painted where the value is, in its series' colour, and that what crosses to the browser from .NET draws as the whole does.

/** The day number of 2026-06-11, on which every chart of a minute stands. */
const day = 739_777;
const minuteOf = position => Math.round((position - day) * 1440);
/** The minute of the day the tooltip reads. */
const read = async (chart) => {
    const [, hour, minute] = /2026-06-11 (\d\d):(\d\d)/.exec(await chart.locator('.ex-chart-tooltip').innerText());
    return Number(hour) * 60 + Number(minute);
};
const plot = chart => chart.locator('.ex-chart-hit').first().boundingBox();
/** One tick, without the pointer, which is holding a press. */
const ticks = async (page, count) => {
    for (let i = 0; i < count; i++) {
        await page.locator('#tick').dispatchEvent('click');
    }
};
const range = async (chart) => {
    await expect(chart.locator('.told')).toHaveText(/^range: [\d.]+ to [\d.]+$/);
    const [, from, to] = /^range: ([\d.]+) to ([\d.]+)$/.exec(await chart.locator('.told').innerText());
    return [Number(from), Number(to)];
};

test('ADR-0938, CH-77: a drag held while the chart is updated narrows from the minute it was begun at to the one it is let go on @behaviour', async ({ page }) => {
    await page.goto('/chart-updates');
    const chart = page.locator('#price');
    const { x, y, width } = await plot(chart);
    await page.mouse.move(x + width / 2, y + 60);
    const begun = await read(chart);
    await page.mouse.down();
    // Ten minutes come and go under it before it has moved, and ten more while it moves.
    await ticks(page, 40);
    await page.mouse.move(x + width * 0.6, y + 60, { steps: 3 });
    await ticks(page, 40);
    await page.mouse.move(x + width * 0.8, y + 60, { steps: 3 });
    await expect(chart.locator('.told')).toHaveText('nothing raised');
    const ended = await read(chart);
    await page.mouse.up();
    const [from, to] = await range(chart);
    expect([minuteOf(from), minuteOf(to)]).toEqual([begun, ended]);
});

test('ADR-0938, CH-77: a drag holds the pointer past the plot while ten ticks a second come, and a press that goes nowhere is a click on what it was put down on @behaviour', async ({ page }) => {
    await page.goto('/chart-updates');
    const chart = page.locator('#price');
    const { x, y, width, height } = await plot(chart);
    await page.locator('#run').click();
    await expect(page.locator('#ticks')).not.toHaveText('0');
    await page.mouse.move(x + width * 0.7, y + 60);
    await page.mouse.down();
    // Out over the page, where only the capture taken on the plot's own layer still hears it.
    await page.mouse.move(x + width * 0.4, y + height + 90, { steps: 12 });
    await page.mouse.move(x - 25, y + height + 90, { steps: 12 });
    await page.mouse.up();
    const [from, to] = await range(chart);
    expect(minuteOf(to) - minuteOf(from)).toBeGreaterThan(40);
    await page.locator('#run').click();

    const desks = page.locator('#pnl');
    await desks.scrollIntoViewIfNeeded();
    const bars = await plot(desks);
    await page.mouse.move(bars.x + (bars.width * 3.5) / 8, bars.y + bars.height / 3);
    await page.mouse.down();
    await ticks(page, 5);
    await page.mouse.up();
    await expect(desks.locator('.told')).toHaveText('click: pnl at 3');
});

/** The mark over a chart's line, the line's last point, and what each is drawn in, as the page shows them. */
const marked = chart => chart.locator('.ex-chart-updated').evaluateAll(all => all.map((mark) => {
    const line = mark.ownerSVGElement.querySelector(`.ex-chart-series[data-series="${mark.dataset.series}"] .ex-chart-path`);
    const end = line.getPointAtLength(line.getTotalLength()).matrixTransform(line.getScreenCTM());
    const path = mark.querySelector('path');
    const { left, right, top, bottom } = path.getBoundingClientRect();
    return { series: mark.dataset.series, end: { x: end.x, y: end.y }, middle: { x: (left + right) / 2, y: (top + bottom) / 2 }, painted: getComputedStyle(path).stroke, line: getComputedStyle(line).stroke };
}));

test('ADR-0938, CH-76: the value a tick changed is marked where it stands, in its series\' colour, and read with what it was @behaviour', async ({ page }) => {
    await page.goto('/chart-updates');
    const chart = page.locator('#price');
    await expect(chart.locator('.ex-chart-svg')).toBeVisible();
    expect(await marked(chart)).toEqual([]);
    const { x, y, width } = await plot(chart);
    await page.mouse.move(x + width - 1, y + 30);
    await expect(chart.locator('.ex-chart-tooltip')).toContainText('Price');
    const before = /Price\s+([\d.]+)/.exec(await chart.locator('.ex-chart-tooltip').innerText())[1];
    await ticks(page, 1);
    await expect(chart.locator('.ex-chart-tooltip')).toContainText(`was ${before}`);

    for (const forcedColors of ['none', 'active']) {
        await page.emulateMedia({ forcedColors });
        const marks = await marked(chart);
        expect(marks.map(({ series }) => series)).toContain('price');
        for (const { end, middle, painted, line } of marks) {
            expect(Math.abs(middle.x - end.x)).toBeLessThan(1);
            expect(Math.abs(middle.y - end.y)).toBeLessThan(1);
            expect(painted).toBe(line);
        }
    }
    await expect(page.locator('#unmarked .ex-chart-updated')).toHaveCount(0);
    await expect(page.locator('#unmarked .ex-chart-svg')).toBeVisible();
});

/** All that a chart draws, but for the marks: every shape, and every word where it stands. */
const drawn = chart => chart.locator('.ex-chart-svg').evaluate((svg) => {
    const shown = svg.cloneNode(true);
    for (const mark of shown.querySelectorAll('.ex-chart-updated, defs')) {
        mark.remove();
    }
    return [...shown.querySelectorAll('path, line, rect, text')].map(e => `${e.tagName} ${['d', 'x', 'y', 'x1', 'x2', 'y1', 'y2', 'width', 'height'].map(name => e.getAttribute(name) ?? '').join(' ')} ${e.textContent}`);
});

test('ADR-0938, CH-78: what .NET sends of a tick draws the chart the whole would, its words too, and a drag goes on across it @blazor', async ({ page }) => {
    await page.goto('/chart-updates');
    const [live, whole] = [page.locator('#price'), page.locator('#whole')];
    await expect(live.locator('.ex-chart-svg')).toBeVisible();
    await expect(whole.locator('.ex-chart-svg')).toBeVisible();
    for (const count of [1, 2, 6]) {
        await ticks(page, count);
        await circuitQuiet();
        await expect.poll(async () => await drawn(live)).toEqual(await drawn(whole));
        await expect(live.locator('.ex-chart-updated')).toHaveCount(1);
    }
    // The digits of a decimal are its own, which only .NET knows: every price has its two.
    const { x, y, width } = await plot(live);
    await page.mouse.move(x + width - 1, y + 30);
    await expect(live.locator('.ex-chart-tooltip')).toHaveText(/Price\s*\d{3}\.\d\dwas \d{3}\.\d\d$/);

    await page.mouse.move(x + width / 2, y + 60);
    const begun = await read(live);
    await page.mouse.down();
    await ticks(page, 8);
    await circuitQuiet();
    await page.mouse.move(x + width * 0.8, y + 60, { steps: 3 });
    const ended = await read(live);
    await page.mouse.up();
    const [from, to] = await range(live);
    expect([minuteOf(from), minuteOf(to)]).toEqual([begun, ended]);
});
