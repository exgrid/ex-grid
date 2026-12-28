import { test, expect, settled } from './fixtures.mjs';
import { expectKeyboardOn, gridElement } from './keyboard.mjs';

// ViewportSize.Stretch on the height (ADR-0028, rewritten 2026-09-26), against the /stretch page:
// the grid takes a definite parent's height — a sized box, the rest of a flex column under a
// toolbar, a Material paper under its toolbar (ADR-0030) — names a parent with no height
// rather than guessing, and follows a box that follows the window. Until 2026-09-26 a
// Stretch-height grid settled at its header band in any box and painted no row.

const ROW = 24;

function box(page, selector) {
    return page.locator(selector).boundingBox();
}

async function rowsIn(page, container) {
    return page.locator(`${container} .ex-row`).count();
}

// A Stretch grid paints its rows once the browser has told it its size (ADR-0028), a round trip
// after its box is laid out on the Server host. The beforeEach waits for one grid of the page;
// each of the others is waited for here, by its own rows.
async function expectRowsPainted(page, container, atLeast) {
    await expect.poll(() => rowsIn(page, container), { message: `rows painted in ${container}` })
        .toBeGreaterThan(atLeast);
}

test.describe('in parents with a definite height', () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 1400 });
        await page.goto('/stretch');
        await expect(page.locator('#fixed-box .ex-row').first()).toBeVisible();
    });

    test('a sized box: the grid is the box, rows reach its bottom, and the DOM is the box\'s (VZ-12a, ADR-0028) @behaviour', async ({ page }) => {
        const parent = await box(page, '#fixed-box');
        const grid = await box(page, '#fixed-box .ex-grid');
        expect(grid.height).toBeCloseTo(parent.height, 0);

        const scroller = await box(page, '#fixed-box .ex-scroller');
        const last = await page.locator('#fixed-box .ex-row').last().boundingBox();
        expect(last.y + last.height).toBeGreaterThanOrEqual(scroller.y + scroller.height - ROW);
        // 500 rows in the result; what is in the DOM is what 300px holds (P1).
        expect(await rowsIn(page, '#fixed-box')).toBeLessThanOrEqual(Math.ceil(300 / ROW) + 2);
    });

    test('the rest of a flex column: the grid starts under the toolbar and ends with the column (VZ-12a, ADR-0028) @behaviour', async ({ page }) => {
        const column = await box(page, '#flex-box');
        const toolbar = await box(page, '#flex-toolbar');
        const grid = await box(page, '#flex-box .ex-grid');
        expect(grid.y).toBeCloseTo(toolbar.y + toolbar.height, 0);
        expect(grid.y + grid.height).toBeCloseTo(column.y + column.height, 0);
        await expectRowsPainted(page, '#flex-box', 5);
    });

    test('inside the paper: the Stretch grid takes what the toolbar leaves; a declared grid is unchanged (WR-7a, ADR-0030) @blazor', async ({ page }) => {
        const paper = await page.locator('#stretch-paper').evaluate((el) => {
            const r = el.getBoundingClientRect();
            const s = getComputedStyle(el);
            return { bottom: r.bottom - parseFloat(s.paddingBottom) - parseFloat(s.borderBottomWidth) };
        });
        const grid = await box(page, '#stretch-paper .ex-grid');
        expect(grid.y + grid.height).toBeCloseTo(paper.bottom, 0);
        await expectRowsPainted(page, '#stretch-paper', 5);

        const declared = await box(page, '#declared-paper .ex-scroller');
        expect(declared.height).toBeCloseTo(200, 0);
    });
});

test.describe('in a parent with no height', () => {
    test.use({ expectedWarnings: [/parent gives it no height/] });

    test('nothing is painted and the grid names the parent (VZ-12b, ADR-0028) @blazor', async ({ page }) => {
        await page.goto('/stretch?parent=auto');
        await expect(page.locator('#auto-box .ex-grid')).toBeVisible();
        // spec-lint: fixed-wait: no input is made: the rows wait on the size the browser reports for the parent, which the Settled Mark does not cover (ADR-0220, As built), and nothing marks that none will be painted
        await page.waitForTimeout(500);
        expect(await rowsIn(page, '#auto-box')).toBe(0);
    });
});

test.describe('in a box that follows the window', () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto('/stretch?parent=window');
        await expect(page.locator('#window-box .ex-row').first()).toBeVisible();
    });

    test('the Viewport follows the window, both ways (VZ-12a, ADR-0028/0045) @behaviour', async ({ page }) => {
        const tall = await rowsIn(page, '#window-box');
        await page.setViewportSize({ width: 1280, height: 500 });
        await expect.poll(async () => rowsIn(page, '#window-box')).toBeLessThan(tall);
        await page.setViewportSize({ width: 1280, height: 800 });
        await expect.poll(async () => rowsIn(page, '#window-box')).toBe(tall);
    });

    test('a column that cannot be filtered shows its commands alone, and Tab closes them as a Cancel (KB-30, ADR-0039/0044) @behaviour', async ({ page }) => {
        // This grid's Trader column cannot be sorted or filtered: the popover is the menu alone, Hide its one enabled item.
        const grid = page.locator('#window-box .ex-grid');
        await grid.locator("[id$='r1c1']").click({ force: true });
        await expect(gridElement(grid)).toHaveAttribute('aria-activedescendant', /-r1c1$/);
        await page.keyboard.press('Alt+ArrowDown');
        await expect(grid.locator('.ex-popover [role=menu]')).toBeVisible();
        await expect(grid.locator('.ex-popover-filter')).toHaveCount(0);
        await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[role=menu]') !== null)).toBe(true);

        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('Tab');

        await expect(grid.locator('.ex-popover')).toHaveCount(0);
        await expectKeyboardOn(grid);
        await expect(page.locator('#hidden-status')).toHaveText('Hidden: none');
    });

    test('a column menu with less than a row of room closes, and the keyboard is the grid\'s (UX-11a, ADR-0040) @behaviour', async ({ page }) => {
        const grid = page.locator('#window-box .ex-grid');
        await grid.locator("[id$='r1c1']").click({ force: true });
        await expect(gridElement(grid)).toHaveAttribute('aria-activedescendant', /-r1c1$/);
        await page.keyboard.press('Alt+ArrowDown');
        await expect(grid.locator('.ex-popover')).toBeVisible();

        // The box is the window less 220px: at 250 it is 30px, 6px under the header.
        await page.setViewportSize({ width: 1280, height: 250 });

        await expect(grid.locator('.ex-popover')).toHaveCount(0);
        await expectKeyboardOn(grid);
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.keyboard.press('ArrowDown');
        await expect(gridElement(grid)).toHaveAttribute('aria-activedescendant', /-r2c1$/);
    });
});

// A grid as tall as its rows (ADR-1021). What the height is made of is layer 2's (packages/core/test/grid-rows-height.test.ts); here is that the browser
// lays the rows out in just that box: whole, with no scrollbar beside them, whatever its horizontal one takes.
test.describe('as tall as its rows', () => {
    const grid = (page) => page.locator('#rows-box .ex-grid');

    /** The box the rows stand in, its scrollbars, the last row painted, and what stands under the grid. */
    const laidOut = (page) => grid(page).evaluate((root) => {
        const scroller = root.querySelector('.ex-scroller');
        const { top, bottom } = scroller.getBoundingClientRect();
        const rows = [...root.querySelectorAll('.ex-row')];
        return {
            height: bottom - top,
            across: scroller.offsetHeight - scroller.clientHeight,
            down: scroller.offsetWidth - scroller.clientWidth,
            rows: rows.length,
            // Between the last row and the box's inner edge.
            left: top + scroller.clientHeight - Math.max(...rows.map((row) => row.getBoundingClientRect().bottom)),
            scrolls: scroller.scrollHeight - scroller.clientHeight,
            gap: document.getElementById('under-the-rows').getBoundingClientRect().top - bottom,
        };
    });

    test('every row stands whole in a box that ends with the last, beside no scrollbar and above one, and past the most it scrolls (VZ-86, ADR-1021) @behaviour', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto('/stretch?parent=rows');
        await expect(grid(page).locator('.ex-row')).toHaveCount(4);
        const under = [];
        for (const count of [4, 9, 1]) {
            await page.getByRole('button', { name: `${count} rows`, exact: true }).click();
            await expect.poll(() => laidOut(page)).toMatchObject({ rows: count, down: 0, across: 0, left: 0, scrolls: 0 });
            const { height, gap } = await laidOut(page);
            under.push(gap);
            expect(height, `${count} rows`).toBe(await grid(page).locator('.ex-header').evaluate((header) => header.getBoundingClientRect().height) + (count * ROW));
        }
        expect(new Set(under.map(Math.round)).size).toBe(1);

        // Narrow, the columns scroll across: the strip that takes stands under the last row and not over it.
        await page.getByRole('button', { name: 'Narrow' }).click();
        await expect.poll(async () => (await laidOut(page)).across).toBeGreaterThan(0);
        for (const count of [4, 9]) {
            await page.getByRole('button', { name: `${count} rows`, exact: true }).click();
            await expect.poll(() => laidOut(page)).toMatchObject({ rows: count, down: 0, left: 0, scrolls: 0 });
        }

        await page.getByRole('button', { name: '500 rows' }).click();
        await expect.poll(async () => (await laidOut(page)).height).toBe(300);
        const tall = await laidOut(page);
        expect(tall.down).toBeGreaterThan(0);
        expect(tall.rows).toBeLessThanOrEqual(Math.ceil(300 / ROW) + 2);
    });
});

// A declared Viewport exactly as large as the header, the rows and the columns (ADR-0028). Which side of an outline stays inside is layer 1's
// (tests/cases/paint/selection-styles.json); here is that the browser finds nothing painted past the last row and column for it to scroll to.
test.describe('exactly as large as its rows and columns', () => {
    const grid = (page) => page.locator('#exact-box .ex-grid');

    /** How far the browser could scroll the rows, and the strips its scrollbars take, across and down. */
    const spare = (page) => grid(page).locator('.ex-scroller').evaluate((scroller) => ({
        across: scroller.scrollWidth - scroller.clientWidth,
        down: scroller.scrollHeight - scroller.clientHeight,
        strips: [scroller.offsetWidth - scroller.clientWidth, scroller.offsetHeight - scroller.clientHeight],
    }));
    const none = { across: 0, down: 0, strips: [0, 0] };

    /** Safari and Firefox have no clipboardchange, so a copy draws no Copied Range there (ADR-0170), which CP-32's test holds (copied-range.spec.mjs). */
    const drawsCopiedRange = (browserName) => browserName === 'chromium';

    test('a Selection on the last row and column, the fill handle on it and a copy of it give the grid nothing to scroll to, on a page as on the whole (ADR-0008, ADR-0015, ADR-0050) @behaviour', async ({ page, browserName }) => {
        await page.goto('/stretch?parent=exact');
        await expect(grid(page).locator('.ex-row')).toHaveCount(4);
        expect(await spare(page)).toEqual(none);
        const last = grid(page).locator("[id$='-r3c3']");
        const select = async () => {
            await last.click({ force: true });
            await expect(gridElement(grid(page))).toHaveAttribute('aria-activedescendant', /-r3c3$/);
            await settled(grid(page));
        };

        await select();
        expect(await spare(page), 'the Focus').toEqual(none);

        await page.keyboard.press('Shift+ArrowUp');
        await expect(grid(page).locator('.ex-range-single')).toHaveCount(1);
        await settled(grid(page));
        expect(await spare(page), 'a range').toEqual(none);

        if (drawsCopiedRange(browserName)) {
            await page.keyboard.press('ControlOrMeta+c');
            await expect(grid(page).locator('.ex-copied-range')).toHaveCount(1);
            await page.keyboard.press('Home');
            await expect(gridElement(grid(page))).toHaveAttribute('aria-activedescendant', /-r3c0$/);
            await settled(grid(page));
            expect(await spare(page), 'the Copied Range').toEqual(none);
        }

        await page.getByRole('button', { name: 'Fill handle', exact: true }).click();
        await select();
        await expect(grid(page).locator('.ex-fill-handle')).toHaveCount(1);
        expect(await spare(page), 'the fill handle').toEqual(none);

        await page.getByRole('button', { name: 'Pages', exact: true }).click();
        await expect(grid(page).locator('.ex-pager')).toBeVisible();
        await select();
        expect(await spare(page), 'the last row of a page').toEqual(none);
    });

    // Drawn whole in the pinned layer and in the scrolling one, each clipped to its own part (ADR-0004): only the browser says that a clip leaves
    // what it hides among what it scrolls.
    for (const [side, button] of [['first', 'Pin the first column'], ['last', 'Pin the last column']]) {
        test(`a whole row selected across a Pinned Column, the ${side}, and a copy of it give the grid nothing to scroll to (ADR-0008, ADR-0004, ADR-0857) @behaviour`, async ({ page, browserName }) => {
            await page.goto('/stretch?parent=exact');
            await page.getByRole('button', { name: button, exact: true }).click();
            await grid(page).locator("[id$='-r1c1']").click({ force: true });
            await page.keyboard.press('Shift+Space');
            await expect(grid(page).locator('.ex-range-single')).toHaveCount(2);
            await settled(grid(page));
            expect(await spare(page), 'the row').toEqual(none);

            if (drawsCopiedRange(browserName)) {
                await page.keyboard.press('ControlOrMeta+c');
                await expect(grid(page).locator('.ex-copied-range')).toHaveCount(2);
                await page.keyboard.press('ArrowDown');
                await expect(gridElement(grid(page))).toHaveAttribute('aria-activedescendant', /-r2c1$/);
                await settled(grid(page));
                expect(await spare(page), 'the Copied Range').toEqual(none);
            }
        });
    }
});

// Charts as wide as their parents (ADR-1022). What a chart draws at a width it is told is layer 2's (packages/chart/test/chart-stretch.test.ts); here is that the
// browser tells it, and that its drawing never holds a track or a flex item open.
test.describe('charts as wide as their parents', () => {
    /** Each chart's drawing beside the room its root has. */
    const widths = (page, box) => page.locator(`${box} .ex-chart`).evaluateAll((charts) => charts.map((chart) => ({
        room: Math.floor(chart.getBoundingClientRect().width), drawn: Number(chart.querySelector('.ex-chart-svg').getAttribute('width')),
    })));
    const fits = async (page, box) => {
        await expect.poll(async () => (await widths(page, box)).every(({ room, drawn }) => room === drawn), { message: `${box} drawn as wide as its room` }).toBe(true);
        return (await widths(page, box)).map(({ drawn }) => drawn);
    };

    test('a chart follows its track both ways, gives way to a panel, and is drawn in a tab once that is opened (CH-168, ADR-1022) @behaviour', async ({ page }) => {
        await page.setViewportSize({ width: 1400, height: 1000 });
        await page.goto('/stretch?parent=charts');
        const roomy = await fits(page, '#chart-tracks');
        expect(roomy[0]).toBeGreaterThan(roomy[1] * 1.9);

        await page.setViewportSize({ width: 700, height: 1000 });
        await expect.poll(async () => (await widths(page, '#chart-tracks'))[0].room).toBeLessThan(roomy[0]);
        const tight = await fits(page, '#chart-tracks');
        expect(tight[0]).toBeGreaterThan(tight[1] * 1.9);
        await page.setViewportSize({ width: 1400, height: 1000 });
        await expect.poll(async () => (await widths(page, '#chart-tracks')).map(({ drawn }) => drawn)).toEqual(roomy);

        const [alone] = await fits(page, '#chart-flex');
        await page.getByRole('button', { name: 'Open panel' }).click();
        await expect.poll(async () => (await widths(page, '#chart-flex'))[0].drawn).toBe(alone - 300);
        await page.getByRole('button', { name: 'Close panel' }).click();
        await expect.poll(async () => (await widths(page, '#chart-flex'))[0].drawn).toBe(alone);

        const hidden = page.locator('#chart-tab .ex-chart-svg');
        await expect(hidden.locator('g, path')).toHaveCount(0);
        await page.getByRole('button', { name: 'Show tab' }).click();
        await expect(hidden).toHaveAttribute('width', '480');
        await expect(hidden.locator('path').first()).toBeVisible();
    });

    test('a parent as wide as its contents is named, a hidden tab is not, and the chart is drawn once it is given a width (CH-168, ADR-1022) @behaviour', async ({ page }) => {
        await page.setViewportSize({ width: 1400, height: 1000 });
        await page.goto('/stretch?parent=charts');
        const [chart, named] = [page.locator('#chart-inline .ex-chart-svg'), page.locator('#charts-without-width')];
        await expect(named).toHaveText('In an inline block');
        await expect(chart.locator('g, path')).toHaveCount(0);
        await page.getByRole('button', { name: 'Give it a width' }).click();
        await fits(page, '#chart-inline');
        await expect(chart.locator('path').first()).toBeVisible();
        await page.getByRole('button', { name: 'Show tab' }).click();
        await expect(page.locator('#chart-tab .ex-chart-svg')).toHaveAttribute('width', '480');
        await expect(named).toHaveText('In an inline block');
    });
});
