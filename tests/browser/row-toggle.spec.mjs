import { test, expect, circuitQuiet, holdAnswers, settled } from './fixtures.mjs';
import { SERVER } from './hosting.mjs';
import { gridElement } from './keyboard.mjs';

// A row's toggle (ADR-0710) on /row-groups: what only a browser shows of it. A real press reaches the button through a
// row that takes no pointer, is heard once, and selects its cell; Space opens again; and over a circuit two presses before
// the answer ask for the same thing. The arrangement is layer 1's (packages/core/test/row-groups.test.ts,
// dotnet/tests/ExGrid.Tests/RowGroupsTests.cs) and the DOM's layer 2's (packages/core/test/grid-row-toggle.test.ts).

test.beforeEach(async ({ page }) => {
    await page.goto('/row-groups');
    await expect(rows(page).first()).toBeVisible();
    await answered(page);
});

const grid = (page) => page.locator('.ex-grid');
const rows = (page) => grid(page).locator('.ex-viewport .ex-row');
const toggle = (page, name) => rows(page).filter({ has: page.getByRole('gridcell', { name, exact: true }) }).locator('.ex-row-toggle');
const heard = (page) => page.locator('#row-toggled');
const names = async (page) => (await rows(page).locator('.ex-cell:first-child').allInnerTexts()).map((text) => text.trim());
const focus = (page) => gridElement(grid(page)).getAttribute('aria-activedescendant');

async function answered(page) {
    await settled(grid(page));
    await circuitQuiet();
}

test('VZ-30, VZ-31 / ADR-0710: a press closes a desk and Space opens it again, the Focus on its row throughout @behaviour', async ({ page }) => {
    expect(await names(page)).toEqual(['Credit', 'London', 'Tokyo', 'Total Credit', 'FX', 'London', 'Tokyo', 'Total FX', 'Rates', 'London', 'Tokyo', 'Total Rates']);

    await toggle(page, 'FX').click();
    await expect(heard(page)).toHaveText('Toggled: FX closed');
    await answered(page);
    expect(await names(page)).toEqual(['Credit', 'London', 'Tokyo', 'Total Credit', 'FX', 'Rates', 'London', 'Tokyo', 'Total Rates']);
    expect(await focus(page)).toMatch(/r4c0$/);

    await page.keyboard.press('Space');
    await expect(heard(page)).toHaveText('Toggled: FX closed; FX open');
    await answered(page);
    expect(await names(page)).toHaveLength(12);
    expect(await focus(page)).toMatch(/r4c0$/);
});

// The arithmetic is layer 2's; that the padding a level is given moves both the button and the text is the browser's.
test('VZ-37 / ADR-0860: a book stands in its desk by one toggle\'s width, its toggle and its text both, and its trades by two @behaviour', async ({ page }) => {
    await toggle(page, 'London').first().click();
    await expect(heard(page)).toHaveText('Toggled: London open');
    await answered(page);
    const placed = await rows(page).evaluateAll((all) => all.slice(0, 3).map((row) => {
        const cell = row.querySelector('.ex-row-toggle-cell');
        const from = cell.getBoundingClientRect().left;
        const button = cell.querySelector('.ex-row-toggle');
        const text = document.createRange();
        text.selectNodeContents([...cell.childNodes].find((node) => node.nodeType === Node.TEXT_NODE));
        return { toggle: button === null ? null : button.getBoundingClientRect().left - from, text: text.getBoundingClientRect().left - from, width: button?.getBoundingClientRect().width };
    }));
    const [desk, book, trade] = placed;
    expect([book.toggle - desk.toggle, book.text - desk.text, trade.text - desk.text]).toEqual([desk.width, desk.width, 2 * desk.width]);
});

test('VZ-30 / ADR-0710, principle 6: two presses before the answer ask to close twice, and the rows are those of one @blazor', async ({ page }) => {
    test.skip(!SERVER, 'an answer a round trip away is the Server host\'s; elsewhere the Consumer answers within the press');
    await holdAnswers(true);
    await toggle(page, 'FX').click();
    await toggle(page, 'FX').click();
    await holdAnswers(false);

    await expect(heard(page)).toHaveText('Toggled: FX closed; FX closed');
    await answered(page);
    await expect(toggle(page, 'FX')).toHaveAttribute('aria-expanded', 'false');
    expect(await names(page)).toHaveLength(9);
    expect(await focus(page)).toMatch(/r4c0$/);
});

// The names in the rows held under the header, and how far under it each stands, in whole pixels (ADR-0711).
const held = (page) => grid(page).evaluate((root) => {
    const header = root.querySelector('.ex-header').getBoundingClientRect().bottom;
    return [...root.querySelectorAll('.ex-group-row-held .ex-row')].map((row) => [row.querySelector('.ex-cell').innerText.trim(), Math.round(row.getBoundingClientRect().top - header)]);
});

async function readsHeldRows(page) {
    // Credit's two books, the lower first.
    for (const at of [2, 1]) {
        await rows(page).locator('.ex-row-toggle').nth(at).click();
        await answered(page);
    }
    await grid(page).locator('.ex-scroller').evaluate((scroller) => { scroller.scrollTop = 28 * 5 + 10; });
    // The scroll event comes after the write, so the grid still says it has settled where it was: wait for the row it
    // paints from.
    await expect(grid(page).locator('.ex-viewport')).toHaveAttribute('data-ex-first-row', '5');
    await answered(page);
    expect(await held(page)).toEqual([['Credit', 0], ['Tokyo', 28]]);

    // A real press, which reaches the button only where nothing stands over it.
    await grid(page).locator('.ex-group-row-held .ex-row-toggle').first().click();
    await answered(page);
    expect(await names(page)).toContain('Credit');
    expect(await focus(page)).toMatch(/r0c0$/);
    await expect.poll(() => grid(page).locator('.ex-scroller').evaluate((scroller) => scroller.scrollTop)).toBe(0);
}

test('VZ-33, VZ-35 / ADR-0711: a scrolled desk\'s row and its book\'s stand under the header, and its toggle there closes it and goes to it @behaviour', async ({ page }) => {
    await readsHeldRows(page);
});

test('VZ-33, VZ-35 / ADR-0711: the rows held cross to the browser with what .NET sends, and a toggle there reaches .NET @blazor', async ({ page }) => {
    await readsHeldRows(page);
});
