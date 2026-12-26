import { test, expect } from './fixtures.mjs';

// The sheet view on /board-sheet (ADR-0800): what is typed into it, what a link does to its Formulas, and the width it
// takes, which only a browser gives it.

const sheet = page => page.locator('[data-ex-view="plan"]');
const cell = (page, row, column) => sheet(page).locator(`.ex-viewport > .ex-rows > .ex-row[aria-rowindex="${row + 1}"] > [aria-colindex="${column}"]`);

/** Presses a cell where it stands, as a hand does: the grid takes presses on its Viewport, not on the cell. */
async function press(page, target) {
    const box = await target.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

async function typesGrowth(page) {
    await expect(cell(page, 8, 2)).toHaveText('1,451,699');
    await press(page, cell(page, 7, 2));
    await page.keyboard.type('10%');
    await page.keyboard.press('Enter');
    await expect(cell(page, 8, 2)).toHaveText('1,520,828');
}

/** What is typed raises the sheet's part of the Board Diff, which the host reads back and lays over the Board bound afresh. */
async function keptWhenDrawnAgain(page) {
    await page.goto('/board-sheet');
    await typesGrowth(page);
    await expect(page.locator('#diff')).toContainText('"workbook"');
    await page.locator('#again').click();
    await expect(cell(page, 7, 2)).toHaveText('10.0%');
    await expect(cell(page, 8, 2)).toHaveText('1,520,828');
}

test('ADR-0800: a figure typed over in a Board\'s sheet moves the Formulas that read it, and is kept when the Board is drawn again @behaviour', async ({ page }) => {
    await keptWhenDrawnAgain(page);
});

test('ADR-0800: what is typed into a Board\'s sheet reaches .NET as its Board Diff, and .NET hands it back @blazor', async ({ page }) => {
    await keptWhenDrawnAgain(page);
});

/** The AI's next Board changes the sheet the user typed into: what was typed stays, and one Ctrl+Z takes back the AI's change alone. */
async function changedInPlace(page) {
    await page.goto('/board-sheet');
    await typesGrowth(page);
    await expect(page.locator('#diff')).toContainText('"workbook"');
    await page.locator('#change').click();
    await expect(cell(page, 9, 1)).toHaveText('Next year, a month');
    await expect(cell(page, 3, 3)).toHaveText('350,000');
    await expect(cell(page, 7, 2)).toHaveText('10.0%');
    await expect(cell(page, 8, 2)).toHaveText('1,520,828');

    await press(page, cell(page, 8, 3));
    await page.keyboard.press('Control+z');
    await expect(cell(page, 3, 3)).toHaveText('300,000');
    await expect(cell(page, 9, 1)).toHaveText('');
    await expect(cell(page, 7, 2)).toHaveText('10.0%');
    await page.keyboard.press('Control+z');
    await expect(cell(page, 8, 2)).toHaveText('1,451,699');
}

test('ADR-0804: a Board sent again changes a sheet in place, keeps what was typed, and is one step of undo @behaviour', async ({ page }) => {
    await changedInPlace(page);
});

test('ADR-0804: a Board sent again through .NET changes a sheet in place, keeps what was typed, and is one step of undo @blazor', async ({ page }) => {
    await changedInPlace(page);
});

/** What a call changed is marked where it stands; one cell is put back, the rest are kept, and Ctrl+Z takes the putting back alone. */
async function goneThrough(page) {
    await page.goto('/board-sheet');
    await expect(cell(page, 8, 2)).toHaveText('1,451,699');
    const strip = page.getByRole('group', { name: 'What was changed in the sheet' });
    const marked = sheet(page).locator('.ex-viewport .ex-state-modified');
    await expect(strip).toBeHidden();
    await page.locator('#change').click();
    await expect(strip).toContainText('C3: 300000 → 350000');
    await expect(marked).toHaveCount(3);

    await strip.getByRole('button', { name: 'Put back', exact: true }).click();
    await expect(cell(page, 3, 3)).toHaveText('300,000');
    await expect(marked).toHaveCount(2);
    await strip.getByRole('button', { name: 'Keep all', exact: true }).click();
    await expect(strip).toBeHidden();
    await expect(marked).toHaveCount(0);

    // The button that held the keyboard is gone with the strip, and the sheet has it: no press before the key.
    await page.keyboard.press('Control+z');
    await expect(cell(page, 3, 3)).toHaveText('350,000');
    await expect(cell(page, 9, 1)).toHaveText('Next year, a month');
}

test('ADR-0890: what a Board sent again changed is marked, put back or kept, and the keyboard returns to the sheet @behaviour', async ({ page }) => {
    await goneThrough(page);
});

test('ADR-0890: ReviewChanges marks what a Board sent again through .NET changed, to be put back or kept @blazor', async ({ page }) => {
    await goneThrough(page);
});

test('ADR-0800: a link narrows the rows a sheet\'s Formulas read, and what was typed stays @behaviour', async ({ page }) => {
    await page.goto('/board-sheet');
    await typesGrowth(page);
    await press(page, page.locator('[data-ex-view="byDesk"] .ex-viewport .ex-row[aria-rowindex="2"] > [aria-colindex="2"]'));
    await expect(cell(page, 5, 2)).toHaveText('550,120');
    await expect(cell(page, 8, 2)).toHaveText('605,132');
    await expect(cell(page, 7, 2)).toHaveText('10.0%');
});

test('ADR-0892: what the answer tells is cut or out of sight is what the screen cuts or leaves out @behaviour', async ({ page }) => {
    await page.goto('/board-sheet?narrow=1');
    const hashes = sheet(page).locator('.ex-hashes');
    await expect(hashes.first()).toBeVisible();
    const seen = await sheet(page).evaluate(view => {
        const box = view.querySelector('.ex-scroller').getBoundingClientRect();
        const edge = { right: box.right - 12, bottom: box.bottom - 12 };
        const cells = [...view.querySelectorAll('.ex-viewport .ex-row')].map(row => ({ row: Number(row.getAttribute('aria-rowindex')) - 1, bottom: row.getBoundingClientRect().bottom }));
        const heads = [...view.querySelectorAll('.ex-header-cell')].map(head => ({ name: head.textContent.trim(), right: head.getBoundingClientRect().right }));
        return {
            lastRow: Math.max(...cells.filter(({ bottom }) => bottom <= edge.bottom + 0.5).map(({ row }) => row)),
            whole: heads.filter(({ name, right }) => /^[A-E]$/.test(name) && right <= edge.right + 0.5).map(({ name }) => name),
            hashes: [...view.querySelectorAll('.ex-hashes')].map(run => run.closest('[aria-colindex]').getAttribute('aria-colindex')),
        };
    });
    const answer = await page.locator('#answer').textContent();
    const first = 'ABCDE'[seen.whole.length];
    expect(seen.whole.length).toBeLessThan(5);
    expect(answer).toContain(`${first === 'E' ? 'Column E lies' : `Columns ${first} to E lie`} past its right edge`);
    expect(seen.lastRow).toBeLessThan(8);
    expect(answer).toContain(seen.lastRow === 7 ? 'Row 8 is reached only by scrolling' : `Rows ${seen.lastRow + 1} to 8 are reached only by scrolling`);
    // B and C are the sheet's second and third columns: every column that shows #### is told, and no other.
    expect([...new Set(seen.hashes)].sort()).toEqual(['2', '3']);
    for (const column of ['B', 'C']) expect(answer).toContain(`Column ${column}, 6 wide, shows ####`);
});

test('ADR-0800: in an element as wide as what it holds, a sheet takes its share of the Board\'s width, not Excel\'s last column\'s @behaviour', async ({ page }) => {
    await page.goto('/board-sheet?fit=1');
    await expect(cell(page, 8, 2)).toHaveText('1,451,699');
    const widths = await page.locator('.ex-board, [data-ex-view="plan"]').evaluateAll(all => all.map(one => one.getBoundingClientRect().width));
    expect(widths[0]).toBeLessThanOrEqual(1100);
    expect(widths[1]).toBeGreaterThan(400);
    expect(widths[1]).toBeLessThan(700);
});

test.describe('ADR-0803: the script for sheets', () => {
    // About what a page loads, so each loads for real.
    test.use({ freshDocument: true });

    test('ADR-0803: a Board without a sheet loads no script for sheets, and one with a sheet loads it once @blazor', async ({ page }) => {
        const scripts = [];
        page.on('request', request => {
            const { pathname } = new URL(request.url());
            if (pathname.startsWith('/_content/ExBoard/') && pathname.endsWith('.js')) scripts.push(pathname.slice('/_content/ExBoard/'.length).replace(/\.[a-z0-9]{10}(?=\.js$)/, ''));
        });
        await page.goto('/board-computed');
        await expect(page.locator('[data-ex-view="byDesk"]')).toContainText('Grand Total');
        expect(scripts).toEqual(['ex-board.min.js']);

        await page.goto('/board-sheet');
        await expect(cell(page, 8, 2)).toHaveText('1,451,699');
        expect(scripts.filter(name => name === 'ex-board-sheet.min.js')).toHaveLength(1);
    });

    test('A11Y-20: a Board says it is mounting until its scripts are there and it is drawn, and a page that holds one is not ready before @blazor', async ({ page }) => {
        // Held back by the test: on a busy machine the script comes this late of itself, and a test left the page before its Board was drawn (ADR-0451, the
        // hunt of 2026-12-26).
        let letGo;
        const held = new Promise(resolve => { letGo = resolve; });
        await page.route('**/ex-board-sheet*', async route => { await held; await route.continue(); });
        const asked = page.waitForRequest('**/ex-board-sheet*');
        let isReady = false;
        const going = page.goto('/board-sheet').then(() => { isReady = true; });
        await asked;
        const mount = page.locator('[data-ex-mounting="board"]');
        await expect(mount).toHaveAttribute('aria-busy', 'true');
        await expect(mount).toBeEmpty();
        expect(isReady).toBe(false);

        letGo();
        await going;
        // One reading, no retry: what the page says is ready is there.
        expect(await sheet(page).locator('.ex-grid').count()).toBe(1);
        expect(await page.locator('[data-ex-mounting], [aria-busy]').count()).toBe(0);
    });
});
