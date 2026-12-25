import { test, expect, circuitQuiet, settled, stylesheetsLoaded } from './fixtures.mjs';

// Calculated Field… (ADR-0914, PV-120), on /pivot and /script-pivot. What a formula computes and what the panel makes of the
// layout are layers 1 and 2; what only a browser says is here: that the panel stands inside the pane with its refusal and its OK
// in sight, though its button stands halfway down; that a field pressed goes where the caret stood; and that a formula typed
// a key at a time, over a circuit too, is the one applied.

test.use({ viewport: { width: 1400, height: 1100 } });

const pivot = (page) => page.locator('.ex-pivot');
const report = (page) => pivot(page).locator('.ex-pivot-sheet > .ex-grid');
const rows = (page) => report(page).locator('.ex-viewport .ex-row');

async function openPanel(page, path) {
    await page.goto(path);
    await expect(rows(page).first()).toBeVisible({ timeout: 30_000 });
    await stylesheetsLoaded(page);
    await settled(report(page));
    await pivot(page).getByRole('button', { name: 'Calculated Field…' }).click();
    const panel = pivot(page).getByRole('dialog', { name: 'Calculated Field' });
    await expect(panel).toBeVisible();
    return panel;
}

// The first field the panel offers, written into a formula that doubles it.
async function writeDouble(page, panel) {
    const quiet = async () => { if (page.url().includes('/script-pivot')) await circuitQuiet(); };
    await quiet();
    await expect(panel.getByRole('textbox', { name: 'Name', exact: true })).toBeFocused();
    await page.keyboard.type('Doubled');
    const formula = panel.getByRole('textbox', { name: 'Formula', exact: true });
    await formula.click();
    await page.keyboard.type('=VLOOKUP(1)');
    await panel.getByRole('button', { name: 'Add', exact: true }).click();
    await quiet();
    await expect(panel.getByRole('alert')).toContainText('The function VLOOKUP cannot be used here.');
    // The refusal and OK are in sight without a scroll: each is the element the browser finds at its own middle.
    for (const part of [panel.getByRole('alert'), panel.getByRole('button', { name: 'OK', exact: true })]) {
        expect(await part.evaluate((element) => {
            const box = element.getBoundingClientRect();
            const at = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
            return at !== null && element.contains(at);
        })).toBe(true);
    }
    await formula.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('=(+1-1)*2');
    // Between the parenthesis and the plus.
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    const field = panel.getByRole('button', { name: /^Insert / }).first();
    const name = (await field.textContent()).trim();
    await field.click();
    await quiet();
    await expect(formula).toBeFocused();
    await expect(formula).toHaveValue(new RegExp(`^=\\('?${name}'?\\+1-1\\)\\*2$`));
    await panel.getByRole('button', { name: 'OK', exact: true }).click();
    await expect(panel).toHaveCount(0);
    await quiet();
    await expect(pivot(page).getByRole('button', { name: 'Calculated Field…' })).toBeFocused();
    await settled(report(page));
    await expect(report(page).getByRole('columnheader', { name: /Sum of Doubled/ }).first()).toBeAttached();
}

test('PV-120 / ADR-0914: a calculated field written in the pane stands in the report, its refusal and OK in sight of the panel @behaviour', async ({ page }) => {
    await writeDouble(page, await openPanel(page, '/pivot?chrome=builtin'));
});

test('PV-120 / ADR-0914, ADR-0410: MudBlazor\'s panel writes a calculated field over the circuit as it was typed @blazor', async ({ page }) => {
    await writeDouble(page, await openPanel(page, '/script-pivot?chrome=mud'));
});
