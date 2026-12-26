import { test, expect, circuitQuiet, dataRowCount, settled } from './fixtures.mjs';

// The Board on /board (ADR-0340, ExBoard tickets 05 and 06). A blotter of five trades, a pivot by trader and a
// chart by day over the same input, and a limits grid over a second input; a link from the blotter to
// the other three on "desk". A click on a blotter row narrows them to its desk; a Ctrl+click adds the
// next row's desk; a sort of the blotter drops the selection, and the narrowing goes with it (ADR-0011).
// Its confirm hands on the chosen rows' days and traders, written under the Board as JSON. What the
// user changes is written as the Board Diff, and "Draw again" lays it over a Board bound afresh (ticket 07).
// The pivot's selected cells narrow the chart by trader (ticket 11).

const view = (page, id) => page.locator(`[data-ex-view="${id}"]`);
const grid = (page, id) => view(page, id).locator('.ex-grid').first();
const cell = (page, id, text) => grid(page, id).locator('[role=gridcell]').filter({ hasText: new RegExp(`^${text}$`) }).first();

/** The x positions of the chart's markers, from its observation series' path. */
async function points(page) {
    const d = await view(page, 'daily').locator('path.ex-chart-markers').first().getAttribute('d');
    return [...(d ?? '').matchAll(/M/g)].length;
}

/** What every view shows, once the page and the host are still. */
async function shown(page) {
    await circuitQuiet();
    for (const id of ['blotter', 'byTrader', 'limits'])
        await settled(grid(page, id));
    return {
        limits: await dataRowCount(grid(page, 'limits')),
        traders: (await grid(page, 'byTrader').locator('[role=rowheader], [role=gridcell]').allTextContents()).filter(t => /^[A-Z][a-z]+$/.test(t)),
        points: await points(page),
    };
}

test.beforeEach(async ({ page }) => {
    await page.goto('/board');
    await expect(view(page, 'daily').locator('svg').first()).toBeVisible();
    await settled(grid(page, 'blotter'));
});

test('ADR-0340: a selected row narrows the pivot, the chart and a grid over another input to its desk @behaviour', async ({ page }) => {
    await expect.poll(() => shown(page)).toEqual({ limits: 3, traders: ['Aoki', 'Brandt', 'Chen', 'Dubois'], points: 5 });

    await cell(page, 'blotter', 'FX').click({ force: true });

    await expect.poll(() => shown(page)).toEqual({ limits: 1, traders: ['Aoki', 'Brandt'], points: 2 });
    await expect(cell(page, 'limits', 'FX')).toBeVisible();
});

test('ADR-0340: a Ctrl+click adds the next row\'s desk; a sort drops the selection and its narrowing (ADR-0011) @behaviour', async ({ page }) => {
    await cell(page, 'blotter', 'FX').click({ force: true });
    await cell(page, 'blotter', 'Credit').click({ force: true, modifiers: ['ControlOrMeta'] });

    await expect.poll(() => shown(page)).toEqual({ limits: 2, traders: ['Aoki', 'Brandt', 'Dubois'], points: 3 });

    await grid(page, 'blotter').locator('[role=columnheader]').filter({ hasText: 'P&L' }).click({ force: true });

    await expect.poll(() => shown(page)).toEqual({ limits: 3, traders: ['Aoki', 'Brandt', 'Chen', 'Dubois'], points: 5 });
});

test('ADR-0340: the confirm hands on the values of the selection it follows, and with none says so @behaviour', async ({ page }) => {
    const confirm = view(page, 'blotter').getByRole('button', { name: 'Send to review' });
    await confirm.click();
    await expect(view(page, 'blotter').locator('.ex-board-confirm-status')).toHaveText('Select the rows to hand on first.');
    await expect(page.locator('#raised')).toHaveText('');

    // At machine speed: the press follows the click with no wait, and is answered for it (spine rule 6).
    await cell(page, 'blotter', 'Chen').click({ force: true });
    await confirm.click();

    await expect(page.locator('#raised')).toHaveText('{"output":"review","input":"trades","version":0,"on":["day","trader"],"values":[["2026-10-16","Chen"]]}');
});

test('ADR-0340: a sort is raised as the Board Diff, not a narrowing, and lays over the Board drawn again @behaviour', async ({ page }) => {
    await cell(page, 'blotter', 'FX').click({ force: true });
    await expect.poll(() => shown(page)).toEqual({ limits: 1, traders: ['Aoki', 'Brandt'], points: 2 });
    // A narrowing is not the user's change to the Board.
    await expect(page.locator('#diff')).toHaveText('');

    await grid(page, 'blotter').locator('[role=columnheader]').filter({ hasText: 'P&L' }).click({ force: true });
    await expect(page.locator('#diff')).toContainText('"sorts":[{"column":"pnl"');

    await page.locator('#again').click();
    await circuitQuiet();
    await settled(grid(page, 'blotter'));
    // Bound afresh: the selection and its narrowing are gone, and the sort is laid over.
    await expect.poll(() => shown(page)).toEqual({ limits: 3, traders: ['Aoki', 'Brandt', 'Chen', 'Dubois'], points: 5 });
    await expect(grid(page, 'blotter').locator('[role=row]:has([role=gridcell])').first()).toContainText('(42,000)');
    await expect(page.locator('.ex-board-dropped')).toHaveCount(0);
});

test('ADR-0340: a pivot\'s selected cells narrow by their items; narrowed by the blotter, it lets go of them (ADR-0011) @behaviour', async ({ page }) => {
    const trader = name => grid(page, 'byTrader').locator('[role=rowheader], [role=gridcell]').filter({ hasText: new RegExp(`^${name}$`) }).first();

    await trader('Chen').click({ force: true });
    await expect.poll(() => shown(page)).toEqual({ limits: 3, traders: ['Aoki', 'Brandt', 'Chen', 'Dubois'], points: 1 });
    await trader('Aoki').click({ force: true, modifiers: ['ControlOrMeta'] });
    await expect.poll(() => shown(page)).toEqual({ limits: 3, traders: ['Aoki', 'Brandt', 'Chen', 'Dubois'], points: 3 });

    // The blotter narrows the pivot to FX, whose report drops its selection: the chart is FX's alone.
    await cell(page, 'blotter', 'FX').click({ force: true });

    await expect.poll(() => shown(page)).toEqual({ limits: 1, traders: ['Aoki', 'Brandt'], points: 2 });
});

// A Board's grid that gathers its rows into groups and totals them (ADR-0801), on /board-groups: thirty-seven trades by desk
// and trader, a list beside them which a selected row narrows by desk and trader, each with its total in the last row, and an
// output of the chosen trades. What a group's figures are, and what an output takes, are the shared cases' and layer 1's
// (packages/board/test/grid-groups.test.ts, dotnet/tests/ExBoard.Tests/GridGroupTests.cs); that a press on the page reaches
// them, and that the Board crosses to a Blazor host with them, is here.
test.describe('groups', () => {
    const scrolling = (page, id) => grid(page, id).locator('.ex-viewport .ex-row');
    const pinned = (page, id) => grid(page, id).locator('.ex-pinned-rows-bottom .ex-row');
    const toggle = (page, name) => grid(page, 'blotter').getByRole('button', { name, exact: true });

    /** A grid's rows as they read, each cell's text, once the page and the host are still. */
    async function read(page, id, rows = scrolling) {
        await circuitQuiet();
        await settled(grid(page, id));
        return rows(page, id).evaluateAll(all => all.map(row => [...row.querySelectorAll('.ex-cell')].map(one => one.innerText.trim()).join(' | ')));
    }

    async function opened(page) {
        await page.goto('/board-groups');
        await expect(pinned(page, 'blotter')).toBeVisible();
        await expect(pinned(page, 'chosen')).toBeVisible();
    }

    async function opensAGroup(page) {
        await opened(page);
        expect(await read(page, 'blotter')).toEqual([
            'Credit |  | 9 | 202,869.75 | 20.3', 'Equities |  | 9 | 94,138.25 | 18.4', 'FX |  | 9 | 131,598.75 | 22.2', 'Rates |  | 9 | 60,327.75 | 19.7', '(Blank) |  | 1 | -14,919.25 | 13.0',
        ]);

        await toggle(page, 'Expand Credit').click();
        // The trader's toggle is called by the whole path, which a press finds it by.
        await toggle(page, 'Expand Credit, Eve').click();

        await expect(toggle(page, 'Collapse Credit, Eve')).toHaveAttribute('aria-expanded', 'true');
        await expect.poll(async () => (await read(page, 'blotter')).slice(0, 8)).toEqual([
            'Credit |  | 9 | 202,869.75 | 20.3', 'Credit | Eve | 5 | 112,705.25 | 23.0', 'Credit | Eve | T-102 | -14,162.25 | 15.0', 'Credit | Eve | T-110 | 49,190.25 | 31.0',
            'Credit | Eve | T-118 | 22,541.25 | 7.0', 'Credit | Eve | T-126 | -4,108.25 | 23.0', 'Credit | Eve | T-134 | 59,244.25 | 39.0', 'Credit | Fay | 4 | 90,164.50 | 17.0',
        ]);
        expect(await read(page, 'blotter', pinned)).toEqual(['Total |  | 37 | 474,015.25 | 20.0']);
    }

    test('ADR-0801: a desk opens to its traders and a trader to her trades, under their figures, and the total stays @behaviour', async ({ page }) => {
        await opensAGroup(page);
    });

    test('ADR-0801: the Board crosses with its groups, and a press on a group\'s toggle opens it @blazor', async ({ page }) => {
        await opensAGroup(page);
    });

    test('ADR-0801: a closed group\'s row narrows by the rows under it, and the total in sight is of what is left @behaviour', async ({ page }) => {
        await opened(page);
        // More trades than the list shows at once, and their total in sight all the same.
        expect(await read(page, 'chosen', pinned)).toEqual(['Total |  | 474,015.25']);
        expect(await dataRowCount(grid(page, 'chosen'))).toBe(38);

        await cell(page, 'blotter', 'Rates').click({ force: true });

        await expect.poll(() => read(page, 'chosen', pinned)).toEqual(['Total |  | 60,327.75']);
        expect(await dataRowCount(grid(page, 'chosen'))).toBe(10);
        // It narrows the other view alone: the grid the row stands in keeps every row, and its own total.
        expect(await read(page, 'blotter', pinned)).toEqual(['Total |  | 37 | 474,015.25 | 20.0']);
    });

    test('ADR-0801: a group\'s row alone is not handed on, and says why; with every row of it, its rows are @behaviour', async ({ page }) => {
        await opened(page);
        await toggle(page, 'Expand (Blank)').click();
        await toggle(page, 'Expand (Blank), Bob').click();
        await settled(grid(page, 'blotter'));
        const approve = view(page, 'blotter').getByRole('button', { name: 'Approve' });

        // The trader's row, which its toggle's press selected, stands for one trade that is not selected.
        await approve.click();
        await expect(view(page, 'blotter').locator('.ex-board-confirm-status')).toHaveText('The selection holds a group whose rows are not all selected. Open it and select the rows to hand on.');
        await expect(page.locator('#raised')).toHaveText('');

        await cell(page, 'blotter', 'T-136').click({ force: true, modifiers: ['Shift'] });
        await approve.click();

        await expect(page.locator('#raised')).toHaveText('{"output":"approved","input":"trades","version":0,"on":["tradeId"],"values":[["T-136"]]}');
        await expect(view(page, 'blotter').locator('.ex-board-confirm-status')).toHaveText('');
    });
});

// The Board on /board-computed (ADR-0802): its one input computes a variance and a margin over nine rows, one with no budget
// and one whose revenue is 0. Under Blazor the Board crosses to the Script Core as JSON, its formulas in it, and the
// rows as an Arrow stream without the columns they make, so what .NET computed for its answer is computed again to be drawn.

/** What the views of /board-computed show of the two computed columns, once the page and the host are still. */
async function computed(page) {
    await circuitQuiet();
    for (const id of ['rows', 'byDesk'])
        await settled(grid(page, id));
    const cells = id => grid(page, id).locator('[role=row]').evaluateAll(rows => rows
        .map(row => [...row.querySelectorAll('[role=gridcell], [role=rowheader]')].map(cell => cell.textContent.trim()))
        .filter(row => row.length > 0));
    const markers = series => view(page, 'months').locator(`g.ex-chart-series[data-series="${series}"] path.ex-chart-markers`)
        .evaluateAll(paths => paths.reduce((points, path) => points + [...(path.getAttribute('d') ?? '').matchAll(/M/g)].length, 0));
    return {
        // A row's desk, variance and margin.
        grid: (await cells('rows')).map(row => [row[1], row[4], row[5]].join(' ')),
        pivot: (await cells('byDesk')).map(row => row.join(' ')),
        points: { variance: await markers('variance'), margin: await markers('margin') },
        total: await view(page, 'total').locator('.ex-board-figure-value').textContent(),
    };
}

for (const host of ['@behaviour', '@blazor']) {
    test(`ADR-0802: a grid, a pivot and a chart read the columns the input computes, a row with no answer Blank in each and the total row the ratio of the sums ${host}`, async ({ page }) => {
        await page.goto('/board-computed');
        await expect(view(page, 'months').locator('svg').first()).toBeVisible();

        const pivot = ['Credit 118,650.10 31.8%', 'FX -455,870.50 8.4%', 'Rates 345,841.50 33.2%', 'Grand Total 8,621.10 26.5%'];
        await expect.poll(() => computed(page)).toEqual({
            // Credit had no budget in July, and FX no revenue in August.
            grid: ['Rates 112,340.25 34.6%', 'FX -184,120.50 -13.6%', 'Credit  29.7%', 'Rates 338,000.75 38.7%', 'FX -336,000.00 ', 'Credit 180,450.10 43.5%',
                'Rates -104,499.50 26.4%', 'FX 64,250.00 30.4%', 'Credit -61,800.00 22.3%',
                // The P&L summed over the revenue summed, not the pivot's average of the margins.
                ' 8,621.10 26.7%'],
            pivot,
            points: { variance: 8, margin: 8 },
            total: '8,621.10',
        });

        await cell(page, 'byDesk', 'FX').click({ force: true });

        await expect.poll(() => computed(page)).toEqual({
            grid: ['FX -184,120.50 -13.6%', 'FX -336,000.00 ', 'FX 64,250.00 30.4%', ' -455,870.50 -13.4%'],
            pivot,
            points: { variance: 3, margin: 2 },
            total: '-455,870.50',
        });
    });
}

// The Board on /board-entry (ADR-0806): twenty-four breaks, each with a decision out of three, an amount that starts as the
// data's, a date and a note for the user to fill in; a pivot by decision and a total of the agreed amounts follow, and a press
// hands on what was filled in. Under Blazor the Board is typed into in the browser, and .NET hears the output alone.

/** A cell of the blotter on /board-entry, by its row's break and its column's place, 4 the decision and 5 the agreed amount. */
const entry = (page, id, column) => grid(page, 'blotter').locator('.ex-viewport [role=row]').filter({ has: page.getByText(id, { exact: true }) })
    .locator(`[aria-colindex="${column}"]`);

/** What the pivot and the total under the blotter show, once the page and the host are still. */
async function followed(page) {
    await circuitQuiet();
    await settled(grid(page, 'decided'));
    const pivot = await grid(page, 'decided').locator('[role=row]').evaluateAll(rows => rows
        .map(row => [...row.querySelectorAll('[role=gridcell], [role=rowheader]')].map(cell => cell.textContent.trim()).join(' ')).filter(row => row !== ''));
    return { pivot, total: await view(page, 'total').locator('.ex-board-figure-value').textContent() };
}

for (const host of ['@behaviour', '@blazor']) {
    test(`ADR-0806: what is typed into a column to fill in is in every view at once, and is handed on by its row's key ${host}`, async ({ page }) => {
        await page.goto('/board-entry');
        await expect.poll(() => followed(page)).toEqual({ pivot: ['(blank) 24 34,417.00', 'Grand Total 24 34,417.00'], total: '34,417.00' });

        // At machine speed: a choice completed from its first letter, then the amount beside it, then in the row below the one choice that begins with r.
        await entry(page, 'B-1', 4).click({ force: true });
        await page.keyboard.type('a');
        await page.keyboard.press('Tab');
        await page.keyboard.type('-2,500.25');
        await page.keyboard.press('Enter');
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.type('r');
        await page.keyboard.press('Enter');

        await expect(entry(page, 'B-1', 4)).toHaveText('Approve');
        await expect(entry(page, 'B-1', 6)).toHaveText('500.25');
        await expect.poll(() => followed(page)).toEqual({
            pivot: ['Approve 1 -2,500.25', 'Reject 1 4,919.50', '(blank) 22 32,498.00', 'Grand Total 24 34,917.25'], total: '34,917.25',
        });

        await view(page, 'blotter').getByRole('button', { name: 'Send decisions' }).click();

        await expect(page.locator('#raised')).toHaveText('{"output":"decisions","input":"breaks","version":0,"on":["breakId","decision","agreed","due","note"],'
            + '"entered":["decision","agreed","due","note"],"values":[["B-1","Approve",-2500.25,null,null],["B-2","Reject",4919.5,null,null]]}');
    });
}

test('ADR-0806: a text that is none of the choices holds the editor and says why, and Delete brings the data\'s value back @behaviour', async ({ page }) => {
    await page.goto('/board-entry');
    await entry(page, 'B-1', 4).click({ force: true });
    await page.keyboard.type('nope');
    await page.keyboard.press('Enter');

    await expect(view(page, 'blotter').getByRole('tooltip')).toHaveText('\'nope\' is not a choice of \'decision\': write one of Approve, Reject and Hold.');
    await expect(view(page, 'total').locator('.ex-board-figure-value')).toHaveText('34,417.00');
    await page.keyboard.press('Escape');

    await entry(page, 'B-1', 5).click({ force: true });
    await page.keyboard.type('0');
    await page.keyboard.press('Enter');
    await expect(entry(page, 'B-1', 6)).toHaveText('3,000.50');
    await entry(page, 'B-1', 5).click({ force: true });
    await page.keyboard.press('Delete');

    await expect(entry(page, 'B-1', 5)).toHaveText('-3,000.50');
    await expect(entry(page, 'B-1', 6)).toHaveText('0.00');
});

test('ADR-0806: a block copied from a spreadsheet spills over the columns to fill in, and one value it cannot read writes nothing @behaviour', async ({ page }) => {
    await page.goto('/board-entry');
    await page.evaluate(() => navigator.clipboard.writeText('hold\t10%\r\nReject\t5\r\n'));
    await entry(page, 'B-1', 4).click({ force: true });
    await page.keyboard.press('ControlOrMeta+V');

    await expect(entry(page, 'B-2', 5)).toHaveText('5.00');
    await expect(entry(page, 'B-1', 4)).toHaveText('Hold');
    await expect(entry(page, 'B-1', 5)).toHaveText('0.10');

    await page.evaluate(() => navigator.clipboard.writeText('Hold\t1\r\nmaybe\t2\r\n'));
    await entry(page, 'B-3', 4).click({ force: true });
    await page.keyboard.press('ControlOrMeta+V');

    await expect(view(page, 'blotter').getByText('Nothing was pasted: \'maybe\' is not a choice of \'decision\': write one of Approve, Reject and Hold.')).toBeVisible();
    await expect(entry(page, 'B-3', 4)).toHaveText('');
    await expect(entry(page, 'B-3', 5)).toHaveText('3,837.50');
});

// The Board on /board-asked (ADR-0893): nine complaints whose team an AI fills in, four rows a batch. The page's stand-in for the
// model answers a batch when the page's own button is pressed, so no reading here depends on a clock.

/** How many cells of the blotter are painted as an AI's. */
const starred = (page) => grid(page, 'list').locator('.ex-viewport .ex-cell.ex-state-generated');

test('ADR-0893: the rows are asked for once the user says so, a batch at a time, and what the user types stands over the AI\'s @behaviour', async ({ page }) => {
    await page.goto('/board-asked');
    const list = view(page, 'list');
    const said = list.locator('.ex-board-ask-status');
    const team = (id) => grid(page, 'list').locator('.ex-viewport [role=row]').filter({ has: page.getByText(id, { exact: true }) }).locator('[aria-colindex="3"]');
    await expect(said).toHaveText('9 of 9 rows have no Team yet.');
    await expect(page.locator('#out')).toHaveText('0');

    await list.getByRole('button', { name: 'Have the AI fill in Team' }).click();
    await page.locator('#answer').click();

    await expect(said).toHaveText('The AI is filling in Team: 5 rows left.');
    await expect(team('C-1')).toHaveText('Billing');
    await expect(team('C-4')).toHaveText('');
    await expect(starred(page)).toHaveCount(3);

    await team('C-1').click({ force: true });
    await page.keyboard.type('pr');
    await page.keyboard.press('Enter');
    await expect(team('C-1')).toHaveText('Product');
    await expect(team('C-1')).toHaveClass(/ex-state-modified/);
    await expect(starred(page)).toHaveCount(2);
    await team('C-1').click({ force: true });
    await expect(list.getByRole('tooltip')).toHaveText('The AI had written Billing.');

    // The batch still out fails: what was answered stays, and the rest can be asked for again.
    await page.locator('#fail').click();
    await expect(said).toHaveText('5 of 9 rows have no Team yet. The AI did not answer: Too many requests.');
    await list.getByRole('button', { name: 'Have the AI fill in Team' }).click();
    await page.locator('#answer').click();
    await expect(said).toHaveText('The AI is filling in Team: 1 row left.');
    await page.locator('#answer').click();
    await expect(said).toHaveText('Every row has its Team, the AI\'s marked \u2726, but for 1 row that does not tell.');
    await expect(list.getByRole('button', { name: 'Have the AI fill in Team' })).toBeHidden();

    await expect(list.locator('.ex-board-entered-count')).toHaveText('8 rows filled in, 7 with a value from the AI');

    await team('C-1').click({ force: true });
    await page.keyboard.press('Delete');
    await expect(team('C-1')).toHaveText('Billing');
    await expect(starred(page)).toHaveCount(8);
    await settled(grid(page, 'teams'));
    expect(await grid(page, 'teams').locator('[role=row]').evaluateAll(rows => rows
        .map(row => [...row.querySelectorAll('[role=gridcell], [role=rowheader]')].map(cell => cell.textContent.trim()).join(' ')).filter(row => row !== '')))
        .toEqual(['Billing 3', 'Delivery 3', 'Product 2', '(blank) 1', 'Grand Total 9']);
});

test('ADR-0893: a Board drawn again over its Diff shows the same answers and asks nothing, and hands on which are the AI\'s @behaviour', async ({ page }) => {
    await page.goto('/board-asked');
    const list = view(page, 'list');
    const ask = list.getByRole('button', { name: 'Have the AI fill in Team' });
    await ask.click();
    await page.locator('#answer').click();
    await expect(starred(page)).toHaveCount(3);

    // Stopped with a batch out: what that batch answers is not taken.
    await list.getByRole('button', { name: 'Stop' }).click();
    await page.locator('#answer').click();
    await expect(page.locator('#out')).toHaveText('0');
    await expect(list.locator('.ex-board-ask-status')).toHaveText('5 of 9 rows have no Team yet.');
    await page.locator('#again').click();

    await expect(starred(page)).toHaveCount(3);
    await expect(list.locator('.ex-board-ask-status')).toHaveText('5 of 9 rows have no Team yet.');
    await expect(page.locator('#out')).toHaveText('0');
    await list.getByRole('button', { name: 'Send to the teams' }).click();
    await expect(page.locator('#raised')).toHaveText('{"output":"routed","input":"complaints","version":0,"on":["id","team"],"entered":["team"],'
        + '"values":[["C-1","Billing"],["C-2","Delivery"],["C-3","Product"]],"fromAi":[["team"],["team"],["team"]]}');
});
