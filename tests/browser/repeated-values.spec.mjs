import { test, expect, scrollRowToTop, settled, twoFrames } from './fixtures.mjs';
import { painted, resolvedColour, sameColour } from './pixels.mjs';

// Repeated values shown once (ADR-0878) against /repeated-values: twelve hundred positions by desk and book, a hundred rows to
// each book, over Row Stripes and with Desk pinned. The core says which rows are joined and which one shows the value; that the
// joined cells then look like one, and that the value is whole under the header wherever the rows stand, only a browser shows.

test.beforeEach(async ({ page }) => {
    await page.goto('/repeated-values');
    await expect(grid(page).locator('.ex-row').first()).toBeVisible();
    await settled(grid(page));
});

const grid = (page) => page.locator('.ex-grid').first();
const cell = (page, row, column) => grid(page).locator(`[id$="r${row}c${column}"]`);

test('VZ-83: the cells of a Value Run are painted as one, over Row Stripes and in a Pinned Column, with the rule where the run ends and the Selection\'s shade on each (ADR-0878) @behaviour', async ({ page }) => {
    // Row 99 is the last of its Book, and the Desk goes on.
    await scrollRowToTop(grid(page), 95);
    const from = await cell(page, 97, 0).boundingBox();
    const to = await cell(page, 102, 2).boundingBox();
    // From the device pixel the first row's edge is painted on, wherever between two the grid is scrolled to.
    const region = { x: from.x, y: Math.round(from.y), width: to.x + to.width - from.x, height: to.y + to.height - from.y };
    const ground = await resolvedColour(page, 'rgb(255, 255, 255)');
    // The rows with a pixel that is not the ground's, at the right end of a cell, where no text stands.
    const down = async (picture, column) => {
        const box = await cell(page, 97, column).boundingBox();
        return picture.down(box.x + box.width - 6, region.y + 3, region.y + region.height - 3);
    };
    const rows = (pixels) => pixels.map((pixel, at) => [pixel, Math.floor((at + 3) / from.height)]).filter(([pixel]) => !sameColour(pixel, ground, 1)).map(([, row]) => 97 + row);

    const still = await painted(page, region);
    expect(rows(await down(still, 0)), 'the Desk, one run throughout').toEqual([]);
    expect(rows(await down(still, 1)), 'the Book: the rule under row 99 alone').toEqual([99]);
    expect(new Set(rows(await down(still, 2))).size, 'a column that repeats its values has its rules and its stripes').toBeGreaterThan(3);

    // The Focus's cell is not shaded; the two under it are of the run, and row 100 begins the next.
    await cell(page, 97, 1).click({ force: true });
    await cell(page, 100, 1).click({ force: true, modifiers: ['Shift'] });
    await settled(grid(page));
    const shaded = Map.groupBy(rows(await down(await painted(page, region), 1)), (row) => row);
    expect([98, 99, 100, 101, 102].map((row) => (shaded.get(row)?.length ?? 0) > from.height - 2), 'the shade').toEqual([true, true, true, false, false]);
});

test('VZ-84: wherever the rows are scrolled to, a run says its value once, on a line of text that stands whole below the header (ADR-0878) @behaviour', async ({ page }) => {
    const readings = () => grid(page).evaluate((root) => {
        const header = Math.max(...[...root.querySelectorAll('.ex-header [role="columnheader"]')].map((each) => each.getBoundingClientRect().bottom));
        const view = root.querySelector('.ex-scroller').getBoundingClientRect();
        return [1, 2].map((column) => [...root.querySelectorAll(`.ex-row > [aria-colindex="${column}"]`)].flatMap((each) => {
            const range = document.createRange();
            range.selectNodeContents(each);
            const text = range.getBoundingClientRect();
            return each.textContent === '' || text.bottom <= header || text.top >= view.bottom ? [] : [{ says: each.textContent, under: header - text.top }];
        }));
    });
    // At a row's edge, within one, and as each run ends: a Book after 100 rows of 28px, a Desk after 300.
    for (const [top, desk, book] of [[0, 'Credit', 'Core'], [13, 'Credit', 'Core'], [1405, 'Credit', 'Core'], [2790, 'Credit', 'Flow'], [8395, 'Equities', 'Core'], [20_000, 'FX', 'Flow']]) {
        await grid(page).locator('.ex-scroller').evaluate((scroller, to) => { scroller.scrollTop = to; }, top);
        // The browser tells the grid of a scroll in its next frame, and until then the grid is settled where it was.
        await twoFrames(page);
        await settled(grid(page));
        const [desks, booksSaid] = await readings();
        for (const [column, said, name] of [['Desk', desks, desk], ['Book', booksSaid, book]]) {
            // The last row of a run that has all but gone may still say its own.
            expect(new Set(said.map(({ says }) => says)).size, `${column} at ${top}: said once`).toBe(said.length);
            expect(said.filter(({ under }) => under <= 0.5).map(({ says }) => says), `${column} at ${top}`).toEqual([name]);
        }
    }
});
