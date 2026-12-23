import { test, expect, settled } from './fixtures.mjs';
import { sheet, cell, clickCell } from './sheet-helpers.mjs';
import { painted, paints } from './pixels.mjs';

// A tab's colour and a hidden Sheet (ADR-0735), on /workbook's Claim and Summary. What the engines judge, which Sheet
// is shown after a Hide, what is refused and what the documents record, are the shared cases' and layer 2's
// (tests/cases/sheet/sheet-tabs.json, sheet-tabs-shown.test.ts); here, what only a browser shows: the colour chosen from
// the palette as painted, over the whole of a tab not selected and along the foot of the one selected, and the menu's
// Hide and Unhide… taken by real presses, with Ctrl+PageDown typed at once passing over the Sheet hidden.

test.use({ viewport: { width: 1280, height: 1000 } });

const tab = (page, name) => page.locator('.ex-sheet-tab', { hasText: new RegExp(`^${name}$`) });
const tabNames = (page) => page.locator('.ex-sheet-tabs [role=tab]');
const command = (page, label) => page.locator('.ex-sheet-tab-menu [role=menuitem]', { hasText: new RegExp(`^${label}$`) });
const choice = (page, name) => page.locator(`.ex-popover .ex-sheet-choices button[aria-label="${name}"], .ex-popover .ex-sheet-choices button:has(.ex-sheet-choice-label:text-is("${name}"))`);
const RED = [255, 0, 0];

test('SH-107: Tab Color paints the tab in the colour chosen, filled when not selected and along its foot when selected (ADR-0735 sections 3 and 5) @behaviour', async ({ page }) => {
    await page.goto('/workbook');
    const grid = sheet(page);
    await expect(cell(grid, 'A1')).toHaveText('Item');
    await clickCell(grid, 'B2');
    await settled(grid);

    await tab(page, 'Claim').click({ button: 'right' });
    await command(page, 'Tab Color').click();
    await choice(page, 'Red').click();
    await expect(page.locator('.ex-popover .ex-sheet-choices')).toHaveCount(0);
    await expect(tab(page, 'Claim')).toHaveAttribute('data-ex-tab-coloured', 'dark');

    // Selected, the tab keeps its face and the colour runs along its foot.
    const selected = await tab(page, 'Claim').boundingBox();
    if (selected === null) throw new Error('The Claim tab is not laid out.');
    const foot = await painted(page, selected);
    expect(foot.at(selected.x + (selected.width / 2), selected.y + selected.height - 1)).toEqual(RED);
    expect(paints(foot.at(selected.x + 3, selected.y + 3), RED)).toBe(false);

    // Not selected, the tab is filled with it.
    await page.keyboard.press('Control+PageDown');
    await expect(tab(page, 'Summary')).toHaveAttribute('aria-selected', 'true');
    const filled = await tab(page, 'Claim').boundingBox();
    if (filled === null) throw new Error('The Claim tab is not laid out.');
    expect((await painted(page, filled)).at(filled.x + 3, filled.y + 3)).toEqual(RED);
});

test('SH-107: Hide takes the tab away, Ctrl+PageDown typed at once passes over it, Hide is not offered on the only Sheet shown, and Unhide… shows it again (ADR-0735 sections 3 and 4) @behaviour', async ({ page }) => {
    await page.goto('/workbook');
    const grid = sheet(page);
    await expect(cell(grid, 'A1')).toHaveText('Item');
    await clickCell(grid, 'B2');
    await settled(grid);

    await tab(page, 'Summary').click({ button: 'right' });
    await command(page, 'Hide').click();
    await page.keyboard.press('Control+PageDown');
    await settled(grid);

    await expect(tabNames(page)).toHaveText(['Claim']);
    await expect(tab(page, 'Claim')).toHaveAttribute('aria-selected', 'true');
    await expect(cell(grid, 'A1')).toHaveText('Item');

    await tab(page, 'Claim').click({ button: 'right' });
    await expect(command(page, 'Hide')).toHaveAttribute('aria-disabled', 'true');
    await command(page, 'Unhide…').click();
    await choice(page, 'Summary').click();
    await settled(grid);

    await expect(tabNames(page)).toHaveText(['Claim', 'Summary']);
    await expect(tab(page, 'Summary')).toHaveAttribute('aria-selected', 'true');
    await expect(cell(grid, 'A1')).toHaveText('Claimed');
});
