import { test, expect, settled } from './fixtures.mjs';
import { sheet, openSheet, cell, clickCell, pressCell, boxOf, columnHeader, spanOf, toolbarItem } from './sheet-helpers.mjs';
import { painted, pixelsApart, sameColour } from './pixels.mjs';

// A text over the empty cells beside it in a Sheet (ADR-0874), on /sheet. Which
// cells a text runs over, where its box stands and what stops it are layer 2's (grid-overhang.test.ts,
// sheet-overhang.test.ts); here, what only a browser shows: that the pieces, each painted by its own cell, are one text
// with no seam and no gridline in it, whether or not the text's own cell is on the page, and that a heading stands in the
// middle of the cells it is centred across, set from Format Cells under each Chrome.

test.use({ viewport: { width: 1280, height: 1000 } });

const TITLE = 'Quarterly revenue by desk in thousands of US dollars, as filed';

// The gridline under a row is a gradient, which Chrome dithers by one level at every fourth pixel of the screen.
const DITHER = 1;

/** How many cells of the row of `address` a text runs on from into the next, with no gridline between, and how many of the
 * row's gridlines from `address` on stand before `right`. */
const reach = (grid, address, right) => cell(grid, address).evaluate((element, end) => {
    const cells = [...element.closest('.ex-row').querySelectorAll('.ex-cell')];
    const from = element.getBoundingClientRect().left;
    return {
        gone: cells.filter((each) => each.classList.contains('ex-overhung-on')).length,
        crossed: cells.map((each) => each.getBoundingClientRect().left).filter((left) => left > from && left < end).length,
    };
}, right);

/** Where a text is painted across the screen, from the cell that holds it: its box runs past the cell that clips it. */
const textAcross = (locator) => locator.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const { left, right } = range.getBoundingClientRect();
    return { left, right };
});

/** Types `text` into `address` and puts the Focus away from the row. */
async function write(page, grid, address, text) {
    await pressCell(grid, address);
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
    await expect(cell(grid, address)).toHaveText(text);
    await pressCell(grid, 'A9');
    await settled(grid);
}

test('SH-219/SH-220: a title over the empty cells beside it is painted as it is in one cell wide enough for it, and as it was once its own cell is scrolled away (ADR-0874) @behaviour', async ({ page }) => {
    await openSheet(page);
    const grid = sheet(page);
    await write(page, grid, 'B6', TITLE);
    // How far it runs is the machine's font's to say.
    const { right } = await textAcross(cell(grid, 'B6').locator('.ex-overhang'));
    const { gone, crossed } = await reach(grid, 'B6', right);
    expect(crossed, 'gridlines the title crosses, E\'s left one among them').toBeGreaterThan(3);
    expect(gone, 'gridlines gone from under it').toBe(crossed);
    await expect(cell(grid, 'C6')).toHaveText('');
    const [own, later] = [await boxOf(cell(grid, 'B6')), await boxOf(cell(grid, 'E6'))];
    const until = Math.ceil(right);
    const picture = (from, to) => page.screenshot({ clip: { x: from, y: own.y, width: to - from, height: own.height }, animations: 'disabled' });
    const pieces = await picture(own.x + 1, until);
    const tail = await picture(later.x + 1, until);

    // E's piece and those after it, once B is scrolled off the page.
    const scroller = grid.locator('.ex-scroller');
    const along = 290;
    await scroller.evaluate((element, px) => { element.scrollLeft = px; }, along);
    await expect(cell(grid, 'B6'), 'the title\'s own cell').toHaveCount(0);
    await settled(grid);
    expect(later.x - (await boxOf(cell(grid, 'E6'))).x).toBe(along);
    expect(pixelsApart(await picture(later.x + 1 - along, until - along), tail, DITHER).apart, 'the pieces, with their own cell scrolled away').toBe(0);
    await scroller.evaluate((element) => { element.scrollLeft = 0; });
    await expect(cell(grid, 'B6')).toHaveText(TITLE);

    // The same title in one cell: B's edge is dragged out past the title's end.
    const grip = await boxOf(columnHeader(grid, 'B').locator('.ex-resize-grip'));
    const [x, y] = [grip.x + grip.width / 2, grip.y + grip.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    // A text is charged up to a sixth over what it is painted at, in a font with no weight between regular and bold.
    await page.mouse.move(until + (until - own.x) / 5, y, { steps: 4 });
    await page.mouse.up();
    await expect(cell(grid, 'B6').locator('.ex-overhang')).toHaveCount(0);
    await settled(grid);
    expect((await boxOf(cell(grid, 'B6'))).x).toBe(own.x);
    expect(pixelsApart(pieces, await picture(own.x + 1, until), DITHER).apart, 'the pieces against the title in one cell').toBe(0);
});

for (const [chrome, host] of [['builtin', '@behaviour'], ['mud', '@blazor']]) {
    test(`SH-221: under the ${chrome} Chrome, Format Cells centres a heading across the selected cells, which stay empty (ADR-0874) ${host}`, async ({ page }) => {
        await openSheet(page, chrome);
        const grid = sheet(page);
        await write(page, grid, 'E3', 'Q3 2026');
        await pressCell(grid, 'E3');
        await page.keyboard.press('Shift+ArrowRight');
        await page.keyboard.press('Shift+ArrowRight');
        await page.locator('#sheet-format-cells').click();
        const frame = grid.locator('.ex-popover-consumer');
        await frame.getByRole('tab', { name: 'Alignment', exact: true }).click();
        await frame.getByRole('combobox', { name: 'Horizontal', exact: true }).selectOption({ label: 'Centre Across Selection' });
        await frame.getByRole('button', { name: 'OK', exact: true }).click();
        await expect(frame).toHaveCount(0);
        await settled(grid);
        const span = await spanOf(grid, 'E3', 'G3');
        const { left, right } = await textAcross(cell(grid, 'E3').locator('.ex-overhang'));
        expect((left + right) / 2).toBeCloseTo(span.x + span.width / 2, 0);
        for (const address of ['F3', 'G3']) await expect(cell(grid, address)).toHaveText('');
    });
}

test('SH-219: the Selection shades a cell with a Fill that a text runs over as it does one beside it (ADR-0874, ADR-0071) @behaviour', async ({ page }) => {
    await openSheet(page);
    const grid = sheet(page);
    await write(page, grid, 'B6', TITLE);
    for (const address of ['C6', 'C7']) {
        await clickCell(grid, address);
        await toolbarItem(page, 'Fill Colour').click();
    }
    await pressCell(grid, 'A9');
    await settled(grid);
    const [over, beside] = [await boxOf(cell(grid, 'C6')), await boxOf(cell(grid, 'C7'))];
    const region = { x: over.x, y: over.y, width: over.width, height: beside.y + beside.height - over.y };
    /** The ground of each cell, under its bottom left corner's text. */
    const grounds = (picture) => [over, beside].map(({ x, y, height }) => picture.at(x + 4, y + height - 4));
    const still = grounds(await painted(page, region));
    expect(sameColour(still[0], [255, 255, 255]), 'the Fill is painted').toBe(false);
    expect(sameColour(still[0], still[1], 2), 'the two Fills are one').toBe(true);
    await pressCell(grid, 'C2');
    await clickCell(grid, 'D9', { modifiers: ['Shift'] });
    await settled(grid);
    const shaded = grounds(await painted(page, region));
    expect(sameColour(shaded[1], still[1]), 'the shade beside it').toBe(false);
    expect(sameColour(shaded[0], shaded[1], 2), 'the shade over the text\'s cell').toBe(true);
});
