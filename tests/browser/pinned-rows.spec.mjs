import { test, expect, settled, twoFrames } from './fixtures.mjs';

// Pinned Rows (ADR-0600) against /pinned-rows: two thousand trades with a totals line the source puts after them,
// the first two rows held under the header and the totals line held at the bottom edge. What layers 1 and 2 cannot
// see is here: that the bands stand where the browser draws them at every scroll position (they are sticky children
// of the scroll content, which only a layout shows), that a real press on a band lands on the row painted there,
// and on Blazor that the rows .NET sends past the slice are painted and follow an edit.

test.beforeEach(async ({ page }) => {
    await page.goto('/pinned-rows');
    await expect(page.locator('.ex-grid').first().locator('.ex-row').first()).toBeVisible();
});

const grid = (page) => page.locator('.ex-grid').first();
const cell = (page, row, column) => grid(page).locator(`[id$='r${row}c${column}']`);
const clickCell = (page, row, column, modifiers = []) => cell(page, row, column).click({ force: true, modifiers });

const DESK = 1;
const NOTIONAL = 3;
const TOTAL = 2000;

/** Scrolls the rows to `top` (or to the end) and waits for the grid to paint there. */
async function scrollTo(page, top) {
    await grid(page).locator(':scope > .ex-scroller').evaluate((scroller, to) => {
        scroller.scrollTop = to === 'end' ? scroller.scrollHeight : to;
    }, top);
    // The browser tells the grid of a scroll in its next frame, and until then the grid is settled where it was.
    await twoFrames(page);
    await settled(grid(page));
}

/** Where the header ends, where the scroller's readable box ends, and where the pinned rows' boxes stand. */
const bandBoxes = (page) => grid(page).evaluate((root, total) => {
    const scroller = root.querySelector(':scope > .ex-scroller');
    const header = scroller.querySelector('.ex-header').getBoundingClientRect();
    const box = (row) => {
        const painted = [...root.querySelectorAll(`[id$='r${row}c1']`)].map((c) => c.getBoundingClientRect());
        if (painted.length !== 1) throw new Error(`row ${row} is painted ${painted.length} times`);
        return { top: Math.round(painted[0].top), bottom: Math.round(painted[0].bottom) };
    };
    return {
        headerBottom: Math.round(header.bottom),
        readableBottom: Math.round(scroller.getBoundingClientRect().top + scroller.clientHeight),
        first: box(0),
        second: box(1),
        total: box(total),
        scrollTop: scroller.scrollTop,
    };
}, TOTAL);

// The Focus is named on the root, or on the Keyboard Field where the grid has one shown.
const focused = (page) => grid(page).evaluate((root) => [root, ...root.querySelectorAll('[aria-activedescendant]')]
    .map((e) => e.getAttribute('aria-activedescendant') ?? '').join(' '));

test('VZ-20: the first two rows stay under the header and the totals line at the bottom edge at the start, in the middle and at the end of two thousand rows (ADR-0600) @behaviour', async ({ page }) => {
    for (const at of [0, 25_000, 'end']) {
        await scrollTo(page, at);
        const boxes = await bandBoxes(page);
        expect(boxes.first.top, `first row at ${at}`).toBe(boxes.headerBottom);
        expect(boxes.second.top, `second row at ${at}`).toBe(boxes.first.bottom);
        expect(boxes.total.bottom, `totals line at ${at}`).toBe(boxes.readableBottom);
    }
    await expect(cell(page, TOTAL, DESK)).toHaveText('Total (2000)');
});

test('VZ-22, VZ-21: a press on a band lands on the row painted there, a Shift press extends across the scrolling rows, and Ctrl+Home and Ctrl+End take the scrolling rows to their start and end (ADR-0600) @behaviour', async ({ page }) => {
    await scrollTo(page, 25_000);
    await clickCell(page, 1, DESK);
    await expect.poll(() => focused(page)).toMatch(/r1c1\b/u);
    const scrolled = (await bandBoxes(page)).scrollTop;
    expect(scrolled, 'a press on a band does not scroll').toBe(25_000);

    await clickCell(page, TOTAL, NOTIONAL, ['Shift']);
    await settled(grid(page));
    // The Extent reaches the totals line, so the bottom band paints its part of the Selection.
    await expect.poll(() => grid(page).locator('.ex-pinned-rows-bottom .ex-selection > *').count()).toBeGreaterThan(0);
    await expect.poll(() => grid(page).locator('.ex-pinned-rows-top .ex-selection > *').count()).toBeGreaterThan(0);

    await page.keyboard.press('ControlOrMeta+Home');
    await settled(grid(page));
    await expect.poll(() => focused(page)).toMatch(/r0c0\b/u);
    expect((await bandBoxes(page)).scrollTop).toBe(0);

    await page.keyboard.press('ControlOrMeta+End');
    await settled(grid(page));
    await expect.poll(() => focused(page)).toMatch(new RegExp(`r${String(TOTAL)}c4\\b`, 'u'));
    const end = await grid(page).locator(':scope > .ex-scroller').evaluate((s) => s.scrollHeight - s.clientHeight - s.scrollTop);
    expect(end, 'Ctrl+End scrolls to the end').toBeLessThanOrEqual(1);
});

test('VZ-22: a press in the Cell Editor over a Pinned Row places the caret, and the edit goes on (ADR-0600) @behaviour', async ({ page }) => {
    await scrollTo(page, 25_000);
    await clickCell(page, 0, NOTIONAL);
    await page.keyboard.press('F2');
    const editor = grid(page).locator('.ex-pinned-rows .ex-editor');
    await expect.poll(() => editor.evaluate((field) => field.selectionStart)).toBeGreaterThan(0);
    await editor.click({ position: { x: 3, y: 14 } });
    await expect.poll(() => editor.evaluate((field) => field.selectionStart)).toBe(0);
    await page.keyboard.type('9');
    await expect(editor).toHaveValue(/^9\d/u);
});

test('VZ-26: the pinned rows .NET sends past the slice are painted far down the result, and the totals line follows an edit (ADR-0600) @blazor', async ({ page }) => {
    await scrollTo(page, 28_000);
    // Settled says nothing owed by the grid, not that every row has crossed from .NET: the pinned rows arrive in
    // a message of their own after the grid asks for them, as a fetched row does, so their text is awaited first.
    await expect(cell(page, 0, DESK)).toHaveText('Rates');
    await expect(cell(page, TOTAL, DESK)).toHaveText('Total (2000)');
    const boxes = await bandBoxes(page);
    expect(boxes.first.top).toBe(boxes.headerBottom);
    expect(boxes.total.bottom).toBe(boxes.readableBottom);

    const before = Number((await cell(page, TOTAL, NOTIONAL).innerText()).replaceAll(',', ''));
    const was = Number((await cell(page, 0, NOTIONAL).innerText()).replaceAll(',', ''));
    await clickCell(page, 0, NOTIONAL);
    await page.keyboard.type(String(was + 1000));
    await page.keyboard.press('Enter');
    await expect(page.locator('#edit-status')).toHaveText(`Edited: trade 1 Notional=${was + 1000}`);
    await settled(grid(page));
    await expect(cell(page, TOTAL, NOTIONAL)).toHaveText((before + 1000).toLocaleString('en-US'));
});
