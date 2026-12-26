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

/** The Cell Editor open over a cell: its box against its cell's, and whether it shows every line it holds. */
const editor = (page) => grid(page).evaluate((root) => {
    const field = root.querySelector('.ex-viewport .ex-editor');
    const [row, column] = field.getAttribute('data-ex-cell').split(' ');
    const cell = root.querySelector(`[id$="r${row}c${column}"]`).getBoundingClientRect();
    const box = field.getBoundingClientRect();
    const view = root.querySelector('.ex-scroller').getBoundingClientRect();
    return {
        tag: field.tagName, value: field.value, start: field.selectionStart, left: box.left - cell.left, width: box.width - cell.width,
        top: box.top - cell.top, height: box.height, below: box.bottom - view.bottom, hidden: field.scrollHeight - field.clientHeight,
    };
});

const noteOf = (page, row) => grid(page).locator(`[id$="r${row}c1"]`);

test('ED-94: a note is edited on its lines over its cell, as tall as the browser lays them, Alt+Enter breaks one at the caret, and the row grows with what is committed (ADR-0879) @behaviour', async ({ page }) => {
    // Review 5 is two sentences, one of them Japanese. In a wide font the rows above it leave it out of view.
    await noteOf(page, 0).click({ force: true });
    for (let row = 0; row < 5; row++) await page.keyboard.press('ArrowDown');
    await settled(grid(page));
    await noteOf(page, 5).dblclick({ force: true });
    await settled(grid(page));
    const opened = await editor(page);
    expect(opened.tag).toBe('TEXTAREA');
    expect(Math.abs(opened.left) + Math.abs(opened.width) + Math.abs(opened.top)).toBeLessThanOrEqual(1);
    expect(opened.hidden, 'lines the editor has no room for').toBeLessThanOrEqual(0);
    await page.keyboard.press('Control+A');
    await page.keyboard.type('Rebooked.');
    for (const _ of 'ooked.') await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Alt+Enter');
    await settled(grid(page));
    const broken = await editor(page);
    expect([broken.value, broken.start]).toEqual(['Reb\nooked.', 4]);
    await page.keyboard.press('Control+End');
    // More lines than the note had, in a wide font too: the editor is never shorter than its row.
    const more = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'];
    const text = ['Reb', 'ooked.', ...more].join('\n');
    for (const line of more) {
        await page.keyboard.press('Alt+Enter');
        await page.keyboard.type(line);
    }
    await settled(grid(page));
    const grown = await editor(page);
    expect(opened.height).toBeLessThan(ROW + 11 * PITCH);
    expect([grown.height, grown.hidden]).toEqual([ROW + 11 * PITCH, 0]);
    await expect(grid(page).locator('.ex-formula-bar-text')).toHaveValue(text);
    await page.keyboard.press('Enter');
    await settled(grid(page));
    const [note] = notes(await painted(page)).filter(({ text }) => text.startsWith('Reb'));
    expect([note.text, note.low]).toEqual([text, 0]);
});

test('ED-91: an editor of lines at the Viewport\'s foot grows up and stays in it, and one with more lines than the Viewport holds shows the caret (ADR-0879) @behaviour', async ({ page }) => {
    await scrollToShare(grid(page), 1);
    await noteOf(page, 1999).dblclick({ force: true });
    await page.keyboard.press('Control+A');
    await page.keyboard.type('one');
    for (let line = 0; line < 6; line++) await page.keyboard.press('Alt+Enter');
    await settled(grid(page));
    const raised = await editor(page);
    expect(raised.height).toBe(ROW + 6 * PITCH);
    expect(raised.below).toBeLessThanOrEqual(0.5);
    for (let line = 0; line < 30; line++) await page.keyboard.press('Alt+Enter');
    await page.keyboard.type('last');
    await settled(grid(page));
    const full = await editor(page);
    expect(full.below).toBeLessThanOrEqual(0.5);
    expect(await grid(page).evaluate((root) => {
        const field = root.querySelector('.ex-viewport .ex-editor');
        return field.scrollHeight - field.clientHeight - field.scrollTop;
    }), 'the last line, where the caret is, in view: the browser brings in the caret, which is a little lower than its line').toBeLessThan(PITCH / 4);
});
