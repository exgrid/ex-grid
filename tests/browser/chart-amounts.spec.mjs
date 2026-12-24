import { test, expect } from './fixtures.mjs';

// ExChart's Amounts on /chart-amounts (ADR-0750, CH-17). What a bar stands for, a Stack's total and which names are
// cut are layer 1's, the same cases on both engines; its markup is layer 2's. Here is what only a browser shows: the
// chart decides by the widths it holds for the font, and the names are painted by the browser, turned about their ends.

/** Each name under a chart's bars as painted: its box on axes along and across its slant, the box's corners in the
 * SVG's own pixels, and the slant itself. */
const names = (chart) => chart.locator('svg').first().evaluate((svg) => {
    const texts = [...svg.querySelectorAll('.ex-chart-tick-x')];
    return {
        width: svg.width.baseVal.value,
        height: svg.height.baseVal.value,
        names: texts.map((text) => {
            const turn = text.transform.baseVal.consolidate();
            const m = turn === null ? svg.createSVGMatrix() : turn.matrix;
            const box = text.getBBox();
            const corners = [[box.x, box.y], [box.x + box.width, box.y], [box.x, box.y + box.height], [box.x + box.width, box.y + box.height]]
                .map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]);
            const along = corners.map(([x, y]) => x * m.a + y * m.b);
            const across = corners.map(([x, y]) => x * m.c + y * m.d);
            return {
                name: text.textContent, angle: Math.round(-Math.atan2(m.b, m.a) * 180 / Math.PI), corners,
                along: [Math.min(...along), Math.max(...along)], across: [Math.min(...across), Math.max(...across)],
            };
        }),
    };
});

const apart = ([a, b], [c, d]) => b <= c || d <= a;

test.beforeEach(async ({ page }) => {
    await page.goto('/chart-amounts');
    await expect(page.locator('#flows .ex-chart-bars').first()).toBeAttached();
});

for (const [section, angle, slant] of [['#notionals', 45, 'at a slant'], ['#narrow', 90, 'upright']]) {
    test(`ADR-0750, CH-17: sixteen names under the bars are all painted ${slant}, none over another and none past the chart @behaviour`, async ({ page }) => {
        const painted = await names(page.locator(`${section} .ex-chart`));
        expect(painted.names).toHaveLength(16);
        for (const [i, name] of painted.names.entries()) {
            expect(name.angle, name.name).toBe(angle);
            for (const [x, y] of name.corners) {
                expect(x, `${name.name} across`).toBeGreaterThanOrEqual(0);
                expect(x, `${name.name} across`).toBeLessThanOrEqual(painted.width);
                expect(y, `${name.name} down`).toBeLessThanOrEqual(painted.height);
            }
            for (const other of painted.names.slice(i + 1)) {
                expect(apart(name.along, other.along) || apart(name.across, other.across), `${name.name} and ${other.name} are apart`).toBe(true);
            }
        }
    });
}

test('ADR-0750: a click low on a bar names that bar, not the one beside it whose end is nearer @behaviour', async ({ page }) => {
    const chart = page.locator('#by-desk .ex-chart');
    // FX: Actual is 9.2 and Budget beside it is 10, so near the axis both ends are far, and Actual's is the nearer.
    const { x, y } = await chart.locator('g.ex-chart-series[data-series="budget"] .ex-chart-bars').evaluate((bars) => {
        const [, left, top, right, foot] = /^M([\d.]+),([\d.]+)H([\d.]+)V([\d.]+)/.exec(bars.getAttribute('d').split('Z')[1]).map(Number);
        const svg = bars.ownerSVGElement.getBoundingClientRect();
        return { x: svg.x + (left + right) / 2, y: svg.y + foot - (foot - top) / 5 };
    });
    await page.mouse.click(x, y);
    await expect(page.locator('#clicked')).toHaveText('Clicked budget at FX.');
});
