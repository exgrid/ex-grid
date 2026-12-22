import { test, expect } from './fixtures.mjs';
import { sheet, at, cell, clickCell, columnHeader, expectCovers, expectFocusAt, expectSelectionIsCell, goTo, nameBox, toolbarItem } from './sheet-helpers.mjs';

// Frozen Panes with a real pointer and a real wheel (ADR-0730), on /workbook?freeze=1: the page's toolbar carries
// Freeze Panes in a View row and fixes no Pinned Rows or Pinned Columns, so what the user freezes is the Sheet's. What
// the engines record, and which choices the menu offers, is judged by the shared cases and layer 2
// (sheet-frozen-panes.test.ts); here, what only a browser shows: that the frozen rows and columns stand where they
// stood while the rest scrolls under them, and that the Selection is painted over its cell in a frozen column under
// frozen rows, where it once stood a band of frozen rows low (the room above the rows was kept as the viewport's
// padding, which put the sticky layers that height low).
//
// The page's Workbook: Claim (A1 Item, B1 Qty, C1 Unit cost, D1 Amount; rows 2 to 5 a claim, rows 41 to 200 "Row N"
// in column A) and Summary.

test.use({ viewport: { width: 1280, height: 1000 } });

const choice = (page, name) => page.locator('.ex-sheet-choices button').filter({ hasText: new RegExp(`^${name}`) }).first();

async function choose(page, name) {
    await toolbarItem(page, 'Freeze Panes').click();
    await choice(page, name).click();
}

/**
 * Where each cell is painted, read in one look at the page: a cell the grid does not draw reads as null. Read in the
 * page rather than by a locator, which would wait for a cell that is rightly not drawn.
 */
function placesOf(grid, ...addresses) {
    const suffixes = addresses.map(address => {
        const { row, column } = at(address);
        return `-r${row}c${column}`;
    });
    return grid.evaluate((root, ends) => ends.map(end => {
        const found = [...root.querySelectorAll(`[id$='${end}']`)];
        if (found.length === 0) return null;
        const box = found[0].getBoundingClientRect();
        return { x: box.x, y: box.y, width: box.width, height: box.height };
    }), suffixes);
}

/**
 * Asserts the Selection is the one cell at an address, with every Focus outline the grid paints lying over it: a cell
 * inside the frozen rows is outlined in their band's layer and in the rows' own, one over the other (ADR-0600), so
 * expectSelectionIsCell, which reads one outline, cannot be used there, and an outline drawn off its cell is the
 * defect this file holds.
 */
async function expectOutlinedAt(grid, address) {
    await expect(grid.locator('.ex-range')).toHaveCount(0);
    const outlines = grid.locator('.ex-focus');
    await expect(outlines.first()).toBeAttached();
    const count = await outlines.count();
    for (let index = 0; index < count; index++) {
        await expectCovers(outlines.nth(index), grid, address, address);
    }
}

test('SH-85/SH-86: Freeze Panes at C3 keeps rows 1 and 2 and columns A and B where they stand while the wheel scrolls the rest, and the Selection is painted on its cell inside them (ADR-0730) @behaviour', async ({ page }) => {
    await page.goto('/workbook?freeze=1');
    const grid = sheet(page);
    await expect(cell(grid, 'D5')).toHaveText('4561.25');

    await clickCell(grid, 'C3');
    await expectFocusAt(grid, 'C3');
    await choose(page, 'Freeze Panes');
    await expect(grid.locator('.ex-pinned-rows-top .ex-row')).toHaveCount(2);

    // Before any scroll, a cell of a frozen column under the frozen rows, and one inside both: the Focus outline covers
    // that cell, not the one under it. The Keyboard Field over a frozen cell is held beside the path expectFocusAt
    // reads, so the Name Box says where the Focus went.
    await clickCell(grid, 'A4');
    await expect(nameBox(grid)).toHaveValue('A4');
    await expectOutlinedAt(grid, 'A4');
    await clickCell(grid, 'B2');
    await expect(nameBox(grid)).toHaveValue('B2');
    await expectOutlinedAt(grid, 'B2');
    const [a1, b2, c1] = await placesOf(grid, 'A1', 'B2', 'C1');

    // Down and right by the wheel, as a user scrolls: rows 1 and 2 keep their place, and so do columns A and B; C1
    // moves left with the columns it heads, and row 3 is no longer drawn under row 2.
    const scroller = await grid.locator('.ex-scroller').boundingBox();
    await page.mouse.move(scroller.x + scroller.width / 2, scroller.y + scroller.height / 2);
    await page.mouse.wheel(0, 1600);
    await page.mouse.wheel(300, 0);
    await expect.poll(async () => {
        const [atA1, atB2, atC1, atA2, atA3] = await placesOf(grid, 'A1', 'B2', 'C1', 'A2', 'A3');
        const near = (p, q) => p !== null && Math.abs(p.x - q.x) <= 0.5 && Math.abs(p.y - q.y) <= 0.5;
        return {
            a1: near(atA1, a1),
            b2: near(atB2, b2),
            c1Moved: atC1 === null || atC1.x < c1.x - 100,
            row3Gone: atA3 === null || atA2 === null || Math.abs(atA3.y - (atA2.y + atA2.height)) > 0.5,
        };
    }).toEqual({ a1: true, b2: true, c1Moved: true, row3Gone: true });

    // Scrolled, the same holds for a frozen column's cell far down.
    await goTo(grid, 'A60');
    await expect(cell(grid, 'A60')).toHaveText('Row 60');
    await expectOutlinedAt(grid, 'A60');

    // Unfreeze Panes lets them go: row 1 scrolls away with the rest when the Focus goes down the Sheet.
    await choose(page, 'Unfreeze Panes');
    await expect(grid.locator('.ex-pinned-rows-top .ex-row')).toHaveCount(0);
    await goTo(grid, 'A150');
    const heading = await columnHeader(grid, 'A').boundingBox();
    await expect.poll(async () => {
        const [atA1] = await placesOf(grid, 'A1');
        return atA1 === null || atA1.y + atA1.height <= heading.y + heading.height + 0.5;
    }).toBe(true);
    await expectSelectionIsCell(grid, 'A150');
});
