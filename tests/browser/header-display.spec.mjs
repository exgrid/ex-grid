import { test, expect, settled, setTicked } from './fixtures.mjs';
import { painted } from './pixels.mjs';

// The Header Display against /header-display (ADR-0500): a compact header gives the column menu's ▾ and the marks of
// the column's Sort and Filter one Header Box inside the cell's padding. What a header is charged and what a press
// means are judged without a browser (grid-header-display.test.ts, the shared metric cases). Here is what only a
// layout and a real pointer show: that the room charged is the room the stylesheet keeps, so no label lies under the
// box or is cut; that a press on the box and a click beside it land on different things; that the marks are painted;
// and that nothing a column comes to hold moves a column on screen. A standard header paints a filtered column's ▾
// as the same funnel (ADR-0501), and that picture, beside the Sort's own mark, is a browser's to show too. So is the
// box a header with no ▾ takes for the funnel (ADR-0502): that the room charged for it is the room the stylesheet
// keeps, and that a press on it is the header's. And so is a label cut short of the ▾ (ADR-1030): where the browser
// paints its ellipsis is known to a picture alone.

const WIDE = { width: 1600, height: 1000 };

// The columns whose header, not their values, decides an Auto width on the page, by label.
const HEADER_DECIDED = ['ID', 'CCY', 'Tenor', 'Qty', 'Live', 'Rate', 'DV01'];

const gridIn = (page, id) => page.locator(`#${id} .ex-grid`);

const header = (grid, label) => grid.locator('.ex-header-cell', { hasText: new RegExp(`^${label.replace(/[()]/g, '\\$&')}$`) });

/** Each header's painted width, by its label. */
const widthsOf = (grid) => grid.evaluate((root) => Object.fromEntries(
    [...root.querySelectorAll('.ex-header-cell')].map((cell) => [cell.firstChild.textContent, cell.getBoundingClientRect().width])));

/** What a header's layout says of its label: whether it is cut, and how far its last glyph ends before the Header Box
 * begins, which is negative where the label lies under the box. */
const labelOf = (cell) => cell.evaluate((el) => {
    const range = document.createRange();
    const label = el.querySelector('.ex-header-label');
    range.selectNodeContents(label);
    const box = el.querySelector('.ex-menu-button, .ex-header-state, .ex-header-button');
    return {
        cut: label.scrollWidth > label.clientWidth,
        clearOfBox: box.getBoundingClientRect().left - range.getBoundingClientRect().right,
    };
});

/** What the Header Box of a header paints: the picture of a state, or the ▾ of none. */
const boxOf = (cell) => cell.locator('.ex-menu-button').evaluate((button) => {
    const after = getComputedStyle(button, '::after');
    return { picture: after.maskImage !== 'none', glyph: after.content, strength: after.opacity };
});

/** The Sort's own mark, which a standard header paints after its label. */
const sortMarkOf = (cell) => cell.locator('.ex-header-label').evaluate((label) => getComputedStyle(label, '::after').content);

async function open(page) {
    await page.setViewportSize(WIDE);
    await page.goto('/header-display');
    for (const id of ['held-grid', 'standard-grid', 'compact-grid']) {
        await expect(gridIn(page, id).locator('.ex-row').first()).toBeVisible();
        // A header band painted before the widths are all told is built again once they are (ADR-0220).
        await settled(gridIn(page, id));
    }
}

test('FN-12g: a compact header\'s Auto width is the standard one\'s less 28px where the header decides, and no label is cut or lies under its box (ADR-0500) @behaviour', async ({ page }) => {
    await open(page);
    const standard = await widthsOf(gridIn(page, 'standard-grid'));
    const compact = await widthsOf(gridIn(page, 'compact-grid'));

    // A column edge is drawn on a Device Pixel, so a painted width is within one of the width charged.
    for (const label of HEADER_DECIDED) {
        expect(standard[label] - compact[label], label).toBeGreaterThan(27);
        expect(standard[label] - compact[label], label).toBeLessThan(29);
    }
    for (const label of Object.keys(compact)) {
        const read = await labelOf(header(gridIn(page, 'compact-grid'), label));
        expect(read.cut, `${label} is cut`).toBe(false);
        expect(read.clearOfBox, `${label} lies under its box`).toBeGreaterThanOrEqual(0);
    }
});

test('FN-12f: under a compact header a click sorts and a press on the box opens the menu, the box paints the Sort and the Filter, and no width moves (ADR-0500) @behaviour', async ({ page }) => {
    await open(page);
    const grid = gridIn(page, 'held-grid');
    const declared = await widthsOf(grid);

    await page.locator('#header-display-compact').click();
    await expect(grid.locator('.ex-header')).toHaveAttribute('data-ex-header-display', 'compact');
    await settled(grid);
    // FN-12h: a width somebody set stands, and none is reported.
    expect(await widthsOf(grid)).toEqual(declared);
    await expect(page.locator('#width-status')).toHaveText('Changes:');
    expect(await boxOf(header(grid, 'CCY'))).toEqual({ picture: false, glyph: '"▾"', strength: '0.55' });

    // A click on the header, beside the box, is the header's: it sorts.
    const tenor = header(grid, 'Tenor');
    const cell = await tenor.boundingBox();
    await page.mouse.click(cell.x + 12, cell.y + (cell.height / 2));
    await expect(page.locator('#sort-status')).toHaveText('Sorts: Tenor ascending');
    await expect(tenor).toHaveAttribute('aria-sort', 'ascending');
    expect(await boxOf(tenor)).toEqual({ picture: true, glyph: '""', strength: '1' });

    // A press on the box is the menu's, whatever the box shows: nothing is sorted by it.
    const box = await tenor.locator('.ex-menu-button').boundingBox();
    await page.mouse.click(box.x + (box.width / 2), box.y + (box.height / 2));
    const popover = grid.locator('.ex-popover');
    await expect(popover.locator('[role=menuitem]').first()).toBeVisible();
    await expect(page.locator('#sort-status')).toHaveText('Sorts: Tenor ascending');
    expect(await widthsOf(grid), 'an open menu moves no column').toEqual(declared);

    // Filtered from that menu, the column says so in its box and in the button's name.
    await setTicked(popover.locator('.ex-popover-list label input[type=checkbox]').first(), false);
    await popover.locator('.ex-popover-actions button', { hasText: 'OK' }).click();
    await expect(page.locator('#filter-status')).toHaveText('Filtered: Tenor');
    await expect(tenor).toHaveAttribute('data-ex-filtered', '');
    await expect(tenor.locator('.ex-menu-button')).toHaveAccessibleName('Column menu, filtered');
    expect(await boxOf(tenor)).toEqual({ picture: true, glyph: '""', strength: '1' });

    // The pointer rests on another header, and the grid has painted all it owes before the widths are read.
    await header(grid, 'CCY').hover({ force: true });
    await settled(grid);
    expect(await widthsOf(grid), 'a Sort, a Filter and a pointer move no column').toEqual(declared);
});

test('FN-12i: a standard header paints a filtered column\'s ▾ as the funnel, beside the Sort\'s own mark, and no width moves (ADR-0501) @behaviour', async ({ page }) => {
    await open(page);
    const grid = gridIn(page, 'held-grid');
    const declared = await widthsOf(grid);
    await expect(grid.locator('.ex-header')).not.toHaveAttribute('data-ex-header-display');
    const tenor = header(grid, 'Tenor');
    expect(await boxOf(tenor)).toEqual({ picture: false, glyph: '"▾"', strength: '0.55' });

    // Sorted first, so the standard header's two boxes are both in use once the Filter is set.
    const cell = await tenor.boundingBox();
    await page.mouse.click(cell.x + 12, cell.y + (cell.height / 2));
    await expect(page.locator('#sort-status')).toHaveText('Sorts: Tenor ascending');

    const box = await tenor.locator('.ex-menu-button').boundingBox();
    await page.mouse.click(box.x + (box.width / 2), box.y + (box.height / 2));
    const popover = grid.locator('.ex-popover');
    await setTicked(popover.locator('.ex-popover-list label input[type=checkbox]').first(), false);
    await popover.locator('.ex-popover-actions button', { hasText: 'OK' }).click();
    await expect(page.locator('#filter-status')).toHaveText('Filtered: Tenor');

    // The ▾ is the funnel, at full strength, in the box it had; the Sort keeps its own mark after the label.
    await expect(tenor.locator('.ex-menu-button')).toHaveAccessibleName('Column menu, filtered');
    expect(await boxOf(tenor)).toEqual({ picture: true, glyph: '""', strength: '1' });
    expect(await sortMarkOf(tenor)).toBe('"▲"');
    expect(await tenor.locator('.ex-menu-button').boundingBox(), 'the box is where it was').toEqual(box);
    // A column that is not filtered keeps its ▾.
    expect(await boxOf(header(grid, 'CCY'))).toEqual({ picture: false, glyph: '"▾"', strength: '0.55' });
    await settled(grid);
    expect(await widthsOf(grid), 'a Filter moves no column').toEqual(declared);
    await expect(page.locator('#width-status')).toHaveText('Changes:');
});

test('FN-12j: with the column menu hidden a filtered column\'s standard header takes a box for the funnel, charged to its Auto width while it shows, and a press on it is the header\'s (ADR-0502) @behaviour', async ({ page }) => {
    await open(page);
    // The React host's page alone has this grid: the box and its charge are the Script Core's, judged once.
    const grid = gridIn(page, 'menuless-grid');
    await expect(grid.locator('.ex-row').first()).toBeVisible();
    await settled(grid);
    const before = await widthsOf(grid);
    const ccy = header(grid, 'CCY');
    await expect(grid.locator('.ex-menu-button, .ex-header-state')).toHaveCount(0);

    // Filtered from the page, which is the only place this grid can be filtered from.
    await page.locator('#menuless-filter').click();
    await expect(page.locator('#menuless-filter-status')).toHaveText('Filtered: Ccy');
    const mark = ccy.locator('.ex-header-state');
    await expect(mark).toHaveAccessibleName('Filtered');
    await settled(grid);

    // The funnel is painted at full strength in the box the ▾ would have: 16px wide, 6px from the cell's edge.
    const after = await mark.evaluate((el) => {
        const painted = getComputedStyle(el, '::after');
        return { picture: painted.maskImage !== 'none', strength: painted.opacity };
    });
    expect(after).toEqual({ picture: true, strength: '1' });
    const [cell, box] = [await ccy.boundingBox(), await mark.boundingBox()];
    expect(box.width).toBe(16);
    expect(cell.x + cell.width - (box.x + box.width)).toBeCloseTo(6, 1);

    // Its column, which its header decides, is the band wider, the label whole and clear of the box; no other moves.
    const filtered = await widthsOf(grid);
    expect(filtered.CCY - before.CCY).toBeGreaterThan(21);
    expect(filtered.CCY - before.CCY).toBeLessThan(23);
    expect({ ...filtered, CCY: before.CCY }).toEqual(before);
    const label = await labelOf(ccy);
    expect(label.cut, 'CCY is cut').toBe(false);
    expect(label.clearOfBox, 'CCY lies under its box').toBeGreaterThanOrEqual(0);

    // The box takes no pointer: a click on it is the header's, and sorts. The Sort keeps its own mark beside it.
    await page.mouse.click(box.x + (box.width / 2), box.y + (box.height / 2));
    await expect(page.locator('#menuless-sort-status')).toHaveText('Sorts: Ccy ascending');
    await settled(grid);
    expect(await sortMarkOf(ccy)).toBe('"▲"');
    expect((await labelOf(ccy)).cut, 'CCY is cut once sorted').toBe(false);
    expect(await widthsOf(grid), 'a Sort moves no column').toEqual(filtered);

    // Cleared, the header gives the band back and is the width it was.
    await page.locator('#menuless-clear').click();
    await expect(page.locator('#menuless-filter-status')).toHaveText('Filtered: none');
    await expect(mark).toHaveCount(0);
    await settled(grid);
    expect(await widthsOf(grid)).toEqual(before);
});

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

test('FN-12n: a label cut short in a narrow column is never painted over the ▾ or a button of the page\'s own, under either display (ADR-1030, ADR-0911) @behaviour', async ({ page }) => {
    await open(page);
    for (const display of ['standard', 'compact']) {
        await page.locator(`#header-display-${display}`).click();
        await expect(page.locator('#header-display-status')).toHaveText(`Display: ${display}`);
        for (const [id, button] of [['cover-grid', '.ex-menu-button'], ['cover-button-grid', '.ex-header-button']]) {
            const grid = gridIn(page, id);
            // The buttons stand at the page's top, and the grids far below them.
            await grid.scrollIntoViewIfNeeded();
            await settled(grid);
            /** The button's box as painted, a line of pixels after another: the same in every header where nothing but the button lies in it. */
            const boxPainted = async (label) => {
                const { x, y, width, height } = await header(grid, label).locator(button).boundingBox();
                const picture = await painted(page, { x, y, width, height });
                return Array.from({ length: Math.floor(height) }, (_, line) => picture.across(y + line, x, x + width - 1).join(' '));
            };
            // Name is wide, so its button stands alone in its box.
            const alone = await boxPainted('Name');
            for (const day of DAYS) {
                const read = await labelOf(header(grid, day));
                expect(read.cut, `${day} is cut, ${display}, ${id}`).toBe(true);
                expect(await boxPainted(day), `${day}'s button is painted as Name's is, ${display}, ${id}`).toEqual(alone);
            }
        }
    }
});

test('FN-12m: a column that leaves its own menu out has no ▾ and gives its room to its label, the others keep theirs, and Alt+↓ opens nothing on it (ADR-1030) @behaviour', async ({ page }) => {
    await open(page);
    const grid = gridIn(page, 'cover-menuless-grid');
    await grid.scrollIntoViewIfNeeded();
    await settled(grid);
    await expect(grid.locator('.ex-header-cell:has(.ex-menu-button)')).toHaveText(['Name', 'Trades']);
    // The room, and not whether the name fits it: that is the font's, and 46px are few enough for one font and not for another.
    const roomOf = (of, day) => header(of, day).locator('.ex-header-label').evaluate((label) => {
        const { paddingLeft, paddingRight } = getComputedStyle(label);
        return label.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
    });
    for (const day of DAYS) {
        const [without, beside] = [await roomOf(grid, day), await roomOf(gridIn(page, 'cover-grid'), day)];
        expect(without - beside, `the room ${day} has of the ▾`).toBe(22);
    }

    const place = await header(grid, 'Mon').boundingBox();
    const scrolled = await page.evaluate(() => scrollY);
    await page.mouse.click(place.x + (place.width / 2), place.y + (place.height * 1.5));
    await page.keyboard.press('Alt+ArrowDown');
    // Taken all the same, so the page stands where it was (KB-28), and the next key is answered as ever.
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Alt+ArrowDown');
    await expect(grid.locator('.ex-popover')).toHaveCount(1);
    await expect(grid.locator('.ex-popover')).toHaveAccessibleName('Name');
    expect(await page.evaluate(() => scrollY)).toBe(scrolled);
});

// What a header is charged and what it paints are the Script Core's, judged above on the React host. Blazor's own
// part is the crossing: a parameter that changes is an update of the grid that stands, never another grid, and
// raises no event in .NET.
test('FN-12h: Blazor\'s HeaderDisplay, changed, is taken by the grid that stands, and .NET hears no width (ADR-0500) @blazor', async ({ page }) => {
    await open(page);
    const grid = gridIn(page, 'held-grid');
    const root = await grid.elementHandle();

    await page.locator('#header-display-compact').click();
    await expect(page.locator('#header-display-status')).toHaveText('Display: compact');
    await expect(grid.locator('.ex-header')).toHaveAttribute('data-ex-header-display', 'compact');
    await settled(grid);
    expect(await root.evaluate((el) => el.isConnected), 'the grid that stood is the grid that stands').toBe(true);
    await expect(page.locator('#width-status')).toHaveText('Changes:');

    await page.locator('#header-display-standard').click();
    await expect(page.locator('#header-display-status')).toHaveText('Display: standard');
    await expect(grid.locator('.ex-header')).not.toHaveAttribute('data-ex-header-display');
    await settled(grid);
    expect(await root.evaluate((el) => el.isConnected), 'and back').toBe(true);
    await expect(page.locator('#width-status')).toHaveText('Changes:');
});
