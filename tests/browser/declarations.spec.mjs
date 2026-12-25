import { test, expect, alterPage, circuitQuiet, setRoundTrip, record, watchNextKey, keySeenUntouched, settled, chromeHost, SHEET_COMPRESSED } from './fixtures.mjs';
import { SERVER } from './hosting.mjs';
import { expectKeyboardOn, expectActiveDescendant, gridElement } from './keyboard.mjs';
import {
    sheet, positions, openSheet, cell, clickCell, clickBarEnd, editor, bar, nameBox, expectFocusAt, goTo, enter,
    expectCovers, boxOf, readClipboard, candidates, typeSteadily, pressCell, expectSelectionIsCell, expectCaretShown,
    stretchesOf,
    pressAt, enterText,
} from './sheet-helpers.mjs';

// The ExGrid declarations of ADR-0050, ADR-0051 and ADR-0057 (§26, DC-*), as ExSheet declares them on
// /sheet, driven with real keys, the real mouse and the real clipboard: completion, Point, the
// Formula Bar under a delayed circuit, F4 cycling the Reference at the caret, the Reference Outlines, the fill handle, a spilling paste, copy and paste inside
// the Sheet, undo and redo, the resize grips. The positions grid beside the Sheet declares none
// of them, and is the "one not declaring" of DC-25; it outlines the table's columns the Sheet's
// Pointing Scope passes it (SH-31, ADR-0058). Two ExSheets on one page are on /sheets.

// Tall enough that every Sheet on the page, Formula Bar to horizontal scrollbar, is inside the
// window: a pointer below the window's edge reaches nothing, and the edge band sits there.
test.use({ viewport: { width: 1280, height: 1000 } });

// One of the longest files: its tests are dealt out one at a time (ADR-0920).
test.describe.configure({ mode: 'parallel' });

test.beforeEach(async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openSheet(page);
});

// Reopens /sheet under ExGrid.MudBlazor's Chrome; the built-in one is what beforeEach opened.
async function underChrome(page, chrome) {
    if (chrome === 'builtin') {
        return;
    }
    await openSheet(page, chrome);
}

const completion = (grid) => grid.locator('.ex-completion');
const items = candidates;
const caret = (locator) => locator.evaluate((input) => input.selectionStart);

// ---------------------------------------------------------------------------------------------
// Completion (DC-17, DC-18, DC-31)

// Under the built-in Chrome and ExGrid.MudBlazor's (/sheet?chrome=mud): the Chrome paints the
// list and the fields, the core decides the keys and the box, so every outcome is the same
// (ADR-0010/0030, DC-17's "under both Chromes").
for (const chrome of ['builtin', 'mud']) {
    test.describe(`under the ${chrome} Chrome`, () => {
        test.beforeEach(async ({ page }) => {
            await underChrome(page, chrome);
        });

        test(`DC-17: the candidate list opens under the editor, inside the grid's box; Tab accepts ${chromeHost(chrome)}`, async ({ page }) => {
            const grid = sheet(page);
            await clickCell(grid, 'F2');
            await page.keyboard.type('=SU');
            // SUBSTITUTE, SUBTOTAL, then SUM (then SUMIF, SUMIFS, SUMPRODUCT): the declared functions beginning with SU.
            await expect(items(grid).first()).toHaveText('SUBSTITUTE');
            await expect(items(grid).nth(2)).toHaveText('SUM');
            // Inside the grid's box (ADR-0040), and beneath the cell being edited.
            const list = await boxOf(completion(grid));
            const root = await boxOf(grid);
            const edited = await boxOf(editor(grid));
            expect(list.x).toBeGreaterThanOrEqual(root.x - 0.5);
            expect(list.y).toBeGreaterThanOrEqual(root.y - 0.5);
            expect(list.x + list.width).toBeLessThanOrEqual(root.x + root.width + 0.5);
            expect(list.y + list.height).toBeLessThanOrEqual(root.y + root.height + 0.5);
            expect(list.y).toBeGreaterThanOrEqual(edited.y + edited.height - 1);

            // ↓ chooses the next candidate, ↑ the one before; the Focus does not move.
            const count = await items(grid).count();
            if (count > 1) {
                await page.keyboard.press('ArrowDown');
                await expect(items(grid).nth(1)).toHaveAttribute('aria-selected', 'true');
                await page.keyboard.press('ArrowUp');
                await expect(items(grid).nth(0)).toHaveAttribute('aria-selected', 'true');
            }
            await expect(nameBox(grid)).toHaveValue('F2');

            // Tab accepts the candidate chosen: the function and its bracket, the caret after
            // them, the hint beneath.
            await page.keyboard.press('ArrowDown');
            await expect(items(grid).nth(1)).toHaveAttribute('aria-selected', 'true');
            await page.keyboard.press('ArrowDown');
            await expect(items(grid).nth(2)).toHaveAttribute('aria-selected', 'true');
            await page.keyboard.press('Tab');
            await expect(editor(grid)).toHaveValue('=SUM(');
            await expect(bar(grid)).toHaveValue('=SUM(');
            expect(await caret(editor(grid))).toBe(5);
            await expect(completion(grid)).toContainText('number1');
            await typeSteadily(page, editor(grid), 'B2:B4)');
            await page.keyboard.press('Enter');
            await expect(cell(grid, 'F2')).toHaveText('39');
        });

        test(`DC-17: Escape closes the list and leaves the edit open; the next Escape cancels ${chromeHost(chrome)}`, async ({ page }) => {
            const grid = sheet(page);
            await clickCell(grid, 'F2');
            await page.keyboard.type('=SU');
            await expect(items(grid).first()).toBeVisible();
            await page.keyboard.press('Escape');
            await expect(completion(grid)).toHaveCount(0);
            await expect(editor(grid)).toHaveValue('=SU');
            await page.keyboard.press('Escape');
            await expect(editor(grid)).toHaveCount(0);
            await expect(cell(grid, 'F2')).toHaveText('');
        });

        test(`DC-31: with the list open, ← and → move the caret and the list stays ${chromeHost(chrome)}`, async ({ page }) => {
            const grid = sheet(page);
            await clickCell(grid, 'F2');
            await page.keyboard.type('=SU');
            await expect(items(grid).first()).toHaveText('SUBSTITUTE');
            // ← is not claimed while the list is open: it moves the caret, the edit stays open, and the
            // list answers the text before the caret.
            await page.keyboard.press('ArrowLeft');
            await expect.poll(() => caret(editor(grid))).toBe(2);
            await expect(editor(grid)).toHaveValue('=SU');
            await expect(nameBox(grid)).toHaveValue('F2');
            await expect(items(grid).first()).toBeVisible();
            // → too.
            await page.keyboard.press('ArrowRight');
            await expect.poll(() => caret(editor(grid))).toBe(3);
            await expect(editor(grid)).toHaveValue('=SU');
            await expect(items(grid).first()).toHaveText('SUBSTITUTE');
            // ↓ is still the list's, and Tab still accepts.
            await page.keyboard.press('ArrowDown');
            await expect(items(grid).nth(1)).toHaveAttribute('aria-selected', 'true');
            await page.keyboard.press('ArrowDown');
            await expect(items(grid).nth(2)).toHaveAttribute('aria-selected', 'true');
            await page.keyboard.press('Tab');
            await expect(editor(grid)).toHaveValue('=SUM(');
            await page.keyboard.press('Escape');
            await page.keyboard.press('Escape');
            await expect(editor(grid)).toHaveCount(0);
        });

        test(`DC-31: a repeated letter (=SS) completes the span at the caret, and the caret sits after it ${chromeHost(chrome)}`, async ({ page }) => {
            const grid = sheet(page);
            await clickCell(grid, 'F2');
            await page.keyboard.type('=S');
            await expect(items(grid).first()).toBeVisible();
            // The list is painted by one message and the key listener told it is open by the
            // next; the gate reads the list's own mark, painted with it, so a ← pressed between
            // the two is the editor's (found by this suite, 2026-09-27; circuit.spec.mjs pins it).
            await page.keyboard.press('ArrowLeft');
            await expect.poll(() => caret(editor(grid))).toBe(1);
            // A second S typed before the first: the text is =SS, and the new S is at the caret, 2.
            // Inferred from the change alone, the new S could as well be the last one.
            await page.keyboard.type('S');
            await expect(editor(grid)).toHaveValue('=SS');
            await expect.poll(() => caret(editor(grid))).toBe(2);
            await expect(items(grid).first()).toHaveText(/^S/);
            // The list offers the declared functions that begin with S: it answered the prefix before
            // the caret, "S". Had the caret been inferred as 3, the prefix would be "SS", which names
            // nothing, and no list would show. Which function is first is the declared set's order,
            // not this test's subject. Tab replaces the name the caret stands in — ExSheet's span is
            // the whole name token (FormulaEntry.Complete) — and puts the caret after the inserted text.
            const first = (await items(grid).first().textContent()).trim();
            await page.keyboard.press('Tab');
            await expect(editor(grid)).toHaveValue(`=${first}(`);
            await expect(bar(grid)).toHaveValue(`=${first}(`);
            await expect.poll(() => caret(editor(grid))).toBe(first.length + 2);
            // And typing goes on at that caret.
            await typeSteadily(page, editor(grid), '1,');
            await expect(editor(grid)).toHaveValue(`=${first}(1,`);
            await page.keyboard.press('Escape');
            await page.keyboard.press('Escape');
            await expect(editor(grid)).toHaveCount(0);
        });

        test(`DC-17: completion works from the Formula Bar, its list inside the grid's box ${chromeHost(chrome)}`, async ({ page }) => {
            const grid = sheet(page);
            await pressCell(grid, 'F2');
            await clickBarEnd(grid);
            await typeSteadily(page, bar(grid), '=ROU');
            await expect(items(grid).first()).toHaveText('ROUND');
            const list = await boxOf(completion(grid));
            const root = await boxOf(grid);
            const field = await boxOf(bar(grid));
            expect(list.y).toBeGreaterThanOrEqual(field.y + field.height - 1);
            expect(list.y + list.height).toBeLessThanOrEqual(root.y + root.height + 0.5);
            await page.keyboard.press('Tab');
            await expect(bar(grid)).toHaveValue('=ROUND(');
            await expect(editor(grid)).toHaveValue('=ROUND(');
            await expect(completion(grid)).toContainText('num_digits');
            await page.keyboard.press('Escape');
            await expect(editor(grid)).toHaveCount(0);
        });
    });
}

// ---------------------------------------------------------------------------------------------
// Completion as the tenth Windows run saw it (SH-36; ADR-0058, "What the tenth Windows run
// settled"): a list takes only ↑, ↓, Tab and Escape. At an argument's value list, where a
// Reference can go at the caret, → points and closes the list; Tab closes any list, and it is not
// opened again on what Tab wrote. The cases are the run's group 1 (excel-only.md), on D10. And as
// Part B of the ninth run saw it (ADR-0058, Q49 and Q51; pointing-scope.md, x1–x6): with the caret
// before a value nothing is listed, and Home and the Shift+arrows at an open value list point. And
// as the thirteenth run saw it (ADR-0058, Q54 and Q55; pointing-scope.md, Part A's groups 1 and 2):
// a letter there lists every value, a number that is no value nothing, and with the caret before
// white space nothing is listed.

const AT_MATCH_MODE = '=XLOOKUP(1,A2:A4,B2:B4,,';
const MATCH_MODES = [
    '0 - Exact match',
    '-1 - Exact match or next smaller item',
    '1 - Exact match or next larger item',
    '2 - Wildcard character match',
    '3 - Regex match',
];

/** The stretches of a field's Reference layer on the grey, which the Reference Point is writing (ADR-0057). */
const pointedIn = async (field) => (await stretchesOf(field)).filter((stretch) => stretch.pointed).map((stretch) => stretch.text);

for (const chrome of ['builtin', 'mud']) {
    test.describe(`SH-36 under the ${chrome} Chrome`, () => {
        test.beforeEach(async ({ page }) => {
            await underChrome(page, chrome);
        });

        test(`SH-36: → at an open value list points — E10, shown selected — and closes the list (the tenth run, case 6) ${chromeHost(chrome)}`, async ({ page }) => {
            const grid = sheet(page);
            await pressCell(grid, 'D10');
            await page.keyboard.type(AT_MATCH_MODE);
            await expect(editor(grid)).toHaveValue(AT_MATCH_MODE);
            await expect(items(grid)).toHaveText(MATCH_MODES);
            await expect(items(grid).first()).toHaveAttribute('aria-selected', 'true');

            await page.keyboard.press('ArrowRight');

            await expect(editor(grid)).toHaveValue(`${AT_MATCH_MODE}E10`);
            await expect(bar(grid)).toHaveValue(`${AT_MATCH_MODE}E10`);
            await expect(items(grid)).toHaveCount(0);
            await expect.poll(() => pointedIn(editor(grid))).toEqual(['E10']);
            await expect(grid.locator('.ex-selection .ex-point')).toHaveCount(1);
            // The caret after the Reference: the look is not a selection of the field's text.
            expect(await caret(editor(grid))).toBe(AT_MATCH_MODE.length + 3);
            // Pointing goes on: ↓ moves the outline and rewrites the Reference.
            await page.keyboard.press('ArrowDown');
            await expect(editor(grid)).toHaveValue(`${AT_MATCH_MODE}E11`);
            await expect(nameBox(grid)).toHaveValue('E11');
            await page.keyboard.press('Escape');
            await expect(editor(grid)).toHaveCount(0);
            await expect(cell(grid, 'D10')).toHaveText('');
        });

        test(`SH-36: ← at an open value list points too; in a list of names ← and → move the caret and the list stays ${chromeHost(chrome)}`, async ({ page }) => {
            const grid = sheet(page);
            await pressCell(grid, 'D10');
            await page.keyboard.type(AT_MATCH_MODE);
            await expect(items(grid)).toHaveText(MATCH_MODES);

            await page.keyboard.press('ArrowLeft');

            await expect(editor(grid)).toHaveValue(`${AT_MATCH_MODE}C10`);
            await expect(items(grid)).toHaveCount(0);
            await page.keyboard.press('Escape');
            await expect(editor(grid)).toHaveCount(0);

            // A list of names, where no Reference can go at the caret.
            await pressCell(grid, 'D10');
            await page.keyboard.type('=Posit');
            await expect(items(grid)).toHaveText(['Positions']);
            await page.keyboard.press('ArrowLeft');
            await expect.poll(() => caret(editor(grid))).toBe(5);
            await page.keyboard.press('ArrowRight');
            await expect.poll(() => caret(editor(grid))).toBe(6);
            await expect(editor(grid)).toHaveValue('=Posit');
            await expect(nameBox(grid)).toHaveValue('D10');
            await expect(items(grid)).toHaveText(['Positions']);
            await page.keyboard.press('Escape');
            await page.keyboard.press('Escape');
            await expect(editor(grid)).toHaveCount(0);
        });

        test(`SH-36: Tab closes the list after a value, a column and a table's name, and it is not opened again on what Tab wrote (the tenth run, cases 1–5) ${chromeHost(chrome)}`, async ({ page }) => {
            const grid = sheet(page);
            // A value typed whole lists that value alone; any other beginning lists every value.
            await pressCell(grid, 'D10');
            await page.keyboard.type(`${AT_MATCH_MODE}0`);
            await expect(items(grid)).toHaveText(['0 - Exact match']);
            await expect(items(grid).first()).toHaveAttribute('aria-selected', 'true');
            await page.keyboard.press('Backspace');
            await page.keyboard.type('-');
            await expect(editor(grid)).toHaveValue(`${AT_MATCH_MODE}-`);
            await expect(items(grid)).toHaveText(MATCH_MODES);
            await expect(items(grid).first()).toHaveAttribute('aria-selected', 'true');
            await page.keyboard.press('Escape');
            await page.keyboard.press('Escape');
            await expect(editor(grid)).toHaveCount(0);

            // A value: ↓ chooses -1, Tab writes it and closes the list; match_mode's hint stays.
            await pressCell(grid, 'D10');
            await page.keyboard.type(AT_MATCH_MODE);
            await expect(items(grid)).toHaveText(MATCH_MODES);
            await page.keyboard.press('ArrowDown');
            await expect(items(grid).nth(1)).toHaveAttribute('aria-selected', 'true');
            await page.keyboard.press('Tab');
            await expect(editor(grid)).toHaveValue(`${AT_MATCH_MODE}-1`);
            await expect.poll(() => caret(editor(grid))).toBe(AT_MATCH_MODE.length + 2);
            await expect(completion(grid)).toContainText('match_mode');
            await settled(grid);
            await circuitQuiet();
            await expect(items(grid)).toHaveCount(0);
            await page.keyboard.press('Escape');
            await expect(editor(grid)).toHaveCount(0);

            // A column: Positions[PV without the ], and SUM's hint stays.
            await pressCell(grid, 'D10');
            await page.keyboard.type('=SUM(Positions[');
            await expect(items(grid)).toHaveText(['Id', 'Book', 'PV']);
            await page.keyboard.press('ArrowDown');
            await page.keyboard.press('ArrowDown');
            await expect(items(grid).nth(2)).toHaveAttribute('aria-selected', 'true');
            await page.keyboard.press('Tab');
            await expect(editor(grid)).toHaveValue('=SUM(Positions[PV');
            await expect(completion(grid)).toContainText('number1');
            await settled(grid);
            await circuitQuiet();
            await expect(items(grid)).toHaveCount(0);
            await page.keyboard.press('Escape');
            await expect(editor(grid)).toHaveCount(0);

            // A table's name: nothing at all is shown for the name written.
            await pressCell(grid, 'D10');
            await page.keyboard.type('=Posit');
            await expect(items(grid)).toHaveText(['Positions']);
            await page.keyboard.press('Tab');
            await expect(editor(grid)).toHaveValue('=Positions');
            await settled(grid);
            await circuitQuiet();
            await expect(completion(grid)).toHaveCount(0);
            await page.keyboard.press('Escape');
            await expect(editor(grid)).toHaveCount(0);
            await expect(cell(grid, 'D10')).toHaveText('');
        });

        test(`SH-36: with the caret moved back before a value nothing is listed, the hint stays, and Tab commits (Part B of the ninth run, x1) ${chromeHost(chrome)}`, async ({ page }) => {
            const grid = sheet(page);
            const typed = `${AT_MATCH_MODE}1)`;
            await pressCell(grid, 'D10');
            await page.keyboard.type(typed);
            await expect(editor(grid)).toHaveValue(typed);

            // F2 to Caret, then ←← to stand between ,, and 1.
            await page.keyboard.press('F2');
            await page.keyboard.press('ArrowLeft');
            await page.keyboard.press('ArrowLeft');

            await expect.poll(() => caret(editor(grid))).toBe(AT_MATCH_MODE.length);
            await expect(completion(grid)).toContainText('match_mode');
            await settled(grid);
            await circuitQuiet();
            await expect(items(grid)).toHaveCount(0);

            await page.keyboard.press('Tab');

            await expect(editor(grid)).toHaveCount(0);
            await expect(nameBox(grid)).toHaveValue('E10');
            await pressCell(grid, 'D10');
            await expect(bar(grid)).toHaveValue(typed);
        });

        test(`SH-36: Home at an open value list points at A10 and closes the list; End closes it and writes nothing, list or no list (Part B of the ninth run, x4 and x5; Q53) ${chromeHost(chrome)}`, async ({ page }) => {
            const grid = sheet(page);
            await pressCell(grid, 'D10');
            await page.keyboard.type(AT_MATCH_MODE);
            await expect(items(grid)).toHaveText(MATCH_MODES);

            await page.keyboard.press('Home');

            await expect(editor(grid)).toHaveValue(`${AT_MATCH_MODE}A10`);
            await expect(items(grid)).toHaveCount(0);
            await expect.poll(() => pointedIn(editor(grid))).toEqual(['A10']);
            // /sheet pins column A: the outline is painted in the pinned layer.
            await expect(grid.locator('.ex-selection-pinned .ex-point')).toHaveCount(1);
            await expect(grid.locator('.ex-selection .ex-point')).toHaveCount(0);
            await expect(nameBox(grid)).toHaveValue('A10');
            expect(await caret(editor(grid))).toBe(AT_MATCH_MODE.length + 3);
            await page.keyboard.press('Escape');
            await expect(editor(grid)).toHaveCount(0);

            // End: the list closes, nothing is written, and no commit is asked for, so nothing is refused.
            await pressCell(grid, 'D10');
            await page.keyboard.type(AT_MATCH_MODE);
            await expect(items(grid)).toHaveText(MATCH_MODES);
            await page.keyboard.press('End');
            await expect(items(grid)).toHaveCount(0);
            await settled(grid);
            await circuitQuiet();
            await expect(editor(grid)).toHaveValue(AT_MATCH_MODE);
            await expect(grid.locator('.ex-message')).toHaveCount(0);
            await expect(grid.locator('.ex-selection .ex-point')).toHaveCount(0);
            await expect(nameBox(grid)).toHaveValue('D10');
            await page.keyboard.press('Escape');
            await expect(editor(grid)).toHaveCount(0);

            // With no list: Home points, End writes nothing. The names listed while SUM was typed
            // are gone, and the key typed at once is judged in the mode the render marked (ADR-0230
            // section 2), not the one the gate is told a message later.
            await pressCell(grid, 'D10');
            await page.keyboard.type('=SUM(');
            await expect(editor(grid)).toHaveValue('=SUM(');
            await expect(items(grid)).toHaveCount(0);
            await page.keyboard.press('Home');
            await expect(editor(grid)).toHaveValue('=SUM(A10');
            await page.keyboard.press('Escape');
            await expect(editor(grid)).toHaveCount(0);
            await pressCell(grid, 'D10');
            await page.keyboard.type('=SUM(');
            await expect(editor(grid)).toHaveValue('=SUM(');
            await expect(items(grid)).toHaveCount(0);
            await page.keyboard.press('End');
            await settled(grid);
            await circuitQuiet();
            await expect(editor(grid)).toHaveValue('=SUM(');
            await expect(grid.locator('.ex-message')).toHaveCount(0);
            await page.keyboard.press('Escape');
            await expect(editor(grid)).toHaveCount(0);
            await expect(cell(grid, 'D10')).toHaveText('');
        });

        // The race of #147's run (ADR-0230 section 2, note of 2026-10-17): typed at once on a circuit,
        // the list of names the core opened for `=S` was painted while the field already held `=SUM(`,
        // and Home, judged as that list's, moved the caret. Here the list for `=S` is shown, and the
        // rest is typed behind a round trip longer than the typing, so the field runs ahead of every
        // render while that list stands; Home typed at once still points, as it does typed slowly.
        test('SH-36: Home typed at once after =SUM( points at A10 while the list for =S is still shown (ADR-0230 section 2) @blazor', async ({ page }) => {
            test.skip(!SERVER, 'WebAssembly has no round trip to set');
            const grid = sheet(page);
            await pressCell(grid, 'D10');
            await page.keyboard.type('=S');
            await expect(items(grid).first()).toBeVisible();
            await setRoundTrip(150);
            await page.keyboard.type('UM(');
            await page.keyboard.press('Home');
            await expect(editor(grid)).toHaveValue('=SUM(A10');
            await setRoundTrip(0);
            await page.keyboard.press('Escape');
            await expect(editor(grid)).toHaveCount(0);
            await expect(cell(grid, 'D10')).toHaveText('');
        });

        test(`SH-36: Shift+→ at an open value list points at D10:E10 and closes the list; in a list of names Home moves the caret (Part B of the ninth run, x6) ${chromeHost(chrome)}`, async ({ page }) => {
            const grid = sheet(page);
            await pressCell(grid, 'D10');
            await page.keyboard.type(AT_MATCH_MODE);
            await expect(items(grid)).toHaveText(MATCH_MODES);

            await page.keyboard.press('Shift+ArrowRight');

            await expect(editor(grid)).toHaveValue(`${AT_MATCH_MODE}D10:E10`);
            await expect(bar(grid)).toHaveValue(`${AT_MATCH_MODE}D10:E10`);
            await expect(items(grid)).toHaveCount(0);
            await expect.poll(() => pointedIn(editor(grid))).toEqual(['D10:E10']);
            await expect(grid.locator('.ex-selection .ex-point')).toHaveCount(1);
            expect(await caret(editor(grid))).toBe(AT_MATCH_MODE.length + 7);
            await page.keyboard.press('Escape');
            await expect(editor(grid)).toHaveCount(0);

            // A list of names, where no Reference can go at the caret: Home is the editor's.
            await pressCell(grid, 'D10');
            await page.keyboard.type('=Posit');
            await expect(items(grid)).toHaveText(['Positions']);
            await page.keyboard.press('Home');
            await expect.poll(() => caret(editor(grid))).toBe(0);
            await expect(editor(grid)).toHaveValue('=Posit');
            await expect(nameBox(grid)).toHaveValue('D10');
            await page.keyboard.press('Escape');
            await page.keyboard.press('Escape');
            await expect(editor(grid)).toHaveCount(0);
            await expect(cell(grid, 'D10')).toHaveText('');
        });
    });
}

// ---------------------------------------------------------------------------------------------
// What Point writes is shown (ADR-0058, "What the thirteenth Windows run settled", the defect seen
// and not asked; ticket 75). After Home or Shift+→ over Point wrote A10 or D10:E10 into D10's Cell
// Editor, the field's own scroll stayed where it was, and the caret and the Reference lay 24–50 px
// past its right edge: the browser does not bring a caret placed from script into view. Every way
// Point writes at the end of the text — an arrow, Home, a Shift+arrow, a press on the Sheet — in the
// Cell Editor and in the Formula Bar, leaves the caret inside the field, and the coloured layer
// scrolled with it (DC-48). A press on the positions grid is pointing-scope.spec.mjs's.

for (const chrome of ['builtin', 'mud']) {
    test.describe(`ticket 75 under the ${chrome} Chrome`, () => {
        test.beforeEach(async ({ page }) => {
            await underChrome(page, chrome);
        });

        test(`ticket 75 / SH-36: Home, and Shift+→ instead, at an open value list after =XLOOKUP(1,A2:A4,B2:B4,, in D10 show what they wrote (the thirteenth run, b3 and b5) ${chromeHost(chrome)}`, async ({ page }) => {
            const grid = sheet(page);
            for (const [key, written] of [['Home', 'A10'], ['Shift+ArrowRight', 'D10:E10']]) {
                await pressCell(grid, 'D10');
                await page.keyboard.type(AT_MATCH_MODE);
                await expect(items(grid)).toHaveText(MATCH_MODES);
                // Typed, the field shows its end, as the run saw it before the key — on a circuit too,
                // where the keys typed while the edit opened are held and replayed into the field
                // from script (found by this test on the Server host).
                await expectCaretShown(editor(grid), { scrolled: true }, `${AT_MATCH_MODE} typed`);

                await page.keyboard.press(key);

                await expect(editor(grid)).toHaveValue(`${AT_MATCH_MODE}${written}`);
                await expect.poll(() => caret(editor(grid))).toBe(AT_MATCH_MODE.length + written.length);
                await expectCaretShown(editor(grid), { scrolled: true }, `${key} wrote ${written}`);
                await page.keyboard.press('Escape');
                await expect(editor(grid)).toHaveCount(0);
            }
            await expect(cell(grid, 'D10')).toHaveText('');
        });

        test(`ticket 75: ↓ and a press on the Sheet show what they wrote at the end of a Formula longer than the Cell Editor ${chromeHost(chrome)}`, async ({ page }) => {
            const grid = sheet(page);
            const typed = '=SUM(A2:A4,B2:B4,C2:C4,';
            await pressCell(grid, 'D10');
            await page.keyboard.type(typed);
            await expect(editor(grid)).toHaveValue(typed);
            await expect(items(grid)).toHaveCount(0);
            // ↓ follows at once: the gate judges it in the mode the render marked (ADR-0230 section 2).

            // An arrow, at the end of the text.
            await page.keyboard.press('ArrowDown');
            await expect(editor(grid)).toHaveValue(`${typed}D11`);
            await expectCaretShown(editor(grid), { scrolled: true }, '↓ wrote D11');
            // A press on the Sheet replaces it.
            await clickCell(grid, 'F12');
            await expect(editor(grid)).toHaveValue(`${typed}F12`);
            await expectCaretShown(editor(grid), { scrolled: true }, 'a press wrote F12');
            await page.keyboard.press('Escape');
            await expect(editor(grid)).toHaveCount(0);
            await expect(cell(grid, 'D10')).toHaveText('');
        });

        test(`ticket 75: ↓ and a press on the Sheet show what they wrote in the Formula Bar, at the end of a Formula longer than the bar ${chromeHost(chrome)}`, async ({ page }) => {
            const grid = sheet(page);
            // Longer than the bar on a 1280 px page: forty ranges.
            const typed = `=SUM(${'A2:A4,'.repeat(40)}`;
            await pressCell(grid, 'D10');
            await clickBarEnd(grid);
            await expect(bar(grid)).toBeFocused();
            await enterText(page, typed);
            await expect(bar(grid)).toHaveValue(typed);
            await expectCaretShown(bar(grid), { scrolled: true }, 'typed into the bar');

            // A press into the bar opens Caret, where the arrows move the caret; F2 points (DC-34).
            await page.keyboard.press('F2');
            await page.keyboard.press('ArrowDown');
            await expect(bar(grid)).toHaveValue(`${typed}D11`);
            await expect(bar(grid)).toBeFocused();
            await expectCaretShown(bar(grid), { scrolled: true }, '↓ wrote D11 in the bar');

            await clickCell(grid, 'F12');

            await expect(bar(grid)).toHaveValue(`${typed}F12`);
            await expect(bar(grid)).toBeFocused();
            await expectCaretShown(bar(grid), { scrolled: true }, 'a press wrote F12 in the bar');
            await page.keyboard.press('Escape');
            await expect(bar(grid)).toHaveValue('');
            await expect(cell(grid, 'D10')).toHaveText('');
        });
    });
}

// ---------------------------------------------------------------------------------------------
// Point (DC-19, DC-20, DC-31, DC-34)

test('DC-19: = ↓ ↓ points at F4, Shift+arrows extend, the Selection and the Focus stay put @behaviour', async ({ page }) => {
    const grid = sheet(page);
    await clickCell(grid, 'F2');
    await page.keyboard.type('=');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(editor(grid)).toHaveValue('=F4');
    await expect(bar(grid)).toHaveValue('=F4');
    const point = grid.locator('.ex-selection .ex-point');
    await expectCovers(point, grid, 'F4', 'F4');
    // The Focus is still the cell being edited; the Name Box names the pointed cell, as Excel's
    // does (ADR-0051, observed 2026-09-27).
    await expect(nameBox(grid)).toHaveValue('F4');
    await expectActiveDescendant(grid, /-r1c5$/);
    await expectCovers(grid.locator('.ex-selection .ex-focus'), grid, 'F2', 'F2');

    // Shift+↓ and Shift+→ extend the outline, and the Reference follows it.
    await page.keyboard.press('Shift+ArrowDown');
    await expect(editor(grid)).toHaveValue('=F4:F5');
    await page.keyboard.press('Shift+ArrowRight');
    await expect(editor(grid)).toHaveValue('=F4:G5');
    await expectCovers(point, grid, 'F4', 'G5');
    // The input selected no text: the whole Reference is there and the caret after it.
    await expect.poll(() => caret(editor(grid))).toBe(6);

    // An operator ends pointing; the next arrow points afresh after it.
    await page.keyboard.type('+');
    await expect(point).toHaveCount(0);
    await expect(nameBox(grid)).toHaveValue('F2');
    await page.keyboard.press('ArrowRight');
    await expect(editor(grid)).toHaveValue('=F4:G5+G2');
    // Enter commits the Formula into F2, where the edit began.
    await page.keyboard.press('Enter');
    await expect(editor(grid)).toHaveCount(0);
    await clickCell(grid, 'F2');
    await expect(bar(grid)).toHaveValue('=F4:G5+G2');
});

test('DC-19: a click points at the clicked cell; Shift+click extends @behaviour', async ({ page }) => {
    const grid = sheet(page);
    await clickCell(grid, 'F2');
    await page.keyboard.type('=');
    await clickCell(grid, 'C3');
    await expect(editor(grid)).toHaveValue('=C3');
    await expectCovers(grid.locator('.ex-selection .ex-point'), grid, 'C3', 'C3');
    await expect(nameBox(grid)).toHaveValue('C3');
    await clickCell(grid, 'C4', { modifiers: ['Shift'] });
    await expect(editor(grid)).toHaveValue('=C3:C4');
    await page.keyboard.type('*');
    await clickCell(grid, 'B2');
    await expect(editor(grid)).toHaveValue('=C3:C4*B2');
    await expect(editor(grid)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(editor(grid)).toHaveCount(0);
});

test('DC-19: F2 switches from pointing to moving the caret @behaviour', async ({ page }) => {
    const grid = sheet(page);
    await clickCell(grid, 'F2');
    await page.keyboard.type('=');
    await page.keyboard.press('ArrowDown');
    await expect(editor(grid)).toHaveValue('=F3');
    await expect(grid.locator('.ex-point')).toHaveCount(1);
    // F2: Caret. ← and → move the caret and point at nothing; the edit stays open where it was.
    await page.keyboard.press('F2');
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => caret(editor(grid))).toBe(2);
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => caret(editor(grid))).toBe(1);
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => caret(editor(grid))).toBe(2);
    await expect(editor(grid)).toHaveValue('=F3');
    await expect(grid.locator('.ex-point')).toHaveCount(0);
    await expect(nameBox(grid)).toHaveValue('F2');
    // F2 back, with the caret after the =, points again (the other way is DC-31's test below).
    await page.keyboard.press('Escape');
    await expect(editor(grid)).toHaveCount(0);
});

test('DC-31: a Reference written mid-text lands at the caret and the caret sits after it @behaviour', async ({ page }) => {
    const grid = sheet(page);
    await clickCell(grid, 'F2');
    await page.keyboard.type('=+1');
    // F2 into Caret, the caret back to just after the =.
    await page.keyboard.press('F2');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => caret(editor(grid))).toBe(1);
    // F2 again: pointing, since a Reference can go after the =.
    await page.keyboard.press('F2');
    await page.keyboard.press('ArrowDown');
    await expect(editor(grid)).toHaveValue('=F3+1');
    await expect.poll(() => caret(editor(grid))).toBe(3);
    await page.keyboard.press('ArrowDown');
    await expect(editor(grid)).toHaveValue('=F4+1');
    await expect.poll(() => caret(editor(grid))).toBe(3);
    await page.keyboard.press('Escape');
});

for (const chrome of ['builtin', 'mud']) {
    test(`DC-19/DC-34: pointing from the Formula Bar; a press into the bar keeps its caret; moving the caret enters Caret (${chrome} Chrome) ${chromeHost(chrome)}`, async ({ page }) => {
        // Under ExGrid.MudBlazor's Chrome a press into the bar once opened the edit with DOM
        // focus in the Cell Editor, not the bar (found by this suite, 2026-09-27): MudCellEditor
        // mounted with no request seen yet and took any FocusRequest as a new one. An edit the
        // bar opens now hands the cell's editor a request of zero, which asks nothing
        // (CellEditorContext.FocusRequest, ADR-0051/0030).
        await underChrome(page, chrome);
        const grid = sheet(page);
        // D2 holds =B2*C2. A press near the start of the bar's text leaves the caret there.
        await pressCell(grid, 'D2');
        const field = await boxOf(bar(grid));
        await bar(grid).click({ position: { x: 6, y: field.height / 2 } });
        await expect(editor(grid)).toHaveValue('=B2*C2');
        const at = await caret(bar(grid));
        expect(at).toBeLessThan(3);

        // From the bar, pointing works as it does from the cell: after an operator typed at the
        // end, ↓ writes a Reference into both surfaces while the bar keeps the keyboard.
        await page.keyboard.press('Escape');
        await pressCell(grid, 'F2');
        await clickBarEnd(grid);
        await typeSteadily(page, bar(grid), '=SUM(');
        // A press into the bar opens Caret (ADR-0051), where arrows move the caret; F2 points.
        await page.keyboard.press('F2');
        await page.keyboard.press('ArrowDown');
        await expect(bar(grid)).toHaveValue('=SUM(F3');
        await expect(editor(grid)).toHaveValue('=SUM(F3');
        await expect(bar(grid)).toBeFocused();
        await expectCovers(grid.locator('.ex-selection .ex-point'), grid, 'F3', 'F3');

        // A press in the text while pointing moves the caret there, ends pointing and enters Caret
        // (ADR-0051, third round): the outline goes, and ↓ then points at nothing.
        await bar(grid).click({ position: { x: 6, y: field.height / 2 } });
        await expect(grid.locator('.ex-point')).toHaveCount(0);
        await expect.poll(() => caret(bar(grid))).toBeLessThan(3);
        await page.keyboard.press('ArrowDown');
        await expect(bar(grid)).toHaveValue('=SUM(F3');
        await expect(grid.locator('.ex-point')).toHaveCount(0);
        await expect(editor(grid)).toHaveCount(1);
        await page.keyboard.press('Escape');
        await expect(editor(grid)).toHaveCount(0);
    });
}

// A Reference written by pointing is followed by the core placing the caret after it, a round trip
// after the render that carries the text on a circuit. A press in the text in that gap is the
// user's and newer: it ends pointing and its caret stands (ADR-0051, third round). Found on the
// Server host (Windows, fourth run, DC-19/DC-34 above, 5 of 10): the late placement put the caret
// back after the Reference, the core had set the press's report aside as the browser's own caret,
// and pointing went on.
for (const chrome of ['builtin', 'mud']) {
    test(`DC-19/DC-34: a press in the Formula Bar's text before a 150 ms circuit has placed the caret after a pointed Reference ends pointing (${chrome} Chrome) @blazor`, async ({ page }) => {
        await underChrome(page, chrome);
        const grid = sheet(page);
        await pressCell(grid, 'F2');
        await clickBarEnd(grid);
        await typeSteadily(page, bar(grid), '=SUM(');
        await page.keyboard.press('F2');
        // spec-lint: early-read: F2 changes the bar's mode, not its box; the box only says where to press in its text
        const field = await boxOf(bar(grid));
        await setRoundTrip(150);
        await page.keyboard.press('ArrowDown');
        await expect(bar(grid)).toHaveValue('=SUM(F3');
        // No wait for the placement: the press follows what the user sees.
        await bar(grid).click({ position: { x: 6, y: field.height / 2 } });
        await expect(grid.locator('.ex-point')).toHaveCount(0);
        await expect.poll(() => caret(bar(grid))).toBeLessThan(3);
        // Once the grid has settled, the placement the ↓ owed has landed: the caret is still where the press put it.
        await settled(grid);
        await circuitQuiet();
        expect(await caret(bar(grid))).toBeLessThan(3);
        await expect(grid.locator('.ex-point')).toHaveCount(0);
        await page.keyboard.press('ArrowDown');
        await expect(bar(grid)).toHaveValue('=SUM(F3');
        await expect(grid.locator('.ex-point')).toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect(editor(grid)).toHaveCount(0);
        await setRoundTrip(0);
    });
}

// A press into the Formula Bar opens an edit (ADR-0051) — a change of editing mode, which the
// key gate hears a round trip later on a circuit. Found on the Server host (2026-09-27, Windows,
// second run, DC-19/DC-34; reproduced on Linux at 120 ms): F2 and ↓ typed in that gap were
// gated against "not editing", where the bar's keys are the browser's, so F2 did nothing and ↓
// only moved the caret — nothing pointed. The keys typed after the press are held until the
// core has answered it, as after any change of mode (ADR-0010).
for (const chrome of ['builtin', 'mud']) {
    test(`DC-19/ADR-0010: keys typed into the Formula Bar before a 150 ms circuit has answered the press into it keep their meaning (${chrome} Chrome) @blazor`, async ({ page }) => {
        await underChrome(page, chrome);
        const grid = sheet(page);
        await pressCell(grid, 'F2');
        await expect(bar(grid)).toHaveValue('');
        await setRoundTrip(150);
        await clickBarEnd(grid);
        // No wait for anything: the keys follow the press as a user's do.
        await page.keyboard.type('=SUM(');
        await page.keyboard.press('F2');
        await page.keyboard.press('ArrowDown');
        await expect(bar(grid)).toHaveValue('=SUM(F3');
        await expect(editor(grid)).toHaveValue('=SUM(F3');
        await expect(bar(grid)).toBeFocused();
        await expectCovers(grid.locator('.ex-selection .ex-point'), grid, 'F3', 'F3');
        // Escape typed straight after a press cancels the edit that press opened.
        await page.keyboard.press('Escape');
        await expect(editor(grid)).toHaveCount(0);
        await clickBarEnd(grid);
        await page.keyboard.type('9');
        await page.keyboard.press('Escape');
        await expect(editor(grid)).toHaveCount(0);
        await expectKeyboardOn(grid);
        await expect(cell(grid, 'F2')).toHaveText('');
        await expect(bar(grid)).toHaveValue('');
        // A press into the bar while a key is still held — a character typed onto the cell,
        // which opens an edit there — takes its place behind it: the edit stays one text, and
        // the key typed after the press lands in the bar.
        await page.keyboard.type('x');
        await clickBarEnd(grid);
        await page.keyboard.type('5');
        await expect(bar(grid)).toHaveValue('x5');
        await expect(editor(grid)).toHaveValue('x5');
        await expect(bar(grid)).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(cell(grid, 'F2')).toHaveText('x5');
        await expectFocusAt(grid, 'F3');
        await setRoundTrip(0);
    });
}

// An edit in the Formula Bar is in Caret unless F2 takes it out (ED-29; ADR-0051, 2026-09-30). Excel's
// bar stays in Edit while it is typed in, so there Home, → and Delete edit the text. The ways the text
// reaches the bar: typed there; pointed from there with a press on A1 and typed on, which ends Point;
// and begun in the cell (Overwrite) and carried into the bar by a press, which goes into Caret. F2 is
// the one way out of Caret there, as the tenth Windows run saw of Excel's bar (below).
const writtenIntoTheBar = {
    'typed into the bar': async (page, grid) => {
        await clickBarEnd(grid);
        await expect(bar(grid)).toBeFocused();
        await typeSteadily(page, bar(grid), '=A1+B1');
    },
    'pointed from the bar, then typed on': async (page, grid) => {
        await clickBarEnd(grid);
        await expect(bar(grid)).toBeFocused();
        await typeSteadily(page, bar(grid), '=');
        await clickCell(grid, 'A1');
        await expect(bar(grid)).toHaveValue('=A1');
        // A1 is in /sheet's Pinned Column, so its outline is in the pinned layer, not .ex-selection.
        await expect(grid.locator('.ex-point')).toHaveCount(1);
        await expect(bar(grid)).toBeFocused();
        await typeSteadily(page, bar(grid), '+B1');
    },
    'begun in the cell, then pressed into the bar': async (page, grid) => {
        await page.keyboard.type('=A1+');
        await expect(editor(grid)).toHaveValue('=A1+');
        await clickBarEnd(grid);
        await expect(bar(grid)).toBeFocused();
        // The bar shows the cell's text once the core has heard it; typeSteadily reads it first.
        // Typing before that is the next test's.
        await expect(bar(grid)).toHaveValue('=A1+');
        await typeSteadily(page, bar(grid), 'B1');
    },
};
for (const chrome of ['builtin', 'mud']) {
    for (const [how, write] of Object.entries(writtenIntoTheBar)) {
        test(`ED-29: =A1+B1 ${how}, then Home, → and three Deletes, leaves =B1 in the bar, the edit open and the Focus on D10 (${chrome} Chrome) ${chromeHost(chrome)}`, async ({ page }) => {
            await underChrome(page, chrome);
            const grid = sheet(page);
            await pressCell(grid, 'D10');
            await write(page, grid);
            await expect(bar(grid)).toHaveValue('=A1+B1');
            // The Cell Editor shows the one text once the core has heard it (ADR-0051).
            await expect(editor(grid)).toHaveValue('=A1+B1');
            await expect(grid.locator('.ex-selection .ex-point')).toHaveCount(0);
            await expect(candidates(grid)).toHaveCount(0);
            // Home follows at once: typing ended Point, and the gate judges Home in the mode the
            // render marked, not Point's it is told of a message later (ADR-0230 section 2).

            await page.keyboard.press('Home');
            await page.keyboard.press('ArrowRight');
            await page.keyboard.press('Delete');
            await page.keyboard.press('Delete');
            await page.keyboard.press('Delete');

            await expect(bar(grid)).toHaveValue('=B1');
            await expect(editor(grid)).toHaveValue('=B1');
            await expect(bar(grid)).toBeFocused();
            await expect(grid).toHaveClass(/ex-editing/);
            await expectFocusAt(grid, 'D10');
            await page.keyboard.press('Escape');
            await expect(editor(grid)).toHaveCount(0);
            await expect(cell(grid, 'D10')).toHaveText('');
        });
    }
}

// The same edit with no wait, on a circuit (ED-22, ED-29; ADR-0021, 2026-10-01). The bar's text is a
// round trip behind the typing in the cell. Keys typed into the bar before the core had answered the
// press went into that older text — "=" here — and the render of the cell's last input then wrote
// "=A1+" over them: B1 was gone from the page, while the core held "=B1", which Enter would have
// committed (found on CI, the Server host). The press is held among the keys, and the keys after it
// are typed into the text its answer leaves.
for (const chrome of ['builtin', 'mud']) {
    test(`ED-22/ED-29: =A1+ typed in the cell, the Formula Bar pressed and B1 typed at once, on a 150 ms circuit, commits =A1+B1 (${chrome} Chrome) @blazor`, async ({ page }) => {
        await underChrome(page, chrome);
        const grid = sheet(page);
        await pressCell(grid, 'D10');
        await setRoundTrip(150);
        // The edit open first, so A1+ is typed by the browser into the Cell Editor and the core
        // hears it a round trip later: keys held behind the = would be answered with the bar.
        await page.keyboard.type('=');
        await expect(editor(grid)).toBeFocused();
        await page.keyboard.type('A1+');
        await clickBarEnd(grid);
        await page.keyboard.type('B1');

        await expect(bar(grid)).toHaveValue('=A1+B1');
        await expect(editor(grid)).toHaveValue('=A1+B1');
        await expect(bar(grid)).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(editor(grid)).toHaveCount(0);
        await setRoundTrip(0);
        await pressCell(grid, 'D10');
        await expect(bar(grid)).toHaveValue('=A1+B1');
    });
}

// Case 7k of the eighth Windows run's Part B: =A1+B1 typed into the bar, F2, Home. Excel's F2 takes its
// bar from Edit to Enter, and Home then enters the Formula and moves the active cell (the tenth run,
// cases 20 and 23). Here F2 takes the bar's edit from Caret to Overwrite where no Reference can go, and
// Home enters the Formula into D10 and moves the Focus to A10, as there.
for (const chrome of ['builtin', 'mud']) {
    test(`ED-29: =A1+B1 typed into the bar, then F2 and Home, enters the Formula into D10 and moves the Focus to A10, as Excel does (case 7k; ${chrome} Chrome) ${chromeHost(chrome)}`, async ({ page }) => {
        await underChrome(page, chrome);
        const grid = sheet(page);
        await pressCell(grid, 'D10');
        await clickBarEnd(grid);
        await expect(bar(grid)).toBeFocused();
        await typeSteadily(page, bar(grid), '=A1+B1');
        await expect(editor(grid)).toHaveValue('=A1+B1');
        // F2 follows at once, judged in the mode the render marked (ADR-0230 section 2).

        await page.keyboard.press('F2');
        await page.keyboard.press('Home');

        await expect(editor(grid)).toHaveCount(0);
        await expectFocusAt(grid, 'A10');
        await pressCell(grid, 'D10');
        await expect(bar(grid)).toHaveValue('=A1+B1');
    });
}

// A press on the rows asks for the keyboard back at the root, and on a circuit that request
// lands a round trip late — after a press into the Formula Bar or the Name Box that followed it.
// Before ADR-0021's narrowed hand-back (2026-09-28) it took the keyboard from the field the user
// had just pressed, and the keys typed there went to the grid instead (found on the Server host,
// Windows, second run). The fields beside the rows keep their focus. The bar's press reaches the
// core ahead of the row press held before it, which ends the edit that press joined: in its
// turn among the held keys the press is answered again, and the key typed after it edits the
// cell the row press moved to, in the bar.
for (const chrome of ['builtin', 'mud']) {
    test(`ADR-0021: a row press's late hand-back does not take the keyboard from the Formula Bar or the Name Box pressed after it, on a 150 ms circuit (${chrome} Chrome) @blazor`, async ({ page }) => {
        await underChrome(page, chrome);
        const grid = sheet(page);
        await pressCell(grid, 'F2');
        await expect(bar(grid)).toHaveValue('');
        await setRoundTrip(150);
        // No wait for anything: a character onto the cell opens an edit there, a press on
        // another row commits it, and the press into the bar follows as a user's does.
        await page.keyboard.type('x');
        await clickCell(grid, 'F5');
        await clickBarEnd(grid);
        await page.keyboard.type('7');
        await expect(bar(grid)).toHaveValue('7');
        await expect(editor(grid)).toHaveValue('7');
        await expect(bar(grid)).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(cell(grid, 'F2')).toHaveText('x');
        await expect(cell(grid, 'F5')).toHaveText('7');
        await expectFocusAt(grid, 'F6');
        // The same for the Name Box, pressed straight after a row that nothing held: the row's
        // focus asks for the keyboard back a round trip later, and the render answering the row
        // press renames the box. The Name Box's press takes its place among the held keys behind
        // the row press (ADR-0230 section 3), so what is typed at once is typed over the name that
        // render leaves, and the Name Box keeps the keyboard through the hand-back.
        await clickCell(grid, 'F8');
        await nameBox(grid).click();
        await page.keyboard.press('ControlOrMeta+A');
        await page.keyboard.type('D4');
        await expect(nameBox(grid)).toHaveValue('D4');
        await expect(nameBox(grid)).toBeFocused();
        await page.keyboard.press('Enter');
        await expectFocusAt(grid, 'D4');
        await expectKeyboardOn(grid);
        await setRoundTrip(0);
    });
}

test('DC-20: typed quickly on a 150 ms circuit, no arrow points where the text forbids it @blazor', async ({ page }) => {
    const grid = sheet(page);
    await clickCell(grid, 'F2');
    await setRoundTrip(150);
    // After an operand, ↓ commits and moves (Overwrite), even though the answer for "=" — where
    // it would point — is the last one the circuit has returned when the arrow is pressed.
    await page.keyboard.type('=1');
    await page.keyboard.press('ArrowDown');
    await expect(editor(grid)).toHaveCount(0);
    await expect(cell(grid, 'F2')).toHaveText('1');
    await expectFocusAt(grid, 'F3');
    // After an operator, ↓ points, typed just as fast: F4, and the 2 typed after it makes F42.
    await page.keyboard.type('=1+');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.type('2');
    await page.keyboard.press('Enter');
    // Enter committed and moved: until it has, a press on F3 would point at it.
    await expectFocusAt(grid, 'F4');
    await expect(editor(grid)).toHaveCount(0);
    await clickCell(grid, 'F3');
    await expect(bar(grid)).toHaveValue('=1+F42');
});

// What DC-28 is for: the user goes on typing where the held keys left the caret. Found by this
// suite on the Server host with 150 ms (2026-09-27): every render answering one of the held
// keys writes that key's text back into the surface — first a text the user has already typed
// past (=7+1 over =7*+1), then the current one — and each write puts the browser's caret at the
// end. The characters held behind F2 land in order, but the next one lands at the end of the
// text: =7*+12 where the user typed =7*2+1. The same happens to any two characters typed
// mid-text within one round trip, in the Cell Editor as in the Formula Bar (abXYcdZ for
// ab|cd + XY + Z). Left failing on the Server host, by name, until the core stops writing a
// surface's own typing back into it (ADR-0051, ED-22).
test('DC-28/ED-22: after keys held behind F2 on a 150 ms circuit, the next key lands at the caret they left @blazor', async ({ page }) => {
    const grid = sheet(page);
    await pressCell(grid, 'F2');
    await clickBarEnd(grid);
    await typeSteadily(page, bar(grid), '=+1');
    await expect(editor(grid)).toHaveValue('=+1');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => caret(bar(grid))).toBe(1);
    await setRoundTrip(150);
    await page.keyboard.press('F2');
    await page.keyboard.type('7*');
    await expect(bar(grid)).toHaveValue('=7*+1');
    // Both surfaces show the text typed; the next key follows at once, with answers to the held
    // keys still on their way (ticket 223: passed 20 of 20 on each host, 2026-10-17).
    await expect(editor(grid)).toHaveValue('=7*+1');
    await expect.poll(() => caret(bar(grid))).toBe(3);
    await page.keyboard.type('2');
    await expect(bar(grid)).toHaveValue('=7*2+1');
    await setRoundTrip(0);
    await page.keyboard.press('Escape');
    await expect(editor(grid)).toHaveCount(0);
});

// ---------------------------------------------------------------------------------------------
// F4 cycles the Reference at the caret (DC-45; ADR-0051, 2026-09-29). Where each edge case lands
// is SH-28's, pinned in layer 1; what is asked here is that the real key reaches the grid only
// while an edit is open, that both surfaces show the rewrite, that it is left selected where the
// caret was moved with a key or over a selection and a caret stands after it where typing left
// the caret (observed in Excel: the seventeenth Windows run, Part C; the readings of 2026-10-12,
// R1 (iv) and (v)), that while pointing it cycles the whole pointed Reference (R1 (vi)), and that
// a burst on a circuit is decided press by press from the text each key carries.

const FORMS = ['=$B$2', '=B$2', '=$B2', '=B2'];
const selectionOf = (locator) => locator.evaluate((input) => [input.selectionStart, input.selectionEnd]);

/**
 * Records every text Blazor writes into the Sheet's Cell Editor from here on, however close
 * together — a value set by a render fires no event, and two can land within one frame — by
 * wrapping the one field's own value setter. The field is the test's own grid's; the wrapper is
 * taken off as the test ends.
 */
async function recordEditorWrites(page) {
    await alterPage(page, (selector) => {
        const input = document.querySelector(selector);
        const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
        const written = [];
        Object.defineProperty(input, 'value', {
            configurable: true,
            get() { return native.get.call(this); },
            set(value) { written.push(value); native.set.call(this, value); },
        });
        window.__editorWrites = written;
        return () => {
            delete input.value;
            delete window.__editorWrites;
        };
    }, '.ex-grid:has(> .ex-formula-bar) .ex-viewport input.ex-editor');
}

/** The texts written since recordEditorWrites, a repeat of the one before it dropped. */
const editorWrites = (page) => page.evaluate(() => window.__editorWrites.filter((text, i, all) => text !== all[i - 1]));

for (const chrome of ['builtin', 'mud']) {
    test(`DC-45: =B2 and four F4 presses in a cell give $B$2, B$2, $B2 and B2, the caret after each (${chrome} Chrome) ${chromeHost(chrome)}`, async ({ page }) => {
        await underChrome(page, chrome);
        const grid = sheet(page);
        await pressCell(grid, 'F2');
        await page.keyboard.type('=B2');
        await expect(editor(grid)).toHaveValue('=B2');

        for (const form of FORMS) {
            await page.keyboard.press('F4');
            await expect(editor(grid)).toHaveValue(form);
            await expect(bar(grid)).toHaveValue(form);
            await expect.poll(() => caret(editor(grid))).toBe(form.length);
        }
        await expect(editor(grid)).toBeFocused();

        // What F4 wrote is what Enter commits.
        await page.keyboard.press('F4');
        await expect(editor(grid)).toHaveValue('=$B$2');
        await page.keyboard.press('Enter');
        await expect(editor(grid)).toHaveCount(0);
        await pressCell(grid, 'F2');
        await expect(bar(grid)).toHaveValue('=$B$2');
    });

    test(`DC-45: =B2 and four F4 presses in the Formula Bar give the same four forms, the caret after each, and the bar keeps the keyboard (${chrome} Chrome) ${chromeHost(chrome)}`, async ({ page }) => {
        await underChrome(page, chrome);
        const grid = sheet(page);
        await pressCell(grid, 'F2');
        await clickBarEnd(grid);
        await typeSteadily(page, bar(grid), '=B2');

        // Typed into the bar, the caret stands after the rewritten Reference, nothing selected
        // (observed, R1 (iv): =B2, F4 gave =$B$2 with a caret at its end).
        for (const form of FORMS) {
            await page.keyboard.press('F4');
            await expect(bar(grid)).toHaveValue(form);
            await expect(editor(grid)).toHaveValue(form);
            await expect.poll(() => selectionOf(bar(grid))).toEqual([form.length, form.length]);
        }
        await expect(bar(grid)).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(editor(grid)).toHaveCount(0);
    });
}

test('DC-45: with no edit open, F4 is left to the browser and opens nothing @behaviour', async ({ page }) => {
    const grid = sheet(page);
    await pressCell(grid, 'D2');
    // Prevented once the listener has seen it, so the browser does nothing with it either.
    await watchNextKey(page, 'F4', { preventAfter: true });

    await page.keyboard.press('F4');

    await expect.poll(() => keySeenUntouched(page), 'F4 reached the page untaken').toBe(true);
    await expect(editor(grid)).toHaveCount(0);
    await expectFocusAt(grid, 'D2');
    await expect(bar(grid)).toHaveValue('=B2*C2');
});

test('DC-45: F4 cycles the Reference the caret touches mid-text, and every Reference a selection covers or touches @behaviour', async ({ page }) => {
    const grid = sheet(page);
    await pressCell(grid, 'F2');
    await clickBarEnd(grid);
    await typeSteadily(page, bar(grid), '=A1+B2');
    // A press into the bar opens Caret: ← is the input's, and moves the caret to just after A1.
    for (let i = 0; i < 3; i++) {
        await page.keyboard.press('ArrowLeft');
    }
    await expect.poll(() => caret(bar(grid))).toBe(3);

    await page.keyboard.press('F4');
    await expect(bar(grid)).toHaveValue('=$A$1+B2');
    // Moved there by ←, the rewritten Reference is left selected, as Excel left it (observed: the
    // seventeenth Windows run, Part C, cases 2 to 4 with F2; R1 (v), in the bar).
    await expect.poll(() => selectionOf(bar(grid))).toEqual([1, 5]);

    // The whole text selected: both References go to the next form of the first, and the
    // selection covers what was rewritten.
    await page.keyboard.press('End');
    await page.keyboard.press('Shift+Home');
    await expect.poll(() => selectionOf(bar(grid))).toEqual([0, 8]);
    await page.keyboard.press('F4');
    await expect(bar(grid)).toHaveValue('=A$1+B$2');
    await expect(editor(grid)).toHaveValue('=A$1+B$2');
    await expect.poll(() => selectionOf(bar(grid))).toEqual([1, 8]);

    // Only the + selected: it touches both References, and both cycle, as Excel's F4 does
    // (observed by the user, 2026-09-29: + selected in =A1+B1 gives =$A$1+$B$1).
    await page.keyboard.press('Home');
    for (let i = 0; i < 4; i++) {
        await page.keyboard.press('ArrowRight');
    }
    await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(() => selectionOf(bar(grid))).toEqual([4, 5]);
    await page.keyboard.press('F4');
    await expect(bar(grid)).toHaveValue('=$A1+$B2');
    await expect.poll(() => selectionOf(bar(grid))).toEqual([1, 8]);
    await page.keyboard.press('Escape');
    await expect(editor(grid)).toHaveCount(0);
});

test('DC-45: while pointing, F4 cycles the pointed Reference and pointing goes on; the next arrow writes the relative form @behaviour', async ({ page }) => {
    const grid = sheet(page);
    await pressCell(grid, 'F2');
    await page.keyboard.type('=');
    await page.keyboard.press('ArrowDown');
    await expect(editor(grid)).toHaveValue('=F3');
    const point = grid.locator('.ex-selection .ex-point');

    await page.keyboard.press('F4');
    await expect(editor(grid)).toHaveValue('=$F$3');
    await expectCovers(point, grid, 'F3', 'F3');
    await expect(nameBox(grid)).toHaveValue('F3');
    await expect.poll(() => caret(editor(grid))).toBe(5);

    // The outline moves on, and writes its Reference as pointing writes it, in the relative form, as
    // Excel does (observed in the seventeenth Windows run, Part C, case 15b: =A3).
    await page.keyboard.press('ArrowDown');
    await expect(editor(grid)).toHaveValue('=F4');
    await expectCovers(point, grid, 'F4', 'F4');
    await page.keyboard.press('Escape');
    await expect(editor(grid)).toHaveCount(0);
});

// R1 (vi), (viii) and Part C's case 16, typed into D10 as Excel was: a pointed range cycles whole,
// pointing goes on over it with the caret at its end, and a key typed next follows it; Shift+Home
// extends the outline to the row's first column, still pointing.
test('DC-45/SH-28: while pointing, F4 cycles both ends of the pointed range, and a key typed next follows it (ADR-0051; R1 (vi); the seventeenth Windows run, Part C, case 16) @behaviour', async ({ page }) => {
    const grid = sheet(page);
    await pressCell(grid, 'D10');
    await page.keyboard.type('=');
    await page.keyboard.press('ArrowDown');
    await expect(editor(grid)).toHaveValue('=D11');
    await page.keyboard.press('Shift+ArrowDown');
    await expect(editor(grid)).toHaveValue('=D11:D12');
    const point = grid.locator('.ex-selection .ex-point');

    await page.keyboard.press('F4');

    await expect(editor(grid)).toHaveValue('=$D$11:$D$12');
    await expect(bar(grid)).toHaveValue('=$D$11:$D$12');
    await expectCovers(point, grid, 'D11', 'D12');
    await expect(nameBox(grid)).toHaveValue('D11');
    await expect.poll(() => selectionOf(editor(grid))).toEqual([12, 12]);

    await page.keyboard.type('+');
    await expect(editor(grid)).toHaveValue('=$D$11:$D$12+');
    await expect(point).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(editor(grid)).toHaveCount(0);
    await expectFocusAt(grid, 'D10');
});

test('ED-29/DC-19: in the Formula Bar, after =, ↓ does not point: the text stays =, nothing is outlined, F4 and ↓ change nothing, and + types on (ADR-0051; R1 (i) to (iii)) @behaviour', async ({ page }) => {
    const grid = sheet(page);
    await pressCell(grid, 'D10');
    await clickBarEnd(grid);
    await typeSteadily(page, bar(grid), '=');
    const point = grid.locator('.ex-selection .ex-point');

    await page.keyboard.press('ArrowDown');
    await expect(bar(grid)).toHaveValue('=');
    await expect(point).toHaveCount(0);
    await page.keyboard.press('F4');
    await page.keyboard.press('ArrowDown');
    await expect(bar(grid)).toHaveValue('=');
    await expect(editor(grid)).toHaveValue('=');
    await expect(point).toHaveCount(0);
    await expect(nameBox(grid)).toHaveValue('D10');

    await page.keyboard.type('+');
    await expect(bar(grid)).toHaveValue('=+');
    await expect(editor(grid)).toHaveValue('=+');
    await expect(point).toHaveCount(0);
    await expect(bar(grid)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(editor(grid)).toHaveCount(0);
});

// On a circuit each F4 is answered a round trip later, and the keys behind it are held until it
// is (ADR-0010), so each press carries the text the one before it left — never a text a round
// trip old. On WebAssembly the same burst runs as the case without a round trip.
test('DC-45: on a 150 ms circuit, four F4 presses in a burst give the four forms in order @blazor', async ({ page }) => {
    const grid = sheet(page);
    await pressCell(grid, 'F2');
    await page.keyboard.type('=B2');
    await expect(editor(grid)).toHaveValue('=B2');
    await recordEditorWrites(page);
    await setRoundTrip(150);

    for (let i = 0; i < 4; i++) {
        await page.keyboard.press('F4');
    }

    await expect.poll(async () => {
        const writes = await editorWrites(page);
        return writes.slice(writes.indexOf(FORMS[0]));
    }).toEqual(FORMS);
    await expect(editor(grid)).toHaveValue('=B2');
    await expect.poll(() => caret(editor(grid))).toBe(3);
    await setRoundTrip(0);
    await page.keyboard.press('Escape');
    await expect(editor(grid)).toHaveCount(0);
});

// The caret after a rewrite is placed a round trip after the render that carries the text, and
// setting the value leaves the browser's own caret at the end meanwhile. A second F4 in that gap
// carries that caret, which is not the user's: the Reference the first one rewrote cycles again,
// not the one at the end of the text.
test('DC-45: on a 150 ms circuit, a second F4 before the caret is placed cycles the same Reference @blazor', async ({ page }) => {
    const grid = sheet(page);
    await pressCell(grid, 'F2');
    await clickBarEnd(grid);
    await typeSteadily(page, bar(grid), '=A1+B2');
    for (let i = 0; i < 3; i++) {
        await page.keyboard.press('ArrowLeft');
    }
    await expect.poll(() => caret(bar(grid))).toBe(3);
    await setRoundTrip(150);

    await page.keyboard.press('F4');
    await page.keyboard.press('F4');

    // The bar is in Caret: the placement in flight carries the selection over $A$1 as it carried a
    // caret, and the second press cycles it again, which ends selected (ADR-0051).
    await expect(bar(grid)).toHaveValue('=A$1+B2');
    await expect.poll(() => selectionOf(bar(grid))).toEqual([1, 4]);
    // Once the grid has settled, the placements the two F4s owed have landed, and nothing else has changed.
    await settled(grid);
    await circuitQuiet();
    await expect(bar(grid)).toHaveValue('=A$1+B2');
    expect(await selectionOf(bar(grid))).toEqual([1, 4]);
    await setRoundTrip(0);
    await page.keyboard.press('Escape');
    await expect(editor(grid)).toHaveCount(0);
});

// The seventeenth Windows run put F4's edge cases to Excel (Part C). With the caret moved by ← —
// after F2 in the cell, or in the Formula Bar — Excel selected the rewritten Reference, and so does
// ExSheet; the two ends of a range cycle each on its own; a whole column cycles in two; typed into
// a cell (Enter mode) the caret stands after the rewritten Reference, whose column letters are
// written in upper case.

/** Opens an edit on F2 holding `text` with the caret after the Reference before its last character, as F2 and ← leave it in the cell, or a press at the bar's end and ← in the bar. */
async function caretBeforeTheLastCharacter(page, grid, surface, text) {
    await pressCell(grid, 'F2');
    if (surface === 'cell') {
        await page.keyboard.type(text);
        await expect(editor(grid)).toHaveValue(text);
        // Caret, Excel's Edit mode: ← moves the caret.
        await page.keyboard.press('F2');
    } else {
        await clickBarEnd(grid);
        await typeSteadily(page, bar(grid), text);
    }
    const field = surface === 'cell' ? editor(grid) : bar(grid);
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => caret(field)).toBe(text.length - 1);
    return field;
}

for (const surface of ['cell', 'bar']) {
    test(`SH-28/DC-45: =SUM(A1:B2), the caret after B2, F4 four times cycles B2 alone through its four forms, each selected (ADR-0051; the seventeenth Windows run, Part C, case 5; ${surface}) @behaviour`, async ({ page }) => {
        const grid = sheet(page);
        const field = await caretBeforeTheLastCharacter(page, grid, surface, '=SUM(A1:B2)');

        for (const [text, selected] of [
            ['=SUM(A1:$B$2)', [8, 12]], ['=SUM(A1:B$2)', [8, 11]], ['=SUM(A1:$B2)', [8, 11]], ['=SUM(A1:B2)', [8, 10]],
        ]) {
            await page.keyboard.press('F4');
            await expect(field).toHaveValue(text);
            await expect.poll(() => selectionOf(field)).toEqual(selected);
        }
        await page.keyboard.press('Escape');
        await expect(editor(grid)).toHaveCount(0);
    });
}

test('SH-28/DC-45: typed into a cell, F4 leaves the caret after the rewritten Reference, in upper case, and the other end of a range as typed (ADR-0051; the seventeenth Windows run, Part C, cases 21 and 22) @behaviour', async ({ page }) => {
    const grid = sheet(page);
    for (const [typed, cycled] of [['=b2', '=$B$2'], ['=B2:A1', '=B2:$A$1']]) {
        await pressCell(grid, 'F2');
        await page.keyboard.type(typed);
        await expect(editor(grid)).toHaveValue(typed);

        await page.keyboard.press('F4');

        await expect(editor(grid)).toHaveValue(cycled);
        await expect(bar(grid)).toHaveValue(cycled);
        await expect.poll(() => selectionOf(editor(grid))).toEqual([cycled.length, cycled.length]);
        await page.keyboard.press('Escape');
        await expect(editor(grid)).toHaveCount(0);
    }
});

// R1 (vii): typed into D10 in a cleared sheet, each from a fresh entry, Excel's Enter mode committed
// on Shift+→, Shift+↓ and Shift+← and extended the Selection from D10; on Ctrl+→ it committed and
// moved to XFD10, and on Ctrl+Shift+→ it committed and selected D10:XFD10. Row 10 of /sheet holds
// nothing past A10, as Excel's held nothing.
test('ED-2: typed into a cell, Shift+→, Shift+↓ and Shift+← commit and extend the Selection from it (ADR-0010; R1 (vii)) @behaviour', async ({ page }) => {
    const grid = sheet(page);
    const range = grid.locator('.ex-selection .ex-range');
    for (const [typed, key, from, to] of [
        ['abc', 'Shift+ArrowRight', 'D10', 'E10'],
        ['abc', 'Shift+ArrowDown', 'D10', 'D11'],
        ['=A1+B2', 'Shift+ArrowLeft', 'C10', 'D10'],
    ]) {
        await pressCell(grid, 'D10');
        await page.keyboard.type(typed);
        await expect(editor(grid)).toHaveValue(typed);

        await page.keyboard.press(key);

        await expect(editor(grid)).toHaveCount(0);
        await expectCovers(range, grid, from, to);
        await expect(nameBox(grid)).toHaveValue('D10');
        await expect(bar(grid)).toHaveValue(typed);
    }
});

/** Waits until the painted Selection range holds the cell at `address`, whole. */
async function expectRangeHolds(grid, address) {
    await expect.poll(async () => {
        const box = await grid.locator('.ex-selection .ex-range').boundingBox();
        const held = await cell(grid, address).boundingBox();
        if (!box || !held) {
            return 'not painted';
        }
        return box.x <= held.x + 1 && box.y <= held.y + 1 && box.x + box.width >= held.x + held.width - 1
            && box.y + box.height >= held.y + held.height - 1
            ? 'holds'
            : JSON.stringify({ box, held });
    }).toBe('holds');
}

test('ED-2: typed into a cell, Ctrl+→ commits and moves to the Sheet\'s last column; Ctrl+Shift+→ commits and selects to it (ADR-0010, ADR-0012; R1 (vii)) @behaviour', async ({ page }) => {
    const grid = sheet(page);
    await pressCell(grid, 'D10');
    await page.keyboard.type('abc');
    await expect(editor(grid)).toHaveValue('abc');

    await page.keyboard.press('Control+ArrowRight');

    await expect(editor(grid)).toHaveCount(0);
    await expect(nameBox(grid)).toHaveValue('XFD10');
    await expectSelectionIsCell(grid, 'XFD10');
    // What it committed is in D10, where Ctrl+← comes back to.
    await page.keyboard.press('Control+ArrowLeft');
    await expect(nameBox(grid)).toHaveValue('D10');
    await expect(bar(grid)).toHaveValue('abc');

    await page.keyboard.type('xyz');
    await expect(editor(grid)).toHaveValue('xyz');
    await page.keyboard.press('Control+Shift+ArrowRight');

    await expect(editor(grid)).toHaveCount(0);
    await expect(nameBox(grid)).toHaveValue('D10');
    await expect(bar(grid)).toHaveValue('xyz');
    // The Extent is kept in view, at the Sheet's last column, inside the range; the Focus, brought
    // back into view, is inside it too.
    await expectRangeHolds(grid, 'XFD10');
    await page.keyboard.press('Control+Backspace');
    await expectRangeHolds(grid, 'D10');
    await expectRangeHolds(grid, 'E10');
    await expect(nameBox(grid)).toHaveValue('D10');
});

test('ED-2/DC-19: typed = into a cell, Shift+↓ points a range from the edited cell instead of selecting text, and nothing commits (ADR-0010, ADR-0051) @behaviour', async ({ page }) => {
    const grid = sheet(page);
    await pressCell(grid, 'F2');
    await page.keyboard.type('=1+');
    await expect(editor(grid)).toHaveValue('=1+');

    await page.keyboard.press('Shift+ArrowDown');

    await expect(editor(grid)).toHaveValue('=1+F2:F3');
    await expectCovers(grid.locator('.ex-selection .ex-point'), grid, 'F2', 'F3');
    await expect(nameBox(grid)).toHaveValue('F2');
    await page.keyboard.press('Escape');
    await expect(editor(grid)).toHaveCount(0);
    await expectFocusAt(grid, 'F2');
});

// ---------------------------------------------------------------------------------------------
// Reference Outlines (DC-46; ADR-0057). Column A is pinned on /sheet, so an outline over A is
// painted in the pinned layer of the overlay and one over B and beyond in the scrollable layer.

/** How an outline is painted: its line's style and colour, and the ground it lays over its cells. */
const paintOf = (locator) => locator.evaluate((element) => {
    const style = getComputedStyle(element);
    return { line: style.outlineStyle, colour: style.outlineColor, ground: style.backgroundColor };
});

test('DC-46: =A1+B2:C3 outlines A1 and B2:C3, each once and in a colour of its own; Escape removes them @behaviour', async ({ page }) => {
    const grid = sheet(page);
    await clickCell(grid, 'F2');
    await page.keyboard.type('=A1+B2:C3');
    await expect(editor(grid)).toHaveValue('=A1+B2:C3');

    // One element per range, never one per cell (ADR-0008): two in all, over six cells.
    await expect(grid.locator('.ex-reference-outline')).toHaveCount(2);
    const a1 = grid.locator('.ex-selection-pinned .ex-reference-outline.ex-reference-1');
    const b2c3 = grid.locator('.ex-selection .ex-reference-outline.ex-reference-2');
    await expectCovers(a1, grid, 'A1', 'A1');
    await expectCovers(b2c3, grid, 'B2', 'C3');
    // Solid over a pale wash of its colour, and the two colours tell the References apart.
    const first = await paintOf(a1);
    const second = await paintOf(b2c3);
    expect(first.line).toBe('solid');
    expect(second.line).toBe('solid');
    expect(first.colour).not.toBe(second.colour);
    expect(first.ground).not.toBe('rgba(0, 0, 0, 0)');
    // The Focus is still the cell being edited.
    await expectCovers(grid.locator('.ex-selection .ex-focus'), grid, 'F2', 'F2');

    await page.keyboard.press('Escape');
    await expect(editor(grid)).toHaveCount(0);
    await expect(grid.locator('.ex-reference-outline')).toHaveCount(0);
});

test('DC-46: a Reference across the pinned boundary is drawn whole in each layer and clipped to its side, as a selected range is (ADR-0008) @behaviour', async ({ page }) => {
    const grid = sheet(page);
    await clickCell(grid, 'F2');
    await page.keyboard.type('=A1:B2');
    await expect(editor(grid)).toHaveValue('=A1:B2');

    // Column A is pinned on /sheet: one element in each layer, each the whole of A1:B2, each cut
    // to its own side, so the outline drawn inside the edge has no line down the boundary.
    const pinned = grid.locator('.ex-selection-pinned .ex-reference-outline.ex-reference-1');
    const scrollable = grid.locator('.ex-selection .ex-reference-outline.ex-reference-1');
    await expectCovers(pinned, grid, 'A1', 'B2');
    await expectCovers(scrollable, grid, 'A1', 'B2');
    expect(await pinned.evaluate((element) => getComputedStyle(element).clipPath)).toMatch(/^inset\(0(px)? \d/);
    expect(await scrollable.evaluate((element) => getComputedStyle(element).clipPath)).toMatch(/^inset\(0(px)? 0(px)? 0(px)? \d/);
    await page.keyboard.press('Escape');
    await expect(editor(grid)).toHaveCount(0);
});

// Dragging a Reference Outline (DC-67, SH-69; ADR-0480): what only a browser shows is that its grips take the pointer
// with the stylesheet's cursor while the overlay beneath takes none, and that the drag's moves then reach the rows.
// The arithmetic of a move and a resize, Escape and the caret are layer 2's.
test('DC-67: an outline\'s edge moves its Reference and its corner square resizes it, under the browser\'s own cursor @behaviour', async ({ page }) => {
    const grid = sheet(page);
    await clickCell(grid, 'F2');
    await page.keyboard.type('=$B$2+C3:D4');
    await expect(editor(grid)).toHaveValue('=$B$2+C3:D4');
    // Four squares to an outline, each drawn by the browser as what stands at its own middle, with its cursor.
    await expect(grid.locator('.ex-reference-square')).toHaveCount(8);
    const edge = grid.locator('.ex-selection .ex-reference-grip.ex-reference-1[data-ex-grip=top]');
    const square = grid.locator('.ex-selection .ex-reference-grip.ex-reference-2[data-ex-grip=bottomRight]');
    const cursorAtMiddle = (locator) => locator.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const top = document.elementFromPoint(box.x + (box.width / 2), box.y + (box.height / 2));
        return top === element ? getComputedStyle(element).cursor : `covered by ${top?.className ?? 'nothing'}`;
    });
    expect(await cursorAtMiddle(edge)).toBe('move');
    expect(await cursorAtMiddle(square)).toBe('nwse-resize');

    // B2's top edge, pressed over B2 and carried three rows down: the Reference keeps its form.
    const from = await boxOf(edge);
    const to = await boxOf(cell(grid, 'B5'));
    await page.mouse.move(from.x + (from.width / 2), from.y + (from.height / 2));
    await page.mouse.down();
    await page.mouse.move(to.x + (to.width / 2), to.y + (to.height / 2), { steps: 6 });
    await expect(editor(grid)).toHaveValue('=$B$5+C3:D4');
    await page.mouse.up();
    await expectCovers(grid.locator('.ex-selection .ex-reference-outline.ex-reference-1'), grid, 'B5', 'B5');

    // C3:D4's bottom-right square, carried to E6: resized from C3.
    const corner = await boxOf(square);
    const far = await boxOf(cell(grid, 'E6'));
    await page.mouse.move(corner.x + (corner.width / 2), corner.y + (corner.height / 2));
    await page.mouse.down();
    await page.mouse.move(far.x + (far.width / 2), far.y + (far.height / 2), { steps: 6 });
    await page.mouse.up();
    await expect(editor(grid)).toHaveValue('=$B$5+C3:E6');
    await expectCovers(grid.locator('.ex-selection .ex-reference-outline.ex-reference-2'), grid, 'C3', 'E6');
    // The keyboard never left the edit.
    await expect(editor(grid)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(editor(grid)).toHaveCount(0);
});

test('DC-46: =A1+A1 outlines A1 once per Reference, in one colour (the eighth Windows run) @behaviour', async ({ page }) => {
    const grid = sheet(page);
    await clickCell(grid, 'F2');
    await page.keyboard.type('=A1+A1');
    await expect(editor(grid)).toHaveValue('=A1+A1');

    // Excel draws each Reference's outline, so the wash over A1 is laid twice.
    await expect(grid.locator('.ex-reference-outline')).toHaveCount(2);
    await expect(grid.locator('.ex-reference-outline.ex-reference-1')).toHaveCount(2);
    await expectCovers(grid.locator('.ex-reference-outline.ex-reference-1').first(), grid, 'A1', 'A1');
    await page.keyboard.press('Escape');
    await expect(editor(grid)).toHaveCount(0);
});

test('DC-46: =, ↓, ↓ outlines the pointed cell in the first colour under dashes in the Focus outline\'s colour, which go once an operator follows; Enter removes them all @behaviour', async ({ page }) => {
    const grid = sheet(page);
    await clickCell(grid, 'F2');
    await page.keyboard.type('=');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(editor(grid)).toHaveValue('=F4');

    // As Excel draws it (the eighth Windows run): F4 has its own Reference Outline, solid in the
    // first colour over a wash, and Point's dashes lie over it in the Focus outline's colour.
    const point = grid.locator('.ex-selection .ex-point');
    await expect(point).toHaveClass(/\bex-point-on-reference\b/);
    await expectCovers(point, grid, 'F4', 'F4');
    const f4 = grid.locator('.ex-selection .ex-reference-outline.ex-reference-1');
    await expect(grid.locator('.ex-reference-outline')).toHaveCount(1);
    await expectCovers(f4, grid, 'F4', 'F4');
    const pointed = await paintOf(point);
    const outlined = await paintOf(f4);
    const focus = await paintOf(grid.locator('.ex-selection .ex-focus'));
    expect(pointed.line).toBe('dashed');
    expect(pointed.colour).toBe(focus.colour);
    expect(outlined.line).toBe('solid');
    expect(outlined.colour).not.toBe(focus.colour);
    expect(outlined.ground).not.toBe('rgba(0, 0, 0, 0)');

    // An operator ends pointing: the dashes go, F4 keeps its outline in the same colour, and the
    // next ↓ points afresh from the edited cell, in the second colour.
    await page.keyboard.type('+');
    await expect(point).toHaveCount(0);
    await expectCovers(f4, grid, 'F4', 'F4');
    expect((await paintOf(f4)).colour).toBe(outlined.colour);
    await page.keyboard.press('ArrowDown');
    await expect(editor(grid)).toHaveValue('=F4+F3');
    await expectCovers(point, grid, 'F3', 'F3');
    await expectCovers(grid.locator('.ex-selection .ex-reference-outline.ex-reference-2'), grid, 'F3', 'F3');
    await expect(grid.locator('.ex-reference-outline')).toHaveCount(2);

    await page.keyboard.press('Enter');
    await expect(editor(grid)).toHaveCount(0);
    await expect(grid.locator('.ex-reference-outline')).toHaveCount(0);
    await expect(grid.locator('.ex-point')).toHaveCount(0);
});

// ---------------------------------------------------------------------------------------------
// A Linked Table's columns, outlined in the grid that shows them (SH-31, DC-50; ADR-0057). The
// Sheet tells which of the table's columns the Formula being edited reads, and in which colour; the
// Pointing Scope /sheet puts it in with the positions grid beside it passes that to the grid, which
// outlines each column over all its rows (ADR-0058). The page wires no OutlinedColumns. The
// positions grid holds no Selection and no edit for it, and its five rows are all painted.

const positionsGrid = (page) => page.locator('#sheet-positions .ex-grid');

test('SH-31/DC-50: =A1+SUM(Positions[PV]) outlines the positions grid\'s PV column in the colour Positions[PV] was given; Escape removes it @behaviour', async ({ page }) => {
    const grid = sheet(page);
    const positions = positionsGrid(page);
    await clickCell(grid, 'F2');
    await page.keyboard.type('=A1+SUM(Positions[PV])');
    await expect(editor(grid)).toHaveValue('=A1+SUM(Positions[PV])');

    // A1 comes first and takes the first colour, on the Sheet. Positions[PV] takes the second, and
    // its outline is in the positions grid, over the PV column's body, first row to last: never
    // on the Sheet, which does not show the table.
    const pv = positions.locator('.ex-reference-outline');
    await expect(pv).toHaveCount(1);
    await expect(pv).toHaveClass(/\bex-reference-2\b/);
    await expectCovers(pv, positions, 'C1', 'C5');
    await expect(grid.locator('.ex-reference-outline')).toHaveCount(1);
    await expect(grid.locator('.ex-reference-outline')).toHaveClass(/\bex-reference-1\b/);
    // Painted as a Reference Outline is — solid, over a wash — and in a colour of its own.
    const column = await paintOf(pv);
    const a1 = await paintOf(grid.locator('.ex-reference-outline'));
    expect(column.line).toBe('solid');
    expect(column.ground).not.toBe('rgba(0, 0, 0, 0)');
    expect(column.colour).not.toBe(a1.colour);
    // The positions grid was not selected or edited for it.
    await expect(positions.locator('.ex-range, .ex-focus, .ex-editor')).toHaveCount(0);

    await page.keyboard.press('Escape');
    await expect(editor(grid)).toHaveCount(0);
    await expect(positions.locator('.ex-reference-outline')).toHaveCount(0);
    await expect(grid.locator('.ex-reference-outline')).toHaveCount(0);
});

test('SH-31/DC-50: each column read is outlined once in its colour, whatever the Formula\'s casing; Enter removes them all @behaviour', async ({ page }) => {
    const grid = sheet(page);
    const positions = positionsGrid(page);
    await clickCell(grid, 'F2');
    await page.keyboard.type('=XLOOKUP("R-4471", positions[id], Positions[PV])+SUM(POSITIONS[pv])');
    await expect(editor(grid)).toHaveValue('=XLOOKUP("R-4471", positions[id], Positions[PV])+SUM(POSITIONS[pv])');

    // Id first, PV second; PV read twice is outlined once. Book is not read.
    await expect(positions.locator('.ex-reference-outline')).toHaveCount(2);
    await expectCovers(positions.locator('.ex-reference-outline.ex-reference-1'), positions, 'A1', 'A5');
    await expectCovers(positions.locator('.ex-reference-outline.ex-reference-2'), positions, 'C1', 'C5');

    await page.keyboard.press('Enter');
    await expect(editor(grid)).toHaveCount(0);
    // 318.25 + 1189.4: the Formula reads the table the grid shows.
    await expect(cell(grid, 'F2')).toHaveText('1507.65');
    await expect(positions.locator('.ex-reference-outline')).toHaveCount(0);
});

// ---------------------------------------------------------------------------------------------
// The fill handle (DC-13, DC-27)

async function dragHandle(page, grid, from, to) {
    // The handle stands at the bottom-right of the Selection's last range once the render that
    // placed the Selection has landed; grabbed before that, it would be the old Selection's.
    const corner = await boxOf(cell(grid, from));
    await expect.poll(async () => {
        const box = await grid.locator('.ex-fill-handle').boundingBox();
        return box !== null
            && Math.abs(box.x + box.width / 2 - (corner.x + corner.width)) <= 2
            && Math.abs(box.y + box.height / 2 - (corner.y + corner.height)) <= 2;
    }).toBe(true);
    const handle = await boxOf(grid.locator('.ex-fill-handle'));
    const target = await boxOf(cell(grid, to));
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    // A few steps, as a hand moves; slightly off the axis, which the core ignores.
    const toX = target.x + target.width / 2;
    const toY = target.y + target.height / 2;
    await page.mouse.move(toX + 3, toY, { steps: 8 });
    await fillDragHeard(page, grid, toX + 3, toY);
    await page.mouse.up();
    // The release fills, and on a circuit the render that writes the fill lands a round trip
    // later. A press straight after it caught E2 between two renders, with no box to press
    // (CI, Server host, msedge: one run in three of DC-13's fill right, 2026-10-02), so the next
    // step waits for the host to have said all it will (ADR-0056, note of 2026-10-02).
    await circuitQuiet();
}

/**
 * Waits until the fill drag's target outline is painted, nudging the held pointer a pixel back and
 * forth at (x, y) meanwhile. The drag's move handler arrives with the render that answered the
 * press (ADR-0008, ADR-0021): on a circuit, a move made within that round trip is not heard, and a
 * pointer held still after it paints no target until it moves again, as a hand does. The release
 * fills to where it lands either way. Found on CI, Server host: a press, one row down and still.
 */
async function fillDragHeard(page, grid, x, y) {
    let nudge = 0;
    await expect.poll(async () => {
        await page.mouse.move(x + (nudge++ % 2), y);
        return grid.locator('.ex-fill-target').count();
    }).toBe(1);
}

for (const chrome of ['builtin', 'mud']) {
    test(`DC-13/DC-27: dragging the fill handle continues a series; the Selection is source and target (${chrome} Chrome) ${chromeHost(chrome)}`, async ({ page }) => {
        await underChrome(page, chrome);
        const grid = sheet(page);
        await enter(page, grid, 'F2', '1');
        await enter(page, grid, 'F3', '2');
        await clickCell(grid, 'F2');
        await clickCell(grid, 'F3', { modifiers: ['Shift'] });
        // The handle is painted at the bottom-right of the Selection, in the overlay (dragHandle
        // waits for it there, and grabs it where it is painted).
        await dragHandle(page, grid, 'F3', 'F6');
        await expect(cell(grid, 'F4')).toHaveText('3');
        await expect(cell(grid, 'F5')).toHaveText('4');
        await expect(cell(grid, 'F6')).toHaveText('5');
        // Only the one axis: nothing was written beside the column.
        await expect(cell(grid, 'G4')).toHaveText('');
        await expectCovers(grid.locator('.ex-selection .ex-range'), grid, 'F2', 'F6');
        await expect(grid.locator('.ex-fill-target')).toHaveCount(0);

        // A fill is one step: one Ctrl+Z takes it all back, the Selection is where the user left it.
        await page.keyboard.press('ControlOrMeta+Z');
        await expect(cell(grid, 'F4')).toHaveText('');
        await expect(cell(grid, 'F6')).toHaveText('');
        await expect(cell(grid, 'F3')).toHaveText('2');
    });
}

test('DC-13: the edge auto-scroll carries a fill past the bottom of the Viewport @behaviour', async ({ page }) => {
    const grid = sheet(page);
    // The Sheet's foot is below the window as the page opens, and Firefox sends a press held there to nobody.
    await grid.locator('.ex-scroller').evaluate((element) => element.scrollIntoView({ block: 'end' }));
    await enter(page, grid, 'E2', '1');
    await enter(page, grid, 'E3', '2');
    await clickCell(grid, 'E2');
    await clickCell(grid, 'E3', { modifiers: ['Shift'] });
    // spec-lint: early-read: E3 is in view near the top, and the Shift+press on it does not move it; only its box is read
    const corner = await boxOf(cell(grid, 'E3'));
    await expect.poll(async () => {
        const box = await grid.locator('.ex-fill-handle').boundingBox();
        return box !== null && Math.abs(box.y + box.height / 2 - (corner.y + corner.height)) <= 2;
    }).toBe(true);
    const handle = await boxOf(grid.locator('.ex-fill-handle'));
    const scroller = await boxOf(grid.locator('.ex-scroller'));
    const readable = await grid.locator('.ex-scroller').evaluate((element) => element.clientHeight);
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    // A row down first: the fill drag has begun once its target outline is painted.
    await page.mouse.move(handle.x + handle.width / 2, handle.y + 28, { steps: 3 });
    await fillDragHeard(page, grid, handle.x + handle.width / 2, handle.y + 28);
    // Held in the band at the Viewport's bottom edge (ADR-0008): the rows scroll under the
    // pointer and the target follows them. The edge is above the scroll bar, where one takes a strip.
    await page.mouse.move(handle.x + handle.width / 2, scroller.y + readable - 10, { steps: 10 });
    // Read as the scroll offset: the band scrolls up to eight rows a tick, so any one row
    // passes through the Viewport faster than a locator polls for it.
    await expect.poll(() => grid.locator('.ex-scroller').evaluate((el) => el.scrollTop), { timeout: 10_000 })
        .toBeGreaterThan(30 * 28);
    await page.mouse.up();
    await expect(grid.locator('.ex-fill-target')).toHaveCount(0);
    // The series runs from E2 to wherever the drag was released, one number per row, and the
    // Selection is all of it: Ctrl+↓ from E2 finds its end.
    await goTo(grid, 'E2');
    await page.keyboard.press('ControlOrMeta+ArrowDown');
    // Waited for, not read once: the Focus moves when the key's answer lands, and on a circuit
    // that is a round trip — through the Consumer's edge answer (ADR-0050) — after the press
    // returns. Read at once, the Name Box still said E2 (the fifth Windows run, Server host).
    await expect.poll(async () => Number((await nameBox(grid).inputValue()).slice(1)))
        .toBeGreaterThan(20);
    const end = await nameBox(grid).inputValue();
    const last = Number(end.slice(1));
    await expectFocusAt(grid, end);
    await expect(cell(grid, end)).toHaveText(String(last - 1));
});

test('DC-13: a Formula filled right shifts its References; a refused pattern leaves the Selection on the source @behaviour', async ({ page }) => {
    const grid = sheet(page);
    // D2 =B2*C2 filled down to D2:D4's neighbours is already there; fill it right into E and F.
    await clickCell(grid, 'D2');
    await dragHandle(page, grid, 'D2', 'F2');
    await clickCell(grid, 'E2');
    await expect(bar(grid)).toHaveValue('=C2*D2');
    await clickCell(grid, 'F2');
    await expect(bar(grid)).toHaveValue('=D2*E2');

    // Text Excel would continue as a series (Item 3, Item 4) is a pattern ExSheet does not have:
    // refused, said so, nothing written — never copies — and the Selection
    // stays on the source.
    await enter(page, grid, 'E6', 'Item 1');
    await enter(page, grid, 'E7', 'Item 2');
    await clickCell(grid, 'E6');
    await clickCell(grid, 'E7', { modifiers: ['Shift'] });
    await dragHandle(page, grid, 'E7', 'E9');
    await expect(cell(grid, 'E8')).toHaveText('');
    await expectCovers(grid.locator('.ex-selection .ex-range'), grid, 'E6', 'E7');
    await expect(page.locator('.ex-sheet-notice')).not.toBeEmpty();
});

/** A Column Heading by its letters, and a Row Heading by its number, as headings.spec.mjs finds them. */
const columnHeading = (grid, letters) => grid.locator('.ex-header-cell', { hasText: new RegExp(`^${letters}$`) });
const rowHeading = (grid, number) => grid.locator('.ex-row .ex-row-heading', { hasText: new RegExp(`^${number}$`) });

/**
 * Waits for the handle of a whole axis to stand where `where` says (ADR-0050 item 5): given the box
 * of the cell whose corner it is at and the handle's side, `{ x, y }`, the handle's centre.
 */
async function expectHandleAt(grid, cornerCell, where) {
    const corner = await boxOf(cell(grid, cornerCell));
    await expect.poll(async () => {
        const box = await grid.locator('.ex-fill-handle').boundingBox();
        if (box === null) {
            return 'not painted';
        }
        const want = where(corner, box.width);
        return JSON.stringify({
            x: Math.round(box.x + box.width / 2 - want.x),
            y: Math.round(box.y + box.height / 2 - want.y),
        });
    }).toBe(JSON.stringify({ x: 0, y: 0 }));
}

/**
 * Drags the handle of a whole axis to the cell at `to`, once it stands where `where` says
 * (expectHandleAt). As dragHandle, a few steps and the target outline waited for.
 */
async function dragAxisHandle(page, grid, cornerCell, where, to) {
    await expectHandleAt(grid, cornerCell, where);
    const handle = await boxOf(grid.locator('.ex-fill-handle'));
    const target = await boxOf(cell(grid, to));
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    const toX = target.x + target.width / 2;
    const toY = target.y + target.height / 2;
    await page.mouse.move(toX, toY + 3, { steps: 8 });
    // As fillDragHeard, but a whole row's target crosses the pinned boundary and is outlined in
    // both layers, so one outline or two.
    let nudge = 0;
    await expect.poll(async () => {
        await page.mouse.move(toX + (nudge++ % 2), toY + 3);
        return grid.locator('.ex-fill-target').count();
    }).toBeGreaterThan(0);
    await page.mouse.up();
    await circuitQuiet();
}

/**
 * Presses the handle of a whole axis once it stands where `where` puts it (expectHandleAt), moves
 * along the axis the range already spans to the cell at `to`, inside the range, and releases there: a
 * drag that reaches nothing past a whole column or row. The handle standing where it was afterwards
 * shows the Selection is still the whole axis, so the press was the handle's and not a drag across
 * the cells, which would have left a range ending at `to`.
 */
async function dragAxisHandleAlong(page, grid, cornerCell, where, to) {
    await expectHandleAt(grid, cornerCell, where);
    const handle = await boxOf(grid.locator('.ex-fill-handle'));
    const target = await boxOf(cell(grid, to));
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 8 });
    await page.mouse.up();
    await circuitQuiet();
    await expectHandleAt(grid, cornerCell, where);
}

test('DC-12/DC-13: a whole column\'s handle stands beside its Heading; dragged right it fills every row, a lone number as a series, and dragged down it changes nothing (the readings of 2026-10-12, R5 (3)) @behaviour', async ({ page }) => {
    const grid = sheet(page);
    // R5's column C, on column E, which is free on the page's Sheet; F lies clear of the Viewport's
    // right edge band. R5 dragged two columns; one is enough here, and two are layer 2's.
    await enter(page, grid, 'E1', '1');
    await enter(page, grid, 'E3', 'a');
    await enter(page, grid, 'E9', '=ROW()');
    await columnHeading(grid, 'E').click({ force: true });
    await expectFocusAt(grid, 'E1');
    // At E1's top-right corner: centred on E's right edge, its top on E1's top, beside the Heading.
    const topRight = (e1, side) => ({ x: e1.x + e1.width, y: e1.y + side / 2 });

    // Down, inside the column: a whole column has no rows past it, and nothing changes.
    await dragAxisHandleAlong(page, grid, 'E1', topRight, 'E8');
    await expectFocusAt(grid, 'E1');
    await expect(cell(grid, 'E8')).toHaveText('');
    await expect(cell(grid, 'F1')).toHaveText('');

    // Right: every row of F, the lone 1 going on as 2, the text copied, =ROW() filled as a Formula.
    await dragAxisHandle(page, grid, 'E1', topRight, 'F3');
    await expect(cell(grid, 'F1')).toHaveText('2');
    await expect(cell(grid, 'F2')).toHaveText('');
    await expect(cell(grid, 'F3')).toHaveText('a');
    await expect(cell(grid, 'F9')).toHaveText('9');
    // Along one axis only: nothing beside what E held.
    await expect(cell(grid, 'G1')).toHaveText('');
    // The Selection is E:F, whole columns, its handle at F1's top-right (R5 (3): C:E).
    await expectHandleAt(grid, 'F1', topRight);
    await pressCell(grid, 'F9');
    await expect(bar(grid)).toHaveValue('=ROW()');

    // One step on the undo stack, as a fill always is.
    await page.keyboard.press('ControlOrMeta+Z');
    await expect(cell(grid, 'F1')).toHaveText('');
    await expect(cell(grid, 'F9')).toHaveText('');
    await expect(cell(grid, 'E1')).toHaveText('1');
});

test('DC-12/DC-13: a whole row\'s handle stands at the row\'s left, beside its Heading; dragged down it fills every column, a lone number as a series, and dragged across it changes nothing (the readings of 2026-10-12, R5 (4)) @behaviour', async ({ page }) => {
    const grid = sheet(page);
    // R5's row 3, on row 6, which is free on the page's Sheet, between the table and the dates below
    // it. Rows 7 and 8 hold those dates ("As of", "Due"): the fill writes over them, blanks too, as
    // R5's wrote over every column of rows 4 and 5, and the undo gives them back.
    await expect(cell(grid, 'A7')).toHaveText('As of');
    await enter(page, grid, 'A6', '1');
    await enter(page, grid, 'C6', 'a');
    await enter(page, grid, 'E6', '=COLUMN()');
    await pressAt(rowHeading(grid, 6));
    await expectFocusAt(grid, 'A6');
    // At A6's bottom-left corner: its left on A's left, beside the Heading, centred on the row's bottom.
    const bottomLeft = (a6, side) => ({ x: a6.x + side / 2, y: a6.y + a6.height });

    // Across, inside the row: nothing changes.
    await dragAxisHandleAlong(page, grid, 'A6', bottomLeft, 'D6');
    await expectFocusAt(grid, 'A6');
    await expect(cell(grid, 'A7')).toHaveText('As of');
    await expect(cell(grid, 'C7')).toHaveText('');

    await dragAxisHandle(page, grid, 'A6', bottomLeft, 'D8');
    await expect(cell(grid, 'A7')).toHaveText('2');
    await expect(cell(grid, 'A8')).toHaveText('3');
    await expect(cell(grid, 'C8')).toHaveText('a');
    await expect(cell(grid, 'E8')).toHaveText('5');
    // B6 is blank, and its blank is copied over B7's date.
    await expect(cell(grid, 'B7')).toHaveText('');
    // The Selection is rows 6:8, its handle at A8's bottom-left (R5 (4): 3:5).
    await expectHandleAt(grid, 'A8', bottomLeft);
    await pressCell(grid, 'E8');
    await expect(bar(grid)).toHaveValue('=COLUMN()');

    await page.keyboard.press('ControlOrMeta+Z');
    await expect(cell(grid, 'A7')).toHaveText('As of');
    await expect(cell(grid, 'A8')).toHaveText('Due');
    await expect(cell(grid, 'B7')).not.toHaveText('');
    await expect(cell(grid, 'E8')).toHaveText('');
    await expect(cell(grid, 'E6')).toHaveText('5');
});

test('DC-12/DC-13: with row 1 scrolled away, a whole column\'s handle stays at the top of the part in view and fills from there (the readings of 2026-10-12, R5 (5)) @behaviour', async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', SHEET_COMPRESSED);
    const grid = sheet(page);
    await enter(page, grid, 'E1', '1');
    await enter(page, grid, 'E5', 'x');
    await columnHeading(grid, 'E').click({ force: true });
    await expectFocusAt(grid, 'E1');
    // Three rows down, as R5's three presses on the scroll bar's arrow left it: row 4 at the top.
    const rowHeight = (await boxOf(cell(grid, 'E2'))).height;
    await grid.locator('.ex-scroller').first().evaluate((scroller, px) => { scroller.scrollTop = px; }, 3 * rowHeight);
    await expect(grid.locator('.ex-viewport').first()).toHaveAttribute('data-ex-first-row', '3');

    // At E4's top-right, the top of the part in view, and grabbed there.
    await dragAxisHandle(page, grid, 'E4', (e4, side) => ({ x: e4.x + e4.width, y: e4.y + side / 2 }), 'F6');
    await expect(cell(grid, 'F5')).toHaveText('x');
    await grid.locator('.ex-scroller').first().evaluate((scroller) => { scroller.scrollTop = 0; });
    await expect(cell(grid, 'F1')).toHaveText('2');
    await page.keyboard.press('ControlOrMeta+Z');
    await expect(cell(grid, 'F1')).toHaveText('');
});

// ---------------------------------------------------------------------------------------------
// The clipboard (DC-8, DC-33, SH-14)

test('DC-8: a block pasted from the real clipboard onto one cell spills, and becomes the Selection @behaviour', async ({ page }) => {
    const grid = sheet(page);
    await page.evaluate(() => navigator.clipboard.writeText('1\t2\r\n3\t=F2+G2\r\n'));
    await clickCell(grid, 'F2');
    await page.keyboard.press('ControlOrMeta+V');
    await expect(cell(grid, 'F2')).toHaveText('1');
    await expect(cell(grid, 'G2')).toHaveText('2');
    await expect(cell(grid, 'F3')).toHaveText('3');
    // Shown text is read as typed, so the Formula is a Formula.
    await expect(cell(grid, 'G3')).toHaveText('3');
    await expectCovers(grid.locator('.ex-selection .ex-range'), grid, 'F2', 'G3');
    await expect(nameBox(grid)).toHaveValue('F2');
    // One paste, one step.
    await page.keyboard.press('ControlOrMeta+Z');
    await expect(cell(grid, 'F2')).toHaveText('');
    await expect(cell(grid, 'G3')).toHaveText('');
});

// An edit that ends leaves a collapsed caret in the document where its field stood, while the
// root holds DOM focus again; the next press on the rows moves that caret to the nearest text
// the page can select, outside the grid. The browser aims Ctrl+C and Ctrl+V at the selection,
// not at the focused root, so after the first edit every copy and paste went past the grid until
// DOM focus left it and came back (found on /sheet, 2026-09-29). Every way out of an edit, under
// both Chromes, followed by a copy and a paste by keyboard.
for (const chrome of ['builtin', 'mud']) {
    test(`CP-6/CP-10/CP-14: Ctrl+C and Ctrl+V reach the grid after every way out of an edit (${chrome} Chrome) ${chromeHost(chrome)}`, async ({ page }) => {
        await underChrome(page, chrome);
        const grid = sheet(page);
        const copied = async (address, text) => {
            await page.evaluate(() => navigator.clipboard.writeText('SENTINEL'));
            await clickCell(grid, address);
            await page.keyboard.press('ControlOrMeta+C');
            // On the Server host every copy takes the asynchronous route (ADR-0005).
            await expect.poll(async () => ((await readClipboard(page))['text/plain'] ?? '').trimEnd(), { timeout: 5000 })
                .toBe(text);
        };
        // Before any edit: the copy route as it always was.
        await copied('B2', '12');

        // Enter in the Cell Editor commits and moves.
        await enter(page, grid, 'E1', '5');
        await expect(cell(grid, 'E1')).toHaveText('5');
        await expectKeyboardOn(grid);
        await copied('C2', '0.5');
        await copied('B3', '7');

        // Tab commits and moves right.
        await clickCell(grid, 'E2');
        await page.keyboard.type('6');
        await expect(editor(grid)).toHaveValue('6');
        await page.keyboard.press('Tab');
        await expect(editor(grid)).toHaveCount(0);
        await expect(cell(grid, 'E2')).toHaveText('6');
        await copied('B2', '12');

        // Escape cancels.
        await clickCell(grid, 'E3');
        await page.keyboard.type('7');
        await expect(editor(grid)).toHaveValue('7');
        await page.keyboard.press('Escape');
        await expect(editor(grid)).toHaveCount(0);
        await expect(cell(grid, 'E3')).toHaveText('');
        await copied('C2', '0.5');

        // Enter and Escape in the Formula Bar, whose field stays in the page. The cell is pressed
        // until the bar shows it: on the Server host the bar read a round trip early still shows
        // C2's 0.5, and the typing was expected after it, where the grid rightly wrote 8 alone
        // (CI, the Server host, 2026-10-01).
        await pressCell(grid, 'E4');
        await clickBarEnd(grid);
        await typeSteadily(page, bar(grid), '8');
        await page.keyboard.press('Enter');
        await expect(editor(grid)).toHaveCount(0);
        await expect(cell(grid, 'E4')).toHaveText('8');
        await expectKeyboardOn(grid);
        await copied('B3', '7');
        await pressCell(grid, 'E5');
        await clickBarEnd(grid);
        await typeSteadily(page, bar(grid), '9');
        await page.keyboard.press('Escape');
        await expect(editor(grid)).toHaveCount(0);
        await expect(cell(grid, 'E5')).toHaveText('');
        await expectKeyboardOn(grid);
        await copied('B2', '12');

        // And a paste after an edit lands where the Selection is.
        await enter(page, grid, 'E6', '1');
        await page.evaluate(() => navigator.clipboard.writeText('42'));
        await clickCell(grid, 'F6');
        await page.keyboard.press('ControlOrMeta+V');
        await expect(cell(grid, 'F6')).toHaveText('42');
    });
}

// A clipboard key typed while the grid is still answering a key or a press before it (ED-22,
// ADR-0010 of 2026-10-02). Held as a key it was lost: a copy or a paste dispatched from script does
// nothing, so the clipboard kept what it held and the paste never landed — CP-6 above failed so in
// 4 to 7 runs of 100 on the Server host, wherever its click came inside the answer to an edit's
// end. On a 150 ms circuit every key here is typed inside a hold, so every run takes that path; the
// copy or paste its key fires is taken in its place and done at its turn, where the keyboard is
// then. On WebAssembly it is the case without a round trip.
for (const chrome of ['builtin', 'mud']) {
    test(`ED-22/ADR-0010: Ctrl+C and Ctrl+V typed at once behind an edit's end, a press and F2 are done in their turn on a 150 ms circuit (${chrome} Chrome) @blazor`, async ({ page }) => {
        await underChrome(page, chrome);
        const grid = sheet(page);
        await setRoundTrip(150);

        // Enter, then Ctrl+V at once: the paste lands in the cell the Focus moved to.
        await page.evaluate(() => navigator.clipboard.writeText('42'));
        await clickCell(grid, 'E1');
        await page.keyboard.type('5');
        await expect(editor(grid)).toHaveValue('5');
        await page.keyboard.press('Enter');
        await page.keyboard.press('ControlOrMeta+V');
        await expect(cell(grid, 'E2')).toHaveText('42');
        await expect(cell(grid, 'E1')).toHaveText('5');

        // Enter, a press on another cell and Ctrl+V at once: the paste lands in the pressed cell.
        await clickCell(grid, 'E3');
        await page.keyboard.type('6');
        await expect(editor(grid)).toHaveValue('6');
        await page.keyboard.press('Enter');
        await clickCell(grid, 'F3');
        await page.keyboard.press('ControlOrMeta+V');
        await expect(cell(grid, 'F3')).toHaveText('42');
        await expect(cell(grid, 'E3')).toHaveText('6');
        await expect(cell(grid, 'E4')).toHaveText('');

        // Tab, a press on another cell and Ctrl+C at once: the clipboard holds the pressed cell,
        // not what it held before.
        await page.evaluate(() => navigator.clipboard.writeText('SENTINEL'));
        await clickCell(grid, 'E5');
        await page.keyboard.type('7');
        await expect(editor(grid)).toHaveValue('7');
        await page.keyboard.press('Tab');
        await clickCell(grid, 'B2');
        await page.keyboard.press('ControlOrMeta+C');
        await expect.poll(async () => ((await readClipboard(page))['text/plain'] ?? '').trimEnd(), { timeout: 5000 })
            .toBe('12');
        await expect(cell(grid, 'E5')).toHaveText('7');

        // F2, then Ctrl+V at once: the text is pasted into the edit F2 opened, at its caret.
        await page.evaluate(() => navigator.clipboard.writeText('42'));
        await pressCell(grid, 'B3');
        await page.keyboard.press('F2');
        await page.keyboard.press('ControlOrMeta+V');
        await expect(editor(grid)).toHaveValue('742');
        await page.keyboard.press('Escape');
        await expect(editor(grid)).toHaveCount(0);
        await expect(cell(grid, 'B3')).toHaveText('7');
    });
}

// Excel's HTML flavour for one column of three cells, as a paste event on Windows Chrome hands
// it over (verification/2026-09-27-windows-excel-2/clipboard-probe-chrome.json): Excel's head
// and style sheet, each cell's shown text, no x:num.
const excelColumnHtml = (width, cells) => [
    '<html xmlns:v="urn:schemas-microsoft-com:vml"\r\nxmlns:o="urn:schemas-microsoft-com:office:office"\r\n',
    'xmlns:x="urn:schemas-microsoft-com:office:excel"\r\nxmlns="http://www.w3.org/TR/REC-html40">\r\n\r\n<head>\r\n',
    '<meta http-equiv=Content-Type content="text/html; charset=utf-8">\r\n<meta name=ProgId content=Excel.Sheet>\r\n',
    '<meta name=Generator content="Microsoft Excel 15">\r\n<style>\r\n<!--table\r\n\t{mso-displayed-decimal-separator:"\\.";\r\n',
    '\tmso-displayed-thousand-separator:"\\,";}\r\ntd\r\n\t{mso-number-format:General;\r\n\twhite-space:nowrap;}\r\n',
    '.xl65\r\n\t{mso-number-format:"Short Date";}\r\n.xl66\r\n\t{mso-number-format:Standard;}\r\n-->\r\n</style>\r\n</head>\r\n\r\n',
    '<body link="#467886" vlink="#96607D">\r\n\r\n',
    `<table border=0 cellpadding=0 cellspacing=0 width=${width} style='border-collapse:\r\n collapse'>\r\n<!--StartFragment-->\r\n`,
    ` <col width=${width} style='mso-width-source:userset'>\r\n`,
    ...cells.map((text, i) => ` <tr height=19 style='height:14.5pt'>\r\n  <td height=19${i ? ` class=xl6${4 + i}` : ''} align=right style='height:14.5pt'>${text}</td>\r\n </tr>\r\n`),
    '<!--EndFragment-->\r\n</table>\r\n\r\n</body>\r\n\r\n</html>\r\n',
].join('');

// A paste event carrying every flavour Excel's clipboard showed the page on Windows: text/plain
// with the values, text/html with the shown text, text/rtf, and a file (the picture of the
// range). Dispatched on the grid's root, where the browser's own paste, aimed at the Keyboard
// Field that holds the keyboard, is heard (ADR-0080).
async function pasteAsExcel(grid, cells, width) {
    await grid.evaluate((root, { text, html }) => {
        const data = new DataTransfer();
        data.setData('text/plain', text);
        data.setData('text/html', html);
        data.setData('text/rtf', '{\\rtf1\\ansi 6\\par}');
        data.items.add(new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'image.png', { type: 'image/png' }));
        const paste = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
        // Firefox empties the data of a paste a script makes; one of the user's keeps it.
        if (paste.clipboardData !== data) Object.defineProperty(paste, 'clipboardData', { value: data });
        root.dispatchEvent(paste);
    }, { text: '6\r\n26/09/2026\r\n1,234.50\r\n', html: excelColumnHtml(width, cells) });
}

test('DC-38/ADR-0048: Excel\'s too-narrow column pasted onto one cell is refused, the notice says why, and the Selection stays @behaviour', async ({ page }) => {
    const grid = sheet(page);
    await clickCell(grid, 'F7');
    await pasteAsExcel(grid, ['6', '######', '######'], 49);
    const notice = page.locator('.ex-sheet-notice');
    await expect(notice).toContainText('source column was too narrow to show the value');
    await expect(notice).toContainText('F8');
    // The Sheet refused the spill (GridPasteIntent.Refuse), so the grid selects no block: the
    // Selection stays on F7, as Excel leaves it, and the notice stands — read once everything the
    // host will say has landed (ADR-0056). The refusal is told before the Sheet's handler
    // completes, so on WebAssembly a block selected anyway lands with the notice.
    await circuitQuiet();
    await expect(notice).toContainText('too narrow');
    await expectFocusAt(grid, 'F7');
    await expectSelectionIsCell(grid, 'F7');
    await expect(cell(grid, 'F7')).toHaveText('');
    await expect(cell(grid, 'F8')).toHaveText('');
    await expect(cell(grid, 'F9')).toHaveText('');
});

test('DC-8: Excel\'s column wide enough, with the same flavours, file and RTF included, pastes and spills @behaviour', async ({ page }) => {
    const grid = sheet(page);
    await clickCell(grid, 'F7');
    await pasteAsExcel(grid, ['6', '26/09/2026', '1,234.50'], 74);
    await expect(cell(grid, 'F7')).toHaveText('6');
    await expect(cell(grid, 'F8')).not.toHaveText('');
    await expect(cell(grid, 'F9')).toHaveText('1,234.50');
    await expectCovers(grid.locator('.ex-selection .ex-range'), grid, 'F7', 'F9');
    await expect(page.locator('.ex-sheet-notice')).toBeEmpty();
});

// What the grid's own paste handler is given, read from a listener ahead of it: the
// ADR-0050 fourth-round question is what the browser hands a paste, not what a
// navigator.clipboard.read() — which sanitises again — would say.
async function capturePastes(page) {
    await alterPage(page, () => {
        window.__pastes = [];
        const listener = (event) => {
            window.__pastes.push({
                html: event.clipboardData.getData('text/html'),
                text: event.clipboardData.getData('text/plain'),
            });
        };
        document.addEventListener('paste', listener, true);
        return () => { document.removeEventListener('paste', listener, true); delete window.__pastes; };
    });
    return async () => page.evaluate(() => window.__pastes.at(-1));
}

test('SH-14/DC-33: a copy inside the Sheet carries Entries and shifts References; outward it carries Values @blazor', async ({ page }, testInfo) => {
    const grid = sheet(page);
    const lastPaste = await capturePastes(page);
    // Copy D2:D3 (=B2*C2, =B3*C3) by keyboard.
    await page.evaluate(() => navigator.clipboard.writeText('SENTINEL'));
    await clickCell(grid, 'D2');
    await clickCell(grid, 'D3', { modifiers: ['Shift'] });
    await page.keyboard.press('ControlOrMeta+C');
    // Outward: the Values, as shown, in both flavours.
    await expect.poll(async () => (await readClipboard(page))['text/plain'] ?? '', { timeout: 5000 }).toMatch(/^6\r?\n5\.25/);

    // Inward, two rows lower: the Entries, the relative References shifted.
    await clickCell(grid, 'F6');
    await page.keyboard.press('ControlOrMeta+V');
    await expect(cell(grid, 'F7')).not.toHaveText('');
    await clickCell(grid, 'F6');
    await expect(bar(grid)).toHaveValue('=D6*E6');
    await clickCell(grid, 'F7');
    await expect(bar(grid)).toHaveValue('=D7*E7');

    // The marker ExGrid writes on its own HTML (ADR-0050 fourth round), as the paste received it.
    const pasted = await lastPaste();
    const kept = /data-ex-grid="invariant"/.test(pasted?.html ?? '');
    const route = SERVER ? 'asynchronous (Server: navigator.clipboard.write)' : 'synchronous (copy event)';
    testInfo.annotations.push({ type: 'DC-33 marker', description: `${route}: ${kept ? 'kept' : 'stripped'}` });
    record(testInfo.project.name, { [`DC-33 marker, keyboard copy, ${SERVER ? 'server' : 'wasm'}`]: kept ? 'kept' : 'stripped' });
    console.log(`DC-33 marker on the ${route} route: ${kept ? 'kept' : 'stripped'}`);
    expect(pasted?.html ?? '').toContain('<table');
});

test('DC-33: whether the invariant marker survives the asynchronous clipboard route (a menu copy) @blazor', async ({ page }, testInfo) => {
    const grid = sheet(page);
    const lastPaste = await capturePastes(page);
    await page.evaluate(() => navigator.clipboard.writeText('SENTINEL'));
    await clickCell(grid, 'B2');
    await clickCell(grid, 'C3', { modifiers: ['Shift'] });
    // A copy invoked from a menu fires no copy event: it always takes navigator.clipboard.write,
    // on both hosts (ADR-0036).
    await pressAt(cell(grid, 'B2'), { button: 'right' });
    await page.getByRole('menuitem', { name: /^Copy$/ }).click();
    await expect.poll(async () => (await readClipboard(page))['text/plain'] ?? '', { timeout: 5000 }).toMatch(/^12\t0\.5/);
    // Pasted into a cell of another Sheet region: the paste is what the browser hands over.
    await clickCell(grid, 'F6');
    await page.keyboard.press('ControlOrMeta+V');
    await expect(cell(grid, 'F6')).toHaveText('12');
    await expect(cell(grid, 'G7')).toHaveText('0.75');
    const pasted = await lastPaste();
    const kept = /data-ex-grid="invariant"/.test(pasted?.html ?? '');
    testInfo.annotations.push({ type: 'DC-33 marker', description: `asynchronous (menu copy): ${kept ? 'kept' : 'stripped'}` });
    record(testInfo.project.name, { [`DC-33 marker, menu copy, ${SERVER ? 'server' : 'wasm'}`]: kept ? 'kept' : 'stripped' });
    console.log(`DC-33 marker on the asynchronous route (menu copy): ${kept ? 'kept' : 'stripped'}; html: ${(pasted?.html ?? '').slice(0, 300)}`);
    expect(pasted?.html ?? '').toContain('<table');
});

// ---------------------------------------------------------------------------------------------
// Undo and redo (DC-30)

test('DC-30: Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z walk the Sheet\'s stack; with an edit open they are the editor\'s @behaviour', async ({ page }) => {
    const grid = sheet(page);
    await enter(page, grid, 'F2', '5');
    await enter(page, grid, 'F3', '6');
    await page.keyboard.press('ControlOrMeta+Z');
    await expect(cell(grid, 'F3')).toHaveText('');
    await page.keyboard.press('ControlOrMeta+Z');
    await expect(cell(grid, 'F2')).toHaveText('');
    await page.keyboard.press('ControlOrMeta+Y');
    await expect(cell(grid, 'F2')).toHaveText('5');
    await page.keyboard.press('ControlOrMeta+Shift+Z');
    await expect(cell(grid, 'F3')).toHaveText('6');

    // With an edit open, the keys are the editor's: the core does not claim them, the Sheet's
    // stack is left alone, and the edit stays open.
    await clickCell(grid, 'F4');
    await page.keyboard.type('abc');
    await expect(editor(grid)).toHaveValue('abc');
    await page.keyboard.press('ControlOrMeta+Z');
    await page.keyboard.press('ControlOrMeta+Y');
    await page.keyboard.press('ControlOrMeta+Shift+Z');
    await expect(editor(grid)).toHaveCount(1);
    await expect(nameBox(grid)).toHaveValue('F4');
    await expect(cell(grid, 'F3')).toHaveText('6');
    await expect(cell(grid, 'F2')).toHaveText('5');
    await page.keyboard.press('Escape');
    await expect(editor(grid)).toHaveCount(0);
    await expect(cell(grid, 'F3')).toHaveText('6');
    await expect(cell(grid, 'F2')).toHaveText('5');
    // And the stack still walks from where it was.
    await page.keyboard.press('ControlOrMeta+Z');
    await expect(cell(grid, 'F3')).toHaveText('');
});

// ADR-0007's last bullet: the editor's own keys "undo uncommitted typing". The first key opens
// the editor on its character, which is the text the edit opened on; what is typed after it is
// one run of the edit's own history (ADR-0380 section 3's note of 2026-11-07), whenever the
// renders answering it land: the browser's own history would have closed its run at whichever
// render landed between two keys.
test('DC-30/ADR-0007: with an edit open, Ctrl+Z undoes uncommitted typing @blazor', async ({ page }) => {
    const grid = sheet(page);
    await clickCell(grid, 'F4');
    await page.keyboard.type('abc');
    await expect(editor(grid)).toHaveValue('abc');
    // At an ordinary round trip, so that the renders answering these two inputs land after
    // both were typed, as they do on any real network. Ctrl+Z follows at once, before every
    // answer has landed.
    await setRoundTrip(150);
    await page.keyboard.type('de');
    await expect(editor(grid)).toHaveValue('abcde');
    await page.keyboard.press('ControlOrMeta+Z');
    await expect(editor(grid)).toHaveCount(1);
    await expect(editor(grid)).toHaveValue('a');
    await setRoundTrip(0);
    await page.keyboard.press('Escape');
});

// SRV-5 / ED-22 as the Sheet meets them: a Formula typed into an open editor at an ordinary
// typing speed, on a 150 ms circuit, arrives whole. Found by this suite (2026-09-27): each input
// raises a render, and each render writes the text as it stood at that input back into the
// field — over characters typed since. Characters vanish: `=SUM(1,2,3,4,5)` typed at 10 keys a
// second arrives as `=SM1234,)`; at 25 a second, `=S,,)`. The plain grid on /features loses
// them the same way (`Xabcdefghij` → `Xabdfhj`), so this is the core's editor, not ExSheet's.
// ED-22's own cases pass because every key there is held behind the key that opened the editor
// and replayed by the listener. Left failing on the Server host until the core stops writing a
// surface's own typing back into it.
test('SRV-5/ED-22: a Formula typed into an open editor at 10 keys a second on a 150 ms circuit loses nothing @blazor', async ({ page }) => {
    const grid = sheet(page);
    await clickCell(grid, 'F3');
    await page.keyboard.type('=');
    await expect(editor(grid)).toHaveValue('=');
    await setRoundTrip(150);
    await page.keyboard.type('SUM(1,2,3,4,5)', { delay: 100 });
    await expect(editor(grid)).toHaveValue('=SUM(1,2,3,4,5)');
    await expect(bar(grid)).toHaveValue('=SUM(1,2,3,4,5)');
    await page.keyboard.press('Enter');
    await expect(cell(grid, 'F3')).toHaveText('15');
});

test('DC-30/DC-25: on the grid that declares no undo, Ctrl+Z stays the browser\'s @behaviour', async ({ page }) => {
    const positionsGrid = positions(page);
    await pressAt(positionsGrid.locator("[id$='-r1c1']"));
    await expectKeyboardOn(positionsGrid);
    await alterPage(page, () => {
        window.__undoPrevented = null;
        const listener = (event) => {
            if (event.key === 'z' || event.key === 'Z') {
                window.__undoPrevented = event.defaultPrevented;
            }
        };
        document.addEventListener('keydown', listener);
        return () => { document.removeEventListener('keydown', listener); delete window.__undoPrevented; };
    });
    await page.keyboard.press('ControlOrMeta+Z');
    await expect.poll(() => page.evaluate(() => window.__undoPrevented)).toBe(false);
    // The Sheet beside it saw nothing either.
    await expect(cell(sheet(page), 'D2')).toHaveText('6');
});

// ---------------------------------------------------------------------------------------------
// Resize grips without the menu (DC-36), and a grid that declares nothing beside one that
// declares everything (DC-25)

test('DC-36: the grips resize a column and size it to fit, and no header carries a menu button @behaviour', async ({ page }) => {
    const grid = sheet(page);
    await expect(grid.locator('.ex-menu-button')).toHaveCount(0);
    const headerB = grid.locator('.ex-header-cell', { hasText: /^B$/ });
    const before = await boxOf(headerB);
    const grip = await boxOf(headerB.locator('.ex-resize-grip'));
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + grip.width / 2 + 60, grip.y + grip.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => Math.round((await boxOf(headerB)).width - before.width)).toBeGreaterThanOrEqual(55);
    // The cells follow the header.
    const b2 = await boxOf(cell(grid, 'B2'));
    expect(Math.abs(b2.width - (await boxOf(headerB)).width)).toBeLessThanOrEqual(1);

    // A double-click on A's edge sizes A to fit its longest text ("PV of R-4471").
    const headerA = grid.locator('.ex-header-cell', { hasText: /^A$/ });
    const aBefore = await boxOf(headerA);
    await headerA.locator('.ex-resize-grip').dblclick({ force: true });
    await expect.poll(async () => (await boxOf(headerA)).width).not.toBe(aBefore.width);
    const a12 = cell(grid, 'A12');
    const fits = await a12.evaluate((el) => el.scrollWidth <= el.clientWidth);
    expect(fits).toBe(true);
});

test('DC-25: the positions grid, declaring nothing, keeps ExGrid\'s own behaviour beside the Sheet @behaviour', async ({ page }) => {
    const positionsGrid = positions(page);
    await expect(positionsGrid.locator('.ex-formula-bar, .ex-row-heading, .ex-headings-corner, .ex-fill-handle')).toHaveCount(0);
    // Ctrl+↓ goes to the grid's edge, not to a block's end: it has no edge answer.
    await pressAt(positionsGrid.locator("[id$='-r0c0']"));
    await page.keyboard.press('ControlOrMeta+ArrowDown');
    await expect(gridElement(positionsGrid)).toHaveAttribute('aria-activedescendant', /-r4c0$/);
    await expect(positionsGrid.locator('.ex-fill-handle')).toHaveCount(0);
    // A block pasted onto one cell is refused, as ADR-0014 says; nothing lands in the Sheet.
    const grid = sheet(page);
    await page.evaluate(() => navigator.clipboard.writeText('a\tb\r\nc\td\r\n'));
    await page.keyboard.press('ControlOrMeta+V');
    await expect(cell(grid, 'A5')).toHaveText('Total');
    // And the Sheet's keys stay the Sheet's: typing into the Sheet does not reach the positions.
    await clickCell(grid, 'F2');
    await page.keyboard.type('=SU');
    await expect(completion(grid)).toHaveCount(1);
    await expect(positionsGrid.locator('.ex-completion, .ex-editor')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
});
