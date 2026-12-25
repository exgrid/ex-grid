import { test, expect } from './fixtures.mjs';

// Parts of a whole within one another (ADR-0950), on /chart-parts: a book's exposure by desk, product and holding. How large each is, where it stands, what the
// pointer reads and what a click chooses are layer 1's and 2's (packages/chart/test). Here is what only a browser shows: that a name the layout found room for, by
// widths it is told and never measures (ADR-0251), stands inside its part in the font the page really has.

/** The names and the values written in the parts, as the browser drew them, and the rectangles they may stand in, in the page's pixels. */
const drawn = (page) => page.locator('.ex-chart-svg').first().evaluate((svg) => {
    const origin = svg.getBoundingClientRect();
    // A line's corners, turned as it is and without the room above and below its letters.
    const cornersOf = (t) => {
        const [{ x, y, width, height }, m] = [t.getBBox(), t.getScreenCTM()];
        return [[x, y + 3], [x + width, y + 3], [x + width, y + height - 3], [x, y + height - 3]].map(([a, b]) => [m.a * a + m.c * b + m.e, m.b * a + m.d * b + m.f]);
    };
    return {
        texts: [...svg.querySelectorAll('.ex-chart-part-labels text')].map(t => ({ text: t.textContent, corners: cornersOf(t) })),
        parts: [...svg.querySelectorAll('.ex-chart-part')].flatMap(p => [...p.getAttribute('d').matchAll(/M([\d.]+),([\d.]+)H([\d.]+)V([\d.]+)H[\d.]+Z/g)]
            .map(([, x, y, right, bottom]) => ({ left: origin.left + Number(x), top: origin.top + Number(y), right: origin.left + Number(right), bottom: origin.top + Number(bottom) }))),
    };
});

/** Whether two lines, each turned as it is, share more than a pixel: they do not where some side of one has all of the other beyond it. */
function overlap(a, b) {
    const apart = (one, other) => one.some(([x, y], i) => {
        const [u, v] = one[(i + 1) % 4];
        const length = Math.hypot(u - x, v - y);
        return other.every(([p, q]) => ((p - x) * (v - y) - (q - y) * (u - x)) / length >= -1);
    });
    return !apart(a, b) && !apart(b, a);
}

const overlaps = (texts) => texts.flatMap((a, i) => texts.slice(i + 1).filter(b => overlap(a.corners, b.corners)).map(b => `${a.text} / ${b.text}`));

test('ADR-0950, CH-101: every name written in a treemap stands inside its own rectangle as the browser writes it, and none over another in either form @behaviour', async ({ page }) => {
    await page.goto('/chart-parts');
    await expect(page.locator('.ex-chart-part-labels text').first()).toBeAttached();
    const treemap = await drawn(page);
    expect(treemap.texts.length).toBeGreaterThan(40);
    const area = r => (r.right - r.left) * (r.bottom - r.top);
    for (const text of treemap.texts) {
        const [[left, top], , [right, bottom]] = text.corners;
        const [x, y] = [(left + right) / 2, (top + bottom) / 2];
        const [own] = treemap.parts.filter(p => p.left <= x && x <= p.right && p.top <= y && y <= p.bottom).toSorted((a, b) => area(a) - area(b));
        expect(own, `a rectangle under ${text.text}`).toBeDefined();
        expect(left >= own.left && right <= own.right && top >= own.top && bottom <= own.bottom, `${text.text} ${JSON.stringify(text.corners)} stands in ${JSON.stringify(own)}`).toBe(true);
    }
    expect(overlaps(treemap.texts)).toEqual([]);

    await page.locator('#form').click();
    await expect(page.locator('.ex-chart-svg').first()).toHaveAttribute('height', '620');
    const sunburst = await drawn(page);
    expect(sunburst.texts.length).toBeGreaterThan(20);
    expect(overlaps(sunburst.texts)).toEqual([]);
});
