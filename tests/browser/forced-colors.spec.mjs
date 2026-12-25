import { test, expect, circuitQuiet } from './fixtures.mjs';
import { sheet, openSheet, editor } from './sheet-helpers.mjs';

// Forced colours reach every stylesheet the family ships (UX-22, ADR-0582). The browser discards a
// ground, a translucent tint and a shadow under forced colours, and replaces every colour the
// author wrote with the user's own. What a stylesheet marked by one of those alone — the item the
// keyboard is on, the chosen candidate, a series' swatch — is restated, and these read that it is,
// in the computed style the browser paints from. Emulated through the DevTools protocol, as UX-7's
// tests do: what a real Windows contrast theme looks like is the same mechanism with its own colours.

/** Whether an element's computed outline is drawn: a style other than none, and a width. */
const outlined = (locator) => locator.evaluate((element) => {
    const style = getComputedStyle(element);
    return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
});

test('UX-22 / ADR-0582: under forced colours the completion list\'s chosen candidate is outlined, and the others are not @behaviour', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await openSheet(page);
    const grid = sheet(page);
    await grid.locator("[id$='r3c1']").click({ force: true });
    await page.keyboard.type('=SU');
    await expect(editor(grid)).toHaveValue('=SU');
    const items = grid.locator('.ex-completion-item');
    await expect(items.first()).toBeVisible();
    await page.keyboard.press('ArrowDown');
    const chosen = grid.locator('.ex-completion-item.ex-completion-selected');
    await expect(chosen).toHaveCount(1);

    expect(await outlined(chosen)).toBe(true);
    expect(await outlined(grid.locator('.ex-completion-item:not(.ex-completion-selected)').first())).toBe(false);
});

test('UX-22 / ADR-0582: under forced colours the Wrapper\'s column menu outlines the item the keyboard is on @blazor', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/mud');
    const grid = page.locator('.ex-grid').first();
    await expect(grid.locator('.ex-row').first()).toBeVisible();
    await grid.locator("[id$='r2c1']").click({ force: true });
    await circuitQuiet(page);
    await page.keyboard.press('Alt+ArrowDown');
    const items = page.locator('.mud-ex-grid-menu .mud-ex-grid-menu-item');
    await expect(items.first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(items.nth(1)).toBeFocused();

    expect(await outlined(items.nth(1))).toBe(true);
    expect(await outlined(items.nth(0))).toBe(false);
});

test('UX-22 / ADR-0582: under forced colours a chart\'s menu outlines the item the arrows reached, and a tooltip\'s swatch keeps its series\' colour @behaviour', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/chart');
    const chart = page.locator('#exposure .ex-chart');
    await expect(chart.locator('g.ex-chart-series')).toHaveCount(5);
    const plot = chart.locator('.ex-chart-hit[data-ex-panel="0"]');
    const box = await plot.boundingBox();
    expect(box, 'the plot is on screen').not.toBeNull();

    // The tooltip's swatch is drawn in its series' colour slot, as the legend's is, and not in the
    // text's colour that forced colours give every other part of the tooltip.
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
    const swatch = chart.locator('.ex-chart-tooltip .ex-chart-swatch').first();
    await expect(swatch).toBeVisible();
    const colours = await chart.evaluate((root) => ({
        swatch: getComputedStyle(root.querySelector('.ex-chart-tooltip .ex-chart-swatch')).color,
        text: getComputedStyle(root.querySelector('.ex-chart-tooltip-name')).color,
    }));
    expect(colours.swatch).not.toBe(colours.text);

    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
    const menu = chart.locator('.ex-chart-menu');
    await expect(menu).toBeFocused();
    await page.keyboard.press('ArrowDown');
    const reached = menu.locator('.ex-chart-menu-item[data-ex-command="exchart.table"]');
    await expect(reached).toBeFocused();

    expect(await outlined(reached)).toBe(true);
    expect(await outlined(menu.locator('.ex-chart-menu-item[data-ex-command="exchart.download.csv"]'))).toBe(false);
});

test('UX-22 / ADR-0583: under forced colours a Sheet\'s edited cell is framed by its field, and a cell\'s Fill is kept @behaviour', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await openSheet(page);
    const grid = sheet(page);
    // A Fill put on B2 by the toolbar, whose default is Excel's yellow.
    await grid.locator("[id$='r1c1']").click({ force: true });
    await page.getByRole('button', { name: 'Fill Colour', exact: true }).click();
    const filled = grid.locator("[id$='r1c1']");
    await expect(filled).toHaveClass(/ ex-fill-/u);
    expect(await filled.evaluate((cell) => getComputedStyle(cell).backgroundColor)).toBe('rgb(255, 255, 0)');

    await grid.locator("[id$='r3c1']").click({ force: true });
    await page.keyboard.type('42');
    await expect(editor(grid)).toHaveValue('42');
    expect(await outlined(editor(grid))).toBe(true);
});

test('UX-22 / ADR-0583: under forced colours the MUI Wrapper\'s column menu outlines the item the keyboard is on @behaviour', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/mui');
    const grid = page.locator('.ex-grid').first();
    await expect(grid.locator('.ex-row').first()).toBeVisible();
    await grid.locator("[id$='r2c1']").click({ force: true });
    // The pointer leaves the menu's place, so the item outlined is the keyboard's alone.
    await page.mouse.move(0, 0);
    await page.keyboard.press('Alt+ArrowDown');
    const items = page.locator('.mui-ex-grid-menu .mui-ex-grid-menu-item:not(.Mui-disabled)');
    await expect(items.first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(items.nth(1)).toBeFocused();

    expect(await outlined(items.nth(1))).toBe(true);
    expect(await outlined(items.nth(0))).toBe(false);
});

test('DC-74 / ADR-0775: under forced colours a Note\'s mark is painted in CanvasText @behaviour', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/workbook?rules=1');
    const grid = sheet(page);
    await expect(grid.locator("[id$='r1c3']")).toHaveText('2480');
    await grid.locator("[id$='r1c3']").click({ force: true });
    await page.keyboard.press('Shift+F2');
    await page.keyboard.type('From the invoice.');
    await page.keyboard.press('Control+Enter');
    const mark = grid.locator("[id$='r1c3'] .ex-cell-mark");
    await expect(mark).toHaveCount(1);
    const [shown, wanted] = await mark.evaluate((element) => {
        const probe = document.createElement('i');
        probe.style.cssText = 'forced-color-adjust: none; color: CanvasText';
        element.ownerDocument.body.append(probe);
        const read = [getComputedStyle(element).backgroundColor, getComputedStyle(probe).color];
        probe.remove();
        return read;
    });
    expect(shown).toBe(wanted);
});
