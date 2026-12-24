import { test, expect, settled } from './fixtures.mjs';
import { sheet, openSheet, bar, cell, clickCell, expectCovers, expectFocusAt, goTo, nameBox, pressAt, pressCell, spanOf, toolbarItem } from './sheet-helpers.mjs';
import { painted, sameColour } from './pixels.mjs';

// Merged Cells in a Sheet (ADR-0877), on /sheet, whose cells right of column D are empty, and on /workbook?freeze=1, whose
// toolbar freezes panes. What a merge keeps, refuses and undoes is the shared cases'; how a Selection holds one, where its
// text and its editor stand, and what each control offers are layers 1 and 2's (selection/merged-cells.json,
// grid-merged-cells.test.ts, sheet-merged-cells.test.ts). Here, what only a browser shows: that the pieces its cells paint
// are one cell, on its own Fill and under the Selection's shade, and that what is typed in it is in sight.

test.use({ viewport: { width: 1280, height: 1000 } });

/** Selects a range by the Name Box, as a user does. */
async function select(grid, range) {
    await goTo(grid, range.split(':')[0]);
    await nameBox(grid).click();
    await nameBox(grid).fill(range);
    await nameBox(grid).press('Enter');
}

/** Merges a range from the Context Menu. */
async function merge(page, grid, range) {
    await select(grid, range);
    const first = range.split(':')[0];
    await pressAt(cell(grid, first), { button: 'right' });
    await page.getByRole('menuitem', { name: 'Merge cells', exact: true }).click();
    await expect(cell(grid, first)).toHaveAttribute('aria-colspan', /\d+/);
    await settled(grid);
}

for (const [chrome, host] of [['builtin', '@behaviour'], ['mud', '@blazor']]) {
    test(`SH-250/SH-252/VZ-80: under the ${chrome} Chrome, Format Cells merges the Selection, a press on its last cell holds it whole, the arrows leave it by its edges, and an undo gives the cells back (ADR-0877) ${host}`, async ({ page }) => {
        await openSheet(page, chrome);
        const grid = sheet(page);
        await pressCell(grid, 'E3');
        for (const key of ['ArrowRight', 'ArrowRight', 'ArrowDown']) await page.keyboard.press(`Shift+${key}`);
        await page.locator('#sheet-format-cells').click();
        const frame = grid.locator('.ex-popover-consumer');
        await frame.getByRole('tab', { name: 'Alignment', exact: true }).click();
        await frame.getByRole('checkbox', { name: 'Merge cells', exact: true }).check();
        await frame.getByRole('button', { name: 'OK', exact: true }).click();
        await expect(frame).toHaveCount(0);
        await expect(cell(grid, 'E3')).toHaveAttribute('aria-colspan', '3');
        await expect(cell(grid, 'E3')).toHaveAttribute('aria-rowspan', '2');

        await pressCell(grid, 'E9');
        await clickCell(grid, 'G4');
        await expectFocusAt(grid, 'E3');
        await expectCovers(grid.locator('.ex-focus'), grid, 'E3', 'G4');
        await page.keyboard.type('Q3');
        await page.keyboard.press('Enter');
        await expect(cell(grid, 'E3')).toHaveText('Q3');
        await expectFocusAt(grid, 'E5');
        await pressCell(grid, 'D4');
        await page.keyboard.press('ArrowRight');
        await expectFocusAt(grid, 'E3');
        await page.keyboard.press('ArrowLeft');
        await expectFocusAt(grid, 'D4');

        await page.keyboard.press('ControlOrMeta+z');
        await page.keyboard.press('ControlOrMeta+z');
        await expect(cell(grid, 'E3')).not.toHaveAttribute('aria-colspan', /.*/);
        await clickCell(grid, 'G4');
        await expectFocusAt(grid, 'G4');
    });
}

test('SH-251/VZ-81: a Merged Cell with a Fill is one ground, with no gridline in it, and the Selection shades it as it does a cell beside it (ADR-0877, ADR-0071) @behaviour', async ({ page }) => {
    await openSheet(page);
    const grid = sheet(page);
    await merge(page, grid, 'E3:F4');
    await toolbarItem(page, 'Fill Colour').click();
    await clickCell(grid, 'E8');
    await expectFocusAt(grid, 'E8');
    await toolbarItem(page, 'Fill Colour').click();
    // Away from both: every pixel inside the merge, across its cells' edges, is the Fill of E8's middle.
    await pressCell(grid, 'A3');
    await settled(grid);
    const merged = await spanOf(grid, 'E3', 'F4');
    const plain = await spanOf(grid, 'E8', 'E8');
    const inside = { x: merged.x + 3, y: merged.y + 3, width: merged.width - 6, height: merged.height - 6 };
    const region = { x: merged.x, y: merged.y, width: merged.width, height: plain.y + plain.height - merged.y };
    /** The colours along two lines through the merge, one across its columns and one down its rows, that are not `colour`. */
    const apart = (picture, colour) => [
        ...picture.across(inside.y + 4, inside.x, inside.x + inside.width),
        ...picture.down(inside.x + (inside.width / 2), inside.y, inside.y + inside.height),
    ].filter((each) => !sameColour(each, colour, 2));
    const middle = (picture) => picture.at(plain.x + (plain.width / 2), plain.y + (plain.height / 2));
    const still = await painted(page, region);
    const fill = middle(still);
    expect(sameColour(fill, [255, 255, 255]), 'the Fill is painted').toBe(false);
    expect(apart(still, fill), 'what is not the Fill inside the merge').toEqual([]);

    // Under a Selection that begins above both, neither holds the Focus: each is shaded, and alike.
    await pressCell(grid, 'E1');
    await clickCell(grid, 'F9', { modifiers: ['Shift'] });
    await settled(grid);
    const selected = await painted(page, region);
    const shaded = middle(selected);
    expect(sameColour(shaded, fill), 'the shade over E8').toBe(false);
    expect(apart(selected, shaded), 'what is not shaded inside the merge').toEqual([]);
});

/** The Cell Editor's field, in the rows or in the band of the frozen ones. */
const editor = (grid) => grid.locator('input.ex-editor:not(.ex-formula-bar-text)');

/** Whether the line a field of one line types on lies in the grid's readable area, with the field on top there. */
const lineInSight = (field) => field.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const top = box.top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop);
    const bottom = box.bottom - parseFloat(style.borderBottomWidth) - parseFloat(style.paddingBottom);
    const x = box.left + parseFloat(style.paddingLeft) + 4;
    return bottom - top >= 16 && [top + 3, bottom - 3].every((y) => document.elementFromPoint(x, y) === element);
});

test('VZ-82: what is typed in a Merged Cell is in sight where the frozen edge runs through it and where it is taller than the grid (ADR-0877) @behaviour', async ({ page }) => {
    await page.goto('/workbook?freeze=1');
    const grid = sheet(page);
    await expect(cell(grid, 'D5')).toHaveText('4561.25');
    await merge(page, grid, 'E1:F6');
    await merge(page, grid, 'E10:F90');
    await clickCell(grid, 'C3');
    await expectFocusAt(grid, 'C3');
    await toolbarItem(page, 'Freeze Panes').click();
    await page.locator('.ex-sheet-choices button').filter({ hasText: /^Freeze Panes/ }).first().click();
    await expect(grid.locator('.ex-pinned-rows-top .ex-row')).toHaveCount(2);

    // Its text stands at the bottom of six rows, four of which have scrolled away under the two frozen.
    await grid.locator('.ex-scroller').evaluate((element) => { element.scrollTop = 40 * 28; });
    await expect(cell(grid, 'E41')).toHaveCount(1);
    await settled(grid);
    await clickCell(grid, 'E2');
    await expect(nameBox(grid)).toHaveValue('E1');
    await page.keyboard.type('Frozen');
    await expect(editor(grid)).toHaveValue('Frozen');
    expect(await lineInSight(editor(grid)), 'the line typed on, in the frozen rows').toBe(true);
    await page.keyboard.press('Enter');
    await expect(cell(grid, 'E1')).toHaveText('Frozen');

    // The Focus on the tall one's first cell, wherever it was pressed: its text stands 81 rows down.
    await goTo(grid, 'E10');
    await page.keyboard.type('Tall');
    await expect(editor(grid)).toHaveValue('Tall');
    expect(await lineInSight(editor(grid)), 'the line typed on, in the tall one').toBe(true);
    await page.keyboard.press('Enter');
    // Enter goes on under its last row, 80 rows down, and an arrow back up holds it again.
    await expectFocusAt(grid, 'E91');
    await page.keyboard.press('ArrowUp');
    await expect(nameBox(grid)).toHaveValue('E10');
    await expect(bar(grid)).toHaveValue('Tall');
});
