import { test, expect } from './fixtures.mjs';

// Names that Edges join (ADR-0954), on /chart-nodes: who reports to whom, who owns how much of whom, and who deals with whom. Where each stands, what the pointer reads
// and what a click chooses are layer 1's and 2's (packages/chart/test). Here is what only a browser shows: that the words the layout found room for, by widths it is
// told and never measures (ADR-0251), are where it left room for them in the font the page really has, and that the box or the dot read is the one painted under the pointer.

/** Every text of the drawing, and the outlines of its boxes and dots, in the drawing's pixels as the browser drew them. */
const drawn = (page) => page.locator('.ex-chart-svg').first().evaluate((svg) => {
    const { left, top, width, height } = svg.getBoundingClientRect();
    const own = svg.getScreenCTM().inverse();
    // Each box or dot begins its own part of its series' path.
    const outlines = [...svg.querySelectorAll('.ex-chart-series :is(.ex-chart-node-box, .ex-chart-node-ring, .ex-chart-node-dot)')].flatMap(path => path.getAttribute('d').split(/(?=M)/u).map((d) => {
        const one = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        one.setAttribute('d', d);
        path.after(one);
        const { x, y, width: w, height: h } = one.getBBox();
        one.remove();
        // Its middle, where the page has it too.
        const { x: pageX, y: pageY } = new DOMPoint(x + w / 2, y + h / 2).matrixTransform(svg.getScreenCTM());
        return { isBox: path.classList.contains('ex-chart-node-box'), left: x, top: y, right: x + w, bottom: y + h, pageX, pageY };
    }));
    return {
        width, height, outlines,
        texts: [...svg.querySelectorAll('.ex-chart-node-labels text')].map((t) => {
            const box = t.getBoundingClientRect();
            const [a, b] = [new DOMPoint(box.left, box.top).matrixTransform(own), new DOMPoint(box.right, box.bottom).matrixTransform(own)];
            // Without the room above and below its letters.
            return { text: t.textContent, isBeside: t.classList.contains('ex-chart-node-beside'), left: a.x, right: b.x, top: a.y + 3, bottom: b.y - 3 };
        }),
    };
});

const over = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
const within = (a, b) => a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1;

/** The texts that stand over another, beyond the drawing, over a box or a dot they are not in, or in none where they should be. */
const crowded = ({ width, height, texts, outlines }) => texts.flatMap((a, i) => [
    ...texts.slice(i + 1).filter(b => over(a, b)).map(b => `${a.text} / ${b.text}`),
    ...(within(a, { left: 0, top: 0, right: width, bottom: height }) ? [] : [`${a.text} beyond the drawing`]),
    ...(a.isBeside ? outlines.filter(o => over(a, o)).map(o => `${a.text} over the one at ${o.left}, ${o.top}`) : outlines.some(o => o.isBox && within(a, o)) ? [] : [`${a.text} out of its box`]),
]);

/** Points at each box or dot in turn, and expects the tooltip to name it. */
const reads = async (page, places) => {
    for (const { name, pageX, pageY } of places) {
        await page.mouse.move(pageX, pageY);
        await expect(page.locator('.ex-chart-tooltip-position')).toHaveText(new RegExp(`^${name}(, |$)`, 'u'));
    }
};

test('ADR-0954, CH-118, CH-121: every name and second line of a tree is in its box as the browser writes it, what is said beside a line touches none, and the pointer reads the box under it @behaviour', async ({ page }) => {
    await page.goto('/chart-nodes');
    const labels = page.locator('.ex-chart-node-labels text');
    await expect(labels.filter({ hasText: 'Aiko Mori' })).toBeAttached();
    const staff = await drawn(page);
    expect(staff.outlines.length).toBe(11);
    expect(staff.texts.length).toBeGreaterThanOrEqual(22);
    expect(crowded(staff)).toEqual([]);
    // A box's name is the first of what it says.
    await reads(page, staff.outlines.map(o => ({ ...o, name: staff.texts.find(t => !t.isBeside && within(t, o)).text })));

    await page.locator('#group').click();
    await expect(labels.filter({ hasText: '66.7%' })).toBeAttached();
    const group = await drawn(page);
    expect(group.outlines.length).toBe(8);
    expect(group.texts.filter(t => t.isBeside).length).toBe(7);
    expect(crowded(group)).toEqual([]);
});

test('ADR-0954, CH-120, CH-121: every name of a network stands beside its dot as the browser writes it, over no other and over no dot, and the pointer reads the dot it is over @behaviour', async ({ page }) => {
    await page.goto('/chart-nodes');
    await page.locator('#market').click();
    await expect(page.locator('.ex-chart-node-labels text', { hasText: 'Aldgate' })).toBeAttached();
    const market = await drawn(page);
    expect(market.outlines.length).toBe(18);
    expect(market.texts.length).toBeGreaterThan(12);
    expect(crowded(market)).toEqual([]);
    // A name is nearest to its own dot.
    const far = (t, o) => Math.hypot(Math.max(t.left - o.right, 0, o.left - t.right), Math.max(t.top - o.bottom, 0, o.top - t.bottom));
    await reads(page, market.texts.map(t => ({ ...market.outlines.reduce((a, o) => (far(t, o) < far(t, a) ? o : a)), name: t.text })));
});
