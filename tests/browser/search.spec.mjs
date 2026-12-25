import { test, expect, settled, twoFrames } from './fixtures.mjs';

// The Search Box (ADR-0852), driven with a real keyboard against /search. What layers 1 and 2 cannot see is here: that
// typing at machine speed reaches the rows whole however late a circuit answers, that Tab comes to the box before the
// grid, and that the band is painted in the root's own room, the rows scrolling under the header and never under it.

const grid = (page) => page.locator('.ex-grid').first();
const box = (page) => page.locator('.ex-grid .ex-search-box input');
const rows = (page) => page.locator('.ex-grid .ex-viewport .ex-row');

async function searchByKeyboard(page) {
    await page.goto('/search');
    await expect(rows(page).first()).toBeVisible();
    await page.locator('h1').click();
    await page.locator('.ex-grid').evaluate((root) => root.querySelector('.ex-search-box input').focus());

    // Every word, in any column: Novak trades every third row and Credit every fourth, 100 of 1,200.
    await page.keyboard.type('novak credit');
    await settled(grid(page));
    await expect(page.locator('.ex-table')).toHaveAttribute('aria-rowcount', '102');
    await expect(box(page), 'what was typed stands whole').toHaveValue('novak credit');

    // A number is found as it is displayed, and ↓ asks at once and takes the keyboard to the rows.
    await box(page).fill('1,111,000');
    await page.keyboard.press('ArrowDown');
    await settled(grid(page));
    await expect(page.locator('.ex-table')).toHaveAttribute('aria-rowcount', '3');
    await expect(rows(page)).toHaveText(['1111FXNovak1,111,000']);
    expect(await box(page).evaluate((input) => input === document.activeElement), 'the keyboard is the grid\'s').toBe(false);

    await box(page).click();
    await page.keyboard.press('Escape');
    await settled(grid(page));
    await expect(page.locator('.ex-table')).toHaveAttribute('aria-rowcount', '1202');
}

test('@behaviour FL-18 / ADR-0852: words typed at machine speed narrow the rows across the columns, as displayed', async ({ page }) => {
    await searchByKeyboard(page);
});

test('@blazor FL-22 / ADR-0852: the Search Box asks .NET\'s source the same', async ({ page }) => {
    await searchByKeyboard(page);
});

const filter = (page, column) => page.locator(`.ex-grid [aria-label="Filter ${column}"]`);

async function filterByKeyboard(page) {
    await page.goto('/search');
    await expect(rows(page).first()).toBeVisible();
    // Three columns at machine speed, Tab between them: each is asked as it is left. The FX rows of Novak are every twelfth.
    await filter(page, 'Book').click();
    await page.keyboard.type('=FX');
    await page.keyboard.press('Tab');
    await page.keyboard.type('nov*');
    await page.keyboard.press('Tab');
    await page.keyboard.type('>1,000,000');
    await page.keyboard.press('Enter');
    await settled(grid(page));
    await expect(page.locator('.ex-table')).toHaveAttribute('aria-rowcount', '19');
    await expect(rows(page).first()).toHaveText('1003FXNovak1,003,000');
    await expect(filter(page, 'Trader'), 'what was typed stands').toHaveValue('nov*');

    await filter(page, 'Notional').fill('>1x');
    await page.keyboard.press('Enter');
    await expect(filter(page, 'Notional')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('.ex-table'), 'and the rows stay as they were').toHaveAttribute('aria-rowcount', '19');
}

test('@behaviour FL-27 / ADR-0853: conditions typed under the headers at machine speed narrow the rows', async ({ page }) => {
    await filterByKeyboard(page);
});

test('@blazor FL-27 / ADR-0853: the Filter Row asks .NET\'s source the same', async ({ page }) => {
    await filterByKeyboard(page);
});

test('@behaviour FL-26 / ADR-0853: the row stands between the header and the rows, and stays there as they scroll', async ({ page }) => {
    await page.goto('/search');
    await expect(rows(page).first()).toBeVisible();
    await page.locator('.ex-grid .ex-scroller').first().evaluate((scroller) => { scroller.scrollTop = 5000; });
    // The browser tells the grid of a scroll in its next frame, and until then the grid is settled where it was.
    await twoFrames(page);
    await settled(grid(page));
    const [header, row] = [await page.locator('.ex-header').boundingBox(), await page.locator('.ex-filter-row').boundingBox()];
    expect(Math.abs(row.y - (header.y + header.height)), 'the row starts where the header ends').toBeLessThan(1);
    const at = { x: row.x + 100, y: row.y + (row.height / 2) };
    expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y).closest('.ex-filter-row') !== null, at), 'and no row is painted over it').toBe(true);
});

test('@behaviour FL-17 / ADR-0852: Tab comes to the box before the grid, and the band keeps its own room', async ({ page }) => {
    await page.goto('/search');
    await expect(rows(page).first()).toBeVisible();
    await box(page).click();
    await page.keyboard.press('Tab');
    await settled(grid(page));
    expect(await page.evaluate(() => document.activeElement.closest('.ex-scroller') !== null), 'the grid is next').toBe(true);
    const [band, header] = [await page.locator('.ex-search-box').boundingBox(), await page.locator('.ex-header').boundingBox()];
    expect(Math.abs(header.y - (band.y + band.height)), 'the header starts where the band ends').toBeLessThan(1);
    const scroller = await page.locator('.ex-grid .ex-scroller').first().boundingBox();
    expect(band.height + scroller.height, 'the band comes off the declared height').toBeCloseTo(360, 2);
});

test('@blazor FL-34 / ADR-0854: a period chosen in MudBlazor\'s panel filters .NET\'s source and reopens as chosen', async ({ page }) => {
    await page.goto('/mud');
    const mud = page.locator('.ex-grid').first();
    await expect(mud.locator('.ex-row').first()).toBeVisible();
    const menu = mud.locator('.ex-header-cell', { hasText: 'TradeDate' }).locator('.ex-menu-button');
    const period = page.locator('[data-ex-filter-period]');
    await menu.click();
    await period.selectOption('nextYear');
    await expect(page.locator('[data-ex-filter-operator]'), 'the period is the whole condition').toHaveCount(0);
    await page.locator('.mud-ex-grid-filter-apply').click();
    await settled(mud);
    // The page's trades are of one year, and next year is never it.
    await expect(mud.locator('.ex-table')).toHaveAttribute('aria-rowcount', '1');
    await menu.click();
    await expect(period).toHaveValue('nextYear');
});

async function buildByKeyboard(page) {
    await page.goto('/search?conditions=1');
    await expect(rows(page).first()).toBeVisible();
    // The button is the box's next tab stop, and the panel is filled at machine speed without the mouse: FX, or over 1,199,000.
    await box(page).click();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    const condition = page.locator('.ex-builder-condition');
    await expect(condition).toHaveCount(1);
    await page.locator('.ex-builder-combinator').selectOption('or');
    await condition.nth(0).locator('.ex-builder-column').selectOption('Book');
    await condition.nth(0).locator('.ex-builder-value').fill('FX');
    await page.getByRole('button', { name: 'Add condition' }).press('Enter');
    await condition.nth(1).locator('.ex-builder-column').selectOption('Notional');
    await condition.nth(1).locator('.ex-builder-operator').selectOption('greaterThan');
    await condition.nth(1).locator('.ex-builder-value').fill('1,199,000');
    await page.keyboard.press('Enter');
    await settled(grid(page));
    await expect(page.locator('.ex-builder')).toHaveCount(0);
    await expect(page.locator('.ex-builder-line')).toHaveText('Book FX or Notional >1199000');
    // Every fourth of 1,200 trades is FX, and the last, an Equities one, is the only one over the figure.
    await expect(page.locator('.ex-table')).toHaveAttribute('aria-rowcount', '303');
    expect(await page.evaluate(() => document.activeElement.closest('.ex-scroller') !== null), 'the keyboard is the grid\'s again').toBe(true);
}

test('@behaviour FL-39 / ADR-0855: conditions on two columns are joined by Or, by keyboard', async ({ page }) => {
    await buildByKeyboard(page);
    const [search, band, header] = [await page.locator('.ex-search-box').boundingBox(), await page.locator('.ex-builder-band').boundingBox(), await page.locator('.ex-header').boundingBox()];
    expect([band.y - search.y, band.x - (search.x + search.width)], 'FL-38: the two share one band, side by side').toEqual([0, 0]);
    expect(Math.abs(header.y - (band.y + band.height)), 'and the header starts where it ends').toBeLessThan(1);
});

test('@blazor FL-39 / ADR-0855: the Filter Builder asks .NET\'s source the same', async ({ page }) => {
    await buildByKeyboard(page);
});

// The Column Panel (ADR-0856) on the same rows: Trader hidden, Id pinned and required.
const panelRow = (page, name) => page.locator('.ex-column-panel-row', { hasText: name });
const headers = (page) => page.locator('.ex-header .ex-header-cell');

async function openColumnPanel(page) {
    await page.goto('/search?choices=1');
    await expect(rows(page).first()).toBeVisible();
    await expect(headers(page)).toHaveText([/^Id/, /^Book/, /^Notional/]);
    await rows(page).first().locator('.ex-cell').nth(1).click({ force: true });
    await page.keyboard.press('Alt+ArrowDown');
    await page.getByText('Columns…', { exact: true }).click();
    await settled(grid(page));
    await expect(page.locator('.ex-column-panel-row')).toHaveText(['Id', 'Book', 'Trader', 'Notional']);
}

test('@behaviour FL-42/FL-43 / ADR-0856: a hidden column is shown again and dragged to its place, and the grid shows it there', async ({ page }) => {
    await openColumnPanel(page);
    await panelRow(page, 'Trader').locator('input').check();
    await settled(grid(page));
    const handle = await panelRow(page, 'Notional').locator('.ex-column-panel-handle').boundingBox();
    const book = await panelRow(page, 'Book').boundingBox();
    const id = await panelRow(page, 'Id').boundingBox();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(id.x + 40, id.y + id.height / 2, { steps: 4 });
    await expect(page.locator('.ex-column-panel-before'), 'a Pinned Column\'s place is not offered').toHaveCount(0);
    await page.mouse.move(book.x + 40, book.y + book.height / 2, { steps: 4 });
    await expect(page.locator('.ex-column-panel-before')).toHaveText('Book');
    await page.mouse.up();
    await expect(page.locator('.ex-column-panel-row')).toHaveText(['Id', 'Notional', 'Book', 'Trader']);
    const [ok, frame] = [await page.locator('.ex-column-panel-apply').boundingBox(), await page.locator('.ex-popover').boundingBox()];
    expect(ok.y + ok.height, 'OK stands in sight whatever the list holds').toBeLessThanOrEqual(frame.y + frame.height);
    await page.locator('.ex-column-panel-apply').click();
    await settled(grid(page));
    await expect(headers(page)).toHaveText([/^Id/, /^Notional/, /^Book/, /^Trader/]);
});

test('@blazor FL-42/FL-43 / ADR-0856: the columns chosen by keyboard reach .NET, which shows them', async ({ page }) => {
    await openColumnPanel(page);
    // From Id, the first row: Trader shown, and moved over Book.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Space');
    await page.keyboard.press('Alt+ArrowUp');
    await expect(page.locator('.ex-column-panel-row')).toHaveText(['Id', 'Trader', 'Book', 'Notional']);
    await page.keyboard.press('Enter');
    await expect(headers(page)).toHaveText([/^Id/, /^Trader/, /^Book/, /^Notional/]);
    await expect(rows(page).first()).toHaveText('1NovakRates1,000');
});
