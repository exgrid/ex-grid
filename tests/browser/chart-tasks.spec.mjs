import { test, expect } from './fixtures.mjs';

// Tasks from one moment to another (ADR-0962), on /chart-tasks: a plan with what its steps wait for, and a night's jobs by the clock. Where each bar and link stands and what is
// read there are layer 1's and 2's (packages/chart/test). Here is what only a browser shows: that the names and the labels the layout found room for, by widths it is told and
// never measures (ADR-0251), stand clear in the font the page really has, and that a real drag over the bars narrows, selects none of the page's text and is no click.

/** Every name and label written that stands over another, over a bar it is not in, or past its place; and all of them. */
const written = (page) => page.locator('.ex-chart-svg').first().evaluate((svg) => {
    const boxOf = (t) => {
        const box = t.getBoundingClientRect();
        // Without the room above and below its letters.
        const spare = box.height * 0.18;
        return { text: t.textContent, isBeside: t.classList.contains('ex-chart-task-beside'), left: box.left, right: box.right, top: box.top + spare, bottom: box.bottom - spare };
    };
    const [names, labels] = ['.ex-chart-task-names text', '.ex-chart-task-labels text'].map(selector => [...svg.querySelectorAll(selector)].map(boxOf));
    const bars = [...svg.querySelectorAll('.ex-chart-task-bar, .ex-chart-task-rest, .ex-chart-task-done')];
    const plot = svg.querySelector('.ex-chart-task-rule').getBoundingClientRect();
    const chart = svg.getBoundingClientRect();
    const over = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    const isIn = (x, y) => bars.some(bar => bar.isPointInFill(new DOMPoint(x, y).matrixTransform(bar.getScreenCTM().inverse())));
    // Whether a bar stands under it at its beginning, its end and between: in one for a label within its bar, in none for a label beside it.
    const under = ({ left, right, top, bottom }) => [0, 0.25, 0.5, 0.75, 1].map(share => isIn(left + 0.5 + (right - left - 1) * share, (top + bottom) / 2));
    const all = [...names, ...labels];
    return {
        crowded: [
            ...all.flatMap((a, i) => all.slice(i + 1).filter(b => over(a, b)).map(b => `${a.text} / ${b.text}`)),
            ...names.filter(n => n.left < chart.left || n.right > plot.left + 1).map(n => `${n.text} out of the names' column`),
            ...labels.filter(l => l.right > plot.right + 1 || l.left < plot.left - 1).map(l => `${l.text} past the plot`),
            ...labels.filter(l => under(l).some(isOver => isOver === l.isBeside)).map(l => `${l.text} ${l.isBeside ? 'over a bar' : 'past its bar'}`),
        ],
        names: names.map(n => n.text), labels: labels.map(l => l.text),
    };
});

test('ADR-0962, CH-140: every name stands beside its row and every label in its bar or clear beside it, as the browser writes them @behaviour', async ({ page }) => {
    await page.goto('/chart-tasks');
    await expect(page.locator('.ex-chart-task-names text').filter({ hasText: 'Go live' })).toBeVisible();
    const plan = await written(page);
    expect(plan.crowded).toEqual([]);
    expect(plan.names).toEqual(expect.arrayContaining(['Prepare', 'Rebuild the curves', 'Run both side by side']));
    expect(plan.labels).toEqual(expect.arrayContaining(['Novak', '18 Dec']));

    await page.locator('#runs').click();
    await expect(page.locator('.ex-chart-task-names text').first()).toHaveText('Node 1');
    const runs = await written(page);
    expect(runs.crowded).toEqual([]);
    expect(runs.names).toEqual(['Node 1', 'Node 2', 'Node 3']);
});

test('ADR-0962, CH-142: a real drag that begins on a task narrows to the days it went over, chooses nothing and selects no text of the page; a press chooses the task @behaviour', async ({ page }) => {
    await page.goto('/chart-tasks');
    // A label written in its bar stands in the middle of it.
    const label = page.locator('.ex-chart-task-labels text:not(.ex-chart-task-beside)').filter({ hasText: 'Novak' }).first();
    await expect(label).toBeVisible();
    const from = await label.boundingBox();
    const at = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
    await page.mouse.move(at.x, at.y);
    await expect(page.locator('.ex-chart-tooltip .ex-chart-tooltip-position')).toHaveText('Build / Rebuild the curves');
    await page.mouse.down();
    await page.mouse.move(at.x + 60, at.y + 25, { steps: 4 });
    await page.mouse.move(at.x + 180, at.y + 90, { steps: 4 });
    await page.mouse.up();
    await expect(page.locator('#range')).toHaveText(/^From \d+ to \d+\.$/u);
    await expect(page.locator('#chosen')).toHaveText('Nothing chosen.');
    expect(await page.evaluate(() => getSelection().toString())).toBe('');

    // In what is shown now a press where the pointer reads a task chooses it.
    const next = await page.locator('.ex-chart-task-labels text:not(.ex-chart-task-beside)').filter({ hasText: 'Novak' }).first().boundingBox();
    await page.mouse.click(next.x + next.width / 2, next.y + next.height / 2);
    await expect(page.locator('#chosen')).toHaveText(/^1 chosen: (?:B2|C1)$/u);
});
