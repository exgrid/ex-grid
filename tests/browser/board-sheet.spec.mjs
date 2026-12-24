import { test, expect } from './fixtures.mjs';

// The sheet view on /board-sheet (ADR-0800): what is typed into it, what a link does to its Formulas, and the width it
// takes, which only a browser gives it.

const sheet = page => page.locator('[data-ex-view="plan"]');
const cell = (page, row, column) => sheet(page).locator(`.ex-viewport > .ex-rows > .ex-row[aria-rowindex="${row + 1}"] > [aria-colindex="${column}"]`);

/** Presses a cell where it stands, as a hand does: the grid takes presses on its Viewport, not on the cell. */
async function press(page, target) {
    const box = await target.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

async function typesGrowth(page) {
    await expect(cell(page, 8, 2)).toHaveText('1,451,699');
    await press(page, cell(page, 7, 2));
    await page.keyboard.type('10%');
    await page.keyboard.press('Enter');
    await expect(cell(page, 8, 2)).toHaveText('1,520,828');
}

/** What is typed raises the sheet's part of the Board Diff, which the host reads back and lays over the Board bound afresh. */
async function keptWhenDrawnAgain(page) {
    await page.goto('/board-sheet');
    await typesGrowth(page);
    await expect(page.locator('#diff')).toContainText('"workbook"');
    await page.locator('#again').click();
    await expect(cell(page, 7, 2)).toHaveText('10.0%');
    await expect(cell(page, 8, 2)).toHaveText('1,520,828');
}

test('ADR-0800: a figure typed over in a Board\'s sheet moves the Formulas that read it, and is kept when the Board is drawn again @behaviour', async ({ page }) => {
    await keptWhenDrawnAgain(page);
});

test('ADR-0800: what is typed into a Board\'s sheet reaches .NET as its Board Diff, and .NET hands it back @blazor', async ({ page }) => {
    await keptWhenDrawnAgain(page);
});

test('ADR-0800: a link narrows the rows a sheet\'s Formulas read, and what was typed stays @behaviour', async ({ page }) => {
    await page.goto('/board-sheet');
    await typesGrowth(page);
    await press(page, page.locator('[data-ex-view="byDesk"] .ex-viewport .ex-row[aria-rowindex="2"] > [aria-colindex="2"]'));
    await expect(cell(page, 5, 2)).toHaveText('550,120');
    await expect(cell(page, 8, 2)).toHaveText('605,132');
    await expect(cell(page, 7, 2)).toHaveText('10.0%');
});

test('ADR-0800: in an element as wide as what it holds, a sheet takes its share of the Board\'s width, not Excel\'s last column\'s @behaviour', async ({ page }) => {
    await page.goto('/board-sheet?fit=1');
    await expect(cell(page, 8, 2)).toHaveText('1,451,699');
    const widths = await page.locator('.ex-board, [data-ex-view="plan"]').evaluateAll(all => all.map(one => one.getBoundingClientRect().width));
    expect(widths[0]).toBeLessThanOrEqual(1100);
    expect(widths[1]).toBeGreaterThan(400);
    expect(widths[1]).toBeLessThan(700);
});
