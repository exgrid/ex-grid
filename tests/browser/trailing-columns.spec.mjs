import { test, expect, settled, twoFrames } from './fixtures.mjs';

// The columns pinned at the Viewport's right edge (ADR-0857), against /search?edges: Id held at the left, Notional at the
// right, Book and Trader passing between them in a box too narrow for the four, with room between the
// blocks for either of them whole, the scrollbar's strip taken off. What layers 1 and 2 cannot see is that the
// browser holds them there, and that what the grid lays over them lands on them.

const grid = (page) => page.locator('.ex-grid').first();
const viewport = (page) => page.locator('.ex-grid .ex-scroller');
const headed = (page, name) => page.locator('.ex-grid .ex-header-cell', { hasText: name });
const cell = (page, row, name) => page.locator('.ex-grid .ex-viewport .ex-row').nth(row).locator('.ex-cell', { hasText: name });

// The boxes on the screen of what `parts` select, read in one task of the page: on the .NET hosts an answer may paint a row
// again between finding a cell and asking for its box, and a cell replaced then has none.
const boxes = (page, parts) => page.evaluate((selectors) => selectors.map((selector) => {
    const found = document.querySelector(`.ex-grid ${selector}`);
    if (found === null) throw new Error(`Nothing is painted at ${selector}.`);
    const { x, y, width, height } = found.getBoundingClientRect();
    return { x, y, width, height };
}), parts);

// By their places: Id 1, Book 2, Trader 3, Notional 4.
const header = (column) => `.ex-header-cell[aria-colindex="${column}"]`;
const filtered = (column) => `.ex-filter-cell:has([aria-label="Filter ${column}"])`;
const body = (row, column) => `.ex-viewport .ex-row:nth-child(${row}) .ex-cell[aria-colindex="${column}"]`;

const near = (actual, wanted, message) => expect(Math.abs(actual - wanted), message).toBeLessThan(1);

async function heldAtTheRight(page) {
    await page.goto('/search?edges=1');
    await expect(cell(page, 0, '1,000')).toBeVisible();
    await settled(grid(page));

    const [stood] = await boxes(page, [header(4)]);
    const edge = await viewport(page).evaluate((element) => element.getBoundingClientRect().left + element.clientLeft + element.clientWidth);
    near(stood.x + stood.width, edge, 'its right edge is the Viewport\'s, less the gutter');
    const far = await viewport(page).evaluate((element) => element.scrollWidth - element.clientWidth);
    expect(far, 'the page is wide enough to scroll').toBeGreaterThan(60);
    for (const left of [0, Math.floor(far / 2), far]) {
        await viewport(page).evaluate((element, to) => { element.scrollLeft = to; }, left);
        // The browser tells the grid of a scroll in its next frame, and until then the grid is settled where it was.
        await twoFrames(page);
        await settled(grid(page));
        for (const at of await boxes(page, [header(4), filtered('Notional'), body(1, 4)])) {
            near(at.x, stood.x, `at scroll ${left}`);
            near(at.width, stood.width, `at scroll ${left}`);
        }
    }

    // A press at the block, half way along, is the column drawn there, and the Focus is painted on it.
    await viewport(page).evaluate((element, to) => { element.scrollLeft = to; }, Math.floor(far / 2));
    await twoFrames(page);
    await settled(grid(page));
    const [pressed] = await boxes(page, [body(3, 4)]);
    await page.mouse.click(pressed.x + 10, pressed.y + (pressed.height / 2));
    await settled(grid(page));
    await expect(page.locator('.ex-grid [aria-activedescendant]')).toHaveCount(1);
    const [focus] = await boxes(page, ['.ex-selection-pinned .ex-focus']);
    near(focus.x, pressed.x, 'the Focus is on the cell pressed');
    near(focus.y, pressed.y, 'the Focus is on the cell pressed');
    near(focus.width, pressed.width, 'the Focus is on the cell pressed');

    // From there the keys bring each column between clear of both blocks.
    const [id] = await boxes(page, [header(1)]);
    for (const [name, column] of [['Trader', 3], ['Book', 2]]) {
        await page.keyboard.press('ArrowLeft');
        await settled(grid(page));
        const [revealed] = await boxes(page, [header(column)]);
        expect(revealed.x, `${name} is clear of the left block`).toBeGreaterThan(id.x + id.width - 1);
        expect(revealed.x + revealed.width, `${name} is clear of the right block`).toBeLessThan(stood.x + 1);
    }
}

test('@behaviour VZ-50 VZ-51 VZ-52 / ADR-0857: the last column stands at the right edge at every scroll, pressed and painted there', async ({ page }) => {
    await heldAtTheRight(page);
});

test('@blazor VZ-50 VZ-51 VZ-52 / ADR-0857: the same through the .NET options', async ({ page }) => {
    await heldAtTheRight(page);
});

test('@behaviour VZ-54 / ADR-0857: the column menu pins from a column to the right, and releases both edges', async ({ page }) => {
    await page.goto('/search?edges=1');
    await expect(cell(page, 0, '1,000')).toBeVisible();
    const menu = async (column, command) => {
        await headed(page, column).locator('.ex-menu-button').click();
        await page.getByRole('menuitem', { name: command }).click();
        await settled(grid(page));
    };
    await menu('Notional', 'Unpin all columns');
    // Released, it is the last of what scrolls, past the right edge.
    await viewport(page).evaluate((element) => { element.scrollLeft = element.scrollWidth; });
    await twoFrames(page);
    await settled(grid(page));
    await expect(headed(page, 'Notional')).not.toHaveClass(/ex-pinned/);
    await menu('Notional', 'Pin from this column to the right');
    await expect(headed(page, 'Notional')).toHaveClass(/ex-pinned/);
    await expect(headed(page, 'Trader')).not.toHaveClass(/ex-pinned/);
});
