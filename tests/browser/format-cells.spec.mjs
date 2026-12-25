import { test, expect, setRoundTrip, circuitQuiet, alterPage, settled, holdFrames, holdReplies } from './fixtures.mjs';
import { SERVER } from './hosting.mjs';
import { sheet, openSheet, cell, pressCell, expectFocusAt, pressAt, boxOf, columnHeader, hashesAtTheStandardWidth } from './sheet-helpers.mjs';
import { expectKeyboardOn } from './keyboard.mjs';

// Format Cells under the built-in Chrome (ADR-0071, ticket 52; SH-45, DC-60): a popover in the
// grid's frame (ADR-0050 item 16), opened from the Context Menu and from the page's own button,
// taking the keyboard and giving it back, inside the Sheet's box and closed as a Cancel when the
// box shrinks below one row, and independent per Sheet (ADR-0018). The Number Format is what is
// set here, because it is what the Sheet paints on this branch: C2 holds 0.5.

// Tall enough that the Sheet, Formula Bar to scrollbar, is inside the window.
test.use({ viewport: { width: 1280, height: 1000 } });

/** Format Cells' frame in a grid: the Consumer's popover (ADR-0050 item 16). */
function formatCells(grid) {
    return grid.locator('.ex-popover-consumer');
}

function tab(grid, name) {
    return grid.getByRole('tab', { name, exact: true });
}

/** A choice in Format Cells by its label, as the user picks it. */
function choice(grid, name) {
    return formatCells(grid).getByLabel(name, { exact: true });
}

/**
 * Presses a choice and waits until it reads as chosen. Not Playwright's check(), which reads the
 * box straight after its click: on the Server host the render that answers the choice before it can
 * land after the click and put that earlier choice back for a round trip, until this one's answer
 * lands (widened-run ticket 07).
 */
async function pick(locator) {
    await locator.click();
    await expect(locator).toBeChecked();
}

async function openFromMenu(grid, address) {
    await pressCell(grid, address);
    await pressAt(cell(grid, address), { button: 'right' });
    await grid.page().getByRole('menuitem', { name: 'Format Cells…' }).click();
    await expect(formatCells(grid)).toBeVisible();
}

async function expectInside(inner, outer) {
    const a = await inner.boundingBox();
    const b = await outer.boundingBox();
    expect(a.x).toBeGreaterThanOrEqual(b.x - 0.5);
    expect(a.y).toBeGreaterThanOrEqual(b.y - 0.5);
    expect(a.x + a.width).toBeLessThanOrEqual(b.x + b.width + 0.5);
    expect(a.y + a.height).toBeLessThanOrEqual(b.y + b.height + 0.5);
}

test.describe('on /sheet', () => {
    test.beforeEach(async ({ page }) => {
        await openSheet(page);
    });

    test('SH-45/DC-60: the Context Menu opens Format Cells inside the Sheet\'s box, with the keyboard on its tab, and the arrows switch the tabs @behaviour', async ({ page }) => {
        const grid = sheet(page);
        await openFromMenu(grid, 'C2');

        await expectInside(formatCells(grid), grid);
        await expect(tab(grid, 'Number')).toBeFocused();
        await expect(tab(grid, 'Number')).toHaveAttribute('aria-selected', 'true');

        await page.keyboard.press('ArrowRight');
        await expect(tab(grid, 'Alignment')).toBeFocused();
        await expect(tab(grid, 'Alignment')).toHaveAttribute('aria-selected', 'true');
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('ArrowLeft');
        // Left from the first tab wraps to the last, Protection since ADR-0650.
        await expect(tab(grid, 'Protection')).toBeFocused();
        await page.keyboard.press('Home');
        await expect(tab(grid, 'Number')).toBeFocused();
        await expect(formatCells(grid).getByRole('radio', { name: 'Special' })).toBeDisabled();
    });

    test('SH-45: OK sets the part touched as one undo step, and the keyboard is the Sheet\'s again @behaviour', async ({ page }) => {
        const grid = sheet(page);
        await pressCell(grid, 'C2');
        await page.locator('#sheet-format-cells').click();
        await expect(formatCells(grid)).toBeVisible();

        await pick(choice(grid, 'Percentage'));
        await formatCells(grid).getByRole('button', { name: 'OK' }).click();

        await expect(formatCells(grid)).toHaveCount(0);
        await expect(cell(grid, 'C2')).toHaveText('50.00%');
        // The page's button opened it, and closing it hands the keyboard to the Sheet.
        await expectKeyboardOn(grid);
        await page.keyboard.press('ArrowDown');
        await expectFocusAt(grid, 'C3');
        await page.keyboard.press('ControlOrMeta+Z');
        await expect(cell(grid, 'C2')).toHaveText('0.5');
    });

    test('SH-131/ADR-0830: an accounting format puts the symbol at the cell\'s start and lines the amounts up at its end, and follows the column as it is widened @behaviour', async ({ page }) => {
        const grid = sheet(page);
        await pressCell(grid, 'C2');
        await page.locator('#sheet-format-cells').click();
        await pick(choice(grid, 'Accounting'));
        await formatCells(grid).getByRole('button', { name: 'OK' }).click();
        await expect(formatCells(grid)).toHaveCount(0);
        const parts = cell(grid, 'C2').locator('.ex-filled > span');
        await expect(parts).toHaveText([/^\s\$$/, '', /^0\.50\s$/], { useInnerText: false });

        const gaps = async () => {
            const [of, before, after] = [await boxOf(cell(grid, 'C2')), await boxOf(parts.nth(0)), await boxOf(parts.nth(2))];
            return { start: before.x - of.x, end: of.x + of.width - after.x - after.width, width: of.width };
        };
        const first = await gaps();
        expect(first.start).toBeLessThan(12);
        expect(first.end).toBeLessThan(12);
        const grip = await boxOf(columnHeader(grid, 'C').locator('.ex-resize-grip'));
        await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
        await page.mouse.down();
        await page.mouse.move(grip.x + grip.width / 2 + 60, grip.y + grip.height / 2);
        await page.mouse.up();
        await expect.poll(async () => (await gaps()).width).toBeGreaterThan(first.width + 50);
        const wide = await gaps();
        expect(Math.abs(wide.start - first.start)).toBeLessThan(1);
        expect(Math.abs(wide.end - first.end)).toBeLessThan(1);
    });

    // OK closes Format Cells, a round trip later on a circuit, and the keys typed meanwhile are held and
    // handed on where the keyboard lands, as behind a command run (ADR-0010's rule for a key that closes
    // a popover; ADR-0044's note of 2026-10-12): OK carries ex-popover-closes.
    test('SH-45/ADR-0044: keys typed while Enter on OK closes Format Cells are the Sheet\'s, in order: ↓, ↓ typed at once move the Focus (2026-10-12) @blazor', async ({ page }) => {
        const grid = sheet(page);
        await pressCell(grid, 'C2');
        await page.locator('#sheet-format-cells').click();
        await expect(formatCells(grid)).toBeVisible();
        await pick(choice(grid, 'Percentage'));
        const ok = formatCells(grid).getByRole('button', { name: 'OK' });
        await ok.focus();
        const circuit = await setRoundTrip(80);
        try {
            await page.keyboard.press('Enter');
            await page.keyboard.press('ArrowDown');
            await page.keyboard.press('ArrowDown');

            await expect(formatCells(grid)).toHaveCount(0);
            await circuitQuiet();
            await expect(cell(grid, 'C2')).toHaveText('50.00%');
            await expectKeyboardOn(grid);
            await expectFocusAt(grid, 'C4');
        } finally {
            if (circuit) await setRoundTrip(0);
        }
    });

    // Input-order ticket 04: Format Cells' OK is a submission numbered as it happens (data-ex-claims), so
    // the arrow typed straight after the Enter that submits it is taken once the format is set, where the
    // keyboard landed: the Percentage lands on C2, and the arrow moves from it.
    test('ADR-0240/SH-45: Ctrl+1, a choice, then Enter and ↓ at once, sets the format and then moves the Focus @blazor', async ({ page }) => {
        const grid = sheet(page);
        await pressCell(grid, 'C2');
        await page.keyboard.press('Control+1');
        await expect(formatCells(grid)).toBeVisible();
        await pick(choice(grid, 'Percentage'));
        const circuit = await setRoundTrip(80);
        try {
            await page.keyboard.press('Enter');
            await page.keyboard.press('ArrowDown');

            await expectFocusAt(grid, 'C3');
            await circuitQuiet();
            await expect(formatCells(grid)).toHaveCount(0);
            await expect(cell(grid, 'C2')).toHaveText('50.00%');
            await expect(cell(grid, 'C3')).not.toHaveText(/%$/);
            await expectKeyboardOn(grid);
        } finally {
            if (circuit) await setRoundTrip(0);
        }
    });

    // Input-order ticket 04's review: Enter on a radio button may submit its form (Chrome's and Edge's do,
    // the standard leaves it to the browser), so the keys after it are held only once the submission has
    // come. Where none comes — here a handler of the page's prevents the key's default, as a browser that
    // does not submit would leave it — Format Cells stays open, and the ↑ typed after it moves the choice,
    // as typed; it is not held for a submission that never comes.
    test('ADR-0240/SH-45: Enter on a choice that submits nothing leaves the ↑ after it to the choices @behaviour', async ({ page }) => {
        const grid = sheet(page);
        await pressCell(grid, 'C2');
        await page.keyboard.press('Control+1');
        await expect(formatCells(grid)).toBeVisible();
        await pick(choice(grid, 'Percentage'));
        await alterPage(page, () => {
            const noSubmit = (event) => {
                if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.type === 'radio'
                    && event.target.closest('.ex-format-cells')) {
                    event.preventDefault();
                }
            };
            window.addEventListener('keydown', noSubmit, true);
            return () => window.removeEventListener('keydown', noSubmit, true);
        });

        await page.keyboard.press('Enter');
        await page.keyboard.press('ArrowUp');

        await expect(choice(grid, 'Time')).toBeChecked();
        await expect(choice(grid, 'Time')).toBeFocused();
        await settled(grid);
        await expect(formatCells(grid)).toBeVisible();
        await expect(cell(grid, 'C2')).not.toHaveText(/%$/);
    });

    // A press inside Format Cells made as it appears keeps the keyboard where it was pressed (ticket 240,
    // ADR-0204's note of 2026-10-17). On a circuit the frame's opening focus comes a round trip after the
    // frame is drawn, and it took the keyboard back from the pressed choice to the first tab, where the
    // Enter typed next did nothing and Format Cells stayed open. The round trip is long so that the press
    // lands first; the outcome is the same whichever lands first.
    test('ticket 240/ADR-0204: a choice pressed as Format Cells appears keeps the keyboard, and OK then Enter applies it @blazor', async ({ page }) => {
        const grid = sheet(page);
        await pressCell(grid, 'C2');
        const circuit = await setRoundTrip(300);
        try {
            await page.locator('#sheet-format-cells').click();
            // Pressed in the frame the choice is painted, as a user's press can be: a locator's own
            // wait polls too slowly to land before the opening focus.
            await page.waitForFunction(() => [...document.querySelectorAll('.ex-popover-consumer label')]
                .some((label) => label.textContent.trim() === 'Percentage' && label.checkVisibility()), null, { polling: 'raf' });
            const box = await choice(grid, 'Percentage').boundingBox();
            await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
            await circuitQuiet();
            await expect(choice(grid, 'Percentage')).toBeChecked();
            await expect(choice(grid, 'Percentage')).toBeFocused();

            await formatCells(grid).getByRole('button', { name: 'OK' }).focus();
            await page.keyboard.press('Enter');
            await expect(formatCells(grid)).toHaveCount(0);
            await circuitQuiet();
            await expect(cell(grid, 'C2')).toHaveText('50.00%');
            await expectKeyboardOn(grid);
        } finally {
            if (circuit) await setRoundTrip(0);
        }
    });

    test('SH-42/SH-45, case 22: Ctrl+1 opens Format Cells from the keyboard, on Number, and no tab of the browser is selected @behaviour', async ({ page }) => {
        const grid = sheet(page);
        await pressCell(grid, 'C2');

        await page.keyboard.press('Control+1');

        await expect(formatCells(grid)).toBeVisible();
        await expect(tab(grid, 'Number')).toHaveAttribute('aria-selected', 'true');
        await page.keyboard.press('Escape');
        await expect(formatCells(grid)).toHaveCount(0);
        await expectKeyboardOn(grid);
    });

    test('SH-45/DC-60: Escape sets nothing, closes Format Cells, and the next arrow moves the Focus @behaviour', async ({ page }) => {
        const grid = sheet(page);
        await openFromMenu(grid, 'C2');
        await pick(choice(grid, 'Percentage'));

        await page.keyboard.press('Escape');

        await expect(formatCells(grid)).toHaveCount(0);
        await expect(cell(grid, 'C2')).toHaveText('0.5');
        await expectKeyboardOn(grid);
        await page.keyboard.press('ArrowDown');
        await expectFocusAt(grid, 'C3');
    });

    test('SH-45/SRV-7: a Custom code typed at full speed arrives whole, and Enter is OK @behaviour', async ({ page }) => {
        const grid = sheet(page);
        await openFromMenu(grid, 'C2');
        await pick(choice(grid, 'Custom'));
        const code = formatCells(grid).locator('.ex-format-cells-code');
        await code.fill('');

        await code.pressSequentially('#,##0.0000');
        await expect(code).toHaveValue('#,##0.0000');
        await code.press('Enter');

        await expect(formatCells(grid)).toHaveCount(0);
        await expect(cell(grid, 'C2')).toHaveText('0.5000');
    });

    test('DC-60/ADR-0039: Tab and Shift+Tab wrap inside Format Cells once it holds the keyboard @behaviour', async ({ page }) => {
        const grid = sheet(page);
        await openFromMenu(grid, 'C2');
        const cancel = formatCells(grid).getByRole('button', { name: 'Cancel' });
        // Pressed once its tab holds the keyboard: one typed while it opens is held and dropped (below).
        await expect(tab(grid, 'Number')).toBeFocused();

        await page.keyboard.press('Shift+Tab');
        await expect(cancel).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(tab(grid, 'Number')).toBeFocused();
        await expect(formatCells(grid)).toBeVisible();
    });

    // The test above, failing on main (2026-10-21, both browsers, Server host): the hold that Format
    // Cells' opening stands behind looks for the keyboard once a frame, so a Shift+Tab typed after its
    // tab had taken the keyboard, but before that frame, was held — and a held Tab cannot be handed on
    // from script, so it was refused. Whether it was turned on the frame. The hold now ends at a key
    // typed once what it waits for has come (ADR-0240: no outcome turns on a clock). Here no frame comes
    // until the keys have been typed, so the window the test above fell into one run in a few hundred
    // is the only one there is. Opened by Ctrl+1, a key, so that nothing before it waits on a frame.
    test('DC-60/ADR-0240: a Shift+Tab typed once Format Cells\' tab holds the keyboard wraps, before any frame has looked @behaviour', async ({ page }) => {
        const grid = sheet(page);
        await pressCell(grid, 'C2');
        await settled(grid);
        const letGo = await holdFrames(page);

        await page.keyboard.press('Control+1');
        await expect(tab(grid, 'Number')).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(formatCells(grid).getByRole('button', { name: 'Cancel' })).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(tab(grid, 'Number')).toBeFocused();

        await letGo();
        await settled(grid);
        await expect(tab(grid, 'Number')).toBeFocused();
        await expect(formatCells(grid)).toBeVisible();
    });

    // The same Shift+Tab, typed once the tab holds the keyboard but before Ctrl+1's own reply has come
    // back (CI on PR #278, WebAssembly, Chrome). Ctrl+1 is ExSheet's key, not one the gate knows opens a
    // popover, so a key typed then ended the hold only on that reply, and the Shift+Tab was held and
    // refused once it came. The core's hand-off to Format Cells now makes it a popover key, answered by
    // the Settled Stamp under its own number (ADR-0240). Here neither the reply nor a frame comes until
    // the keys have been typed, so that is the case every time; on the Server host with a 150 ms round
    // trip, where the hand-off's own number is answered on a round trip of its own beside the one the
    // tab's focus takes.
    test('DC-60/ADR-0240: a Shift+Tab typed once Format Cells\' tab holds the keyboard wraps, before Ctrl+1\'s reply has come @blazor', async ({ page }) => {
        const letReplies = await holdReplies(page, 'OnKeyAsync');
        await openSheet(page);
        const grid = sheet(page);
        await pressCell(grid, 'C2');
        await settled(grid);
        if (SERVER) await setRoundTrip(150);
        try {
            const letFrames = await holdFrames(page);

            await page.keyboard.press('Control+1');
            await expect(tab(grid, 'Number')).toBeFocused();
            await page.keyboard.press('Shift+Tab');
            await letReplies();
            await expect(formatCells(grid).getByRole('button', { name: 'Cancel' })).toBeFocused();
            await page.keyboard.press('Tab');
            await expect(tab(grid, 'Number')).toBeFocused();

            await letFrames();
            await circuitQuiet();
            await settled(grid);
            await expect(tab(grid, 'Number')).toBeFocused();
            await expect(formatCells(grid)).toBeVisible();
        } finally {
            if (SERVER) await setRoundTrip(0);
        }
    });

    test('SH-45, run 17 h10: over A2 under A1\'s thick bottom the Border tab opens on Thick, and the Top button alone takes the line away on both sides @behaviour', async ({ page }) => {
        const grid = sheet(page);
        const edge = (name) => formatCells(grid).getByRole('button', { name, exact: true });
        // A1's bottom thick, set through Format Cells itself. Over A1, with no line, it opens on Thin.
        await openFromMenu(grid, 'A1');
        await tab(grid, 'Border').click();
        await expect(choice(grid, 'Thin')).toBeChecked();
        await pick(choice(grid, 'Thick'));
        await edge('Bottom').click();
        await formatCells(grid).getByRole('button', { name: 'OK' }).click();
        await expect(formatCells(grid)).toHaveCount(0);

        // Over A2 it opens on the one line A2 shows, as Excel's did.
        await openFromMenu(grid, 'A2');
        await expect(tab(grid, 'Border')).toHaveAttribute('aria-selected', 'true');
        await expect(choice(grid, 'Thick')).toBeChecked();
        await expect(edge('Top')).toHaveAttribute('aria-pressed', 'true');

        // What the run pressed: the Top button, then OK.
        await edge('Top').click();
        await expect(edge('Top')).toHaveAttribute('aria-pressed', 'false');
        await formatCells(grid).getByRole('button', { name: 'OK' }).click();
        await expect(formatCells(grid)).toHaveCount(0);

        // Neither cell keeps a line there: A2 shows no top, and A1 no bottom.
        await openFromMenu(grid, 'A2');
        await expect(edge('Top')).toHaveAttribute('aria-pressed', 'false');
        await expect(choice(grid, 'Thin')).toBeChecked();
        await formatCells(grid).getByRole('button', { name: 'Cancel' }).click();
        await expect(formatCells(grid)).toHaveCount(0);
        await openFromMenu(grid, 'A1');
        await expect(edge('Bottom')).toHaveAttribute('aria-pressed', 'false');
    });

    // Decided with the user on 2026-10-12 (ADR-0071): Format Cells' OK widens a column over ####
    // for any part of the Font it sets, as Excel's Font tab widened column A for Bold in the
    // seventeenth Windows run's h7, where Ctrl+B does not; its Fill tab widens nothing.
    test('ADR-0071 (decided 2026-10-12; the seventeenth run, h7): OK with Bold over #### widens a column at the standard width and leaves a sized one; OK with a Fill widens nothing; one Ctrl+Z takes back the bold and the width @behaviour', async ({ page }) => {
        const grid = sheet(page);
        const { standard, sized } = await hashesAtTheStandardWidth(page, grid);
        const width = async (name) => (await boxOf(columnHeader(grid, name))).width;

        await page.keyboard.press('Control+1');
        await expect(formatCells(grid)).toBeVisible();
        await tab(grid, 'Fill').click();
        await pick(formatCells(grid).getByRole('radio', { name: 'Yellow', exact: true }));
        await formatCells(grid).getByRole('button', { name: 'OK' }).click();
        await expect(formatCells(grid)).toHaveCount(0);
        await expectKeyboardOn(grid);
        await expect(cell(grid, 'E1')).toHaveText(/^#+$/);
        expect(await width('E')).toBeCloseTo(standard, 0);

        await page.keyboard.press('Control+1');
        await expect(formatCells(grid)).toBeVisible();
        await tab(grid, 'Font').click();
        await pick(choice(grid, 'Bold'));
        await formatCells(grid).getByRole('button', { name: 'OK' }).click();

        await expect(formatCells(grid)).toHaveCount(0);
        await expect(page.locator('#sheet-focus-font')).toHaveText('bold');
        await expect(cell(grid, 'E1')).toHaveText('123,456,789.12');
        await expect.poll(() => width('E')).toBeGreaterThan(standard + 10);
        await expect(cell(grid, 'F1')).toHaveText(/^#+$/);
        expect(await width('F')).toBeCloseTo(sized, 0);

        // The width is a step of OK's own: one Ctrl+Z takes back the bold and the width.
        await expectKeyboardOn(grid);
        await page.keyboard.press('ControlOrMeta+Z');
        await expect(page.locator('#sheet-focus-font')).toHaveText('regular');
        await expect(cell(grid, 'E1')).toHaveText(/^#+$/);
        await expect.poll(() => width('E')).toBeCloseTo(standard, 0);
        expect(await width('F')).toBeCloseTo(sized, 0);
    });

    // On the Server host the grid raises a move a round trip after it, from after the render that
    // shows it (ADR-0050 item 14's note of 2026-10-01). Format Cells opens over the Selection the
    // grid holds when it is asked, and the move's notification, landing after, names that same
    // Selection and leaves it standing (ticket 56). On WebAssembly these are the cases without a
    // round trip.

    test('ticket 56: the page\'s Format Cells pressed straight after Shift+ArrowDown opens over the extended range, and stands when the move is heard @blazor', async ({ page }) => {
        const grid = sheet(page);
        await pressCell(grid, 'C2');
        await setRoundTrip(150);

        await page.keyboard.press('Shift+ArrowDown');
        await page.locator('#sheet-format-cells').click();
        await expect(formatCells(grid)).toBeVisible();
        // Past the move's notification, a round trip after the key's render: once the circuit is quiet.
        await circuitQuiet();
        await expect(formatCells(grid)).toBeVisible();
        await setRoundTrip(0);

        await pick(choice(grid, 'Percentage'));
        await formatCells(grid).getByRole('button', { name: 'OK' }).click();
        await expect(formatCells(grid)).toHaveCount(0);
        await expect(cell(grid, 'C2')).toHaveText('50.00%');
        await expect(cell(grid, 'C3')).toHaveText('75.00%');
    });

    test('ticket 56: the Context Menu\'s Format Cells…, chosen as soon as the menu opens on another cell, opens over that cell @blazor', async ({ page }) => {
        const grid = sheet(page);
        await pressCell(grid, 'C2');
        await setRoundTrip(150);

        // Outside the Selection, the secondary click moves it to C3 and opens the menu there.
        // This pins the outcome on a real circuit; it does not hold the order. At 150 ms and at
        // 600 ms this test passed with ExSheet still reading the Selection last heard: by the time
        // the click on the item reached the Sheet, the move had been heard (why was not traced).
        // The order in which it has not is staged in layer 2 (CommandSelectionTests).
        await pressAt(cell(grid, 'C3'), { button: 'right' });
        await page.getByRole('menuitem', { name: 'Format Cells…' }).click();
        await expect(formatCells(grid)).toBeVisible();
        // Past the move's notification: once the circuit is quiet.
        await circuitQuiet();
        await expect(formatCells(grid)).toBeVisible();
        await setRoundTrip(0);

        await pick(choice(grid, 'Percentage'));
        await formatCells(grid).getByRole('button', { name: 'OK' }).click();
        await expect(formatCells(grid)).toHaveCount(0);
        await expect(cell(grid, 'C3')).toHaveText('75.00%');
        await expect(cell(grid, 'C2')).toHaveText('0.5');
    });
});

test.describe('in a box that follows the window', () => {
    test('DC-60/ADR-0040: Format Cells scrolls inside a small box, and closes as a Cancel when the box shrinks below one row @behaviour', async ({ page }) => {
        await page.goto('/sheet?box=window');
        const grid = sheet(page);
        await expect(cell(grid, 'A1')).toHaveText('Item');
        // The page's Linked Table lands 1.5 s after the Sheet opens; Format Cells is opened after it.
        await expect(cell(grid, 'B12')).toHaveText('318.25', { timeout: 10_000 });
        await openFromMenu(grid, 'C2');
        await pick(choice(grid, 'Percentage'));

        // The Sheet above its Tabs' strip is the window less 360px (the box, strip and all, is less
        // 332px): at 560 it is 200px, under a Formula Bar and a header.
        // The browser reports the new box, and the frame's bound follows it in the render after.
        await page.setViewportSize({ width: 1280, height: 560 });
        await expect(async () => expectInside(formatCells(grid), grid)).toPass();
        expect(await formatCells(grid).evaluate((frame) => frame.scrollHeight > frame.clientHeight)).toBe(true);

        // At 400 it is 40px: less than a row under the Formula Bar and the header.
        await page.setViewportSize({ width: 1280, height: 400 });
        await expect(formatCells(grid)).toHaveCount(0);
        await expectKeyboardOn(grid);
        await page.setViewportSize({ width: 1280, height: 1000 });
        await expect(cell(grid, 'C2')).toHaveText('0.5');
    });
});

test.describe('two Sheets on /sheets', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/sheets');
        await expect(page.locator('#demo-interactive')).toBeAttached({ timeout: 30_000 });
        await expect(cell(sheet(page, 0), 'A1')).toHaveText('Left');
        await expect(cell(sheet(page, 1), 'A1')).toHaveText('Right');
    });

    test('DC-60/ADR-0018: each Sheet\'s Format Cells is its own @behaviour', async ({ page }) => {
        const left = sheet(page, 0);
        const right = sheet(page, 1);
        await openFromMenu(left, 'B1');
        await expectInside(formatCells(left), left);

        await openFromMenu(right, 'B1');
        await expectInside(formatCells(right), right);
        await expect(formatCells(left)).toBeVisible();
        await expect(tab(right, 'Number')).toBeFocused();

        // The tab shown is each Sheet's own, and Escape closes the one it is pressed in.
        await page.keyboard.press('End');
        await expect(tab(right, 'Protection')).toHaveAttribute('aria-selected', 'true');
        await expect(tab(left, 'Number')).toHaveAttribute('aria-selected', 'true');
        await page.keyboard.press('Escape');
        await expect(formatCells(right)).toHaveCount(0);
        await expectKeyboardOn(right);
        await expect(formatCells(left)).toBeVisible();
    });
});
