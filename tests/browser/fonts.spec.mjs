import { test, expect, settled } from './fixtures.mjs';

// Grids given a font against /fonts (ADR-0630): the browser measures each font once per document, and a grid judges
// #### by the widths of the font it paints. Which glyphs are read, how a reading becomes widths and that a Font Key is
// read once per document are judged without a browser (measured-font.test.ts, grid-font.test.ts). Here is what only a
// layout shows: that the grid paints the font it was given, that an amount it shows whole fits the room the cell keeps
// at that size, so a wider font never paints a figure cut or overflowing, and that grids at two sizes stand on one
// page, each by its own font, the 16px one in a container that spaces its letters, which a grid given a font does not
// take, as its font was not read so. Last, that ExSheet and ExPivot, given a font at a size no Density has, size their
// columns and judge #### by it too (ADR-0630's note of 2026-12-18, issue #637).

const WIDE = { width: 1400, height: 1900 };

const gridIn = (page, id) => page.locator(`#${id} .ex-grid`);

/** What each figure cell (by default the Amount column's) paints: its font size, whether it is hashed, and its text's
 * painted width against the room its padding leaves. */
const amountsOf = (grid, cells = '[aria-colindex="2"]') => grid.evaluate((root, selector) => [...root.querySelectorAll(`.ex-row [role="gridcell"]${selector}`)].map((cell) => {
    const style = getComputedStyle(cell);
    const range = document.createRange();
    range.selectNodeContents(cell);
    // What the value would paint whole: its text laid out in a copy of the cell, beside it, then taken away.
    const probe = cell.cloneNode(false);
    probe.removeAttribute('id');
    probe.textContent = cell.getAttribute('aria-label') ?? cell.textContent;
    cell.after(probe);
    const whole = document.createRange();
    whole.selectNodeContents(probe);
    const wholeWidth = whole.getBoundingClientRect().width;
    probe.remove();
    return {
        text: cell.getAttribute('aria-label') ?? cell.textContent,
        hashed: cell.querySelector('.ex-hashes') !== null,
        fontSize: Number.parseFloat(style.fontSize),
        letterSpacing: style.letterSpacing,
        painted: range.getBoundingClientRect().width,
        wholeWidth,
        room: cell.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight),
        overflows: cell.scrollWidth > cell.clientWidth,
    };
}), cells);

/** Every figure is painted at the font's size, unspaced, and fits its cell whole or is hashed. */
function expectWholeFiguresFit(figures, sizePx) {
    for (const a of figures) {
        expect(a.fontSize, `${a.text} is painted at the font given`).toBe(sizePx);
        expect(a.letterSpacing, `${a.text} is spaced as its font was not read`).toBe('normal');
        expect(a.overflows, `${a.text} overflows`).toBe(false);
        if (!a.hashed) expect(a.painted, `${a.text} at ${String(sizePx)}px`).toBeLessThanOrEqual(a.room);
    }
}

/** Every amount the grid shows whole fits its cell, and the amounts it hashes are the longest ones. */
function expectWholeAmountsFit(amounts, sizePx, filled = 0.9) {
    expect(amounts.length, 'every row is painted').toBe(30);
    expectWholeFiguresFit(amounts, sizePx);
    const whole = amounts.filter((a) => !a.hashed).map((a) => a.text.length);
    const hashed = amounts.filter((a) => a.hashed).map((a) => a.text.length);
    expect(whole.length, 'some amounts fit').toBeGreaterThan(0);
    expect(hashed.length, 'some amounts do not').toBeGreaterThan(0);
    expect(Math.max(...whole), 'only the longest amounts are hashed').toBeLessThanOrEqual(Math.min(...hashed));
    // Not early: the shortest amount hashed would have filled nine tenths of its room. The estimate is over by
    // design, the digit class charging each of its glyphs its widest member (ADR-0016): where a face's currency
    // signs are wider than its digits, a figure is hashed a little before it overflows (CI's Linux face at 11px:
    // -123456789012 is 87.95px in a 95px room). A font measured at the wrong size or family is hashed far earlier.
    const shortest = amounts.filter((a) => a.hashed).toSorted((x, y) => x.text.length - y.text.length)[0];
    expect(shortest.wholeWidth, `${shortest.text} is hashed early`).toBeGreaterThan(shortest.room * filled);
}

async function open(page) {
    await page.setViewportSize(WIDE);
    await page.goto('/fonts');
    for (const id of ['font-sized', 'font-small', 'font-large']) {
        await expect(gridIn(page, id).locator('.ex-row').first()).toBeVisible();
        await settled(gridIn(page, id));
    }
}

test('FN-12k: a grid given a font paints it, and every amount it shows whole fits at 11, 13 and 18px (ADR-0630) @behaviour', async ({ page }) => {
    await open(page);
    const grid = gridIn(page, 'font-sized');
    const hashedAt = {};
    for (const px of [11, 13, 18]) {
        await page.locator(`#font-${String(px)}`).click();
        await expect(page.locator('#font-status')).toHaveText(`Font: ${String(px)}px`);
        await settled(grid);
        const amounts = await amountsOf(grid);
        expectWholeAmountsFit(amounts, px);
        hashedAt[px] = amounts.filter((a) => a.hashed).length;
    }
    // A larger font fits fewer digits in the same column.
    expect(hashedAt[11]).toBeLessThan(hashedAt[13]);
    expect(hashedAt[13]).toBeLessThan(hashedAt[18]);
});

test('FN-12k: grids at 12px and 16px stand on one page, each judging #### by its own font (ADR-0630) @behaviour', async ({ page }) => {
    await open(page);
    const small = await amountsOf(gridIn(page, 'font-small'));
    const large = await amountsOf(gridIn(page, 'font-large'));
    expectWholeAmountsFit(small, 12);
    expectWholeAmountsFit(large, 16);
    expect(small.filter((a) => a.hashed).length).toBeLessThan(large.filter((a) => a.hashed).length);
});

test('FN-12k: a web face that arrives after the first paint is measured again, and #### follows the face painted (ADR-0630) @behaviour', async ({ page, browserName }) => {
    await open(page);
    const grid = gridIn(page, 'font-web');
    await settled(grid);
    const before = await amountsOf(grid);
    expectWholeAmountsFit(before, 16);
    await page.locator('#font-web-load').click();
    await expect(page.locator('#font-web-status')).toHaveText('Face: loaded');
    // The face is 40% wider than the fallback: the grid has measured it once it hashes more.
    const hashedBefore = before.filter((a) => a.hashed).length;
    await expect.poll(async () => (await amountsOf(grid)).filter((a) => a.hashed).length).toBeGreaterThan(hashedBefore);
    await settled(grid);
    // The face has no bold of its own, and Firefox alone makes the one it draws instead wider, by half a pixel a glyph,
    // which the estimate, over every weight a cell may be painted in, charges.
    expectWholeAmountsFit(await amountsOf(grid), 16, browserName === 'firefox' ? 0.85 : 0.9);
});

test('FN-12k: ExSheet and ExPivot given 18px size their columns by it, and every figure shown whole fits (ADR-0630, #637) @behaviour', async ({ page }) => {
    await open(page);
    // The sheet's column A holds the amounts of the grids above, in Excel's default column, which is measured in the
    // font's own characters: the shorter ones fit whole at 18px, and the longest are hashed, not cut.
    const sheet = gridIn(page, 'font-sheet');
    await expect(sheet.locator('.ex-row').first()).toBeVisible();
    await settled(sheet);
    expectWholeAmountsFit(await amountsOf(sheet, '[aria-colindex="1"]'), 18);
    // The pivot sizes each value column for the widest figure it shows, by the widths of the font it paints: at 18px
    // every one fits whole.
    const pivot = gridIn(page, 'font-pivot');
    await expect(pivot.locator('.ex-row').first()).toBeVisible();
    await settled(pivot);
    const figures = await amountsOf(pivot, '.ex-cell-numeric');
    expect(figures.length, 'the report shows figures').toBeGreaterThan(20);
    expectWholeFiguresFit(figures, 18);
    expect(figures.filter((f) => f.hashed).map((f) => f.text), 'no figure is hashed').toEqual([]);
});
