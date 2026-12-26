import { test, expect, circuitQuiet, settled, stylesheetsLoaded } from './fixtures.mjs';

// Conditional Formatting in the pivot (ADR-0913, PV-117), on /pivot and /script-pivot. What a rule makes of a figure and what
// the panel makes of the layout are layers 1 and 2; what only a browser says is here: that the bar and the Fill are painted in
// the cells, as long and as dark as the figures say, that no total takes one, and that the panel is reached from a figure and
// gives the keyboard back to the Value Field's entry, under which it stood.

test.use({ viewport: { width: 1400, height: 1100 } });

const pivot = (page) => page.locator('.ex-pivot');
const report = (page) => pivot(page).locator('.ex-pivot-sheet > .ex-grid');
const rows = (page) => report(page).locator('.ex-viewport .ex-row');
const figure = (page, row) => rows(page).nth(row).locator('[role=gridcell]').nth(1);

// What the panel gives the keyboard back to: the entry it stood under, by the Value Field it says.
const entry = (page) => pivot(page).locator('.ex-pivot-field-list button:focus');

async function open(page, path) {
    await page.goto(path);
    await expect(rows(page).first()).toBeVisible({ timeout: 30_000 });
    await stylesheetsLoaded(page);
    await settled(report(page));
}

// The rules' panel, from the Context Menu on the first row's first figure.
async function openPanel(page) {
    const box = await figure(page, 0).boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
    await page.getByRole('menuitem', { name: 'Conditional Formatting…' }).click();
    const panel = pivot(page).getByRole('dialog');
    await expect(panel).toBeVisible();
    return panel;
}

// Every row drawn, by its first figure: whether it is a total (in the Compact form an Item with others under it is its own
// subtotal), that figure, its bar's width and its Fill.
const painted = (page) => rows(page).evaluateAll((all) => all.map((row) => {
    const [label, cell] = row.querySelectorAll('[role=gridcell]');
    const bar = cell.querySelector('.ex-cell-bar');
    return {
        total: label.querySelector('.ex-pivot-toggle') !== null || /Total$/.test(label.textContent.trim()), figure: Number(cell.textContent.replace(/[^\d.-]/g, '')),
        bar: bar === null ? null : bar.getBoundingClientRect().width, fill: getComputedStyle(cell).backgroundColor,
    };
}));

test('PV-117 / ADR-0913: a data bar and a rule over it, made from a figure\'s Context Menu, are painted as the figures say and on no total @behaviour', async ({ page }) => {
    await open(page, '/pivot?chrome=builtin');
    const plain = await painted(page);
    expect(plain.every(({ bar }) => bar === null)).toBe(true);

    let panel = await openPanel(page);
    await panel.getByRole('button', { name: 'New Rule' }).click();
    await panel.getByRole('combobox', { name: 'Rule type' }).selectOption({ label: 'Data bar' });
    await panel.getByRole('button', { name: 'OK', exact: true }).click();
    await expect(panel).toHaveCount(0);
    await settled(report(page));
    await expect(entry(page)).toContainText(/^(Sum|Average|Count) of /);

    const barred = await painted(page);
    expect(barred.map((row) => row.figure)).toEqual(plain.map((row) => row.figure));
    expect(barred.filter((row) => row.total).every(({ bar }) => bar === null)).toBe(true);
    const ordered = barred.filter((row) => !row.total && row.bar !== null).sort((a, b) => Math.abs(a.figure) - Math.abs(b.figure));
    expect(ordered.length).toBeGreaterThan(1);
    expect(ordered.at(-1).bar).toBeGreaterThan(ordered[0].bar);

    // A second rule, whose Fill lies under the bar, on the figures above one of the column's own.
    const above = ordered[Math.floor(ordered.length / 2)].figure;
    panel = await openPanel(page);
    await panel.getByRole('button', { name: 'New Rule' }).click();
    await panel.getByRole('textbox', { name: 'Number', exact: true }).fill(String(above));
    await panel.getByRole('button', { name: 'OK', exact: true }).click();
    await settled(report(page));
    const both = await painted(page);
    expect(both.map(({ fill }) => fill === 'rgb(255, 199, 206)')).toEqual(both.map(({ total, figure: number }) => !total && number > above));
    expect(both.some(({ fill }) => fill === 'rgb(255, 199, 206)')).toBe(true);
    expect(both.map(({ bar }) => bar)).toEqual(barred.map(({ bar }) => bar));
});

test('PV-117 / ADR-0913, ADR-0410: MudBlazor\'s panel makes a rule, and its Fill is painted on the figures it holds for @blazor', async ({ page }) => {
    await open(page, '/script-pivot?chrome=mud');
    await circuitQuiet();
    const panel = await openPanel(page);
    await circuitQuiet();
    await panel.getByRole('button', { name: 'New Rule' }).click();
    await circuitQuiet();
    // A rule compares with a number until another type is chosen.
    await panel.getByRole('textbox', { name: 'Number', exact: true }).fill('0');
    await circuitQuiet();
    await panel.getByRole('button', { name: 'OK', exact: true }).click();
    await circuitQuiet();
    await expect(panel).toHaveCount(0);
    await settled(report(page));
    const both = await painted(page);
    for (const { total, figure: number, fill } of both) expect(fill === 'rgb(255, 199, 206)').toBe(!total && number > 0);
    expect(both.some(({ fill }) => fill === 'rgb(255, 199, 206)')).toBe(true);
    await expect(entry(page)).toContainText(/^(Sum|Average|Count) of /);
});
