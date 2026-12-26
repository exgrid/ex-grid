import { test, expect } from './fixtures.mjs';

// The Figure Views on /board-figures (ADR-0760, section 8), whose size is the stylesheet's to work out: nothing in the
// Script Core measures it, so only a browser can say that a long figure is never cut to a shorter one.

/** Of each figure: its size, how many lines it takes, and by how many pixels its text leaves its view's box. */
const figures = page => page.locator('.ex-board-figure-value').evaluateAll(values => values.map(value => {
    const text = document.createRange();
    text.selectNodeContents(value);
    const lines = [...text.getClientRects()];
    const view = value.closest('[data-ex-view]').getBoundingClientRect();
    return {
        text: value.textContent,
        size: Number.parseFloat(getComputedStyle(value).fontSize),
        lines: new Set(lines.map(line => Math.round(line.top))).size,
        outside: Math.max(0, ...lines.map(line => Math.max(line.right - view.right, view.left - line.left))),
    };
}));

test('ADR-0760: a figure takes its size, shrinks as its view narrows and wraps at the least, and is never cut off @behaviour', async ({ page }) => {
    const long = '-2,034,567,890.12';
    await page.goto('/board-figures?width=900');
    await expect(page.locator('.ex-board-figure-value').first()).toHaveText(long);
    const wide = await figures(page);
    expect(wide.map(figure => figure.size)).toEqual([expect.any(Number), 34, 34]);

    // Shrunk by its view and above the least size, where it may not wrap in any face the machine draws it in.
    await page.goto('/board-figures?width=700');
    await expect(page.locator('.ex-board-figure-value').first()).toHaveText(long);
    const narrow = await figures(page);
    expect(narrow[0].size).toBeLessThan(wide[0].size);
    expect(narrow[0].size).toBeGreaterThan(16);

    await page.goto('/board-figures?width=240');
    await expect(page.locator('.ex-board-figure-value').first()).toHaveText(long);
    const least = await figures(page);
    expect(least[0]).toMatchObject({ text: long, size: 16 });
    expect(least[0].lines).toBeGreaterThan(1);
    // A share still above the least size keeps to its line, its percent sign the widest of its characters.
    expect(least[1].size).toBeGreaterThan(16);
    expect(least[1].lines).toBe(1);

    for (const figure of [...wide, ...narrow]) expect(figure).toMatchObject({ lines: 1, outside: 0 });
    for (const figure of least) expect(figure.outside).toBe(0);
});

test('ADR-0760: in an element as wide as what it holds, figures take their share of the Board\'s width, not a pivot\'s @behaviour', async ({ page }) => {
    await page.goto('/board-figures?fit=1');
    await expect(page.locator('.ex-board-figure-value')).toHaveCount(3);

    const board = await page.locator('.ex-board').evaluate(element => element.getBoundingClientRect().width);
    // The three shares of 900 pixels, each a whole number of them.
    expect(board).toBeGreaterThan(890);
    expect(board).toBeLessThanOrEqual(900);
});
