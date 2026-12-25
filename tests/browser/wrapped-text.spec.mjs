import { test, expect, scrollToShare, settled } from './fixtures.mjs';

// Wrapped columns (ADR-0872) against /wrapped-text: two thousand reviews in English and Japanese, the Note column as tall
// as its text takes and the Next column asking for two lines at most. The core breaks the lines and counts the rows'
// heights without the browser; whether the browser then lays each line inside its cell, and the last one inside its row,
// is what only a browser shows.

test.beforeEach(async ({ page }) => {
    await page.goto('/wrapped-text');
    await expect(grid(page).locator('.ex-row').first()).toBeVisible();
    await settled(grid(page));
});

const ROW = 28;
const PITCH = 20;

const grid = (page) => page.locator('.ex-grid').first();

/** The rows painted: each one's height, and of its two wrapped cells the lines as the browser laid them out, how far past
 * the room beside the paddings the widest reaches, and how far past the row the last one does. */
const painted = (page) => grid(page).evaluate((root) => [...root.querySelectorAll('.ex-row')].map((row) => {
    const box = row.getBoundingClientRect();
    const cells = [...row.querySelectorAll('.ex-wrapped')].map((cell) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        const lines = [...range.getClientRects()].filter(({ width }) => width > 0);
        const style = getComputedStyle(cell);
        const right = cell.getBoundingClientRect().right - parseFloat(style.paddingRight);
        return {
            text: cell.textContent, said: cell.getAttribute('aria-label'), lines: cell.textContent.split('\n').length,
            wide: Math.max(0, ...lines.map((line) => line.right - right)), low: Math.max(0, ...lines.map((line) => line.bottom - box.bottom)),
        };
    });
    return { id: row.querySelector('[id*="c0"]').textContent, height: box.height, cells };
}));

const notes = (rows) => rows.map(({ cells: [note] }) => note);

test('VZ-66: a wrapped column\'s lines all stand inside their cell and their row, English and Japanese, at every place and at both widths, and a row is exactly as tall as the most lines in it (ADR-0872) @behaviour', async ({ page }) => {
    for (const width of ['wide', 'narrow']) {
        await page.locator(`#${width}`).click();
        await settled(grid(page));
        for (const share of [0, 0.4, 1]) {
            await scrollToShare(grid(page), share);
            const rows = await painted(page);
            expect(rows.length).toBeGreaterThan(2);
            for (const { id, height, cells: [note, next] } of rows) {
                expect(note.wide, `${width}, review ${id}: past the cell's right padding`).toBeLessThanOrEqual(0.5);
                expect(note.low, `${width}, review ${id}: past the row`).toBeLessThanOrEqual(0.5);
                expect(height, `${width}, review ${id}`).toBeCloseTo(ROW + PITCH * (Math.max(note.lines, Math.min(next.lines, 2)) - 1), 1);
            }
            expect(Math.max(...notes(rows).map(({ lines }) => lines)), `${width} at ${share}`).toBeGreaterThan(1);
        }
    }
});
