import { test, expect, alterPage, record, circuitQuiet } from './fixtures.mjs';
import { activeDescendant, expectActiveDescendant } from './keyboard.mjs';

// The drag gestures with a real mouse (ADR-0011/0016/0032), the large-paste and
// off-screen-paste rules (ADR-0014/0015) with the paste's own number (PST-6), and the
// remaining measured UX rows. The other observational numbers are in
// observational.spec.mjs. Console errors fail the run, as everywhere.

function grid(page) {
    return page.locator('.ex-grid').first();
}

async function open(page, path = '/features') {
    await page.goto(path);
    await expect(grid(page).locator('.ex-row').first()).toBeVisible();
}

// The Trader header cell's box, read once it is visible: on the Server host a box read as the first rows showed
// was once null (CI, 2026-10-29).
async function traderHeaderBox(page) {
    const cell = grid(page).locator('.ex-header-cell').nth(1);
    await expect(cell).toBeVisible();
    return cell.boundingBox();
}

async function headerBox(page) {
    return grid(page).locator('.ex-header').boundingBox();
}

test('a leaf drag reorders within its group and clamps at its edge (HG-14) @behaviour', async ({ page }) => {
    await open(page);
    const box = await headerBox(page);
    const leafY = box.y + 42; // the leaf tier of a 28px × 2 band

    // Drag Book (0-110) far right, way past its group's edge (Who = Book, Trader).
    await page.mouse.move(box.x + 55, leafY);
    await page.mouse.down();
    await page.mouse.move(box.x + 600, leafY, { steps: 8 });
    // The indicator clamps at the group's edge: Book+Trader end at 230px. It is the host's
    // render, so it is read once the host has answered the last move.
    await expect(grid(page).locator('.ex-drop-indicator')).toBeVisible();
    await circuitQuiet();
    const indicator = await grid(page).locator('.ex-drop-indicator').boundingBox();
    expect(indicator.x - box.x).toBeLessThanOrEqual(231);
    await page.mouse.up();

    // The order moved within the group only — Book after Trader, nothing else.
    await expect(page.locator('#order-status')).toContainText(
        'Order: Trader,Book,Notional,Narrow,TradeDate,Confirmed');
});

/** Each Header Group rectangle's label and box, beside the boxes of the leaf headers it stands
 * over, read off the painted header: what the grid drew as each group's membership. */
function drawnGroups(page) {
    return grid(page).evaluate((g) => {
        const leaves = [...g.querySelectorAll('.ex-header-cell')].map((el) => {
            const r = el.getBoundingClientRect();
            return { name: el.textContent.trim(), left: r.left, right: r.right };
        });
        return Object.fromEntries([...g.querySelectorAll('.ex-header-group')].map((el) => {
            const r = el.getBoundingClientRect();
            return [el.textContent.trim(), leaves.filter((leaf) => leaf.left >= r.left - 0.5 && leaf.right <= r.right + 0.5)
                .sort((a, b) => a.left - b.left).map((leaf) => leaf.name)];
        }));
    });
}

test('HG-14/HG-15 / ADR-0032: grabbing a group moves the whole group, and HeaderGroups survives a reorder within a group and a whole-group move unchanged @behaviour', async ({ page }) => {
    await open(page, '/features?groups=1');
    const groups = page.locator('#groups-status');
    const declared = 'Groups: Who [Book,Trader] tier 1 span 1; What [Notional,Narrow,TradeDate,Confirmed] tier 1 span 1';
    await expect(groups).toHaveText(declared);
    expect(await drawnGroups(page)).toEqual({
        Who: ['Book', 'Trader'],
        What: ['Notional', 'Narrow', 'TradeDate', 'Confirmed'],
    });
    const box = await headerBox(page);

    // A leaf reorder within Who: Book dragged past Trader.
    await page.mouse.move(box.x + 55, box.y + 42);
    await page.mouse.down();
    await page.mouse.move(box.x + 600, box.y + 42, { steps: 8 });
    await page.mouse.up();
    await expect(page.locator('#order-status')).toHaveText('Order: Trader,Book,Notional,Narrow,TradeDate,Confirmed');
    // The page re-rendered for the new order, and what it declared is what it declared before,
    // to the character; the rectangles still stand over the same members, in their new order.
    await expect(groups).toHaveText(declared);
    await expect.poll(() => drawnGroups(page)).toEqual({
        Who: ['Trader', 'Book'],
        What: ['Notional', 'Narrow', 'TradeDate', 'Confirmed'],
    });

    // A whole group: Who's rectangle dragged past What.
    await page.mouse.move(box.x + 100, box.y + 14);
    await page.mouse.down();
    await page.mouse.move(box.x + 700, box.y + 14, { steps: 8 });
    await page.mouse.up();
    await expect(page.locator('#order-status')).toHaveText('Order: Notional,Narrow,TradeDate,Confirmed,Trader,Book');
    await expect(groups).toHaveText(declared);
    await expect.poll(() => drawnGroups(page)).toEqual({
        Who: ['Trader', 'Book'],
        What: ['Notional', 'Narrow', 'TradeDate', 'Confirmed'],
    });
});

test('a resize drag with a real mouse applies on release (ADR-0016) @behaviour', async ({ page }) => {
    await open(page);
    const cell = await traderHeaderBox(page);

    // The grip is the cell's right-hand 5px, in the leaf tier.
    await page.mouse.move(cell.x + cell.width - 2, cell.y + cell.height - 10);
    await page.mouse.down();
    await page.mouse.move(cell.x + cell.width + 38, cell.y + cell.height - 10, { steps: 4 });
    await expect(grid(page).locator('.ex-resize-guide')).toBeVisible();
    await page.mouse.up();

    await expect(page.locator('#width-status')).toContainText('Trader=160');
    // The click that ended the drag did not sort.
    await expect(grid(page).locator('.ex-header-cell').nth(1)).toHaveAttribute('aria-sort', 'none');
});

test('a drag past MaxWidth is recorded as it came and painted at that width (ADR-0016, FN-12) @behaviour', async ({ page }) => {
    await open(page);
    const cell = await traderHeaderBox(page);

    // Trader is 120px under the default bounds [40, 400]; 380px more takes it to 500.
    await page.mouse.move(cell.x + cell.width - 2, cell.y + cell.height - 10);
    await page.mouse.down();
    await page.mouse.move(cell.x + cell.width + 378, cell.y + cell.height - 10, { steps: 6 });
    await page.mouse.up();

    // The page records it as Fixed(500) with the column's own bounds — no raised MaxWidth —
    // and the grid paints what it was given.
    await expect(page.locator('#width-status')).toContainText('Trader=500');
    await expect.poll(async () => Math.round((await grid(page).locator('.ex-header-cell').nth(1).boundingBox()).width))
        .toBe(500);
});

test('pasting onto an off-screen selection works, and the indicator showed first (PST-3) @behaviour', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page);
    await grid(page).locator("[id$='r0c1']").click({ force: true });
    await page.keyboard.press('Shift+ArrowDown');

    // Scroll the selection far off screen: the status line says so.
    await grid(page).locator('.ex-scroller').evaluate((el) => { el.scrollTop = 6000; });
    await expect(grid(page).locator('.ex-status')).toContainText('outside the visible range');

    // One cell copied as a table, which fills the range (a plain-text value would go into one
    // cell alone: ADR-0014, amended 2026-09-29).
    await page.evaluate(() => navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob(['<table><tr><td>offscreen</td></tr></table>'], { type: 'text/html' }),
        'text/plain': new Blob(['offscreen\r\n'], { type: 'text/plain' }),
    })]));
    await page.keyboard.press('ControlOrMeta+V');

    await expect(page.locator('#paste-status')).toContainText('2 cells from 1x1');
});

test('a ~10MB paste parses without freezing the grid (PST-5, PST-6 recorded, ADR-0052) @behaviour', async ({ page, context }, testInfo) => {
    test.setTimeout(120000);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page);
    await grid(page).locator("[id$='r0c1']").click({ force: true });
    await page.keyboard.press('ControlOrMeta+Shift+ArrowDown'); // the whole column, 400 rows

    await page.evaluate(() => {
        // 400 rows × one wide cell ≈ 10 MB of TSV.
        const cell = 'x'.repeat(26000);
        const rows = Array.from({ length: 400 }, () => cell);
        return navigator.clipboard.writeText(rows.join('\n'));
    });

    const before = Date.now();
    await page.keyboard.press('ControlOrMeta+V');
    await expect(page.locator('#paste-status')).toContainText('400 cells from 400x1', { timeout: 30000 });
    const parseMs = Date.now() - before;

    // The grid answers a key within 500ms of the paste completing (PST-5).
    const keyBefore = Date.now();
    // Ctrl+Shift+Down moved the Extent; the Focus stayed on row 0 (ADR-0052), so Down lands on row 1.
    await page.keyboard.press('ArrowDown');
    await expect
        .poll(async () => activeDescendant(grid(page)), { timeout: 500 })
        .toMatch(/r1c1$/);
    const keyMs = Date.now() - keyBefore;

    record(testInfo.project.name, {
        'PST-6': { sourceCells: 400, bytes: 26001 * 400, parseAndIntentMs: parseMs, nextKeyMs: keyMs },
    });
});

test('the focus outline holds 3:1 against the cell ground under the default theme (UX-9) @behaviour', async ({ page }) => {
    await open(page);
    await grid(page).locator("[id$='r1c1']").click({ force: true });
    // The Focus outline is painted by the render the click asked for — a round trip away
    // on the Server host.
    await expectActiveDescendant(grid(page), /r1c1$/);

    const contrast = await page.evaluate(() => {
        const focus = [...document.querySelectorAll('.ex-focus')]
            .find((el) => el.getBoundingClientRect().width > 0);
        const parse = (c) => c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
        const luminance = ([r, g, b]) => {
            const f = (v) => {
                v /= 255;
                return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
            };
            return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
        };
        const outline = luminance(parse(getComputedStyle(focus).outlineColor));
        const ground = luminance(parse(getComputedStyle(document.querySelector('.ex-grid')).backgroundColor));
        return (Math.max(outline, ground) + 0.05) / (Math.min(outline, ground) + 0.05);
    });
    expect(contrast).toBeGreaterThanOrEqual(3);
});

test('narrowing the scrollbar by token changes the gutter and the geometry follows (UX-10) @behaviour', async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', 'Firefox gives a page no scroll bar of a width it names, only a thin one or none (ADR-0029)');
    await open(page);
    await grid(page).locator("[id$='r1c1']").click({ force: true });

    // spec-lint: early-read: the click moves the Focus to a visible cell, which cannot change the scrollbar's width
    const gutterBefore = await grid(page).locator('.ex-scroller')
        .evaluate((el) => el.offsetWidth - el.clientWidth);
    // On body, which outlives the page: alterPage takes the tokens off as the test ends (ADR-0056).
    await alterPage(page, () => {
        document.body.style.setProperty('--ex-scrollbar-width', '8px');
        document.body.style.setProperty('--ex-scrollbar-color', 'rgba(120,120,120,0.6)');
        return () => {
            document.body.style.removeProperty('--ex-scrollbar-width');
            document.body.style.removeProperty('--ex-scrollbar-color');
        };
    });
    // The strip narrows with the token; the ResizeObserver tells the grid in the next frame's
    // rendering step, so two animation frames later the report has been sent, and on the
    // Server host the circuit's quiet says the grid has taken it before End is pressed.
    await expect.poll(() => grid(page).locator('.ex-scroller')
        .evaluate((el) => el.offsetWidth - el.clientWidth)).toBe(8);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await circuitQuiet();
    const gutterAfter = await grid(page).locator('.ex-scroller')
        .evaluate((el) => el.offsetWidth - el.clientWidth);
    expect(gutterAfter).toBe(8);
    expect(gutterAfter).not.toBe(gutterBefore === 8 ? -1 : gutterBefore);

    // The Focus stays inside the readable area after the change — the scrollbar
    // suite's own invariant, re-checked here.
    await page.keyboard.press('End');
    await expect.poll(() => activeDescendant(grid(page))).not.toMatch(/r1c1$/);
    await expect.poll(() => page.evaluate(() => {
        const scroller = document.querySelector('.ex-scroller');
        const outer = scroller.getBoundingClientRect();
        const right = outer.left + scroller.clientLeft + scroller.clientWidth;
        const focus = [...document.querySelectorAll('.ex-focus')]
            .map((el) => el.getBoundingClientRect())
            .find((r) => r.width > 0);
        return { fits: focus.right <= right + 1, focusRight: focus.right, right };
    })).toMatchObject({ fits: true });
});

test('a composing IME keydown is never taken (ED-11, the listener guard) @behaviour', async ({ page }) => {
    await open(page);
    await grid(page).locator("[id$='r0c1']").click({ force: true });
    await expectActiveDescendant(grid(page), /r0c1$/);
    const before = await activeDescendant(grid(page));

    // A synthetic composing keydown: the capture listener must let it pass — taking
    // Enter or an arrow mid-composition breaks typing in any language that needs one.
    const results = await page.evaluate(() => {
        const root = document.querySelector('.ex-grid');
        const send = (init) => {
            const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
            root.dispatchEvent(event);
            return event.defaultPrevented;
        };
        return {
            composingEnter: send({ key: 'Enter', isComposing: true }),
            composingArrow: send({ key: 'ArrowDown', isComposing: true }),
            keyCode229: send({ key: 'Process', keyCode: 229 }),
        };
    });
    expect(results).toEqual({ composingEnter: false, composingArrow: false, keyCode229: false });
    // And the Focus did not move under the half-finished word.
    // spec-lint: early-read: the read asserts the Focus did NOT move after unprevented synthetic keydowns; no state says nothing more will arrive until the Settled Mark (PR #134, settled(grid)) replaces this
    expect(await activeDescendant(grid(page))).toBe(before);
});
