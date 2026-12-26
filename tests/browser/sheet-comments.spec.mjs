import { alterPage, test, expect, twoFrames } from './fixtures.mjs';
import { sheet, cell, expectFocusAt, pressAt } from './sheet-helpers.mjs';
import { onDeviceGrid, painted, paints } from './pixels.mjs';

// Notes and Comment Threads with real presses and keys (ADR-0776, ADR-0775), on /workbook?rules=1 over Claim: E is empty and D
// holds each Amount. What a panel does with what it is told, and what is written, is layer 2's (sheet-annotations.test.ts); here,
// what only a browser shows: that the panel has the keyboard before the next key and gives it back, that it stands beside the
// cell and leaves the field in view, and the corner as painted.

test.use({ viewport: { width: 1280, height: 1000 } });

function panel(page) {
    return page.locator('#workbook .ex-popover');
}

/** Whether the panel stands clear of the cell at `address`, inside the grid. */
async function besideTheCell(page, grid, address) {
    const [stood, at, whole] = [await panel(page).boundingBox(), await cell(grid, address).boundingBox(), await grid.boundingBox()];
    const clear = stood.x >= at.x + at.width - 1 || stood.x + stood.width <= at.x + 1;
    return clear && stood.x >= whole.x - 1 && stood.x + stood.width <= whole.x + whole.width + 1 && stood.y + stood.height <= whole.y + whole.height + 1;
}

test('SH-172/SH-173/DC-75: keys typed straight after Shift+F2 are the Note\'s and straight after Ctrl+Enter the Sheet\'s, and each panel stands beside its cell (ADR-0776) @behaviour', async ({ page }) => {
    await page.goto('/workbook?rules=1');
    const grid = sheet(page);

    // Typed without a pause: the text is the Note's, and the 7 after Ctrl+Enter is an entry of the cell.
    await pressAt(cell(grid, 'E2'));
    await page.keyboard.press('Shift+F2');
    await page.keyboard.type('Two seats');
    await expect(panel(page).getByRole('textbox', { name: 'Note' })).toHaveValue('Two seats');
    expect(await besideTheCell(page, grid, 'E2')).toBe(true);
    await page.keyboard.press('Control+Enter');
    await page.keyboard.type('7');
    await page.keyboard.press('Enter');
    await expect(panel(page)).toHaveCount(0);
    await expect(cell(grid, 'E2')).toHaveText('7');
    await expect(cell(grid, 'E2')).toHaveAccessibleName(/^7, /);
    await expectFocusAt(grid, 'E3');

    // A thread on the last column in view: its panel stands on the other side.
    await pressAt(cell(grid, 'F3'));
    await page.keyboard.press('Control+Shift+F2');
    await page.keyboard.type('Which hotel?');
    await expect.poll(() => besideTheCell(page, grid, 'F3')).toBe(true);
    await page.keyboard.press('Control+Enter');
    await expect(panel(page)).toHaveCount(0);
    await page.keyboard.press('Control+Shift+F2');
    await page.keyboard.type('The one by the station.');
    await pressAt(panel(page).getByRole('button', { name: 'Post' }));
    await expect(panel(page)).toHaveCount(0);

    // The keyboard is the grid's again, and the message under the cell reads the thread.
    await expect(grid.locator('.ex-message')).toContainText('Which hotel?');
    await expect(grid.locator('.ex-message')).toContainText('The one by the station.');
    await page.keyboard.press('ArrowDown');
    await expectFocusAt(grid, 'F4');
});

test('SH-173: however long the thread and low the Sheet, the reply is typed in view above the buttons (ADR-0776) @behaviour', async ({ page }) => {
    await page.goto('/workbook?rules=1');
    const grid = sheet(page);
    await pressAt(cell(grid, 'E4'));
    for (let i = 1; i <= 6; i++) {
        await page.keyboard.press('Control+Shift+F2');
        await page.keyboard.type(`Comment ${i}, which is long enough to take a second line of the panel it stands in.`);
        await page.keyboard.press('Control+Enter');
        await expect(panel(page)).toHaveCount(0);
    }
    await page.keyboard.press('Control+Shift+F2');
    const reply = panel(page).getByRole('textbox', { name: 'Reply' });
    await expect(reply).toBeFocused();
    const [field, post, frame] = [await reply.boundingBox(), await panel(page).getByRole('button', { name: 'Post' }).boundingBox(), await panel(page).boundingBox()];
    expect(field.y).toBeGreaterThanOrEqual(frame.y);
    expect(field.y + field.height).toBeLessThanOrEqual(post.y);
    expect(post.y + post.height).toBeLessThanOrEqual(frame.y + frame.height);
    // The last Comment stands above it.
    await expect(panel(page).getByText('Comment 6,')).toBeInViewport();
});

test('SH-173: a Comment changed at the edge of a long thread has its field in view, and the page stays where it stands (ADR-0776) @behaviour', async ({ page }) => {
    // Lower than the page, which could scroll too.
    await page.setViewportSize({ width: 1280, height: 640 });
    await page.goto('/workbook?rules=1');
    const grid = sheet(page);
    await pressAt(cell(grid, 'E4'));
    for (let i = 1; i <= 8; i++) {
        await page.keyboard.press('Control+Shift+F2');
        await page.keyboard.type(`Comment ${i}, which is long enough to take a second line of the panel it stands in.`);
        await page.keyboard.press('Control+Enter');
        await expect(panel(page)).toHaveCount(0);
    }
    await page.keyboard.press('Control+Shift+F2');
    const list = panel(page).getByRole('list', { name: 'Comments' });
    const third = panel(page).getByRole('listitem').nth(2);
    await expect(panel(page).getByRole('textbox', { name: 'Reply' })).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight)).toBe(true);
    const stood = await page.evaluate(() => [scrollX, scrollY]);
    // The third Comment's name and Edit alone stand at the list's lower edge, its text past it.
    await list.evaluate((element, edit) => {
        element.scrollTop += edit.getBoundingClientRect().bottom + 2 - (element.getBoundingClientRect().top + element.clientTop + element.clientHeight);
    }, await third.getByRole('button', { name: /^Edit/ }).elementHandle());
    // spec-lint: early-read: the list of Comments is no grid: nothing answers its scroll, and layout holds the place at once
    const at = await third.getByRole('button', { name: /^Edit/ }).boundingBox();
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    const field = third.getByRole('textbox');
    await expect(field).toBeFocused();
    await expect(field).toBeInViewport({ ratio: 0.98 });
    // The keyboard stands at the end of the text.
    await page.keyboard.type(' Changed.');
    await expect(field).toHaveValue(/^Comment 3,.* stands in\. Changed\.$/);
    expect(await page.evaluate(() => [scrollX, scrollY])).toEqual(stood);
});

test('SH-171/DC-74: a Note paints its cell\'s top-right corner red and a thread purple, the number where it was, and the pointer resting on it reads it (ADR-0775, ADR-0776) @behaviour', async ({ page }) => {
    await page.goto('/workbook?rules=1');
    const grid = sheet(page);
    const digits = () => cell(grid, 'D2').evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents([...element.childNodes].find((node) => node.textContent.trim() !== ''));
        const { x, y, width } = range.getBoundingClientRect();
        return { x, y, width };
    });
    await pressAt(cell(grid, 'D2'));
    const before = await digits();
    await page.keyboard.press('Shift+F2');
    await page.keyboard.type('From the invoice.');
    await page.keyboard.press('Control+Enter');
    await pressAt(cell(grid, 'D3'));
    await page.keyboard.press('Control+Shift+F2');
    await page.keyboard.type('Is this net?');
    await page.keyboard.press('Control+Enter');
    await expect(panel(page)).toHaveCount(0);
    await pressAt(cell(grid, 'A6'));
    await page.mouse.move(0, 0);
    await expect(grid.locator('.ex-message')).toHaveCount(0);
    await twoFrames(page);
    expect(await digits()).toEqual(before);

    const scale = await page.evaluate(() => devicePixelRatio);
    for (const [address, colour] of [['D2', [0xE0, 0x1E, 0x1E]], ['D3', [0x7B, 0x3F, 0xC4]]]) {
        const mark = await cell(grid, address).locator('.ex-cell-mark').boundingBox();
        const region = await painted(page, onDeviceGrid(mark, scale));
        // Inside the triangle, off its edges, and as far on the other side of its slope.
        const [inside, outside] = [region.at(mark.x + mark.width * 0.75, mark.y + mark.height * 0.25), region.at(mark.x + mark.width * 0.2, mark.y + mark.height * 0.8)];
        expect(paints(inside, colour), `${address}'s corner paints ${colour}, saw ${inside}`).toBe(true);
        expect(paints(outside, colour), `${address} below the slope, saw ${outside}`).toBe(false);
    }

    const at = await cell(grid, 'D3').boundingBox();
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await expect(grid.locator('.ex-message')).toContainText('Is this net?');
    await expectFocusAt(grid, 'A6');
});

test('DC-74: a Note\'s mark is painted over its cell\'s own Fill (ADR-0775) @behaviour', async ({ page }) => {
    await page.goto('/workbook?rules=1');
    const grid = sheet(page);
    await pressAt(cell(grid, 'D2'));
    await page.keyboard.press('Shift+F2');
    await page.keyboard.type('From the invoice.');
    await page.keyboard.press('Control+Enter');
    await expect(panel(page)).toHaveCount(0);
    // The Fill Colour item's own face: Excel's yellow, over the cell the Focus is on.
    await pressAt(page.locator('#workbook .ex-sheet-toolbar').getByRole('button', { name: 'Fill Colour', exact: true }));
    await expect(cell(grid, 'D2')).toHaveCSS('background-color', 'rgb(255, 255, 0)');
    await pressAt(cell(grid, 'A6'));
    await page.mouse.move(0, 0);
    await expect(grid.locator('.ex-message')).toHaveCount(0);
    await twoFrames(page);
    const mark = await cell(grid, 'D2').locator('.ex-cell-mark').boundingBox();
    const region = await painted(page, onDeviceGrid(mark, await page.evaluate(() => devicePixelRatio)));
    const [inside, outside] = [region.at(mark.x + mark.width * 0.75, mark.y + mark.height * 0.25), region.at(mark.x + mark.width * 0.2, mark.y + mark.height * 0.8)];
    expect(paints(inside, [0xE0, 0x1E, 0x1E]), `the corner, saw ${inside}`).toBe(true);
    expect(paints(outside, [0xFF, 0xFF, 0x00]), `the Fill below the slope, saw ${outside}`).toBe(true);
});

test('DC-74: a text long enough to reach the corner is painted over a Note\'s mark (ADR-0775) @behaviour', async ({ page }) => {
    await page.goto('/workbook?rules=1');
    const grid = sheet(page);
    await pressAt(cell(grid, 'E2'));
    await page.keyboard.type('\u2588'.repeat(40));
    await page.keyboard.press('Enter');
    await pressAt(cell(grid, 'E2'));
    await page.keyboard.press('Shift+F2');
    await page.keyboard.type('From the invoice.');
    await page.keyboard.press('Control+Enter');
    await expect(panel(page)).toHaveCount(0);
    // At its own size the triangle ends about where the text's line begins: made larger, the letters cross it.
    await alterPage(page, () => {
        const larger = document.createElement('style');
        larger.textContent = '.ex-cell-mark { width: 1.4em !important; height: 1.4em !important; }';
        document.head.append(larger);
        return () => larger.remove();
    });
    await pressAt(cell(grid, 'A6'));
    await page.mouse.move(0, 0);
    await expect(grid.locator('.ex-message')).toHaveCount(0);
    await twoFrames(page);
    const mark = await cell(grid, 'E2').locator('.ex-cell-mark').boundingBox();
    const region = await painted(page, onDeviceGrid(mark, await page.evaluate(() => devicePixelRatio)));
    const [above, crossed] = [region.at(mark.x + mark.width * 0.75, mark.y + mark.height * 0.1), region.at(mark.x + mark.width * 0.85, mark.y + mark.height * 0.6)];
    expect(paints(above, [0xE0, 0x1E, 0x1E]), `the mark above the letters, saw ${above}`).toBe(true);
    expect(paints(crossed, [0x00, 0x00, 0x00]), `the letters where they cross it, saw ${crossed}`).toBe(true);
});
