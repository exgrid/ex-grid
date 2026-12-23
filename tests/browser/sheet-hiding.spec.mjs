import { test, expect, alterPage } from './fixtures.mjs';
import { painted, paints } from './pixels.mjs';
import { sheet, cell, columnHeader, pressAt } from './sheet-helpers.mjs';

// Hidden rows and columns with real keys, a real pointer and the screen as painted (ADR-0731), on /workbook's Claim
// (A1 Item, B1 Qty, C1 Unit cost, D1 Amount; rows 2 to 5 a claim). What the engines record, how the Selection is
// mapped, which commands the menu offers and what is refused are judged by the shared cases and layer 2
// (sheet-hiding.test.ts); here, what only a browser shows: that Ctrl+9 and Ctrl+0 reach the Sheet and are not the
// browser's, that a right press on a Row Heading opens the Context Menu with its commands, and that the edge beside
// hidden rows is painted in --ex-heading-gap-color, where nothing else on the page lays over it.

test.use({ viewport: { width: 1280, height: 1000 } });

const GAP = [200, 0, 120];

function rowHeading(grid, label) {
    return grid.locator('.ex-row-heading').filter({ hasText: new RegExp(`^${label}$`) }).first();
}

async function headingLabels(grid, count) {
    return (await grid.locator('.ex-row-heading').allInnerTexts()).slice(0, count);
}

test('SH-91/SH-92: Ctrl+9 hides rows 3 and 4, the Row Headings beside them are marked in the gap colour, a right press on a Row Heading unhides them and Ctrl+0 hides a column (ADR-0731) @behaviour', async ({ page }) => {
    await page.goto('/workbook');
    const grid = sheet(page);
    await expect(cell(grid, 'A2')).not.toHaveText('');
    await alterPage(page, ([r, g, b]) => {
        document.body.style.setProperty('--ex-heading-gap-color', `rgb(${r}, ${g}, ${b})`);
        return () => { document.body.style.removeProperty('--ex-heading-gap-color'); };
    }, GAP);

    // Rows 3 and 4 by their Row Headings, as a user selects them, and Ctrl+9.
    await pressAt(rowHeading(grid, '3'));
    await pressAt(rowHeading(grid, '4'), { modifiers: ['Shift'] });
    await page.keyboard.press('Control+9');
    await expect.poll(() => headingLabels(grid, 5)).toEqual(['1', '2', '5', '6', '7']);
    await expect(rowHeading(grid, '2')).toHaveClass(/ex-heading-gap-after/);
    await expect(rowHeading(grid, '5')).toHaveClass(/ex-heading-gap-before/);

    // The marked edges, two rule widths inside each heading, paint the token; the edge of a heading with no gap beside
    // it does not.
    const two = await rowHeading(grid, '2').boundingBox();
    const five = await rowHeading(grid, '5').boundingBox();
    const six = await rowHeading(grid, '6').boundingBox();
    const region = await painted(page, { x: two.x, y: two.y, width: two.width, height: six.y + six.height - two.y });
    const middle = two.x + two.width / 2;
    const after = region.at(middle, two.y + two.height - 1.5);
    const before = region.at(middle, five.y + 1.5);
    const plain = region.at(middle, six.y + 1.5);
    expect(paints(after, GAP), `row 2's lower edge paints ${GAP}, the gap colour, and painted ${after}`).toBe(true);
    expect(paints(before, GAP), `row 5's upper edge paints ${GAP}, the gap colour, and painted ${before}`).toBe(true);
    expect(paints(plain, GAP), `row 6's upper edge, with nothing hidden beside it, painted ${plain}`).toBe(false);

    // Rows 2 to 5 as shown, a right press on a Row Heading, and Unhide rows: rows 3 and 4 are back.
    await pressAt(rowHeading(grid, '2'));
    await pressAt(rowHeading(grid, '5'), { modifiers: ['Shift'] });
    await pressAt(rowHeading(grid, '5'), { button: 'right' });
    await expect(page.getByRole('menuitem', { name: 'Hide rows', exact: true })).toBeVisible();
    await page.getByRole('menuitem', { name: 'Unhide rows', exact: true }).click();
    await expect.poll(() => headingLabels(grid, 6)).toEqual(['1', '2', '3', '4', '5', '6']);
    await expect(grid.locator('.ex-row-heading.ex-heading-gap-before, .ex-row-heading.ex-heading-gap-after')).toHaveCount(0);

    // Column B by its header and Ctrl+0: the letters go A, C, and the headers beside the gap are marked.
    await pressAt(columnHeader(grid, 'B'));
    await page.keyboard.press('Control+0');
    await expect(columnHeader(grid, 'C')).toHaveClass(/ex-heading-gap-before/);
    await expect(columnHeader(grid, 'A')).toHaveClass(/ex-heading-gap-after/);
    await expect(grid.locator('.ex-header-cell').filter({ hasText: /^B$/ })).toHaveCount(0);
});
