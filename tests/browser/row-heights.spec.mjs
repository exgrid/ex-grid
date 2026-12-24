import { test, expect, settled, layoutCeilingTold } from './fixtures.mjs';

// Rows of their own height (ADR-0870) against /row-heights: four hundred thousand lines from 12.5 to 300 pixels tall,
// taller together than a browser lays out. What layers 1 and 2 cannot see is here: that the rows stand one under the
// other where the browser draws them at every scroll position, compressed (ADR-0053), that the Selection's outline
// falls on their edges, and that the row under the header stays there as heights above it change. And the drag of a row's
// edge (ADR-0871), whose pixels are the browser's: the hit target, the guide where the row will end, and the row there.

test.beforeEach(async ({ page }) => {
    await page.goto('/row-heights');
    await expect(grid(page).locator('.ex-row').first()).toBeVisible();
    await layoutCeilingTold(grid(page));
});

const PATTERN = [28, 48, 12.5, 160, 28, 72, 300];
const TOTAL = 400_000;

const grid = (page) => page.locator('.ex-grid').first();
const cell = (page, row, column) => grid(page).locator(`[id$='r${row}c${column}']`);

/** Scrolls to a share of the way down, or to the end, and waits for the grid to paint there. */
async function scrollTo(page, share) {
    await grid(page).locator(':scope > .ex-scroller').evaluate((scroller, to) => {
        scroller.scrollTop = to * (scroller.scrollHeight - scroller.clientHeight);
    }, share);
    await settled(grid(page));
}

/** The rows painted, by position, and the readable box: each row's own box, its Row Heading's and its first cell's. */
const painted = (page) => grid(page).evaluate((root) => {
    const scroller = root.querySelector(':scope > .ex-scroller');
    const outer = scroller.getBoundingClientRect();
    const rows = [...root.querySelectorAll('.ex-row')].map((row) => {
        const box = (e) => { const { top, bottom } = e.getBoundingClientRect(); return { top, bottom }; };
        const first = row.querySelector('[id*="c0"]');
        return { index: Number(/r(\d+)c0$/u.exec(first.id)[1]), row: box(row), cell: box(first), heading: box(row.querySelector('.ex-row-heading')) };
    }).sort((a, b) => a.index - b.index);
    return { rows, top: scroller.querySelector('.ex-header').getBoundingClientRect().bottom, bottom: outer.top + scroller.clientHeight };
});

test('VZ-57, VZ-60: at the start, the middle and the end of 400,000 rows of differing heights, each stands under the one before it at its own height, its heading and cells as tall, and they fill the Viewport (ADR-0870) @behaviour', async ({ page }) => {
    for (const share of [0, 0.37, 0.5, 1]) {
        await scrollTo(page, share);
        const { rows, top, bottom } = await painted(page);
        expect(rows.length, `rows at ${share}`).toBeGreaterThan(1);
        for (const [at, { index, row, cell: first, heading }] of rows.entries()) {
            const height = PATTERN[index % PATTERN.length];
            expect(row.bottom - row.top, `row ${index}'s height`).toBeCloseTo(height, 1);
            expect(first.bottom - first.top, `row ${index}'s cell`).toBeCloseTo(height, 1);
            expect(heading.bottom - heading.top, `row ${index}'s heading`).toBeCloseTo(height, 1);
            if (at > 0) {
                expect(index).toBe(rows[at - 1].index + 1);
                expect(row.top, `row ${index} under row ${index - 1}`).toBeCloseTo(rows[at - 1].row.bottom, 1);
            }
        }
        expect(rows[0].row.top, `the first row at ${share}`).toBeLessThanOrEqual(top + 0.5);
        expect(rows.at(-1).row.bottom, `the last row at ${share}`).toBeGreaterThanOrEqual(bottom - 0.5);
        if (share === 1) {
            expect(rows.at(-1).index).toBe(TOTAL - 1);
            // The browser rounds the scroller's height to whole pixels and the page stands at a fraction of one.
            expect(Math.abs(rows.at(-1).row.bottom - bottom), 'the last row ends where the box does').toBeLessThan(1);
        }
    }
});

test('VZ-58: a range pressed and extended across rows of differing heights is outlined on their edges, deep in the result (ADR-0870, ADR-0008) @behaviour', async ({ page }) => {
    await scrollTo(page, 0.61);
    const { rows, top, bottom } = await painted(page);
    // Two rows wholly in view, with one between them where three are.
    const whole = rows.filter(({ row }) => row.top >= top && row.bottom <= bottom);
    expect(whole.length, 'rows wholly in view').toBeGreaterThan(1);
    const [from, to] = [whole[0], whole.at(-1)];
    await cell(page, from.index, 1).click({ force: true, position: { x: 20, y: 5 } });
    await cell(page, to.index, 2).click({ position: { x: 20, y: (to.row.bottom - to.row.top) - 4 }, modifiers: ['Shift'], force: true });
    await settled(grid(page));
    const outline = await grid(page).locator('.ex-range').first().evaluate((e) => { const { top: t, bottom: b } = e.getBoundingClientRect(); return { top: t, bottom: b }; });
    expect(outline.top).toBeCloseTo(from.row.top, 0);
    expect(outline.bottom).toBeCloseTo(to.row.bottom, 0);
});

test('VZ-61: the row under the header stays where it is as a thousand rows above it change height (ADR-0870 section 6) @behaviour', async ({ page }) => {
    await scrollTo(page, 0.5);
    const before = (await painted(page)).rows[0];
    await page.locator('#raise').click();
    await settled(grid(page));
    // Compressed, an offset written lands within a device pixel of the scroll bar's, which is more than one of the content.
    await expect.poll(async () => (await painted(page)).rows[0].index).toBe(before.index);
    const after = (await painted(page)).rows[0];
    expect(Math.abs(after.row.top - before.row.top)).toBeLessThanOrEqual(2);
});

const boxOf = (locator) => locator.evaluate((e) => { const { top, bottom, left, right } = e.getBoundingClientRect(); return { top, bottom, left, right }; });
const heading = (page, row) => cell(page, row, 0).locator('xpath=..').locator('.ex-row-heading');

test("VZ-63: a row heading's lower edge dragged sets the row's height where it is let go, the guide on the edge to come and the keyboard still the grid's; a double click gives the row its own back (ADR-0871) @behaviour", async ({ page }) => {
    await cell(page, 1, 1).click({ force: true, position: { x: 20, y: 5 } });
    await settled(grid(page));
    const edge = heading(page, 1).locator('.ex-row-resize-grip');
    const at = await boxOf(edge);
    const was = await boxOf(heading(page, 1));
    expect(await edge.evaluate((e) => getComputedStyle(e).cursor)).toBe('row-resize');
    const [x, y] = [(at.left + at.right) / 2, at.bottom - 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 37, { steps: 3 });
    await settled(grid(page));
    const guide = await boxOf(grid(page).locator('.ex-row-resize-guide'));
    expect(Math.abs(guide.top - (was.bottom + 37)), 'the guide on the edge to come').toBeLessThanOrEqual(1);
    expect(await boxOf(heading(page, 1)), 'nothing moves until the button is let go').toEqual(was);
    await page.mouse.up();
    await settled(grid(page));
    await expect(grid(page).locator('.ex-row-resize-guide')).toHaveCount(0);
    const now = await boxOf(heading(page, 1));
    expect([now.top, now.bottom - now.top]).toEqual([was.top, was.bottom - was.top + 37]);
    expect((await boxOf(heading(page, 2))).top).toBeCloseTo(now.bottom, 1);
    // The Focus stands where it was, and the next arrow moves it.
    await page.keyboard.press('ArrowDown');
    await settled(grid(page));
    expect(await grid(page).locator('[aria-activedescendant]').first().getAttribute('aria-activedescendant')).toMatch(/r2c1$/u);

    const edgeNow = await boxOf(edge);
    await page.mouse.dblclick(x, edgeNow.bottom - 2);
    await settled(grid(page));
    expect(await boxOf(heading(page, 1))).toEqual(was);
});
