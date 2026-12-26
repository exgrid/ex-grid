import { test, expect } from './fixtures.mjs';
import { painted } from './pixels.mjs';

// A small line, or small columns, beside a number (ADR-0956, ADR-0958), on /board-trend: three desks gathered by the month, FX with no trade
// in March, and three clients with a column a month, Cedar with April's number alone. What is drawn, and what a trend is of, is layer 1's and
// 2's (tests/cases/cells/cell-sparkline.json, packages/core/test/grid-cell-drawing.test.ts, packages/board/test/grid-trend.test.ts); here is
// what a font and a box stretched by the browser decide: that no number is written over its drawing or cut for it, and that a dot is round.

const view = (page, id) => page.locator(`[data-ex-view="${id}"]`);

/** Each cell of a view that has a drawing: its text, where its glyphs stand, and where the drawing and the cell do. */
const drawn = (page, id) => view(page, id).locator('.ex-row [role="gridcell"]:has(.ex-cell-sparkline)').evaluateAll(cells => cells.map(cell => {
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    range.selectNodeContents(walker.nextNode());
    const [text, drawing, box] = [range, cell.querySelector('.ex-cell-sparkline'), cell].map(one => one.getBoundingClientRect());
    return { says: cell.textContent, textLeft: text.left, textRight: text.right, left: drawing.left, right: drawing.right, top: drawing.top, bottom: drawing.bottom, box: { left: box.left, right: box.right, top: box.top, bottom: box.bottom } };
}));

test('ADR-0956, ADR-0958, DC-77, DC-80: a number stands whole beside its drawing, in a column nobody gave a width @behaviour', async ({ page }) => {
    await page.goto('/board-trend');
    // Three groups and the total with two drawings each, and three clients with one.
    for (const [id, count] of [['desks', 8], ['clients', 3]]) {
        await expect.poll(async () => (await drawn(page, id)).length).toBe(count);
        for (const cell of await drawn(page, id)) {
            const seen = JSON.stringify(cell);
            expect(cell.says, seen).toMatch(/^-?[\d,]+$/);
            expect(cell.left, seen).toBeGreaterThanOrEqual(cell.box.left);
            expect(cell.textLeft, seen).toBeGreaterThanOrEqual(cell.right);
            expect(cell.textRight, seen).toBeLessThanOrEqual(cell.box.right);
            expect(cell.top, seen).toBeGreaterThanOrEqual(cell.box.top);
            expect(cell.bottom, seen).toBeLessThanOrEqual(cell.box.bottom);
        }
    }
    // A trade's own row is of one day: opened, Rates shows its twelve trades and no drawing beside them.
    await view(page, 'desks').getByRole('gridcell', { name: 'Rates' }).getByRole('button').click();
    await expect(view(page, 'desks').getByRole('gridcell', { name: '2026-01-15' })).toHaveCount(1);
    await expect.poll(async () => (await drawn(page, 'desks')).length).toBe(8);
});

test('ADR-0956, DC-77: a dot is round in a box stretched to five times as wide as it is high @behaviour', async ({ page }) => {
    await page.goto('/board-trend');
    // Cedar's line is one number: a dot and no line.
    const dot = view(page, 'clients').locator('.ex-row', { hasText: 'Cedar' }).locator('.ex-cell-sparkline');
    await expect(dot).toBeVisible();
    await dot.scrollIntoViewIfNeeded();
    const box = await dot.boundingBox();
    expect(box.width / box.height).toBeGreaterThan(3);
    // It stands at the box's right end, half of it beyond.
    const [left, top, width, height] = [box.x + (box.width / 2), box.y, (box.width / 2) + 4, box.height];
    const region = await painted(page, { x: left, y: top, width, height });
    const step = 1 / region.scale;
    const [columns, rows] = [new Set(), new Set()];
    for (let y = top + (step / 2); y < top + height; y += step) {
        for (let x = left + (step / 2); x < left + width; x += step) {
            // Half covered or more, by a blue whose red is the channel furthest from the white it lies on.
            if (region.at(x, y)[0] < 180) {
                columns.add(x);
                rows.add(y);
            }
        }
    }
    expect(columns.size).toBeGreaterThanOrEqual(3 * region.scale);
    expect(Math.abs(columns.size - rows.size), `${String(columns.size)} by ${String(rows.size)}`).toBeLessThanOrEqual(1);
});
