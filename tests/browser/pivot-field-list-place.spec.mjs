import { test, expect, circuitQuiet, settled, setTicked, stylesheetsLoaded, chromeHost } from './fixtures.mjs';
import { dragAndDrop } from './drag.mjs';
import { gridElement } from './keyboard.mjs';

// The Field List at a place of the page's own (ADR-0784, PV-75, PV-76) on /pivot?place=side. Which element the list
// stands in, and what a move, a panel and a refused place do, is the view's own test. What only a browser says is here:
// that the browser's own drag goes from an element outside the pivot onto its report, that the keyboard crosses
// between the two parts, that the list fills the panel, and that a panel asked for from the report opens in a side
// panel the page draws only then, with the keyboard in it.

test.use({ viewport: { width: 1400, height: 1000 } });

const pivot = (page) => page.locator('.ex-pivot');
const report = (page) => pivot(page).locator('.ex-pivot-sheet > .ex-grid');
const pane = (page) => page.getByRole('region', { name: 'PivotTable Fields' });
const area = (page, name) => pane(page).getByRole('list', { name, exact: true });
const entry = (page, name) => pane(page).getByRole('button', { name: `Options for ${name}`, exact: true });
const rowsOf = async (page) => (await area(page, 'Rows').getByRole('button', { name: /^Options for / })
    .evaluateAll((all) => all.map((button) => button.getAttribute('aria-label').slice('Options for '.length))));

async function open(page, chrome) {
    await page.goto(`/pivot?chrome=${chrome}&place=side`);
    await expect(report(page).locator('.ex-viewport .ex-row').first()).toBeVisible({ timeout: 30_000 });
    await expect(pane(page)).toBeVisible();
    await stylesheetsLoaded(page);
    await settled(report(page));
}

for (const chrome of ['builtin', 'mud']) {
    test(`PV-75 / ADR-0784: a Field List in the page's own panel fills it, changes the report, and gives up a field dropped on the report (${chrome}) ${chromeHost(chrome)}`, async ({ page }) => {
        await open(page, chrome);
        await expect(pivot(page).getByRole('region', { name: 'PivotTable Fields' })).toHaveCount(0);
        // Its place, whole: the panel ends where the list ends.
        const [list, place] = await pane(page).evaluate((element) => {
            const box = element.closest('.ex-pivot-field-list-placed');
            return [element, box.parentElement].map((at) => at.getBoundingClientRect()).map(({ width, height }) => ({ width, height }));
        });
        expect(Math.abs(list.width - place.width)).toBeLessThanOrEqual(2);
        expect(Math.abs(list.height - place.height)).toBeLessThanOrEqual(2);

        await setTicked(pane(page).getByRole('checkbox', { name: 'Book', exact: true }));
        await expect.poll(() => rowsOf(page)).toEqual(['Region', 'Desk', 'Book']);
        await settled(report(page));
        await dragAndDrop(page, entry(page, 'Desk'), report(page), { targetPosition: { x: 80, y: 60 } });
        await expect.poll(() => rowsOf(page)).toEqual(['Region', 'Book']);

        // A field's menu opened there is the pivot's: a press on the report closes it, and the report has the keyboard.
        await entry(page, 'Book').click();
        await expect(page.getByRole('menuitem', { name: 'Remove Field', exact: true })).toBeVisible();
        await report(page).locator('.ex-viewport .ex-row').nth(1).locator('[role=gridcell]').nth(1).click({ force: true });
        await expect(page.getByRole('menu')).toHaveCount(0);
        await expect(gridElement(report(page))).toBeFocused();
    });

    test(`PV-76 / ADR-0784: a panel asked for from the report opens in the side panel the page brings back for it, with the keyboard (${chrome}) ${chromeHost(chrome)}`, async ({ page }) => {
        await open(page, chrome);
        await pane(page).getByRole('button', { name: 'Hide Field List', exact: true }).click();
        await expect(pane(page)).toHaveCount(0);
        await expect(page.locator('#pivot-field-list-status')).toHaveText('Field List shown: False');
        await circuitQuiet();

        await report(page).locator('.ex-viewport .ex-row').nth(1).locator('[role=gridcell]').nth(1).click({ button: 'right', force: true });
        await page.getByRole('menuitem', { name: 'Value Field Settings…', exact: true }).click();
        const settings = pane(page).getByRole('dialog', { name: 'Value Field Settings…', exact: true });
        await expect(settings).toBeVisible();
        await expect(settings.locator(':focus')).toHaveCount(1);
        await page.keyboard.press('Escape');
        await expect(settings).toHaveCount(0);
        await expect(pane(page)).toBeVisible();
    });
}
