import { readFileSync } from 'node:fs';
import { test, expect, alterPage, settled } from './fixtures.mjs';
import { sheet, openSheet, cell, pressCell, boxOf } from './sheet-helpers.mjs';

// Cells in fonts of their own in a Sheet (ADR-0875), on /sheet, whose cells right of column F are empty. Which widths judge
// a cell, what grows a row, the Toolbar Items and what a file holds are layer 1's and 2's (grid-cell-fonts.test.ts,
// sheet-fonts.test.ts, the shared cases), over glyph widths made up for them; here, what only a browser shows: that the
// widths and heights the core took are those of the font the browser paints, and that the boxes of Format Cells take a
// name and a size under each Chrome.

test.use({ viewport: { width: 1280, height: 1000 } });

// A row of the page's Density: 28 px, its text 14 px for the 11 points of the Normal Font.
const ROW = 28;
const PX = 14 / 11;
const PITCH = 1.4;

/** The font a cell is painted in, and where its text stands in it: over its edges, and past its padding on each side.
 * `narrower` is what a number falls short of its charge by, in the fonts the machine has: each character at the widest of
 * its class, digits or separators, at a regular cell's heaviest weight. A sign of the class that the typeface lacks, as
 * Liberation Mono lacks the rupee's, is painted from the fallback and counts at that width (ADR-0016, ADR-0630). */
const painted = (grid, address) => cell(grid, address).evaluate((element) => {
    const style = getComputedStyle(element);
    const box = element.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(element);
    const text = range.getBoundingClientRect();
    const shown = element.textContent;
    const signs = document.createElement('span');
    signs.style.fontWeight = '600';
    element.append(signs);
    const widest = (glyphs) => Math.max(...Array.from(glyphs, (glyph) => {
        signs.textContent = glyph.repeat(64);
        return signs.getBoundingClientRect().width / 64;
    }));
    const [digit, separator] = [widest('0123456789$£¥₹₺₫E'), widest('.,()/:')];
    const charged = Array.from(shown, (character) => (/\d/.test(character) ? digit : separator)).reduce((sum, px) => sum + px, 0);
    signs.remove();
    return {
        narrower: charged - text.width,
        size: parseFloat(style.fontSize), family: style.fontFamily, spacing: style.letterSpacing, height: box.height, text: shown,
        above: text.top - box.top, below: box.bottom - text.bottom,
        spare: box.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - text.width,
    };
});

/** Types `text` into `address` and comes back to it. */
async function write(page, grid, address, text) {
    await pressCell(grid, address);
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
    await expect(cell(grid, address)).not.toHaveText('');
    await pressCell(grid, address);
}

/** Sets the Focus cell's typeface and size in Format Cells: a string is typed, `{ listed }` picked from the box's list.
 * `isHeld` says that the test holds the typeface's file back, so there is no waiting for the faces here. */
async function setFont(page, grid, { name, size, isHeld = false }) {
    await page.locator('#sheet-format-cells').click();
    const frame = grid.locator('.ex-popover-consumer');
    await expect(frame).toBeVisible();
    await frame.getByRole('tab', { name: 'Font', exact: true }).click();
    for (const [box, list, value] of [['Font', 'Fonts', name], ['Size', 'Sizes', size]]) {
        if (value === undefined) continue;
        if (typeof value === 'string') await frame.getByRole('textbox', { name: box, exact: true }).fill(value);
        else await frame.getByRole('listbox', { name: list, exact: true }).selectOption(value.listed);
        await expect(frame.getByRole('textbox', { name: box, exact: true })).toHaveValue(typeof value === 'string' ? value : value.listed);
    }
    await frame.getByRole('button', { name: 'OK', exact: true }).click();
    await expect(frame).toHaveCount(0);
    // Reading the typeface's widths asks for faces of the page's own fonts, for the signs it lacks, and the grid is drawn
    // again as they arrive (ADR-0630), after it said it had settled: a cell found before that is no longer in the page.
    if (!isHeld) await page.evaluate(() => document.fonts.ready);
    await settled(grid);
}

test('SH-224: a title of 28 points stands whole in a row that grew to it, the Row Heading as tall, and an undo gives the row its height back (ADR-0875) @behaviour', async ({ page }) => {
    await openSheet(page);
    const grid = sheet(page);
    await write(page, grid, 'G3', 'Quarterly trades');
    await setFont(page, grid, { size: '28' });
    const title = await painted(grid, 'G3');
    expect(title.size).toBeCloseTo(28 * PX, 1);
    expect(title.height).toBeGreaterThanOrEqual(28 * PX * PITCH + 4);
    expect(title.height).toBeLessThan(28 * PX * PITCH + 6);
    expect(Math.min(title.above, title.below), 'past the row').toBeGreaterThanOrEqual(0);
    const heading = grid.locator('.ex-row-heading').filter({ hasText: /^3$/ }).first();
    expect((await boxOf(heading)).height).toBeCloseTo(title.height, 1);
    // Text of the page's own font in the same row stands at its bottom, as Excel's does.
    expect((await painted(grid, 'A3')).below).toBeLessThan(ROW / 2);
    await page.keyboard.press('ControlOrMeta+Z');
    await expect.poll(async () => (await boxOf(cell(grid, 'G3'))).height).toBeCloseTo(ROW, 1);
});

test('SH-224: a web font that arrives after a number was set in it widens the number\'s column once more, and one undo takes back the font and both widths (ADR-0875 section 3) @behaviour', async ({ page }) => {
    // The face's file is on its way until the test lets it come. It is half as wide again as its letters, so the number
    // that fits in the font painted meanwhile does not fit in it.
    let arrive;
    const sent = new Promise((resolve) => { arrive = resolve; });
    await page.route('**/late-wide.woff2', async (route) => {
        await sent;
        await route.fulfill({ contentType: 'font/woff2', body: readFileSync(new URL('../../dotnet/samples/ExGrid.DemoPages/wwwroot/fonts/roboto/roboto-latin.woff2', import.meta.url)) });
    });
    await openSheet(page);
    await alterPage(page, () => {
        const style = document.createElement('style');
        style.textContent = '@font-face { font-family: "Late Wide"; src: url("/late-wide.woff2") format("woff2"); font-display: swap; size-adjust: 150%; }';
        document.head.append(style);
        return () => { style.remove(); };
    });
    const grid = sheet(page);
    await write(page, grid, 'G3', '1,234,567.25');
    // Found and measured in one step: a render between the two may paint the row anew.
    const width = () => cell(grid, 'G3').evaluate((element) => element.getBoundingClientRect().width);
    const before = await width();
    await setFont(page, grid, { name: 'Late Wide', isHeld: true });
    await expect(cell(grid, 'G3')).toHaveText('1,234,567.25');
    const meanwhile = await width();

    arrive();
    await expect.poll(width).toBeGreaterThan(meanwhile);
    await page.evaluate(() => document.fonts.ready);
    await settled(grid);
    const number = await painted(grid, 'G3');
    expect(number.family).toMatch(/^"?Late Wide"?,/);
    expect(number.text, 'whole, in the face that arrived').toBe('1,234,567.25');
    expect(number.spare, 'the room left beside the digits').toBeGreaterThanOrEqual(-0.5);
    expect(number.spare, 'past what its characters are charged').toBeLessThan(number.narrower + PX * 11);

    await page.keyboard.press('ControlOrMeta+Z');
    await expect.poll(width).toBeCloseTo(before, 1);
    expect((await painted(grid, 'G3')).family).not.toContain('Late Wide');
});

for (const [chrome, host] of [['builtin', '@behaviour'], ['mud', '@blazor']]) {
    test(`SH-224/SH-225: a typeface picked from its list and a size typed in Format Cells paint a number in them, its column as wide as that font's own digits need and no wider, under the ${chrome} Chrome (ADR-0875, ADR-0016) ${host}`, async ({ page }) => {
        await openSheet(page, chrome);
        const grid = sheet(page);
        await write(page, grid, 'G3', '12,345,678.25');
        // The signs Courier New lacks are painted in the page's own faces, which the browser fetches once a sign asks for them.
        // They are here before the widths are read: a column only grows, so one charged by a wider stand-in stays as wide.
        await cell(grid, 'G3').evaluate((element) => {
            const { fontFamily } = getComputedStyle(element);
            return Promise.all([400, 600, 700].map((weight) => document.fonts.load(`${weight} 16px ${fontFamily}`, '0123456789$£¥₹₺₫E.,()/:')));
        });
        await settled(grid);
        await setFont(page, grid, { name: { listed: 'Courier New' }, size: '19.5' });
        const number = await painted(grid, 'G3');
        expect(number.family).toMatch(/^"?Courier New"?,/);
        expect(number.size).toBeCloseTo(19.5 * PX, 1);
        // MudBlazor's page spaces its letters, and no width counts that.
        expect(number.spacing).toBe('normal');
        // Whole, where digits charged by the page's own font would have left it `####` or cut.
        expect(number.text).toBe('12,345,678.25');
        expect(number.spare, 'the room left beside the digits').toBeGreaterThanOrEqual(-0.5);
        // The column is rounded up twice, to a pixel and to a width in characters.
        expect(number.spare, 'past what its characters are charged').toBeLessThan(number.narrower + 4);
        expect(Math.min(number.above, number.below), 'past the row').toBeGreaterThanOrEqual(-0.5);
    });
}
