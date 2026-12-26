import { alterPage, test, expect, circuitQuiet, holdAnswers, scrollToShare, settled } from './fixtures.mjs';
import { edgePixels, exactColour, onDevicePixels } from './pixels.mjs';
import { activeDescendant, expectActiveDescendant, keyboardIsOn } from './keyboard.mjs';

// Row Panels (ADR-0876) on /row-panels: ten thousand orders, a form under an even one, a grid under an odd one, nothing under
// every tenth. What only a browser shows is here: that a panel is painted between its row and the next one and stays in view as
// the columns scroll, that a real press, drag and wheel find the right owner, and that the keyboard goes in and comes back at
// machine speed. Which are open is layer 1's (row-panels.test.ts, RowPanelsTests.cs), the DOM layer 2's (grid-row-panels.test.ts).

test.beforeEach(async ({ page }) => {
    await page.goto('/row-panels');
    await expect(panels(page)).toHaveCount(2);
    await answered(page);
});

const grid = (page) => page.locator('.ex-grid').first();
const panels = (page) => grid(page).locator('.ex-row-panel-slot');
// The outer grid's own: a grid in a panel has cells of the same positions.
const cell = (page, row, column) => grid(page).locator(`:scope > .ex-scroller > .ex-spacer > .ex-viewport > .ex-rows > .ex-row > [id$='r${row}c${column}']`);
const focus = (page) => activeDescendant(grid(page));
const nested = (page, order) => page.getByRole('grid', { name: `Fills of order ${order}` });
const nestedRoot = (page, order) => grid(page).locator('.ex-grid').filter({ has: nested(page, order) });

async function answered(page) {
    await settled(grid(page));
    await circuitQuiet();
}

/** Every painted row of the outer grid with its panel's box, and the box the rows are read in. */
const painted = (page) => grid(page).evaluate((root) => {
    const scroller = root.querySelector(':scope > .ex-scroller');
    const box = (e) => { const { left, right, top, bottom } = e.getBoundingClientRect(); return { left, right, top, bottom }; };
    const outer = scroller.getBoundingClientRect();
    const rows = [...root.querySelectorAll('.ex-viewport .ex-row')]
        .filter((row) => row.closest('.ex-grid') === root)
        .map((row) => ({ at: Number(row.getAttribute('aria-rowindex')), ...box(row) })).sort((a, b) => a.top - b.top);
    const open = [...root.querySelectorAll('.ex-row-panel')].map((panel) => {
        const { left, right } = panel.querySelector('.ex-row-panel-slot').getBoundingClientRect();
        return { at: Number(panel.getAttribute('aria-rowindex')), ...box(panel), left, right };
    });
    return { rows, open, view: { left: outer.left, right: outer.left + scroller.clientWidth } };
});

/** The first and the last row the Selection's outline runs over, by position, read from where it is painted. */
const outlined = (page) => grid(page).evaluate((root) => {
    const viewport = root.querySelector(':scope > .ex-scroller > .ex-spacer > .ex-viewport');
    const range = [...viewport.querySelectorAll('.ex-range')].find((e) => e.closest('.ex-grid') === root).getBoundingClientRect();
    const rows = [...viewport.querySelectorAll('.ex-row')].filter((row) => row.closest('.ex-grid') === root).map((row) => {
        const { top, bottom } = row.getBoundingClientRect();
        return { at: Number(row.getAttribute('aria-rowindex')) - 2, top, bottom };
    });
    return [rows.find(({ top }) => Math.abs(top - range.top) < 1)?.at, rows.find(({ bottom }) => Math.abs(bottom - range.bottom) < 1)?.at];
});

test('VZ-74: a panel stands between its row and the next at the height the source says, as wide as the view and still in it as the columns scroll, and deep in the result with every panel open (ADR-0876) @behaviour', async ({ page }) => {
    const heightOf = (order) => (order % 10 === 0 ? 0 : order % 2 === 0 ? 96 : 160);
    const stand = async (openAll) => {
        const { rows, open, view } = await painted(page);
        expect(rows.length).toBeGreaterThan(1);
        for (const [i, row] of rows.entries()) {
            const order = row.at - 1;
            const panel = open.find(({ at }) => at === row.at);
            const height = openAll || order === 2 || order === 3 ? heightOf(order) : 0;
            expect(row.bottom - row.top, `order ${order}'s row`).toBeCloseTo(28, 1);
            if (panel === undefined) expect(height, `order ${order} has no panel`).toBe(0);
            else {
                expect(panel.bottom - panel.top, `order ${order}'s panel`).toBeCloseTo(height, 1);
                expect(panel.top, `order ${order}'s panel under its row`).toBeCloseTo(row.bottom, 1);
                expect(panel.left).toBeCloseTo(view.left, 1);
                expect(panel.right).toBeCloseTo(view.right, 1);
            }
            if (i + 1 < rows.length) expect(rows[i + 1].top, `order ${order + 1} after order ${order}`).toBeCloseTo(row.bottom + height, 1);
        }
        return open.length;
    };
    expect(await stand(false)).toBe(2);
    await grid(page).locator('.ex-scroller').first().evaluate((scroller) => { scroller.scrollLeft = 300; });
    await answered(page);
    expect(await stand(false)).toBe(2);
    await page.locator('#open-all').click();
    await answered(page);
    await scrollToShare(grid(page), 0.6);
    await answered(page);
    expect(await stand(true)).toBeGreaterThan(1);
});

test('VZ-75, VZ-79: a drag over an open panel selects its row and nothing in the panel, and a press in the panel is the panel\'s own (ADR-0876) @behaviour', async ({ page }) => {
    const from = await cell(page, 0, 2).boundingBox();
    const inFills = await nestedRoot(page, 3).boundingBox();
    const to = await cell(page, 3, 3).boundingBox();
    await page.mouse.move(from.x + 20, from.y + 10);
    await page.mouse.down();
    // Over the grid in order 3's panel, which would be a drag of its own had the press been there.
    await page.mouse.move(inFills.x + 90, inFills.y + 60);
    await answered(page);
    expect(await outlined(page), 'the drag stands on order 3\'s row').toEqual([0, 2]);
    await page.mouse.move(to.x + 20, to.y + 10);
    await page.mouse.up();
    await answered(page);
    expect(await outlined(page)).toEqual([0, 3]);
    await expect(nestedRoot(page, 3).locator('.ex-range')).toHaveCount(0);

    const outer = await focus(page);
    await nestedRoot(page, 3).locator('[id$="r1c1"]').click({ force: true });
    await settled(nestedRoot(page, 3));
    await expectActiveDescendant(nestedRoot(page, 3), /r1c1$/);
    expect(await focus(page)).toBe(outer);
    await page.keyboard.press('ArrowDown');
    await settled(nestedRoot(page, 3));
    await expectActiveDescendant(nestedRoot(page, 3), /r2c1$/);
    expect(await focus(page)).toBe(outer);
});

test('VZ-79: a wheel over what scrolls in a panel is that\'s own, and beside it the rows\' (ADR-0876 section 7) @behaviour', async ({ page }) => {
    await alterPage(page, () => {
        const list = document.createElement('div');
        list.id = 'scrolls-in-panel';
        list.style.cssText = 'height: 60px; overflow: auto;';
        const long = document.createElement('div');
        long.style.height = '600px';
        list.append(long);
        document.querySelector('.ex-row-panel-slot').prepend(list);
        return () => list.remove();
    });
    await answered(page);
    const tops = () => page.evaluate(() => [document.querySelector('#scrolls-in-panel').scrollTop, document.querySelector('.ex-grid > .ex-scroller').scrollTop]);
    const list = await page.locator('#scrolls-in-panel').boundingBox();
    await page.mouse.move(list.x + 60, list.y + 30);
    await page.mouse.wheel(0, 100);
    await expect.poll(async () => (await tops())[0]).toBe(100);
    await answered(page);
    expect(await tops(), 'the rows stand').toEqual([100, 0]);
    // On the row above the panel, the same wheel.
    await page.mouse.move(list.x + 60, list.y - 14);
    await page.mouse.wheel(0, 100);
    await expect.poll(async () => (await tops())[1]).toBe(100);
    expect((await tops())[0], 'and the list does').toBe(100);
});

test('VZ-75: the Focus\'s outline is whole on a row with a panel under it and on the one below that panel, as between two rows with none (ADR-0876, ADR-0008) @behaviour', async ({ page }) => {
    const ink = await exactColour(page, 'CanvasText');
    const edges = [];
    // Order 1 has a panel on neither side; order 2 has one under it, and order 3 one above it and one under it.
    for (const row of [0, 1, 2]) {
        await cell(page, row, 2).click({ force: true });
        await answered(page);
        edges.push(await edgePixels(page, await onDevicePixels(page, cell(page, row, 2)), ink));
    }
    expect(edges[0].bottom.length, 'the outline has a lower edge').toBeGreaterThan(0);
    expect(edges[1], 'over a panel').toEqual({ ...edges[0], top: edges[1].top });
    expect(edges[1].top).toEqual(edges[2].top);
    expect(edges[2], 'between two').toEqual(edges[1]);
});

test('VZ-77: what is typed in a panel stands while its row is scrolled out of view and back, and the row at the top does not move as one above it is closed (ADR-0876) @behaviour', async ({ page }) => {
    const note = panels(page).first().getByRole('textbox', { name: 'Note' });
    await note.click();
    await page.keyboard.type('half ');
    await scrollToShare(grid(page), 0.5);
    await answered(page);
    await page.keyboard.type('written');
    await scrollToShare(grid(page), 0);
    await answered(page);
    await expect(note).toHaveValue('half written');
    await expect(note).toBeFocused();
    await panels(page).first().getByRole('button', { name: 'Confirm' }).click();
    await expect(page.locator('#confirmed')).toHaveText('Confirmed: Order 2: half written');
});

test('VZ-78: F6 goes into the grid in a panel and Shift+F6 comes back to its row, at machine speed (ADR-0876) @behaviour', async ({ page }) => {
    await cell(page, 2, 1).click({ force: true });
    await page.keyboard.press('F6');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowRight');
    await settled(nestedRoot(page, 3));
    // The first arrow in a grid with no Focus puts it on the first cell.
    await expectActiveDescendant(nestedRoot(page, 3), /r0c1$/);
    await page.keyboard.press('Shift+F6');
    await page.keyboard.press('ArrowDown');
    await answered(page);
    await expect.poll(() => keyboardIsOn(grid(page))).toBe(true);
    expect(await focus(page)).toMatch(/r3c1$/);
    // Order 4 has none open: the key is the browser's there, and the Focus stays.
    await page.keyboard.press('Space');
    expect(await focus(page)).toMatch(/r3c1$/);
});

test('VZ-76, VZ-78 / principle 6: a panel opened, entered and typed in before Blazor has drawn it takes every character (ADR-0876) @blazor', async ({ page }) => {
    await page.locator('#close-all').click();
    await expect(panels(page)).toHaveCount(0);
    await cell(page, 5, 0).click({ force: true });
    await answered(page);
    // Neither the panel's room, which the page opens, nor what fills it has come when the keys after it are pressed.
    await holdAnswers(true);
    await page.keyboard.press('Space');
    await page.keyboard.press('F6');
    await page.keyboard.type('sold at 1.0825');
    await holdAnswers(false);
    const note = panels(page).getByRole('textbox', { name: 'Note' });
    await expect(note).toHaveValue('sold at 1.0825');
    await expect(note).toBeFocused();
    await answered(page);
    await page.keyboard.press('Shift+F6');
    await answered(page);
    await expect.poll(() => keyboardIsOn(grid(page))).toBe(true);
    expect(await focus(page)).toMatch(/r5c0$/);
    await panels(page).getByRole('button', { name: 'Confirm' }).click();
    await expect(page.locator('#confirmed')).toHaveText('Confirmed: Order 6: sold at 1.0825');
});
