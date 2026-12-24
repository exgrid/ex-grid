import { test, expect } from './fixtures.mjs';

// The buttons for a period over a chart (ADR-0939), on /chart-periods. Where a period begins, which button is on and what the page is told are the layers'
// below (tests/cases/chart/periods.json, packages/chart/test/chart-periods.test.ts); here is what only a browser shows: that the keyboard stays on the button
// pressed while the chart under it is drawn anew, what is seen at the plot's edges, and that the buttons keep inside a chart as narrow as a phone.

const periods = (chart) => chart.locator('.ex-chart-periods');
const button = (chart, name) => periods(chart).getByRole('button', { name, exact: true });
const pressed = (chart) => periods(chart).locator('[aria-pressed="true"]');

/** That the plot's two edges are at these dates, as the tooltip names what stands there. */
async function expectEdges(page, chart, dates) {
    const { x, y, width, height } = await chart.locator('.ex-chart-hit').boundingBox();
    for (const [at, date] of [[x + 0.2, dates[0]], [x + width - 0.2, dates[1]]]) {
        await page.mouse.move(at, y + (height / 2));
        await expect(chart.locator('.ex-chart-tooltip-position')).toHaveText(date);
    }
}

test('ADR-0939, CH-70: a chart opens at the period its page kept, a button shows another, the keyboard stays on it, and a day added moves the chart on @behaviour', async ({ page }) => {
    await page.goto('/chart-periods');
    const chart = page.locator('#wide');
    await expect(pressed(chart)).toHaveText('3M');
    await expectEdges(page, chart, ['2026-09-25', '2026-12-24']);
    await expect(button(chart, '5Y')).toBeDisabled();

    await button(chart, '1M').click();
    await expect(button(chart, '1M')).toBeFocused();
    await expect(chart.locator('.held')).toContainText('"period":"1 month"');
    await expectEdges(page, chart, ['2026-11-25', '2026-12-24']);

    // From one to the next with the keyboard, over the chart each press has drawn.
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(button(chart, 'YTD')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(pressed(chart)).toHaveText('YTD');
    await expect(button(chart, 'YTD')).toBeFocused();
    await expectEdges(page, chart, ['2026-01-01', '2026-12-24']);

    await button(chart, '1M').click();
    await expect(chart.locator('.held')).toContainText('"period":"1 month"');
    const held = await chart.locator('.held').textContent();
    for (let i = 0; i < 2; i++) {
        await chart.getByRole('button', { name: 'One more day' }).click();
    }
    // The last days are a Friday and the Monday after it; what the page holds is as it was.
    await expectEdges(page, chart, ['2026-11-30', '2026-12-28']);
    await expect(pressed(chart)).toHaveText('1M');
    await expect(chart.locator('.held')).toHaveText(held);

    await button(chart, 'All').click();
    await expect(chart.locator('.held')).toHaveText('the whole');
    await expectEdges(page, chart, ['2024-01-02', '2026-12-28']);
});

test('ADR-0939, CH-70: at a phone\'s width the buttons keep inside the chart, none over another, and a Board\'s chart opens at the period its spec says @behaviour', async ({ page }) => {
    await page.goto('/chart-periods');
    const chart = page.locator('#narrow');
    const frame = await chart.locator('.ex-chart').boundingBox();
    const boxes = await periods(chart).getByRole('button').evaluateAll(all => all.map(one => { const { left, right, top, bottom } = one.getBoundingClientRect(); return { left, right, top, bottom }; }));
    expect(boxes).toHaveLength(6);
    for (const [i, a] of boxes.entries()) {
        expect(a.left).toBeGreaterThanOrEqual(frame.x);
        expect(a.right).toBeLessThanOrEqual(frame.x + frame.width);
        expect(boxes.slice(i + 1).filter(b => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)).toEqual([]);
    }

    const board = page.locator('#board');
    await board.scrollIntoViewIfNeeded();
    await expect(pressed(board)).toHaveText('1M');
    await expectEdges(page, board, ['2026-11-25', '2026-12-24']);
    await button(board, '1Y').click();
    await expect(pressed(board)).toHaveText('1Y');
    await expectEdges(page, board, ['2025-12-25', '2026-12-24']);
});
