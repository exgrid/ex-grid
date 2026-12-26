import { test, expect } from './fixtures.mjs';
import { exactColour, painted, sameColour } from './pixels.mjs';

// A chart that goes from what it said to what it says (ADR-0963), on /chart-motion. What each frame is, and that the last is the chart as it would have been drawn at once, are layer 1's
// and 2's for every kind of chart (packages/chart/test/chart-motion.test.ts), on frames a test hands it. Here is what only a browser shows: that its own frames carry the marks there,
// that what they are cut by leaves them to be seen, and that a reader who asked their system for less motion sees none.

/** The chart's drawing, without the identities that are each chart's own. */
const drawing = section => section.locator('.ex-chart-svg').evaluate(svg => svg.innerHTML.replaceAll(/(?:id|for)="[^"]*"/g, ''));

/**
 * Presses `button` and reads the bars of `#moving`, at once and then at every frame the browser paints until they are at rest: how far down the chart each one's top is, whether the
 * chart says it moves, and what is written on it.
 */
const frames = (page, button) => page.evaluate(selector => new Promise((resolve) => {
    const root = document.querySelector('#moving .ex-chart');
    const read = () => {
        const svg = root.querySelector('.ex-chart-svg');
        const bars = svg.querySelector('.ex-chart-series .ex-chart-bars');
        const { x, width, y, height } = root.querySelector('.ex-chart-hit').getBoundingClientRect();
        const toBars = bars.getScreenCTM().inverse();
        const tops = [0, 1, 2, 3, 4].map((i) => {
            const across = x + (width * (i + 0.5)) / 5;
            let down = Math.ceil(y);
            while (down < y + height && !bars.isPointInFill(new DOMPoint(across, down + 0.5).matrixTransform(toBars))) {
                down += 1;
            }
            return down - Math.ceil(y);
        });
        return { tops, isMoving: root.classList.contains('ex-chart-moving'), texts: [...svg.querySelectorAll('text')].map(t => t.textContent) };
    };
    document.querySelector(selector).click();
    const seen = [];
    const next = () => {
        seen.push(read());
        if (seen.at(-1).isMoving) {
            requestAnimationFrame(next);
        } else {
            resolve(seen);
        }
    };
    // React answers a press from a script in a microtask of its own, which this one comes after.
    queueMicrotask(next);
}), button);

/** How far across its plot, in whole pixels, each column stands that a section's line is painted in. */
async function lined(page, section) {
    await section.scrollIntoViewIfNeeded();
    const box = await section.locator('.ex-chart-hit').boundingBox();
    const colour = await exactColour(page, await section.locator('.ex-chart-series .ex-chart-path').evaluate(path => getComputedStyle(path).stroke));
    const picture = await painted(page, box);
    return Array.from({ length: Math.floor(box.width) }, (_, i) => i).filter(i => picture.down(box.x + i + 0.5, box.y, box.y + box.height).some(pixel => sameColour(pixel, colour, 60)));
}

test('ADR-0963, CH-144: the browser\'s frames carry each bar one way to its new value, with everything written already said, and leave the chart drawn at once @behaviour', async ({ page }) => {
    await page.goto('/chart-motion');
    const [moving, still] = [page.locator('#moving'), page.locator('#still')];
    await expect(moving.locator('.ex-chart-series .ex-chart-bars')).toBeVisible();
    const seen = await frames(page, '#other');
    const [last] = seen.slice(-1);
    // They set out from where they were, and went on whichever frames the browser had time for.
    expect(seen[0].isMoving).toBe(true);
    expect(await drawing(moving)).toBe(await drawing(still));
    expect(seen.map(s => s.texts)).toEqual(seen.map(() => last.texts));
    for (const i of [0, 1, 2, 3, 4]) {
        const tops = seen.map(s => s.tops[i]);
        const way = Math.sign(tops.at(-1) - tops[0]);
        expect(tops.every((top, k) => k === 0 || (top - tops[k - 1]) * way >= 0), `bar ${i} went ${tops.join(' ')}`).toBe(true);
    }
    // FX said 31 in both quarters. Equities went from beyond the axis to a third of its height.
    expect(new Set(seen.map(s => s.tops[2])).size).toBe(1);
    expect(last.tops[3] - seen[0].tops[3]).toBeGreaterThan(50);
});

test('ADR-0963, CH-145: a reader who asked for less motion has the chart as it is at once @behaviour', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/chart-motion');
    await expect(page.locator('#moving .ex-chart-series .ex-chart-bars')).toBeVisible();
    expect(await frames(page, '#other')).toHaveLength(1);
    expect(await drawing(page.locator('#moving'))).toBe(await drawing(page.locator('#still')));
    await page.locator('#draw').click();
    await expect(page.locator('#opened .ex-chart-series .ex-chart-path')).toBeVisible();
    await expect(page.locator('#opened .ex-chart-moving, #opened .ex-chart-svg clipPath')).toHaveCount(0);
});

test.describe('with the page\'s clock held', () => {
    // Its clock stays the test's, so the document is not handed on.
    test.use({ freshDocument: true });

    test('ADR-0963, CH-146: half uncovered, a chart paints what the whole one does up to there and none of its line beyond @behaviour', async ({ page }) => {
        await page.clock.install({ time: new Date('2026-12-25T09:00:00Z') });
        await page.goto('/chart-motion');
        await expect(page.locator('#moving .ex-chart-series .ex-chart-bars')).toBeVisible();
        await page.clock.pauseAt(new Date('2026-12-25T10:00:00Z'));
        await page.locator('#draw').click();
        await expect(page.locator('#opened .ex-chart-moving')).toBeVisible();
        await expect(page.locator('#whole .ex-chart-series .ex-chart-path')).toBeVisible();
        await page.clock.runFor(620);
        const [opened, whole] = [await lined(page, page.locator('#opened')), await lined(page, page.locator('#whole'))];
        // How far across the plot it is uncovered, by the clip the chart has, measured on a copy of it in the drawing: in Firefox what stands in a clipPath has no box.
        const edge = await page.locator('#opened').evaluate((section) => {
            const svg = section.querySelector('.ex-chart-svg');
            const clip = svg.querySelector('clipPath path').cloneNode();
            svg.append(clip);
            const across = clip.getBBox().width;
            clip.remove();
            return svg.getBoundingClientRect().left + across - section.querySelector('.ex-chart-hit').getBoundingClientRect().left;
        });
        expect(edge).toBeGreaterThan(100);
        expect(edge).toBeLessThan(whole.at(-1) - 100);
        // Its line is painted in every column to there, as the whole one is, and in none beyond.
        expect(whole.length).toBeGreaterThan(500);
        expect(opened.filter(x => x < edge - 1)).toEqual(whole.filter(x => x < edge - 1));
        expect(opened.filter(x => x > edge + 1)).toEqual([]);
        await page.clock.runFor(700);
        await expect(page.locator('#opened .ex-chart-moving')).toHaveCount(0);
        expect(await drawing(page.locator('#opened'))).toBe(await drawing(page.locator('#whole')));
    });
});
