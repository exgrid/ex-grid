import { test, expect } from './fixtures.mjs';

// Charts read and narrowed together (ADR-0932), on /chart-sync: a P&L by day and a volatility by week that share a Chart Sync, a third chart that does
// not, and a Board that says two of its charts are read together. Which position answers which, who holds the reading and what each chart raises is layer
// 2's (packages/chart/test/chart-sync.test.ts, packages/board/test); here is what only a browser shows: that a real pointer over one chart stands the guide
// of the other over the drawn point of the same date, and that a real drag leaves both drawn over the same dates.

const position = (scope) => scope.locator('.ex-chart-tooltip-position');

/** A page point at a fraction of a chart's plot, on screen. */
async function within(scope, fx, fy) {
    const plot = scope.locator('.ex-chart-hit');
    await plot.scrollIntoViewIfNeeded();
    const box = await plot.boundingBox();
    return { x: Math.round(box.x + (box.width * fx)), y: Math.round(box.y + (box.height * fy)) };
}

/** How far across its plot a chart's guide stands, from 0 to 1. */
const guided = (scope) => scope.evaluate(root => {
    const plot = root.querySelector('.ex-chart-hit').getBoundingClientRect();
    const line = root.querySelector('.ex-chart-guide').getBoundingClientRect();
    return ((line.left + line.right) / 2 - plot.left) / plot.width;
});

for (const { where, pnl, vol } of [{ where: 'on a page', pnl: '#pnl', vol: '#vol' }, { where: 'on a Board', pnl: '[data-ex-view="pnl"]', vol: '[data-ex-view="vol"]' }]) {
    test(`ADR-0932, CH-66, CH-67: ${where}, what is pointed at on one chart stands on the other at its date, and a drag narrows both @behaviour`, async ({ page }) => {
        await page.goto('/chart-sync');
        const [daily, weekly] = [page.locator(pnl), page.locator(vol)];
        const middle = await within(daily, 0.5, 0.5);
        await page.mouse.move(middle.x, middle.y);
        // A Monday, and the nearest Friday to it, with the guide over where the line has it.
        await expect(position(daily)).toHaveText('2026-11-30');
        await expect(position(weekly)).toHaveText('2026-11-27');
        const there = await guided(weekly);
        const [first, last] = [Date.parse('2026-11-06'), Date.parse('2026-12-25')];
        expect(Math.abs(there - ((Date.parse('2026-11-27') - first) / (last - first)))).toBeLessThan(0.05);
        await expect(page.locator('#alone .ex-chart-tooltip')).toHaveCount(0);

        // The other way round, and gone with the pointer.
        const later = await within(weekly, 0.8, 0.5);
        await page.mouse.move(later.x, later.y);
        await expect(position(weekly)).toHaveText('2026-12-18');
        await expect(position(daily)).toHaveText('2026-12-18');
        await page.mouse.move(2, 2);
        await expect(page.locator('.ex-chart-tooltip')).toHaveCount(0);

        // Dragged over two weeks of the daily chart, both show those alone.
        const [from, to] = [await within(daily, 0.3, 0.5), await within(daily, 0.6, 0.5)];
        await page.mouse.move(from.x, from.y);
        await expect(position(daily)).toHaveText('2026-11-18');
        await page.mouse.down();
        await page.mouse.move(to.x, to.y, { steps: 4 });
        await expect(position(daily)).toHaveText('2026-12-04');
        await page.mouse.up();
        const expectAt = async (scope, fx, date) => {
            const at = await within(scope, fx, 0.5);
            await page.mouse.move(at.x, at.y);
            await expect(position(scope)).toHaveText(date);
        };
        await expectAt(daily, 0.01, '2026-11-18');
        await expectAt(daily, 0.99, '2026-12-04');
        await expectAt(weekly, 0.01, '2026-11-20');
        await expectAt(weekly, 0.99, '2026-12-04');

        // A double click on the one that was narrowed with it returns both.
        const back = await within(weekly, 0.5, 0.5);
        await page.mouse.dblclick(back.x, back.y);
        await expectAt(daily, 0.01, '2026-11-02');
        await expectAt(weekly, 0.99, '2026-12-25');
    });
}
