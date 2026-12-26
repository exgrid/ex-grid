import { test, expect, circuitQuiet, scrollRowToTop, setRoundTrip, settled as gridSettled, SHEET_COMPRESSED, twoFrames } from './fixtures.mjs';
import { expectKeyboardOn, activeDescendant, expectTabStopTaken } from './keyboard.mjs';
import { journalPress, pressFirstCell } from './press-journal.mjs';
import { openSheet, sheet, pressCell, editor, cell, expectFocusAt, bar, clickBarEnd, clickCell } from './sheet-helpers.mjs';

// The page follows what a move reveals, and a scripted focus asks whether the keyboard is still here
// (ADR-0204, KB-45; SRV-5's popover and Template cases).
//
// /cells holds a grid 420px tall, of 28px rows (?editable=1 makes Book editable, so the grid holds the
// keyboard in its Keyboard Field, ADR-0080; without it the grid is display-only and its root holds the
// keyboard). In a window 360px tall the grid runs past the fold, and a move below it is followed by the
// page, to the nearest edge; a cell already in the window moves nothing, nor does a resize. Opening the
// editor follows the same rule. ?second=1 adds a second grid below, which a press can give the keyboard
// to while a Note's request for it is on its way. /features holds two grids, for a column menu's
// opening focus on its way while the other grid is pressed. /marks holds a million rows in a grid
// 600px tall, for an extension that carries the grid's own Viewport past the Focus.
//
// On the Server host the round trip is set to 150 ms for the scripted-focus cases; on WebAssembly
// there is no round trip, and the same test is the case without one.

const WINDOW = { width: 1280, height: 360 };

/** Waits until the browser has done what the grid asked of it: every round trip landed, then the
 * frames a reveal's repaint takes and the task after the paint in which the page follow runs. */
async function settled(page) {
    await circuitQuiet();
    await page.evaluate(() => new Promise((resolve) => {
        let frames = 0;
        const tick = () => {
            frames += 1;
            if (frames >= 4) {
                // spec-lint: fixed-wait: no duration: a zero-delay task after the fourth frame, the task after the paint in which the page follow runs
                setTimeout(resolve, 0);
            } else {
                requestAnimationFrame(tick);
            }
        };
        requestAnimationFrame(tick);
    }));
}

const pageTop = (page) => page.evaluate(() => window.scrollY);

/** Waits until the element stands whole in the window, to the pixel: the page scrolls by whole
 * device pixels, and a box laid out at a fraction of one can be left that fraction outside. */
async function expectInWindow(locator) {
    await expect.poll(() => locator.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return box.top >= -1 && box.bottom <= window.innerHeight + 1;
    })).toBe(true);
}

/** The cell's box against the window: its top and bottom, in CSS pixels. */
const inWindow = (locator) => locator.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return { top: box.top, bottom: box.bottom, height: window.innerHeight };
});

/** /cells in a window shorter than its grid, the grid's top at the window's top. */
async function openTallGrid(page, query = '?editable=1') {
    await page.setViewportSize(WINDOW);
    await page.goto(`/cells${query}`);
    const grid = page.locator('.ex-grid').first();
    await expect(grid.locator('.ex-row').first()).toBeVisible();
    await expectTabStopTaken(grid);
    await grid.evaluate((root) => root.scrollIntoView({ block: 'start' }));
    await grid.locator("[id$='-r0c0']").click({ force: true });
    await expectKeyboardOn(grid);
    await expect.poll(() => activeDescendant(grid)).toMatch(/-r0c0$/);
    return grid;
}

async function arrowTo(page, grid, key, times, row) {
    for (let i = 0; i < times; i++) {
        await page.keyboard.press(key);
    }
    await expect.poll(() => activeDescendant(grid)).toMatch(new RegExp(`-r${row}c0$`));
}

for (const [kind, query] of [['a grid that edits, its Keyboard Field', '?editable=1'], ['a display-only grid, its root', '']]) {
    test(`KB-45: on ${kind}, the arrows bring the Focus into the window at the nearest edge, and a cell in the window moves nothing (ADR-0204) @behaviour`, async ({ page }) => {
        const grid = await openTallGrid(page, query);
        const start = await pageTop(page);
        const twelve = grid.locator("[id$='-r12c0']");
        expect((await inWindow(twelve)).top, 'row 12 starts below the fold').toBeGreaterThan(WINDOW.height);

        await arrowTo(page, grid, 'ArrowDown', 12, 12);

        // Into the window, at its bottom edge: the nearest one, not the middle.
        await expectInWindow(twelve);
        await settled(page);
        const followed = await inWindow(twelve);
        expect(Math.abs(followed.bottom - followed.height), JSON.stringify(followed)).toBeLessThanOrEqual(1);
        const moved = await pageTop(page);
        expect(moved).toBeGreaterThan(start);

        // Row 11 is in the window: the page stays where it is.
        await arrowTo(page, grid, 'ArrowUp', 1, 11);
        await settled(page);
        expect(await pageTop(page)).toBe(moved);
    });
}

test('KB-45: while extending, the page follows the Extent, and the Focus may be left behind (ADR-0204, ADR-0052) @behaviour', async ({ page }) => {
    const grid = await openTallGrid(page);

    for (let i = 0; i < 12; i++) {
        await page.keyboard.press('Shift+ArrowDown');
    }
    // The Focus stays on row 0; the range's far end is row 12, which the page brings in.
    const extent = grid.locator("[id$='-r12c0']");
    await expectInWindow(extent);
    await expect.poll(() => activeDescendant(grid)).toMatch(/-r0c0$/);
});

test('KB-45: extending past the grid\'s own Viewport still brings the Extent into the window, the Focus left off the painted rows (ADR-0204, ADR-0052) @behaviour', async ({ page }) => {
    // /marks holds 1,000,000 rows in a grid 600px tall, its top at the window's top and its lower
    // part below the fold. Shift+PageDown carries the Extent, and the grid's own Viewport with it, a
    // page down: the Focus on row 0 leaves the painted rows, and the Extent stands at the grid's top,
    // in the window, so nothing has been followed yet. From there each Shift+↓ walks the Extent
    // down the grid, past the fold, and the page follows it there.
    await page.setViewportSize(WINDOW);
    await page.goto('/marks');
    const grid = page.locator('.ex-grid').first();
    const first = grid.locator("[id$='-r0c1']");
    await expect(first).toBeVisible();
    await expectTabStopTaken(grid);
    await grid.evaluate((root) => root.scrollIntoView({ block: 'start' }));
    await first.click({ force: true });
    await expectKeyboardOn(grid);
    await expect.poll(() => activeDescendant(grid)).toMatch(/-r0c1$/);
    const start = await pageTop(page);

    await page.keyboard.press('Shift+PageDown');
    await expect(first).toHaveCount(0);
    // Where the page down put the Extent, read from what the grid says is selected.
    const region = grid.locator('.ex-announce');
    await expect(region).toHaveText(/ rows by 1 columns selected, Index 1 to Index \d+$/);
    const down = Number((await region.textContent()).match(/to Index (\d+)$/)[1]) - 1;
    const target = grid.locator(`[id$='-r${down + 12}c1']`);
    await expect(target).not.toBeInViewport();
    expect(await pageTop(page)).toBe(start);

    for (let i = 0; i < 12; i++) {
        await page.keyboard.press('Shift+ArrowDown');
    }

    await expectInWindow(target);
    expect(await pageTop(page)).toBeGreaterThan(start);
    await expect(first).toHaveCount(0);
    await expectKeyboardOn(grid);
});

test('KB-45: a resize is not followed — the page stays where it is when the window shrinks over the Focus (ADR-0204) @behaviour', async ({ page }) => {
    const grid = await openTallGrid(page);
    await arrowTo(page, grid, 'ArrowDown', 11, 11);
    const eleven = grid.locator("[id$='-r11c0']");
    await expectInWindow(eleven);
    await settled(page);
    const before = await pageTop(page);

    await page.setViewportSize({ width: WINDOW.width, height: 240 });
    await settled(page);

    expect(await pageTop(page)).toBe(before);
    await expect(eleven).not.toBeInViewport();
    await expectKeyboardOn(grid);
});

test('KB-45: the editor opens in the window, at the nearest edge, on a cell scrolled out of it (ADR-0204) @behaviour', async ({ page }) => {
    const grid = await openTallGrid(page);
    // The page scrolled on past the Focus cell, which now stands above the window. The page's scroll
    // is the harness's to put back.
    await page.evaluate(() => window.scrollBy(0, 200));
    const first = grid.locator("[id$='-r0c0']");
    await expect(first).not.toBeInViewport();
    await expectKeyboardOn(grid);

    await page.keyboard.type('x');

    const editor = grid.locator('input.ex-editor');
    await expect(editor).toHaveValue('x');
    await expectInWindow(editor);
    await settled(page);
    const opened = await inWindow(editor);
    expect(Math.abs(opened.top), JSON.stringify(opened)).toBeLessThanOrEqual(1);
    await page.keyboard.press('Escape');
    await expect(editor).toHaveCount(0);
});

// A focus the grid takes a round trip after a gesture is not taken once the keyboard has moved to
// another grid meanwhile (ADR-0204, SRV-5): the column menu's opening focus under either Chrome, and
// a Template cell's control taking the keyboard through HandKeyboardToAsync.

for (const chrome of ['builtin', 'mud']) {
    test(`SRV-5/KB-45: a column menu's opening focus on its way does not take the keyboard from a grid pressed meanwhile (ADR-0204, ${chrome} Chrome) @blazor`, async ({ page }) => {
        await page.goto(chrome === 'mud' ? '/features?chrome=mud' : '/features');
        const first = page.locator('.ex-grid').first();
        const second = page.locator('.ex-grid').nth(1);
        await expectTabStopTaken(first);
        await expectTabStopTaken(second);
        await first.locator("[id$='-r0c1']").click({ force: true });
        await expectKeyboardOn(first);
        await setRoundTrip(150);

        // Alt+↓ opens the menu, and its opening focus is a round trip on its way; the other grid is
        // pressed straight after.
        await page.keyboard.press('Alt+ArrowDown');
        await second.locator("[id$='-r1c0']").click({ force: true });

        await expect(first.locator('.ex-popover').first()).toBeVisible();
        await circuitQuiet();
        await expectKeyboardOn(second);
        // The next key is the second grid's.
        await page.keyboard.press('ArrowDown');
        await expect.poll(() => activeDescendant(second)).toMatch(/-r2c0$/);
        await expectKeyboardOn(second);
        await setRoundTrip(0);
    });
}

test('SRV-5/KB-45: a Template cell\'s request for the keyboard on its way does not take it from a grid pressed meanwhile (ADR-0204) @blazor', async ({ page }) => {
    await page.goto('/cells?second=1');
    const cells = page.locator('.ex-grid').first();
    const second = page.locator('#second-grid .ex-grid');
    await expectTabStopTaken(cells);
    await expectTabStopTaken(second);
    await cells.locator("[id$='-r0c0']").click({ force: true });
    for (let i = 0; i < 4; i++) {
        await page.keyboard.press('ArrowRight');
    }
    await expect.poll(() => activeDescendant(cells)).toMatch(/-r0c4$/);
    await setRoundTrip(150);

    // Space asks the Note's field to take the keyboard, a round trip and more away; the other grid
    // is pressed straight after.
    await page.keyboard.press(' ');
    await second.locator("[id$='-r1c0']").click({ force: true });

    await circuitQuiet();
    await expectKeyboardOn(second);
    await expect(cells.locator("[id$='-r0c4'] input.demo-note")).not.toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => activeDescendant(second)).toMatch(/-r2c0$/);
    await setRoundTrip(0);
});

test('KB-23/ADR-0204: with nothing pressed meanwhile, Space still gives a Template cell\'s control the keyboard, through the grid @blazor', async ({ page }) => {
    await page.goto('/cells?second=1');
    const cells = page.locator('.ex-grid').first();
    await expectTabStopTaken(cells);
    await journalPress(cells);
    await pressFirstCell(cells, 'KB-23');
    for (let i = 0; i < 4; i++) {
        await page.keyboard.press('ArrowRight');
    }
    await expect.poll(() => activeDescendant(cells)).toMatch(/-r0c4$/);
    await setRoundTrip(150);

    await page.keyboard.press(' ');

    const note = cells.locator("[id$='-r0c4'] input.demo-note");
    await expect(note).toBeFocused();
    await setRoundTrip(0);
    await page.keyboard.type('memo');
    await expect(note).toHaveValue('memo');
    await page.keyboard.press('Escape');
    await expectKeyboardOn(cells);
});

// A scroll the browser makes by itself is told what covers the scroller's box (ADR-0204's note of
// 2026-12-10, issue #575). /sheet's Sheet holds its Row Headings and column A at the Viewport's left
// edge and its header band at the top. The browser, scrolling the field that holds the keyboard into
// view, knows of neither unless the grid declares them: it left the Cell Editor where they cover it.
// Declared at all times, they had every key typed in column A's editor scroll the columns under it.

/** How far the field holding the keyboard stands clear of what covers the scroller: its left edge past
 * the Pinned Columns' right edge, and its top past the header band's lower edge, in CSS pixels. */
const clearOfCovers = (grid) => grid.evaluate((root) => {
    const held = root.ownerDocument.activeElement.getBoundingClientRect();
    const covers = [...root.querySelectorAll('.ex-header .ex-pinned, .ex-headings-corner')].map((cover) => cover.getBoundingClientRect().right);
    const band = root.querySelector('.ex-header').getBoundingClientRect().bottom;
    return { left: Math.round(held.left - Math.max(...covers)), top: Math.round(held.top - band) };
});

/** Scrolls the grid on, as a wheel does, until the field holding the keyboard stands 30px under the
 * Pinned Columns and 10px under the header band: inside the scroller's box, and covered. */
async function scrollUnderCovers(grid) {
    const clear = await clearOfCovers(grid);
    await grid.locator('.ex-scroller').evaluate((scroller, by) => { scroller.scrollBy(by.left, by.top); }, { left: clear.left + 30, top: clear.top + 10 });
    await expect.poll(() => clearOfCovers(grid)).toEqual({ left: -30, top: -10 });
}

const intoView = (field) => field.evaluate((element) => { element.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });

test('KB-45b: the Cell Editor and the Keyboard Field, scrolled into view by the browser, stand clear of the header and the Pinned Columns (ADR-0204, #575) @behaviour', async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', SHEET_COMPRESSED);
    await page.setViewportSize({ width: 1280, height: 1000 });
    await openSheet(page);
    const grid = sheet(page);
    await pressCell(grid, 'E6');
    await page.keyboard.press('F2');
    const field = editor(grid);
    await expect(field).toBeFocused();
    await gridSettled(grid);

    await scrollUnderCovers(grid);
    await intoView(field);
    await expect.poll(() => clearOfCovers(grid), 'the editor stands just right of column A and just below the band').toEqual({ left: 0, top: 0 });

    // The Keyboard Field, over the same cell once the edit is over, is brought in the same way.
    await page.keyboard.press('Escape');
    await expect(field).toHaveCount(0);
    await expectKeyboardOn(grid);
    await gridSettled(grid);
    await scrollUnderCovers(grid);
    await intoView(grid.locator('input.ex-key-field'));
    await expect.poll(() => clearOfCovers(grid), 'the Keyboard Field stands just right of column A and just below the band').toEqual({ left: 0, top: 0 });
});

test('KB-45b: typing in a Cell Editor over a Pinned Column scrolls no column under it (ADR-0204, #575) @behaviour', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await openSheet(page);
    const grid = sheet(page);
    await pressCell(grid, 'A6');
    const scroller = grid.locator('.ex-scroller');
    await scroller.evaluate((element) => { element.scrollBy(300, 0); });
    const left = () => scroller.evaluate((element) => element.scrollLeft);
    await expect.poll(left).toBe(300);
    // The browser tells the grid of a scroll in its next frame, and until then the grid is settled where it was.
    await twoFrames(page);
    await gridSettled(grid);

    await page.keyboard.press('F2');
    const field = editor(grid);
    await expect(field).toBeFocused();
    await page.keyboard.type('abc');
    await expect(field).toHaveValue(/abc$/);
    await intoView(field);
    await gridSettled(grid);

    // Column A is held in place and in view: told that the Pinned Columns cover it, the browser scrolled
    // the columns back under it at each key.
    expect(await left()).toBe(300);
});

// Typing is a reveal of the grid's own (ADR-0204's section of 2026-12-12, the open point of #575). A wheel can leave
// the Focus, or the cell an edit stands on, partly under column A and the band. The browser, told what covers the
// scroller, still brought in the caret alone at a key typed there: the editor stood 15 to 30px under column A.

/** Turns the wheel over the rows until the field holding the keyboard stands 30px under the Pinned Columns and
 * 10px under the header band, as a user scrolling on does. */
async function wheelUnderCovers(page, grid) {
    const clear = await clearOfCovers(grid);
    const box = await grid.locator('.ex-scroller').boundingBox();
    await page.mouse.move(box.x + (box.width / 2), box.y + (box.height / 2));
    await page.mouse.wheel(clear.left + 30, clear.top + 10);
    await expect.poll(() => clearOfCovers(grid)).toEqual({ left: -30, top: -10 });
}

test('KB-45c: a key typed after the wheel left the cell under the header and the Pinned Columns brings the Cell Editor clear of them (ADR-0204, #575) @behaviour', async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', SHEET_COMPRESSED);
    await page.setViewportSize({ width: 1280, height: 1000 });
    await openSheet(page);
    const grid = sheet(page);
    await pressCell(grid, 'E6');
    await gridSettled(grid);

    // With no edit open: the character opens the editor on its cell, brought clear.
    await wheelUnderCovers(page, grid);
    await gridSettled(grid);
    await page.keyboard.type('7');
    const field = editor(grid);
    await expect(field).toBeFocused();
    await expect(field).toHaveValue('7');
    await gridSettled(grid);
    expect(await clearOfCovers(grid), 'the editor opened just right of column A and just below the band').toEqual({ left: 0, top: 0 });

    // With the edit open: the next key brings the cell back whole, not its caret alone.
    await wheelUnderCovers(page, grid);
    await gridSettled(grid);
    await page.keyboard.type('8');
    await expect(field).toHaveValue('78');
    await gridSettled(grid);
    expect(await clearOfCovers(grid), 'the editor brought back just right of column A and just below the band').toEqual({ left: 0, top: 0 });
});

// A wheel far enough takes the Focus's row out of the rows the grid holds, and no edit can open on a row it does not
// hold (ADR-0035). Until 2026-12-25 what was typed there was lost and nothing said so. The grid brings the cell back,
// and what is typed waits for its row (ADR-0204's section of 2026-12-25).

/** Turns the wheel over a Sheet until none of the rows it holds is near `address`, which nothing paints any more. */
async function wheelFarAway(page, grid, address) {
    const box = await grid.locator('.ex-scroller').boundingBox();
    await page.mouse.move(box.x + (box.width / 2), box.y + (box.height / 2));
    await page.mouse.wheel(0, 40_000);
    await expect(cell(grid, address)).toHaveCount(0);
    await expect(grid.locator('.ex-row').first()).toBeVisible();
    await gridSettled(grid);
}

test('KB-45d: what is typed after the wheel took the cell far away goes into it, whole, and the cell is brought back (ADR-0204, ADR-0035) @behaviour', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await openSheet(page);
    const grid = sheet(page);
    await pressCell(grid, 'E6');
    await gridSettled(grid);

    // A character, and the one typed right after it.
    await wheelFarAway(page, grid, 'E6');
    await page.keyboard.type('77');
    const field = editor(grid);
    await expect(field).toBeFocused();
    await expect(field).toHaveValue('77');
    await gridSettled(grid);
    // To the row and not to the pixel: a Sheet Firefox compresses stops between two (ADR-0053).
    const { top } = await clearOfCovers(grid);
    expect(top, 'the editor stands clear of the band').toBeGreaterThanOrEqual(0);
    expect(top, 'and just below it').toBeLessThan(28);
    await page.keyboard.press('Enter');
    await expect(cell(grid, 'E6')).toHaveText('77');
    await expectFocusAt(grid, 'E7');

    // F2 opens it on what the cell holds.
    await page.keyboard.press('ArrowUp');
    await wheelFarAway(page, grid, 'E6');
    await page.keyboard.press('F2');
    await page.keyboard.type('8');
    await expect(field).toBeFocused();
    await expect(field).toHaveValue('778');
    await page.keyboard.press('Escape');
    await expect(field).toHaveCount(0);
});

test('KB-45d: an IME\'s text composed after the wheel took the cell far away goes into it, and the cell is brought back (ADR-0204, ADR-0080, ED-30) @behaviour', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await openSheet(page);
    const grid = sheet(page);
    await pressCell(grid, 'E6');
    await wheelFarAway(page, grid, 'E6');
    const client = await page.context().newCDPSession(page);
    try {
        await client.send('Input.imeSetComposition', { text: 'か', selectionStart: 1, selectionEnd: 1 });
        await client.send('Input.imeSetComposition', { text: 'かな', selectionStart: 2, selectionEnd: 2 });
        const keyField = grid.locator('input.ex-key-field');
        await expect(keyField).toHaveValue('かな');
        await expect(cell(grid, 'E6')).toBeVisible();
        await gridSettled(grid);
        expect(await clearOfCovers(grid), 'the composition stands below the band').toMatchObject({ top: 0 });
        await client.send('Input.insertText', { text: 'かな' });
        await expect(editor(grid)).toHaveValue('かな');
        await expect(editor(grid)).toBeFocused();
    } finally {
        await client.detach();
    }
    await page.keyboard.press('Escape');
    await expect(editor(grid)).toHaveCount(0);
});

/** Types a number and Enter into the third line's Quantity from 15,000 rows away, each row a fetch of the server's. */
async function typeFromFarAwayOverAServer(page) {
    await page.goto('/undo-server');
    const grid = page.locator('.ex-grid');
    const quantity = grid.locator("[id$='r2c1']");
    await expect(quantity).toHaveText('30');
    await quantity.click({ force: true });
    await gridSettled(grid);
    await scrollRowToTop(grid, 15_000);
    // Until the server's rows are here the grid still holds the ones it left, the third line among them.
    await expect(grid.locator("[id$='r15000c1']")).toHaveText('150010');
    await gridSettled(grid);

    await page.keyboard.type('45');
    await page.keyboard.press('Enter');
    await expect(page.locator('#written')).toHaveText('Written: line 3 from 30 to 45');
    await expect(grid.locator("[id$='r3c1']")).toHaveText('45');
    await expect(grid.locator('.ex-viewport input.ex-editor')).toHaveCount(0);
    await gridSettled(grid);
}

test('KB-45d: a number and Enter typed far from the cell wait for the row a server sends, and are written into it (ADR-0204, ADR-0240) @behaviour', async ({ page }) => {
    await typeFromFarAwayOverAServer(page);
});

test('KB-45d: .NET\'s source: a number and Enter typed far from the cell wait for the row a server sends, and are written into it, behind a round trip (ADR-0204, ADR-0240) @blazor', async ({ page }) => {
    await setRoundTrip(150);
    await typeFromFarAwayOverAServer(page);
});

// The Formula Bar is where a user looks once the cell itself is out of sight. It went blank with the row, and a Formula
// pointed at cells a screen or more away was thrown away at its Enter (ADR-0051's section of 2026-12-25).
test('DC-21b, ED-21b: far from the selected cell the Formula Bar goes on showing it and takes an edit of it, and a Formula pointed at a cell there is entered (ADR-0051, ADR-0142) @behaviour', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await openSheet(page);
    const grid = sheet(page);
    const firstRow = () => grid.locator('.ex-viewport').evaluate((viewport) => Number(viewport.getAttribute('data-ex-first-row')));

    // The bar shows D2's Formula and takes an edit of it, the rows left where the wheel put them.
    await pressCell(grid, 'D2');
    await wheelFarAway(page, grid, 'D2');
    const far = await firstRow();
    expect(far).toBeGreaterThan(1000);
    await expect(bar(grid)).toHaveValue('=B2*C2');
    await clickBarEnd(grid);
    await page.keyboard.type('+1');
    await expect(bar(grid)).toHaveValue('=B2*C2+1');
    await gridSettled(grid);
    expect(await firstRow()).toBe(far);
    await page.keyboard.press('Enter');
    await expectFocusAt(grid, 'D3');
    await page.keyboard.press('ArrowUp');
    await expect(cell(grid, 'D2')).toHaveText('7');

    // A Formula begun in E2 and pointed at a cell it cannot be seen beside.
    await pressCell(grid, 'E2');
    await page.keyboard.type('=5+');
    await wheelFarAway(page, grid, 'E2');
    const pointed = `C${await firstRow() + 5}`;
    await clickCell(grid, pointed);
    await expect(bar(grid)).toHaveValue(`=5+${pointed}`);
    await page.keyboard.press('Enter');
    await expectFocusAt(grid, 'E3');
    await page.keyboard.press('ArrowUp');
    await expect(cell(grid, 'E2')).toHaveText('5');
});
