import { test, expect } from './fixtures.mjs';

// The groups of a chart's names on /chart-groups (ADR-0755, CH-31). Which positions a group holds, where its line stands
// and what is cut are layer 1's, the same cases on both engines, and the markup is layer 2's. Here is what only a browser
// shows: the chart decides by the widths it holds for the font, and the browser paints the names.

/** The boxes painted for what `selector` matches in the chart, in the chart's own pixels, with their text. */
const boxes = (chart, selector) => chart.evaluate((root, selected) => {
    const origin = root.querySelector('svg').getBoundingClientRect();
    return [...root.querySelectorAll(selected)].map((element) => {
        const box = element.getBoundingClientRect();
        return { text: element.textContent, left: box.left - origin.left, right: box.right - origin.left, top: box.top - origin.top, bottom: box.bottom - origin.top };
    });
}, selector);

/** The groups' lines, in the chart's own pixels: each from one end to the other. */
const lines = (chart) => chart.locator('.ex-chart-group-lines').evaluate((path) =>
    [...path.getAttribute('d').matchAll(/M([\d.]+),([\d.]+)L([\d.]+),([\d.]+)/g)].map((m) => {
        const [x1, y1, x2, y2] = m.slice(1).map(Number);
        return { left: Math.min(x1, x2), right: Math.max(x1, x2), top: Math.min(y1, y2), bottom: Math.max(y1, y2) };
    }));

const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

test('ADR-0755, CH-31: names and the groups under or beside them are painted clear of one another and inside the chart @behaviour', async ({ page }) => {
    await page.goto('/chart-groups');
    await expect(page.locator('#lying-months .ex-chart-group-lines')).toBeAttached();
    for (const [id, groups, names, down] of [['wide', 2, 10, false], ['narrow', 2, 10, false], ['months', 10, 24, false], ['lying', 2, 10, true], ['lying-months', 5, 12, true]]) {
        const chart = page.locator(`#${id} .ex-chart`);
        const written = await boxes(chart, '.ex-chart-tick-group');
        const drawn = await lines(chart);
        const inner = await boxes(chart, '.ex-chart-tick-x');
        expect(written, id).toHaveLength(groups);
        expect(drawn, id).toHaveLength(groups);
        expect(inner, id).toHaveLength(names);
        expect([...written, ...inner].filter(({ text }) => text.includes('…')), id).toEqual([]);

        const { width, height } = await chart.locator('svg').first().boundingBox();
        for (const [i, group] of written.entries()) {
            const line = drawn[i];
            expect(group.left >= 0 && group.top >= 0 && group.right <= width && group.bottom <= height, `${id}: ${group.text} is inside the chart`).toBe(true);
            if (down) {
                expect(group.right, `${id}: ${group.text} ends left of its line`).toBeLessThanOrEqual(line.left);
                expect(group.top >= line.top && group.bottom <= line.bottom, `${id}: ${group.text} stands beside its line`).toBe(true);
            } else {
                expect(group.top, `${id}: ${group.text} stands under its line`).toBeGreaterThanOrEqual(line.top - 1);
                expect(group.left >= line.left && group.right <= line.right, `${id}: ${group.text} is no wider than its line`).toBe(true);
            }
            for (const other of [...inner, ...written.filter((_, at) => at !== i), ...drawn.filter((_, at) => at !== i)]) {
                expect(overlaps(group, other), `${id}: ${group.text} is painted over ${other.text ?? 'a line'}`).toBe(false);
            }
            for (const name of inner) {
                expect(overlaps(line, name), `${id}: the line of ${group.text} is painted over ${name.text}`).toBe(false);
            }
        }
    }
});
