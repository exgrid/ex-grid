import { test, expect, settled } from './fixtures.mjs';

// A copy that is not over at once (ADR-0980). What only a browser shows: that the page goes on painting while a Large Copy
// is made, that the clipboard then holds all of it, that a real Escape reaches the grid between two parts of it, that the
// Copy Notice lets a press through to the cell under it, and that Blazor's rows cross in parts, on both hosts, where one
// answer of them all never came (CP-45). Layer 2 (grid-large-copy.test.ts) holds the rest of CP-38 to CP-44.

test.beforeEach(async ({ context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
});

test.use({ viewport: { width: 1400, height: 1100 }, hostStreams: true });

const grid = (page) => page.locator('.ex-grid');
const words = (page) => grid(page).locator('.ex-copy-notice-words');
const clipboardText = (page) => page.evaluate(() => navigator.clipboard.readText());

/** /grid-live-local with `rows` trades, its changes paused, and its first column selected. */
async function open(page, rows) {
    await page.goto(`/grid-live-local?rows=${rows}`);
    // Making a million trades takes seconds in the browser on WebAssembly without AOT.
    await expect(page.locator('#grid-live-local-made')).toContainText(`${rows.toLocaleString('en-US')} trades made in`, { timeout: 120_000 });
    await expect(grid(page).locator(`[id$='-r0c0']`)).toBeVisible({ timeout: 60_000 });
    const toggle = page.locator('#grid-live-local-toggle');
    await toggle.click();
    await expect(toggle).toHaveText("Resume the page's changes");
    await page.evaluate(() => navigator.clipboard.writeText('SENTINEL'));
    await grid(page).locator(`[id$='-r0c0']`).click({ force: true });
    await page.keyboard.press('Control+Shift+ArrowDown');
    await settled(grid(page));
}

/** Copies, and answers each different line the notice was seen painted with, and the bar's length beside it, until it says
 * what became of the copy. Read in every frame the page paints from before the key is pressed; what the notice still said of
 * a copy before this one is left out. */
async function copyWatched(page) {
    // An object that holds the answer, which is here as soon as the page is watched: the answer alone would be waited for.
    const watch = await grid(page).evaluateHandle((root) => ({
        lines: new Promise((resolve) => {
            const words = () => root.querySelector('.ex-copy-notice-words')?.textContent;
            const lines = [];
            let last = words();
            const look = () => {
                const said = words();
                if (said !== last && said !== undefined) lines.push({ said, bar: root.querySelector('.ex-copy-bar-done')?.style.width });
                if (said !== last && said?.startsWith('Copying') === false) {
                    resolve(lines);
                    return;
                }
                last = said;
                requestAnimationFrame(look);
            };
            requestAnimationFrame(look);
        }),
    }));
    await page.keyboard.press('Control+c');
    return watch.evaluate(({ lines }) => lines);
}

/** What `lines` said before the end, as shares of a hundred, each beside the bar's length. */
const shares = (lines) => lines.slice(0, -1).map(({ said, bar }) => ({ share: Number(/^Copying… (\d+)%$/.exec(said)?.[1] ?? 0), bar }));

test('ADR-0980 CP-38, CP-39: a copy of 200,000 cells in hand is made while the page goes on painting its share, and lands whole; a press goes through what the notice then says @behaviour', async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, 200_000);
    const lines = await copyWatched(page);
    expect(lines.at(-1).said).toBe('Copied 200,000 cells.');
    const told = shares(lines);
    // Frames painted between two parts of the copy: made in one go, it would go from no share to its end. How many there are says how
    // fast the machine makes it. Each is further than the one before, and the bar as long as its words say.
    expect(told.filter(({ share }) => share > 0), JSON.stringify(lines)).not.toEqual([]);
    expect(told.map(({ share }) => share)).toEqual(told.map(({ share }) => share).toSorted((a, b) => a - b));
    expect(told.at(-1).share).toBeLessThanOrEqual(99);
    for (const { share, bar } of told.filter((each) => each.share > 0)) expect(bar).toBe(`${share}%`);

    await settled(grid(page));
    const text = await clipboardText(page);
    const rows = text.trimEnd().split(/\r?\n/);
    expect(rows).toHaveLength(200_000);
    expect([rows[0], rows.at(-1)]).toEqual(['T100000', 'T299999']);

    // The line covers rows and takes no press: the cell under it is pressed, and the line goes.
    const box = await grid(page).locator('.ex-copy-notice-box').boundingBox();
    await page.mouse.click(box.x + (box.width / 2), box.y + (box.height / 2));
    await settled(grid(page));
    await expect(words(page)).toHaveCount(0);
    const focus = await grid(page).locator('.ex-focus').boundingBox();
    expect(focus.x).toBeLessThanOrEqual(box.x + (box.width / 2));
    expect(focus.x + focus.width).toBeGreaterThanOrEqual(box.x + (box.width / 2));
});

test('ADR-0980 CP-40: an Escape pressed while a copy is made cancels it, and the clipboard holds what it held @behaviour', async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, 1_000_000);
    await page.keyboard.press('Control+c');
    await page.keyboard.press('Escape');
    await expect(words(page)).toHaveText('The copy was cancelled. The clipboard holds what it held before.');
    await settled(grid(page));
    expect(await clipboardText(page)).toBe('SENTINEL');
    // The keyboard is the grid's still: that Escape cancelled the copy and left nothing.
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('Control+c');
    await expect.poll(() => clipboardText(page)).toMatch(/^T100000\s*$/);
});

test('ADR-0980 CP-45, CP-40: a million rows cross in parts and are copied whole, the share told as they come; an Escape calls them off @blazor', async ({ page }) => {
    test.setTimeout(300_000);
    await open(page, 1_000_000);
    await page.keyboard.press('Control+c');
    await page.keyboard.press('Escape');
    await expect(words(page)).toHaveText('The copy was cancelled. The clipboard holds what it held before.');
    await settled(grid(page));
    expect(await clipboardText(page)).toBe('SENTINEL');

    const lines = await copyWatched(page);
    expect(lines.at(-1).said).toBe('Copied 1,000,000 cells.');
    // Told as the rows come, which is before any of them is written.
    expect(shares(lines).filter(({ share }) => share > 0 && share < 70).length, JSON.stringify(lines)).toBeGreaterThan(1);
    await settled(grid(page));
    const { count, first, last } = await page.evaluate(async () => {
        const rows = (await navigator.clipboard.readText()).trimEnd().split(/\r?\n/);
        return { count: rows.length, first: rows[0], last: rows.at(-1) };
    });
    expect({ count, first, last }).toEqual({ count: 1_000_000, first: 'T100000', last: 'T1099999' });
});
