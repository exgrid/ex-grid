import { test, expect, settled } from './fixtures.mjs';
import { sheet, openSheet, cell, pressCell, boxOf } from './sheet-helpers.mjs';

// A Sheet's rows of their own height (ADR-0873) on /sheet, whose cells right of column F are empty. What the engines
// record, which rows are counted again and what a file holds are judged by the shared cases and layer 2
// (sheet-row-heights.test.ts, grid-cell-layout.test.ts); here, what only a browser shows: that the lines the core broke
// stand inside their cell and their row as painted, the Row Heading as tall, that a drag of a Row Heading's edge is the
// Sheet's, and that Alt+Enter, with the letters typed straight after it, makes lines of an edit that began on one.

test.use({ viewport: { width: 1280, height: 1000 } });

const NOTE = 'Repriced at the close: the broker sent the 29 June curve twice, and ours is the later one.';

// A row of the page's Density: 28 px, its lines 20 px apart. A point is 4/3 px.
const ROW = 28;
const PITCH = 20;

const rowHeading = (grid, label) => grid.locator('.ex-row-heading').filter({ hasText: new RegExp(`^${label}$`) }).first();

/** Where a cell's text is painted in it: the row's height, how many lines, how far the text stands from the cell's upper
 * and lower edges and from its left one, and how far past the cell's right padding the widest line reaches. */
const placed = (grid, address) => cell(grid, address).evaluate((element) => {
    const box = element.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(element);
    const lines = [...range.getClientRects()].filter(({ width }) => width > 0);
    return {
        height: box.height, lines: element.textContent.split('\n').length,
        above: Math.min(...lines.map((line) => line.top)) - box.top, before: Math.min(...lines.map((line) => line.left)) - box.left, below: box.bottom - Math.max(...lines.map((line) => line.bottom)),
        past: Math.max(...lines.map((line) => line.right)) - (box.right - parseFloat(getComputedStyle(element).paddingRight)),
    };
});

/** Format Cells over the Focus cell, on its Alignment tab. */
async function openAlignment(page, grid) {
    await page.locator('#sheet-format-cells').click();
    const frame = grid.locator('.ex-popover-consumer');
    await expect(frame).toBeVisible();
    await frame.getByRole('tab', { name: 'Alignment', exact: true }).click();
    return frame;
}

test('SH-215/SH-216: Wrap text shows a note on its lines, all inside a row that grew to them, the Row Heading as tall; the edge drags the row in points, the note then at the bottom of it, and a double click fits it again (ADR-0873) @behaviour', async ({ page }) => {
    await openSheet(page);
    const grid = sheet(page);
    await pressCell(grid, 'G3');
    await page.keyboard.type(NOTE);
    await page.keyboard.press('Enter');
    await pressCell(grid, 'G3');
    const frame = await openAlignment(page, grid);
    await frame.getByLabel('Wrap text', { exact: true }).click();
    await frame.getByRole('button', { name: 'OK', exact: true }).click();
    await expect(frame).toHaveCount(0);
    await settled(grid);
    const wrapped = await placed(grid, 'G3');
    expect(wrapped.lines).toBeGreaterThan(3);
    expect(wrapped.height).toBeCloseTo(ROW + PITCH * (wrapped.lines - 1), 1);
    expect(wrapped.past, 'past the cell\'s right padding').toBeLessThanOrEqual(0.5);
    expect(Math.min(wrapped.above, wrapped.below), 'past the row').toBeGreaterThanOrEqual(-0.5);
    expect((await boxOf(rowHeading(grid, '3'))).height).toBeCloseTo(wrapped.height, 1);
    // The rows beside it stand where they did, one under another.
    expect((await placed(grid, 'A2')).height).toBeCloseTo(ROW, 1);
    expect((await boxOf(cell(grid, 'A4'))).y).toBeCloseTo((await boxOf(cell(grid, 'A3'))).y + wrapped.height, 1);

    // Taller by hand: 40 px more, and the text stays at the bottom, as Excel's does.
    const heading = await boxOf(rowHeading(grid, '3'));
    const [x, edge] = [heading.x + heading.width / 2, heading.y + heading.height - 2];
    await page.mouse.move(x, edge);
    await page.mouse.down();
    await page.mouse.move(x, edge + 40, { steps: 3 });
    await page.mouse.up();
    await settled(grid);
    const taller = await placed(grid, 'G3');
    expect(taller.height).toBeCloseTo(wrapped.height + 40, 1);
    expect([taller.above, taller.below]).toEqual([expect.closeTo(wrapped.above + 40, 0), expect.closeTo(wrapped.below, 0)]);

    // A double click on the edge: as tall as its text again.
    await page.mouse.dblclick(x, edge + 40);
    await settled(grid);
    expect((await placed(grid, 'G3')).height).toBeCloseTo(wrapped.height, 1);
});

for (const [chrome, host] of [['builtin', '@behaviour'], ['mud', '@blazor']]) {
    test(`SH-217: Alt+Enter in a cell edited on one line makes lines of it under the ${chrome} Chrome, the letters typed straight after it included; Enter commits them, the cell wraps and its row grows, and one undo takes all of it back (ADR-0873, ADR-0879) ${host}`, async ({ page }) => {
        await openSheet(page, chrome);
        const grid = sheet(page);
        await pressCell(grid, 'G5');
        await page.keyboard.type('Desk 4');
        await page.keyboard.press('Alt+Enter');
        await page.keyboard.type('repriced');
        await page.keyboard.press('Alt+Enter');
        await page.keyboard.type('twice');
        await expect(grid.locator('.ex-viewport textarea')).toHaveValue('Desk 4\nrepriced\ntwice');
        await page.keyboard.press('Enter');
        await expect(cell(grid, 'G5')).toHaveText('Desk 4\nrepriced\ntwice', { useInnerText: true });
        await settled(grid);
        const shown = await placed(grid, 'G5');
        expect([shown.lines, shown.height]).toEqual([3, expect.closeTo(ROW + 2 * PITCH, 1)]);
        await page.keyboard.press('ControlOrMeta+Z');
        await expect(cell(grid, 'G5')).toHaveText('');
        await settled(grid);
        expect((await boxOf(cell(grid, 'G5'))).height).toBeCloseTo(ROW, 1);
    });
}

test('SH-216: an indent wider than its column gives way to it, so every cell of the row stands under its own header, the text cut and the number #### (ADR-0873, ADR-0016) @behaviour', async ({ page }) => {
    await openSheet(page);
    const grid = sheet(page);
    await pressCell(grid, 'G3');
    await page.keyboard.type('Late trades');
    await page.keyboard.press('Tab');
    await page.keyboard.type('1234');
    await page.keyboard.press('Tab');
    await page.keyboard.type('99');
    await page.keyboard.press('Enter');
    for (const [address, side] of [['G3', 'left'], ['H3', 'right']]) {
        await pressCell(grid, address);
        const frame = await openAlignment(page, grid);
        await frame.getByRole('combobox', { name: 'Horizontal', exact: true }).selectOption(side);
        await frame.getByRole('spinbutton', { name: 'Indent', exact: true }).fill('60');
        await frame.getByRole('button', { name: 'OK', exact: true }).click();
        await expect(frame).toHaveCount(0);
    }
    await expect(cell(grid, 'H3')).toHaveText(/^#+$/);
    await settled(grid);
    for (const column of ['G', 'H', 'I']) {
        const [above, own] = [await boxOf(cell(grid, `${column}2`)), await boxOf(cell(grid, `${column}3`))];
        expect([own.x, own.width].map(Math.round), `${column}3 under ${column}2`).toEqual([above.x, above.width].map(Math.round));
    }
});

test('SH-216: under the Wrapper\'s Chrome, Format Cells\' Vertical, Indent and Wrap text place the text as they do under the built-in one (ADR-0873, ADR-0410) @blazor', async ({ page }) => {
    await openSheet(page, 'mud');
    const grid = sheet(page);
    await pressCell(grid, 'G3');
    await page.keyboard.type(NOTE);
    await page.keyboard.press('Enter');
    await expect(cell(grid, 'G3')).not.toHaveText('');
    await pressCell(grid, 'G3');
    const frame = await openAlignment(page, grid);
    await frame.getByLabel('Wrap text', { exact: true }).click();
    await frame.getByRole('combobox', { name: 'Vertical', exact: true }).selectOption('top');
    await frame.getByRole('spinbutton', { name: 'Indent', exact: true }).fill('2');
    await frame.getByRole('button', { name: 'OK', exact: true }).click();
    await expect(frame).toHaveCount(0);
    await settled(grid);
    const wrapped = await placed(grid, 'G3');
    expect(wrapped.lines).toBeGreaterThan(3);
    expect(wrapped.height).toBeCloseTo(ROW + PITCH * (wrapped.lines - 1), 1);
    expect(wrapped.past, 'past the cell\'s right padding').toBeLessThanOrEqual(0.5);
    // Its lines stand further in than A3's text does, by two steps of the indent, and none runs past the other edge.
    expect(wrapped.before).toBeGreaterThan((await placed(grid, 'A3')).before + 12);
});
