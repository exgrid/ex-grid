import { test, expect, circuitQuiet, scrollRowToTop, settled } from './fixtures.mjs';

// Undo through the grid (ADR-0790) on /undo: what only a browser shows of it. A cell scrolled away stands clear of the
// header once an undo has put it back, though prices moved meanwhile; and what is typed at machine speed after a Ctrl+Z
// lands where the undo left the Focus, however late its answer, rows added and deleted among it. What a step writes and refuses
// is layer 1's (tests/cases/source/undo.json, undo-rows.json), the Selection and the words layer 2's (packages/core/test/grid-history.test.ts,
// ScriptGridHistoryTests).

test.beforeEach(async ({ page }) => {
    await page.goto('/undo');
    await expect(cell(page, 0, QUANTITY)).toBeVisible();
    await answered(page);
});

const QUANTITY = 2;
const PRICE = 3;

const grid = (page) => page.locator('.ex-grid');
const cell = (page, row, column) => grid(page).locator(`[id$='r${row}c${column}']`);

async function answered(page) {
    await settled(grid(page));
    await circuitQuiet();
}

/** Types into the third line's Quantity, scrolls it far away, and has a feed move every price. */
async function writeAndLeave(page) {
    await cell(page, 2, QUANTITY).click({ force: true });
    await page.keyboard.type('7777');
    await page.keyboard.press('Enter');
    await answered(page);
    await expect(cell(page, 2, QUANTITY)).toHaveText('7777');
    await page.locator('#move-prices').click();
    await scrollRowToTop(grid(page), 120);
    await answered(page);
    await expect(cell(page, 2, QUANTITY)).toHaveCount(0);
    // The keyboard goes back to the grid with nothing pressed in it, so the Focus stands where the edit left it.
    await grid(page).evaluate((root) => { root.focus({ preventScroll: true }); });
}

/** Undoes it, and reads the cell put back as painted: its text, the price beside it, and that it stands whole under the header. */
async function undoShowsTheCell(page) {
    await page.keyboard.press('Control+z');
    await expect(cell(page, 2, QUANTITY)).toHaveText('300');
    await answered(page);
    await expect(cell(page, 2, PRICE)).toHaveText('13');
    await expect(grid(page).locator('.ex-announce')).toHaveText('Undone. Cells: 1');
    const stands = await grid(page).evaluate((root) => {
        const focus = root.querySelector("[id$='r2c2']").getBoundingClientRect();
        const header = root.querySelector('.ex-header').getBoundingClientRect();
        const box = root.getBoundingClientRect();
        return { underHeader: focus.top >= header.bottom - 0.5, inside: focus.bottom <= box.bottom };
    });
    expect(stands).toEqual({ underHeader: true, inside: true });
}

/** Does it again and types at once: the number goes into the cell the redo came back to, the third line's. */
async function redoThenType(page) {
    await page.keyboard.press('Control+y');
    await page.keyboard.type('55');
    await page.keyboard.press('Enter');
    await expect(cell(page, 2, QUANTITY)).toHaveText('55');
    await answered(page);
    await expect(cell(page, 3, QUANTITY)).toHaveText('400');
}

test('KB-51, KB-52, ED-45 / ADR-0790: an undo brings the cell it put back into view under live prices, and typing after a redo lands there @behaviour', async ({ page }) => {
    await writeAndLeave(page);
    await undoShowsTheCell(page);
    await redoThenType(page);
});

test('KB-51, KB-52, ED-45 / ADR-0790: .NET\'s undo brings the cell it put back into view under live prices, and typing after a redo lands there @blazor', async ({ page }) => {
    await writeAndLeave(page);
    await undoShowsTheCell(page);
    await redoThenType(page);
});

test('KB-51 / ADR-0790, ADR-0240: what is typed while a server still holds the undo waits, and lands in the cell the next undo left @behaviour', async ({ page }) => {
    await cell(page, 2, QUANTITY).click({ force: true });
    await page.keyboard.type('7777');
    await page.keyboard.press('Enter');
    await page.locator('#record-held').click();
    await cell(page, 6, QUANTITY).click({ force: true });

    // Two undos and a number, the first undo's answer still out: the second takes the edit back, and the number is typed there.
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await page.keyboard.type('42');
    await page.keyboard.press('Enter');
    await expect(cell(page, 2, QUANTITY)).toHaveText('7777');
    await expect(cell(page, 6, QUANTITY)).toHaveText('700');

    await page.locator('#answer-done').evaluate((button) => { button.click(); });
    await expect(cell(page, 2, QUANTITY)).toHaveText('42');
    await answered(page);
    await expect(cell(page, 6, QUANTITY)).toHaveText('700');
});

const ids = (page, from, count) => grid(page).evaluate((root, [first, rows]) => Array.from({ length: rows },
    (_, at) => root.querySelector(`[id$='r${String(first + at)}c0']`)?.textContent.trim() ?? null), [from, count]);

/** Deletes two rows, leaves, and undoes it: they stand where they stood, selected, clear of the header. */
async function deletedRowsComeBack(page) {
    await cell(page, 2, QUANTITY).click({ force: true });
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Control+Minus');
    await expect(cell(page, 2, 0)).toHaveText('5');
    await answered(page);
    await scrollRowToTop(grid(page), 120);
    await answered(page);
    await expect(cell(page, 2, 0)).toHaveCount(0);
    await grid(page).evaluate((root) => { root.focus({ preventScroll: true }); });
    await page.keyboard.press('Control+z');
    await expect(cell(page, 2, 0)).toHaveText('3');
    await answered(page);
    expect(await ids(page, 2, 3)).toEqual(['3', '4', '5']);
    await expect(grid(page).locator('.ex-announce')).toHaveText('Undone. Cells: 10');
    const clear = await grid(page).evaluate((root) => root.querySelector("[id$='r2c0']").getBoundingClientRect().top
        >= root.querySelector('.ex-header').getBoundingClientRect().bottom - 0.5);
    expect(clear, 'the first row put back stands clear of the header').toBe(true);
}

/** Adds a row, types into it, takes both back and types again, at machine speed: the last number goes into the row that
 * stands where the added one stood. */
async function addedRowGoesAndTypingLands(page) {
    await cell(page, 2, QUANTITY).click({ force: true });
    await page.keyboard.press('Control+Shift+Equal');
    await page.keyboard.type('55');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await page.keyboard.type('66');
    await page.keyboard.press('Enter');
    await expect(cell(page, 2, QUANTITY)).toHaveText('66');
    await answered(page);
    expect(await ids(page, 2, 3)).toEqual(['3', '4', '5']);
    await expect(cell(page, 3, QUANTITY)).toHaveText('400');
}

test('ED-48 / ADR-0790, ADR-0858: deleted rows come back into view, and typing after an added row is undone lands where it stood @behaviour', async ({ page }) => {
    await deletedRowsComeBack(page);
    await addedRowGoesAndTypingLands(page);
});

test('ED-48 / ADR-0790, ADR-0858: .NET\'s deleted rows come back into view, and typing after an added row is undone lands where it stood @blazor', async ({ page }) => {
    await deletedRowsComeBack(page);
    await addedRowGoesAndTypingLands(page);
});
