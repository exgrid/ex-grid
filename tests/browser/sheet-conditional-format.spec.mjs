import { settled, test, expect } from './fixtures.mjs';
import { exactColour, onDevicePixels, painted, paints } from './pixels.mjs';
import { sheet, cell, pressAt } from './sheet-helpers.mjs';

// Conditional formatting with real presses and keys and the browser's own form (ADR-0770), on /workbook?rules=1, whose
// toolbar holds the item, over Claim's Amounts: D2 2480, D3 1737, D4 344.25, each a Formula of its row's Qty and Unit
// cost. What each rule holds on is judged by the shared cases, and what the dialog and the manager take and refuse by
// layer 2 (sheet-conditional-format.test.ts); here, what only a browser shows: that the lists walk and the dialog
// submits by the keys alone, that the look is what the cell is painted with, and that the keyboard is the grid's again.

test.use({ viewport: { width: 1280, height: 1000 } });

const lightRed = 'rgb(255, 199, 206)';
const darkRed = 'rgb(156, 0, 6)';
const noFill = 'rgba(0, 0, 0, 0)';

function popover(page) {
    return page.locator('#workbook .ex-popover');
}

/** Presses the toolbar's item, then a choice of its list by the keys: `down` presses of ↓ from the first, and Enter. */
async function choose(page, down) {
    await pressAt(page.locator('#workbook .ex-sheet-toolbar').getByRole('button', { name: 'Conditional Formatting' }));
    await expect(popover(page).getByRole('menuitemradio', { name: 'Highlight Cells Rules' })).toBeFocused();
    for (let i = 0; i < down; i++) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
}

test('SH-116/SH-117: a rule chosen, written and moved by the keys paints the cells it holds on, follows an edit and is undone (ADR-0770) @behaviour', async ({ page }) => {
    await page.goto('/workbook?rules=1');
    const grid = sheet(page);
    await expect(cell(grid, 'D2')).toHaveText('2480');

    // D2:D4, Highlight Cells Rules, Greater Than…: the dialog's Value has the keyboard, and Enter is the form's OK.
    await pressAt(cell(grid, 'D2'));
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+ArrowDown');
    await choose(page, 0);
    await expect(popover(page).getByRole('menuitemradio', { name: 'Greater Than…' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(popover(page).getByLabel('Applies to')).toHaveValue('D2:D4');
    await expect(popover(page).getByLabel('Value', { exact: true })).toBeFocused();
    await page.keyboard.type('1000');
    await page.keyboard.press('Enter');
    await expect(popover(page)).toHaveCount(0);
    for (const at of ['D2', 'D3']) {
        await expect(cell(grid, at)).toHaveCSS('background-color', lightRed);
        await expect(cell(grid, at)).toHaveCSS('color', darkRed);
    }
    await expect(cell(grid, 'D4')).toHaveCSS('background-color', noFill);

    // A colour scale over the same cells, the first of its list: added first, its Fill wins and the first rule's Font
    // colour stays.
    await choose(page, 3);
    await expect(popover(page).getByRole('menuitemradio', { name: 'Green - Yellow - Red', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(cell(grid, 'D2')).toHaveCSS('background-color', 'rgb(99, 190, 123)');
    await expect(cell(grid, 'D2')).toHaveCSS('color', darkRed);
    await expect(cell(grid, 'D4')).toHaveCSS('background-color', 'rgb(248, 105, 107)');

    // Manage Rules…: ↓ goes to the second rule, Move Up puts it first, and nothing is painted again before OK.
    await choose(page, 8);
    const rows = popover(page).getByRole('option');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(rows.nth(1)).toBeFocused();
    await pressAt(popover(page).getByRole('button', { name: 'Move Up' }));
    await expect(rows.first()).toContainText('Cell Value > 1000');
    await expect(cell(grid, 'D2')).toHaveCSS('background-color', 'rgb(99, 190, 123)');
    await pressAt(popover(page).getByRole('button', { name: 'OK' }));
    await expect(popover(page)).toHaveCount(0);
    await expect(cell(grid, 'D2')).toHaveCSS('background-color', lightRed);
    await expect(cell(grid, 'D4')).toHaveCSS('background-color', 'rgb(248, 105, 107)');

    // The keyboard is the grid's: typed over B4, the quantity takes D4 over 1000 and its look with it.
    await pressAt(cell(grid, 'B4'));
    await page.keyboard.type('90');
    await page.keyboard.press('Enter');
    await expect(cell(grid, 'D4')).toHaveText('3442.5');
    await expect(cell(grid, 'D4')).toHaveCSS('background-color', lightRed);

    // Four steps: the entry, the order, the scale and the first rule.
    for (let i = 0; i < 4; i++) await page.keyboard.press('Control+Z');
    await expect(cell(grid, 'D4')).toHaveText('344.25');
    for (const at of ['D2', 'D3', 'D4']) await expect(cell(grid, at)).toHaveCSS('background-color', noFill);
});

test('SH-117: a rule past the edge of a long list comes into view as the keys go to it, and the page stays where it stands (ADR-0770) @behaviour', async ({ page }) => {
    // Lower than the page, which could scroll too.
    await page.setViewportSize({ width: 1280, height: 640 });
    await page.goto('/workbook?rules=1');
    const grid = sheet(page);
    await pressAt(cell(grid, 'D2'));
    for (let i = 0; i < 12; i++) {
        await choose(page, 3);
        await page.keyboard.press('Enter');
        await expect(popover(page)).toHaveCount(0);
    }
    await choose(page, 8);
    const rows = popover(page).getByRole('option');
    await expect(rows).toHaveCount(12);
    await expect(rows.first()).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight)).toBe(true);
    const stood = await page.evaluate(() => [scrollX, scrollY]);
    // Whole in view, but for the half pixel a scroll offset is rounded by: neither the list nor the popover, which scrolls as
    // well on a Sheet this low, cuts it.
    const whole = { ratio: 0.98 };
    await expect(rows.last()).not.toBeInViewport();
    for (let at = 1; at < 12; at++) {
        await page.keyboard.press('ArrowDown');
        await expect(rows.nth(at)).toBeFocused();
        await expect(rows.nth(at)).toBeInViewport(whole);
    }
    await page.keyboard.press('Home');
    await expect(rows.first()).toBeFocused();
    await expect(rows.first()).toBeInViewport(whole);
    await page.keyboard.press('End');
    await expect(rows.last()).toBeFocused();
    await expect(rows.last()).toBeInViewport(whole);
    expect(await page.evaluate(() => [scrollX, scrollY])).toEqual(stood);
});

/** Where the cell's text is painted, in page pixels: the glyphs' box and not the cell's. */
function textBox(target) {
    return target.evaluate((element) => {
        const range = document.createRange();
        const text = [...element.childNodes].find((node) => node.nodeType === Node.TEXT_NODE);
        if (text === undefined) throw new Error('The cell paints no text.');
        range.selectNodeContents(text);
        const { left, right } = range.getBoundingClientRect();
        return { left, right };
    });
}

test('SH-125/DC-70/DC-71: a Data Bar and an Icon Set chosen by the keys are painted behind and beside the numbers, and follow an edit (ADR-0771, ADR-0772) @behaviour', async ({ page }) => {
    await page.goto('/workbook?rules=1');
    const grid = sheet(page);
    await expect(cell(grid, 'D2')).toHaveText('2480');
    await pressAt(cell(grid, 'D2'));
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+ArrowDown');

    // Data Bars, the seventh of its list, the first of the solid ones: 0 to 2480 is the width inside the inset.
    await choose(page, 2);
    await expect(popover(page).getByRole('menuitemradio', { name: 'Blue Data Bar', exact: true }).first()).toBeFocused();
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(popover(page)).toHaveCount(0);
    await pressAt(cell(grid, 'A1'));

    // Read along the row beneath the digits, where nothing but the bar and the cell's ground is painted.
    const blue = await exactColour(page, 'rgb(99, 142, 198)');
    const barShare = async (at) => {
        const box = await onDevicePixels(page, cell(grid, at));
        const picture = await painted(page, box);
        const line = picture.across(box.y + box.height - 4, box.x + 2, box.x + box.width - 3);
        const covered = line.filter((pixel) => paints(pixel, blue)).length;
        expect(line.slice(0, covered).every((pixel) => paints(pixel, blue)), 'the bar is one run from the cell\'s left').toBe(true);
        return covered / line.length;
    };
    expect(await barShare('D2')).toBeCloseTo(1, 1);
    expect(await barShare('D3')).toBeCloseTo(1737 / 2480, 1);
    expect(await barShare('D4')).toBeCloseTo(344.25 / 2480, 1);

    // The number is over its bar and not under it: ink of the text's black stands in the bar's box.
    const over = await onDevicePixels(page, cell(grid, 'D2'));
    const middle = (await painted(page, over)).across(over.y + (over.height / 2), over.x + 4, over.x + over.width - 4);
    expect(middle.some((pixel) => pixel.every((channel) => channel < 90)), 'the digits are painted over the bar').toBe(true);

    // Icon Sets, the first of its list: 3 Arrows, beside the number and clear of it, told with it.
    await pressAt(cell(grid, 'D2'));
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+ArrowDown');
    await choose(page, 4);
    await page.keyboard.press('Enter');
    await expect(popover(page)).toHaveCount(0);
    await expect(cell(grid, 'D2')).toHaveAccessibleName('2480, green up arrow');
    await expect(cell(grid, 'D3')).toHaveAccessibleName('1737, yellow side arrow');
    await expect(cell(grid, 'D4')).toHaveAccessibleName('344.25, red down arrow');
    for (const at of ['D2', 'D3', 'D4']) {
        const icon = await cell(grid, at).locator('.ex-cell-icon').boundingBox();
        const text = await textBox(cell(grid, at));
        expect(icon.x + icon.width, `${at}'s icon ends before its number begins`).toBeLessThanOrEqual(text.left);
    }

    // An edit moves every bar and icon of the rules: D4 is 3442.5, the longest, and D3 falls to the lowest step.
    await pressAt(cell(grid, 'B4'));
    await page.keyboard.type('90');
    await page.keyboard.press('Enter');
    await expect(cell(grid, 'D4')).toHaveAccessibleName('3442.5, green up arrow');
    await expect(cell(grid, 'D3')).toHaveAccessibleName('1737, red down arrow');
    expect(await barShare('D4')).toBeCloseTo(1, 1);
    expect(await barShare('D3')).toBeCloseTo(1737 / 3442.5, 1);
});

test('DC-70: a Data Bar thins out over its cell\'s own Fill, which shows past its end (ADR-0771) @behaviour', async ({ page }) => {
    await page.goto('/workbook?rules=1');
    const grid = sheet(page);
    await expect(cell(grid, 'D3')).toHaveText('1737');
    await pressAt(cell(grid, 'D2'));
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+ArrowDown');
    // The toolbar's Fill is Excel's yellow. The first of the Data Bars is the blue gradient.
    await pressAt(page.locator('#workbook .ex-sheet-toolbar').getByRole('button', { name: 'Fill Colour', exact: true }));
    await choose(page, 2);
    await page.keyboard.press('Enter');
    await expect(popover(page)).toHaveCount(0);
    await pressAt(cell(grid, 'A1'));
    await settled(grid);

    const yellow = await exactColour(page, 'rgb(255, 255, 0)');
    const box = await onDevicePixels(page, cell(grid, 'D3'));
    // Between the bar's outline, which this one has, and the digits.
    const line = (await painted(page, box)).across(box.y + 4, box.x + 2, box.x + box.width - 3);
    const at = (share) => line[Math.round(share * (line.length - 1))];
    const end = 1737 / 2480;
    // Blue at its beginning, nearer the Fill all the way to its end, and the Fill alone past it.
    const blueOf = [0.05, 0.2, 0.4, 0.6].map((share) => at(share * end / 0.65)[2]);
    expect(blueOf[0], `the bar begins blue: ${line[3]}`).toBeGreaterThan(150);
    expect(blueOf.every((value, i) => i === 0 || value < blueOf[i - 1]), `it thins out: ${blueOf}`).toBe(true);
    expect(paints(at(end + 0.05), yellow), `past the bar the Fill shows: ${at(end + 0.05)}`).toBe(true);
    expect(paints(at(0.98), yellow)).toBe(true);
});
