import { test, expect, circuitQuiet, holdAnswers, settled, setRoundTrip } from './fixtures.mjs';
import { activeDescendant, expectKeyboardOn } from './keyboard.mjs';

// A Chrome written in Razor over the Script Core (ADR-0410), on /script-grid-mud, on both Blazor hosts:
// ExGrid.MudBlazor's column menu, filter panel and find panel rendered in .NET, moved into the Script Core's slots by
// the adapter's script, and wired there. Only a browser shows the Razor standing in the slot and a key typed before it
// arrives; the wiring's logic is layer 2's (packages/core/test/slot-wiring.test.ts, packages/blazor/test/razor-slots.test.ts).

test.beforeEach(async ({ page }) => {
    await page.goto('/script-grid-mud');
    await expect(grid(page).locator('.ex-row').first()).toBeVisible();
});

test.afterEach(async () => {
    await setRoundTrip(0);
});

function grid(page) {
    return page.locator('.ex-grid').first();
}

const cell = (page, row, column) => grid(page).locator(`[id$='r${row}c${column}']`);

test('ADR-0030: in MudExGridPaper the Script grid takes the paper\'s cascaded defaults, its Density and Row Stripes, under its Roboto @blazor', async ({ page }) => {
    await settled(grid(page));
    // The paper's cascaded defaults crossed to the browser and the core took them: Standard's 32 px rows, every second
    // one striped. Roboto's widths come in the same value; what the core charges by them is layer 1's
    // (packages/blazor/test/wire-metrics.test.ts, dotnet/tests/ExGrid.Components/ScriptGridCellMetricsTests.cs).
    const rows = grid(page).locator('.ex-viewport .ex-row');
    await expect(rows.first()).toHaveCSS('height', '32px');
    await expect(rows.nth(0)).not.toHaveClass(/\bex-row-stripe\b/);
    await expect(rows.nth(1)).toHaveClass(/\bex-row-stripe\b/);
    expect(await cell(page, 0, 0).evaluate(e => getComputedStyle(e).fontFamily)).toContain('Roboto');
});

test('ADR-0410: the column menu is MudBlazor\'s, and keys typed as it opens are the menu\'s before its Razor arrives @blazor', async ({ page }) => {
    await settled(grid(page));
    await cell(page, 0, 0).click({ force: true });

    // Opened and read once it stands: MudBlazor's buttons, in the core's popover, and the first takes the keyboard.
    await page.keyboard.press('Alt+ArrowDown');
    await settled(grid(page));
    const items = grid(page).locator('.ex-popover [data-ex-menu-item]');
    await expect(items.first()).toHaveClass(/mud-button-root/);
    await expect(items.first()).toHaveAttribute('role', 'menuitem');
    await expect(items.first()).toBeFocused();
    await page.keyboard.press('Escape');
    await settled(grid(page));
    await expect(grid(page).locator('.ex-popover')).toHaveCount(0);

    // Opened again and run at once, a round trip before the Razor stands in the slot on Server: End, Up and Enter are
    // answered against the place the core keeps for the menu, and run the command before its last, Select column
    // (ADR-0700 section 10): Hide, the disabled ones between skipped.
    await setRoundTrip(150);
    await page.keyboard.press('Alt+ArrowDown');
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await settled(grid(page));
    await circuitQuiet();
    await expect(page.locator('#script-mud-hidden')).toHaveText('Hidden: Book');
    await expect(grid(page).locator('.ex-popover')).toHaveCount(0);
});

test('ADR-0410: the filter panel is MudBlazor\'s, and what is typed and chosen in it at machine speed over a slow circuit is what applies @blazor', async ({ page }) => {
    await settled(grid(page));
    const books = grid(page).locator('.ex-row [id$="c0"]');
    const notionals = grid(page).locator('.ex-row [id$="c2"]');

    // Book's value list, searched and applied by Enter while the Razor is a round trip from standing on Server: E,
    // typed as the menu opens, waits for the panel and puts the keyboard in its search box, MudBlazor's field.
    await setRoundTrip(150);
    await cell(page, 0, 0).click({ force: true });
    await page.keyboard.press('Alt+ArrowDown');
    await page.keyboard.press('e');
    await page.keyboard.type('-00');
    await page.keyboard.press('Enter');
    await settled(grid(page));
    await circuitQuiet();
    await expect(grid(page).locator('.ex-popover')).toHaveCount(0);
    await expect(books).toHaveCount(9);
    for (const text of await books.allTextContents()) expect(text).toContain('-00');

    // Notional's conditions: the operator chosen from MudBlazor's outline of a native select, a value typed and Enter,
    // each at once after the last. Above the largest but one of the rows shown, only the largest stays.
    const numbers = async () => (await notionals.allTextContents()).map(text => Number(text.replace(/[^0-9.-]/g, '')));
    const before = (await numbers()).toSorted((a, b) => a - b);
    const threshold = before.at(-2);
    await cell(page, 0, 2).click({ force: true });
    await page.keyboard.press('Alt+ArrowDown');
    await page.keyboard.press('Tab');
    const operator = grid(page).locator('.ex-popover select[data-ex-filter-operator="first"]');
    await expect(operator).toBeFocused();
    await operator.selectOption('greaterThan');
    await page.keyboard.press('Tab');
    await page.keyboard.type(String(threshold));
    await page.keyboard.press('Enter');
    await settled(grid(page));
    await circuitQuiet();
    await expect(grid(page).locator('.ex-popover')).toHaveCount(0);
    expect(await numbers()).toEqual(before.filter(value => value > threshold));
});

test('ADR-0410 / spine rule 6: a value pressed on a list the search has not yet narrowed is the one pressed, and the value drawn in its place is told and pressed as it stands @blazor', async ({ page }) => {
    await settled(grid(page));
    await cell(page, 0, 0).click({ force: true });
    await page.keyboard.press('Alt+ArrowDown');
    await page.keyboard.press('e');
    await settled(grid(page));
    const values = grid(page).locator('.ex-popover .mud-ex-grid-filter-value');
    // The values whose box, or whose mark as drawn, says they are not ticked.
    const unticked = () => values.evaluateAll(rows => rows
        .filter(row => !row.querySelector('input').checked || row.querySelector('.mud-checkbox-true') === null)
        .map(row => `${row.textContent.trim()}, box ${row.querySelector('input').checked}, drawn ${row.querySelector('.mud-checkbox-true') !== null}`));
    const clear = value => `${value}, box false, drawn false`;
    expect(await unticked()).toEqual([]);
    const all = await values.count();

    // The value the press lands on, told by the press: read before it or after it, the row could be another's by then.
    const landed = await grid(page).evaluateHandle(root => {
        const texts = [];
        root.addEventListener('click', event => { texts.push(event.target.closest('.mud-ex-grid-filter-value').textContent.trim()); }, { capture: true, once: true });
        return texts;
    });

    // Pressed while the host's answer to the search is held back, so on Server the list is still the whole one.
    await holdAnswers(true);
    try {
        await page.keyboard.type('8');
        await values.nth(3).click();
    } finally {
        await holdAnswers(false);
    }
    await settled(grid(page));
    await circuitQuiet();
    const [pressed] = await landed.jsonValue();
    expect(typeof pressed).toBe('string');
    const listed = (await values.allTextContents()).map(text => text.trim());
    expect(listed.length).toBeLessThan(all);
    expect(await unticked()).toEqual(listed.includes(pressed) ? [clear(pressed)] : []);

    // The value that now stands where the press was made: it reads ticked, and one press unticks it.
    const place = listed[3] === pressed ? 4 : 3;
    const next = listed[place];
    await values.nth(place).click();
    await settled(grid(page));
    await circuitQuiet();
    expect(await unticked()).toEqual(listed.filter(value => value === pressed || value === next).map(clear));

    // The whole list again, and the filter applied: the two values pressed are out, and no other.
    await grid(page).locator('.ex-popover [data-ex-filter-search]').fill('');
    await settled(grid(page));
    await circuitQuiet();
    expect((await unticked()).toSorted()).toEqual([pressed, next].toSorted().map(clear));
    await grid(page).locator('.ex-popover .mud-ex-grid-filter-apply').click();
    await settled(grid(page));
    await circuitQuiet();
    await expect(grid(page).locator('[aria-rowcount]')).toHaveAttribute('aria-rowcount', String(all - 2 + 1));
});

test('ADR-0410 / ADR-0055: Ctrl+F opens MudBlazor\'s find panel, and a text typed and entered at machine speed over a slow circuit is what the source finds @blazor', async ({ page }) => {
    await settled(grid(page));
    const books = (await grid(page).locator('.ex-row [id$="c0"]').allTextContents()).map(text => text.trim());
    const target = books[4];
    // The step from the first row finds the first row after it whose Book holds the text.
    const found = books.findIndex((text, index) => index > 0 && text.includes(target));

    // Typed and entered as the panel opens, while its Razor is a round trip from standing on Server: the keys wait for
    // MudBlazor's field, which takes the keyboard, and the step is the source's, answered in .NET.
    await setRoundTrip(150);
    await cell(page, 0, 0).click({ force: true });
    await page.keyboard.press('Control+f');
    await page.keyboard.type(target);
    await page.keyboard.press('Enter');
    await settled(grid(page));
    await circuitQuiet();
    const field = grid(page).locator('.ex-popover input[data-ex-find-field="find"]');
    await expect(field).toHaveClass(/mud-input/);
    await expect(field).toBeFocused();
    await expect(field).toHaveValue(target);
    // Read where the grid keeps it: its Keyboard Field's, as Trader is editable (ADR-0080).
    await expect.poll(() => activeDescendant(grid(page))).toMatch(new RegExp(`r${found}c0$`));
});

test('ADR-0410 / SRV-7: the Cell Editor is MudBlazor\'s field, and a text typed and entered at machine speed over a slow circuit is what commits @blazor', async ({ page }) => {
    await settled(grid(page));
    // Typed onto Trader as the editor opens, while its Razor is a round trip from standing on Server: the keys wait for
    // MudBlazor's field, which the core reads in the browser, so the Enter commits every one of them.
    await setRoundTrip(150);
    await cell(page, 2, 1).click({ force: true });
    await page.keyboard.type('Osei Lee');
    await page.keyboard.press('Enter');
    await settled(grid(page));
    await circuitQuiet();
    await expect(page.locator('#script-mud-edited')).toHaveText('Edited: Trader = Osei Lee');

    // The field the edit was typed in is MudBlazor's, inside the core's box over the cell.
    await page.keyboard.press('F2');
    await settled(grid(page));
    const field = grid(page).locator('.ex-editor input.mud-ex-editor');
    await expect(field).toBeFocused();
    // The core names the Chrome's field by its column and row, and describes it by its mode (ADR-0580).
    await expect(field).toHaveAttribute('aria-label', 'Trader, row 4');
    await expect(field).toHaveAttribute('aria-description', 'Edit mode');
});

test('ADR-0410 / ADR-0051: the completion list is MudBlazor\'s, the arrows move its choice without waiting on a slow circuit, and a click accepts a candidate @blazor', async ({ page }) => {
    await settled(grid(page));
    await setRoundTrip(150);
    await cell(page, 4, 1).click({ force: true });
    await page.keyboard.type('M');
    await settled(grid(page));
    await circuitQuiet();
    const items = grid(page).locator('.ex-completion .mud-ex-completion-item');
    await expect(items).toHaveText(['Marsh', 'Martens', 'Mira Holt']);
    await expect(items.nth(0)).toHaveAttribute('aria-selected', 'true');
    // The choice is the core's, marked on MudBlazor's list in the browser: .NET is asked to draw nothing for it, so the
    // contents still carry the number of the drawing that listed the answer.
    const list = grid(page).locator('.ex-completion [data-ex-version]');
    const drawing = await list.getAttribute('data-ex-version');
    if (drawing === null) throw new Error('The completion\'s contents carry no drawing number.');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await settled(grid(page));
    await circuitQuiet();
    await expect(items.nth(2)).toHaveAttribute('aria-selected', 'true');
    await expect(items.nth(0)).toHaveAttribute('aria-selected', 'false');
    await expect(list).toHaveAttribute('data-ex-version', drawing);
    await items.nth(1).click();
    await page.keyboard.press('Enter');
    await settled(grid(page));
    await circuitQuiet();
    await expect(page.locator('#script-mud-edited')).toHaveText('Edited: Trader = Martens');
});

test('ADR-0410 / ADR-0051: the Formula Bar\'s fields are MudBlazor\'s, and what is typed in either and entered at machine speed over a slow circuit is what the grid hears @blazor', async ({ page }) => {
    await settled(grid(page));
    await cell(page, 3, 1).click({ force: true });
    await settled(grid(page));
    const text = grid(page).locator('textarea.mud-ex-formula-bar-text');
    await expect(grid(page).locator('input.mud-ex-name-box')).toHaveCount(1);
    await expect(text).not.toHaveValue('');
    // Typed into MudBlazor's field the moment it takes the keyboard, over a round trip: the core reads the field in the
    // browser, so the Enter commits every key (SRV-7).
    await setRoundTrip(150);
    await text.click();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Mira Holt');
    await page.keyboard.press('Enter');
    await settled(grid(page));
    await circuitQuiet();
    await expect(page.locator('#script-mud-edited')).toHaveText('Edited: Trader = Mira Holt');

    // The Name Box's Enter is the form's implicit submission around MudBlazor's field: the typed text reaches
    // OnNameBoxEntered whole, and the keyboard is the grid's again.
    await grid(page).locator('input.mud-ex-name-box').click();
    await page.keyboard.type('B7');
    await page.keyboard.press('Enter');
    await settled(grid(page));
    await circuitQuiet();
    await expect(page.locator('#script-mud-named')).toHaveText('Named: B7');
    await expectKeyboardOn(grid(page));
});

test('ADR-0410 section 6 / ADR-0037: a Template cell is drawn in Razor from its row, and Space pressed at once over a slow circuit hands its field the keyboard through the grid @blazor', async ({ page }) => {
    await settled(grid(page));
    // Note is column 3: each cell's field was drawn in .NET from the trade the browser named, and stands in its cell.
    const note = cell(page, 2, 3).locator('input.demo-note');
    const [book, trader] = await Promise.all([cell(page, 2, 0).textContent(), cell(page, 2, 1).textContent()]);
    await expect(note).toHaveAttribute('aria-label', `Note for ${book}, ${trader}`);

    await cell(page, 2, 0).click({ force: true });
    await setRoundTrip(150);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    await settled(grid(page));
    await circuitQuiet();
    await expect(note).toBeFocused();
    await page.keyboard.type('hedge');
    await expect(note).toHaveValue('hedge');
});

// .NET sends the browser the first 256 rows, then the rows shown and 128 or more either side, and the Focus's row beside them
// once it is none of those (ADR-0051's section of 2026-12-25). Without it the Formula Bar went blank, and an edit typed was
// thrown away at its Enter.
test('DC-21b, ED-21b: with the selected cell\'s row out of the rows .NET sends, the Formula Bar goes on showing it, and an edit of it is told to .NET (ADR-0051, ADR-0440, 150 ms on the Server host) @blazor', async ({ page }) => {
    const text = grid(page).locator('textarea.mud-ex-formula-bar-text');
    const trader = cell(page, 2, 1);
    const held = await trader.textContent();
    expect(held).not.toBe('');
    await trader.click({ force: true });
    await expect(text).toHaveValue(held);
    await setRoundTrip(150);

    const toTheEnd = async () => {
        await grid(page).locator('.ex-scroller').evaluate((scroller) => { scroller.scrollTop = scroller.scrollHeight; });
        await expect(cell(page, 599, 1)).toBeVisible();
        await settled(grid(page));
        await circuitQuiet();
    };
    await toTheEnd();
    await expect(text).toHaveValue(held);

    // Begun in the cell, and entered with the rows scrolled away again.
    await page.keyboard.type('Zed');
    await expect(trader).toBeAttached();
    await toTheEnd();
    await expect(text).toHaveValue('Zed');
    await page.keyboard.press('Enter');
    await expect(page.locator('#script-mud-edited')).toHaveText('Edited: Trader = Zed');
});
