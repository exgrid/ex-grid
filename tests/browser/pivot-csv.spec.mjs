import { test, expect, circuitQuiet, dataRowCount, setTicked, chromeHost, atOnce } from './fixtures.mjs';
import { expectCodeIsSource } from './demo-code.mjs';
import { readClipboard } from './sheet-helpers.mjs';
import fs from 'node:fs';

// ExPivot over a CSV on /pivot-csv (ADR-0064, ADR-0069), under ExPivot's own markup and under
// ExPivot.MudBlazor's Chrome: a file the user chooses — through Blazor's InputFile, given here a
// file the test writes — or one the page writes in memory, read into a Snapshot under a Schema and
// pivoted. What only a browser can say: that the trade export reads back under the declared Schema
// to exactly the report /pivot paints from the same trades; that a malformed row refuses the whole
// file with the library's sentence naming the row and the column, and nothing is pivoted; that a
// large file paints its progress while it is read and Cancel stops it with nothing read; that an
// unknown file's suggested Schema is shown with what is not clear, applied only once confirmed,
// and read under to exact totals; that a value in General paints Excel's eleven characters whole in
// its column, and a number Item's label the same General, which a copy with headers carries in full
// to the HTML Excel reads; and that the code the page shows is the code it runs.

// Tall and wide enough for the report and the pane beside it, under the page's controls.
test.use({ viewport: { width: 1400, height: 1100 } });

// The trade export the page declares a Schema for (DemoCsv.TradeExport): a comma between fields,
// ISO dates, money with a thousands separator, in quotes where it has one.
const EXPORT_HEADER = 'Id,Account,Region,Desk,Book,Product,Currency,Trade date,Notional,P&L,Quantity,Confirmed';
const REGIONS = ['Americas', 'EMEA', 'APAC'];
const DESKS = ['Rates', 'Credit', 'FX', 'Equities'];
const two = (n) => String(n).padStart(2, '0');
// One formatter for every record: toLocaleString makes one per call, thirty seconds a million.
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2 });

/** Record `i` of a trade export the test writes, with `quantity` as written if it is given. */
function exportRecord(i, quantity = String(1 + (i % 49))) {
    const notional = money.format((1 + (i % 499)) * 10_000);
    return [
        `T${i}`, String(1000 + (i % 9000)).padStart(6, '0'), REGIONS[i % 3], DESKS[i % 4], 'LDN-RATES-01', 'Swap', 'EUR',
        `2026-${two(1 + (i % 9))}-${two(1 + (i % 28))}`, `"${notional}"`, ((i % 2000) - 1000.75).toFixed(2), quantity,
        i % 2 ? 'TRUE' : 'FALSE',
    ].join(',');
}

/** Writes a trade export of `count` records to `file`, a slice at a time. */
function writeExport(file, count, quantities = new Map()) {
    const fd = fs.openSync(file, 'w');
    try {
        fs.writeSync(fd, `${EXPORT_HEADER}\r\n`);
        for (let from = 1; from <= count; from += 50_000) {
            const lines = [];
            for (let i = from; i < Math.min(count + 1, from + 50_000); i++) {
                lines.push(exportRecord(i, quantities.get(i)));
            }
            fs.writeSync(fd, `${lines.join('\r\n')}\r\n`);
        }
    } finally {
        fs.closeSync(fd);
    }
}

const pivot = (page) => page.locator('.ex-pivot');
const report = (page) => pivot(page).locator('.ex-pivot-sheet > .ex-grid');
const rows = (page) => report(page).locator('.ex-viewport .ex-row');
/** The painted row whose label is the text given; rows are not painted in their order. */
const rowLabelled = (page, label) => rows(page).filter({ has: page.getByRole('gridcell', { name: label, exact: true }) });
const pane = (page) => page.getByRole('region', { name: 'PivotTable Fields' });
const status = (page) => page.locator('#csv-status');

/** Every row the report paints, top to bottom, as the texts of its cells, left to right. */
const paintedRows = (page) => rows(page).evaluateAll((painted) => painted
    .sort((a, b) => Number(a.getAttribute('aria-rowindex')) - Number(b.getAttribute('aria-rowindex')))
    .map((row) => [...row.querySelectorAll('[role=gridcell]')]
        .sort((a, b) => Number(a.getAttribute('aria-colindex')) - Number(b.getAttribute('aria-colindex')))
        .map((cell) => cell.textContent.trim())));

async function open(page, chrome) {
    await page.goto(`/pivot-csv?chrome=${chrome}`);
    await expect(page.locator('#csv-sample')).toBeEnabled();
    // Enabled once InputFile's script is attached: setInputFiles does not wait for it, and on the
    // Server host a file set before then is never heard (widened-run ticket 01).
    await expect(page.locator('#csv-file')).toBeEnabled();
    await expect(page.locator('#csv-unknown-file')).toBeEnabled();
    await expect(status(page)).toHaveText('Choose a file, or a sample.');
}

/** Waits for the report a read put up, its stylesheet landed. */
async function reportShown(page, chrome) {
    await expect(rows(page).first()).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => pivot(page).evaluate((p) => getComputedStyle(p).display)).toBe('flex');
    if (chrome === 'mud') {
        await expect.poll(() => page.locator('.mud-ex-grid').first()
            .evaluate((p) => getComputedStyle(p).getPropertyValue('--ex-pivot-pane-background').trim())).not.toBe('');
    }
}

for (const chrome of ['builtin', 'mud']) {
    test.describe(`under the ${chrome} Chrome`, () => {
        test(`ADR-0064: /pivot's trades written as the trade export read back under the declared Schema to the very report /pivot paints (${chrome}) ${chromeHost(chrome)}`, async ({ page }) => {
            await page.goto(`/pivot?chrome=${chrome}`);
            await expect(rows(page).first()).toBeVisible({ timeout: 30_000 });
            // Every row of the report is painted, so the two are compared whole.
            const fromRecords = await paintedRows(page);
            expect(fromRecords).toHaveLength(await dataRowCount(report(page)));
            expect(fromRecords.at(-1)[0]).toBe('Grand Total');

            await open(page, chrome);
            await page.locator('#csv-sample').click();

            await expect(status(page)).toHaveText(/^trades-2000\.csv: 2,000 rows read in [\d.]+ s\.$/);
            await expect(page.locator('#csv-shown')).toHaveText('The report shows trades-2000.csv: 2,000 rows, read under the declared Schema.');
            await expect(page.locator('#csv-refusal')).toHaveText('');
            await reportShown(page, chrome);
            // The same layout over the same trades, read from text: every label and every value,
            // money summed exactly, the same.
            expect(await dataRowCount(report(page))).toBe(fromRecords.length);
            expect(await paintedRows(page)).toEqual(fromRecords);
            // The whole file was read: the bar is full.
            const progress = page.locator('#csv-progress');
            expect(await progress.getAttribute('value')).toBe(await progress.getAttribute('max'));
        });

        test(`ADR-0064: a file with a malformed row is refused whole, by its row and column, and nothing is pivoted (${chrome}) ${chromeHost(chrome)}`, async ({ page }, testInfo) => {
            const file = testInfo.outputPath('trades-malformed.csv');
            writeExport(file, 5, new Map([[3, '12.5']]));
            await open(page, chrome);

            await page.locator('#csv-file').setInputFiles(file);

            // The library's own sentence: the row among the data records, the column, the value
            // and the line of the file.
            await expect(page.locator('#csv-refusal')).toHaveText("Row 3, column 'Quantity': '12.5' is not an integer (line 4).");
            await expect(page.locator('#csv-refusal')).toHaveAttribute('role', 'alert');
            await expect(status(page)).toHaveText('trades-malformed.csv was refused: nothing was read.');
            await circuitQuiet();
            await expect(pivot(page)).toHaveCount(0);

            // The page's own sample, with row 1,234 edited by hand.
            await page.locator('#csv-sample-malformed').click();

            await expect(page.locator('#csv-refusal')).toHaveText(/^Row 1,234, column 'Notional': '[\d,]+O\.00' is not a number \(line 1,235\)\.$/);
            await expect(status(page)).toHaveText('trades-malformed.csv was refused: nothing was read.');
            await circuitQuiet();
            await expect(pivot(page)).toHaveCount(0);
        });

        test(`ADR-0064: a large file paints its progress while it is read, and Cancel stops it with nothing read (${chrome}) ${chromeHost(chrome)}`, async ({ page }, testInfo) => {
            test.setTimeout(120_000);
            const file = testInfo.outputPath('trades-large.csv');
            writeExport(file, 1_000_000);
            const size = fs.statSync(file).size;
            await open(page, chrome);

            await page.locator('#csv-file').setInputFiles(file);

            await expect(status(page)).toHaveText('Reading trades-large.csv under the declared Schema…');
            // The bar is the file's bytes, and moves as they are read; the line counts the rows.
            const progress = page.locator('#csv-progress');
            await expect(progress).toHaveAttribute('max', String(size));
            // Asked every 20 ms, so Cancel is pressed near the start of the read: the Script Core's whole read takes about a second.
            await expect.poll(async () => Number(await progress.getAttribute('value')), { timeout: 60_000, intervals: [20] }).toBeGreaterThan(0);
            await expect(page.locator('#csv-read')).toHaveText(/^[1-9][\d,]* rows, [\d.]+ of [\d.]+ MB$/);
            // Nothing else is chosen meanwhile.
            await expect(page.locator('#csv-file')).toBeDisabled();
            await expect(page.locator('#csv-sample')).toBeDisabled();

            // Made while the file streams to the Server host, which keeps the circuit busy until the press stops it: there is
            // no quiet to aim at (fixtures.mjs, atOnce).
            await atOnce(() => page.locator('#csv-cancel').click());

            await expect(status(page)).toHaveText(/^Cancelled after [\d,]+ rows: nothing was read\.$/);
            // And nothing read after it, once the host has said all it will (ADR-0056).
            await circuitQuiet();
            expect(Number(await progress.getAttribute('value'))).toBeLessThan(size);
            await expect(pivot(page)).toHaveCount(0);
            await expect(page.locator('#csv-refusal')).toHaveText('');
            await expect(page.locator('#csv-cancel')).toBeDisabled();
            await expect(page.locator('#csv-file')).toBeEnabled();
        });

        test(`ADR-0064: an unknown file's suggested Schema is shown with what is not clear, and the file is read under it only once confirmed (${chrome}) ${chromeHost(chrome)}`, async ({ page }, testInfo) => {
            // A spreadsheet set to German: semicolons, day-first dates, a decimal comma.
            const file = testInfo.outputPath('desk-export.csv');
            fs.writeFileSync(file, `${[
                'Account;Desk;Notional;Trade date',
                '00123;Rates;1.234,50;02.01.2026',
                '00456;Credit;2.000,25;15.03.2026',
                '00123;Rates;10.000,00;28.02.2026',
                '00789;FX;-500,75;01.04.2026',
                '00456;Credit;3,10;30.06.2026',
                '00789;FX;1.000.000,00;12.12.2026',
            ].join('\r\n')}\r\n`);
            await open(page, chrome);

            await page.locator('#csv-unknown-file').setInputFiles(file);

            const suggestion = page.locator('#csv-suggestion');
            await expect(suggestion.getByRole('heading')).toHaveText('The Schema suggested for desk-export.csv');
            await expect(page.locator('#csv-suggestion-file')).toContainText('From its first 6 rows: a semicolon between fields, a header row first, UTF-8.');
            const column = (name) => suggestion.locator(`tr[data-column="${name}"]`);
            await expect(column('Account').getByRole('combobox')).toHaveValue('Text');
            await expect(column('Account')).toContainText('leading zeros');
            await expect(column('Desk').getByRole('combobox')).toHaveValue('Text');
            await expect(column('Notional').getByRole('combobox')).toHaveValue('Decimal');
            await expect(column('Notional')).toContainText("decimal point ',', thousands '.'");
            await expect(column('Notional')).toContainText('is read as the decimal point');
            await expect(column('Trade date').getByRole('combobox')).toHaveValue('Date');
            // A proposal: nothing is read until the user confirms it.
            await circuitQuiet();
            await expect(pivot(page)).toHaveCount(0);
            await expect(status(page)).toHaveText('A Schema is suggested for desk-export.csv: confirm it to read the file.');

            await page.locator('#csv-confirm').click();

            await expect(status(page)).toHaveText(/^desk-export\.csv: 6 rows read in [\d.]+ s\.$/);
            await expect(suggestion).toHaveCount(0);
            await expect(page.locator('#csv-shown')).toHaveText('The report shows desk-export.csv: 6 rows, read under the confirmed Schema.');
            // One field per column, and no layout yet: the user builds the report.
            await expect(pivot(page).locator('.ex-pivot-empty')).toBeVisible();
            await setTicked(pane(page).getByRole('checkbox', { name: 'Desk', exact: true }));
            await setTicked(pane(page).getByRole('checkbox', { name: 'Notional', exact: true }));
            // The decimal comma read as the decimal point, the full stops as thousands: exact sums.
            await expect.poll(() => paintedRows(page)).toEqual([
                ['Credit', '2003.35'],
                ['FX', '999499.25'],
                ['Rates', '11234.5'],
                ['Grand Total', '1012737.1'],
            ]);
            // The account numbers were read as text, so they keep their zeros.
            await setTicked(pane(page).getByRole('checkbox', { name: 'Account', exact: true }));
            await expect(rows(page).filter({ hasText: '00123' })).toHaveCount(1);
        });

        test(`ADR-0060: a value in General paints at most eleven characters, as Excel's PivotTable showed the same file (${chrome}) ${chromeHost(chrome)}`, async ({ page }, testInfo) => {
            // The seventeenth Windows run's e16.csv (verification/2026-10-11-windows-17, item 16),
            // given to this page there and opened in Excel beside it.
            const file = testInfo.outputPath('e16.csv');
            fs.writeFileSync(file, `${[
                'Group,Amount',
                'A,0.1',
                'A,0.2',
                'B,123456789012.345678',
                'C,1.23456789012345678',
                'D,0.000012345678901234567',
            ].join('\r\n')}\r\n`);
            await open(page, chrome);

            await page.locator('#csv-unknown-file').setInputFiles(file);
            await expect(page.locator('#csv-suggestion').getByRole('heading')).toHaveText('The Schema suggested for e16.csv');
            await page.locator('#csv-confirm').click();
            await expect(status(page)).toHaveText(/^e16\.csv: 5 rows read in [\d.]+ s\.$/);
            await setTicked(pane(page).getByRole('checkbox', { name: 'Group', exact: true }));
            await setTicked(pane(page).getByRole('checkbox', { name: 'Amount', exact: true }));

            // Excel's cells, the same at the PivotTable's width and at forty characters: each painted
            // whole in its column, never ####.
            await expect.poll(() => paintedRows(page)).toEqual([
                ['A', '0.3'],
                ['B', '1.23457E+11'],
                ['C', '1.23456789'],
                ['D', '1.23457E-05'],
                ['Grand Total', '1.23457E+11'],
            ]);
        });

        test(`ADR-0060: a number Item's label in General paints at most eleven characters, as Excel labelled the same file (${chrome}) ${chromeHost(chrome)}`, async ({ page }, testInfo) => {
            // The readings of 2026-10-12's e16b.csv (R3 (c)), given to this page there and opened in
            // Excel beside it: Excel labelled the Items 1.23456789 and 1.23457E+11, at the
            // PivotTable's width and at forty characters, in its English (UK) and English (US) editions.
            const file = testInfo.outputPath('e16b.csv');
            fs.writeFileSync(file, `${[
                'Key,Amount',
                '1.23456789012345,1',
                '123456789012.345,2',
            ].join('\r\n')}\r\n`);
            await open(page, chrome);

            await page.locator('#csv-unknown-file').setInputFiles(file);
            const suggestion = page.locator('#csv-suggestion');
            await expect(suggestion.getByRole('heading')).toHaveText('The Schema suggested for e16b.csv');
            // As the run's ExPivot suggested it: Key a Decimal, Amount an Integer.
            await expect(suggestion.locator('tr[data-column="Key"]').getByRole('combobox')).toHaveValue('Decimal');
            await expect(suggestion.locator('tr[data-column="Amount"]').getByRole('combobox')).toHaveValue('Integer');
            await page.locator('#csv-confirm').click();
            await expect(status(page)).toHaveText(/^e16b\.csv: 2 rows read in [\d.]+ s\.$/);
            // A number field ticked goes to Values (ADR-0061); its menu moves it to Rows.
            await setTicked(pane(page).getByRole('checkbox', { name: 'Key', exact: true }));
            await pane(page).getByRole('button', { name: 'Options for Sum of Key', exact: true }).click();
            await page.getByRole('menuitem', { name: 'Move to Row Labels', exact: true }).click();
            await setTicked(pane(page).getByRole('checkbox', { name: 'Amount', exact: true }));

            await expect.poll(() => paintedRows(page)).toEqual([
                ['1.23456789', '1'],
                ['1.23457E+11', '2'],
                ['Grand Total', '3'],
            ]);
        });

        test(`PV-3 / ADR-0060: text Items are told apart ignoring case and labelled by the first spelling to arrive, dates by their clock value, a Blank as (blank), last in either direction (${chrome}) ${chromeHost(chrome)}`, async ({ page }, testInfo) => {
            const file = testInfo.outputPath('pv3.csv');
            fs.writeFileSync(file, `${[
                'Name,When,Amount',
                'beta,2026/3/1,1',
                'Alpha,2026/10/1,2',
                'ALPHA,2026/03/01,4',
                ',,8',
                'alpha,2025/12/31,16',
            ].join('\r\n')}\r\n`);
            await open(page, chrome);
            await page.locator('#csv-unknown-file').setInputFiles(file);
            const suggestion = page.locator('#csv-suggestion');
            await expect(suggestion.getByRole('heading')).toHaveText('The Schema suggested for pv3.csv');
            await expect(suggestion.locator('tr[data-column="When"]').getByRole('combobox')).toHaveValue('Date');
            await page.locator('#csv-confirm').click();
            await expect(status(page)).toHaveText(/^pv3\.csv: 5 rows read in [\d.]+ s\.$/);
            await setTicked(pane(page).getByRole('checkbox', { name: 'Name', exact: true }));
            await setTicked(pane(page).getByRole('checkbox', { name: 'Amount', exact: true }));

            // One Item for Alpha, ALPHA and alpha, labelled as the first record spelled it; the Blank last.
            await expect.poll(() => paintedRows(page)).toEqual([
                ['Alpha', '22'],
                ['beta', '1'],
                ['(blank)', '8'],
                ['Grand Total', '31'],
            ]);
            // Sorted Z to A, the Blank stays last.
            await rowLabelled(page, 'Alpha').locator('[role=gridcell]').first().click({ button: 'right', force: true });
            await page.getByRole('menuitem', { name: 'Sort Z to A', exact: true }).click();
            await expect.poll(() => paintedRows(page)).toEqual([
                ['beta', '1'],
                ['Alpha', '22'],
                ['(blank)', '8'],
                ['Grand Total', '31'],
            ]);

            // Dates, in their clock order: 2026/10/1 after 2026/3/1, which text would put first, and
            // 2026/3/1 and 2026/03/01 one Item, which text would keep apart.
            await setTicked(pane(page).getByRole('checkbox', { name: 'Name', exact: true }), false);
            await setTicked(pane(page).getByRole('checkbox', { name: 'When', exact: true }));
            const dates = async () => (await paintedRows(page)).map((r) => r[1]);
            await expect.poll(dates).toEqual(['16', '5', '2', '8', '31']);
            expect((await paintedRows(page))[3][0]).toBe('(blank)');
        });

        test(`PV-7 / ADR-0060: a value cell copied carries its full-precision number where it paints Excel's eleven characters (${chrome}) ${chromeHost(chrome)}`, async ({ page, context }, testInfo) => {
            await context.grantPermissions(['clipboard-read', 'clipboard-write']);
            const file = testInfo.outputPath('pv7.csv');
            fs.writeFileSync(file, `${['Group,Amount', 'B,123456789012.345678', 'C,1.23456789012345678'].join('\r\n')}\r\n`);
            await open(page, chrome);
            await page.locator('#csv-unknown-file').setInputFiles(file);
            const suggestion = page.locator('#csv-suggestion');
            await expect(suggestion.getByRole('heading')).toHaveText('The Schema suggested for pv7.csv');
            // Every digit is held only by a Decimal; a Double would round them before the copy.
            await expect(suggestion.locator('tr[data-column="Amount"]').getByRole('combobox')).toHaveValue('Decimal');
            await page.locator('#csv-confirm').click();
            await expect(status(page)).toHaveText(/^pv7\.csv: 2 rows read in [\d.]+ s\.$/);
            await setTicked(pane(page).getByRole('checkbox', { name: 'Group', exact: true }));
            await setTicked(pane(page).getByRole('checkbox', { name: 'Amount', exact: true }));
            await expect.poll(() => paintedRows(page)).toEqual([
                ['B', '1.23457E+11'],
                ['C', '1.23456789'],
                ['Grand Total', '1.23457E+11'],
            ]);

            const value = (label) => rowLabelled(page, label).locator('[role=gridcell][aria-colindex="2"]');
            await value('B').click({ force: true });
            await value('C').click({ modifiers: ['Shift'], force: true });
            await page.evaluate(() => navigator.clipboard.writeText('SENTINEL'));
            await page.keyboard.press('ControlOrMeta+c');
            await expect.poll(async () => (await readClipboard(page))['text/plain'] ?? 'SENTINEL').not.toBe('SENTINEL');
            // The text as painted; the HTML Excel reads, every digit the file gave.
            const clipboard = await readClipboard(page);
            expect(clipboard['text/plain']).toBe('1.23457E+11\r\n1.23456789\r\n');
            expect(clipboard['text/html']).toContain('<td>123456789012.345678</td>');
            expect(clipboard['text/html']).toContain('<td>1.23456789012345678</td>');
        });

        test(`ADR-0005/ADR-0060: a copy with headers takes a number column Item's header as painted into the text, and in full into the HTML Excel reads (${chrome}) ${chromeHost(chrome)}`, async ({ page, context }, testInfo) => {
            // The readings of 2026-10-12's e16b.csv (R3 (c)), its Key in Columns: Excel holds each
            // Item whole, 123456789012.345 where it shows 1.23457E+11 (ADR-0005's note of 2026-10-13).
            await context.grantPermissions(['clipboard-read', 'clipboard-write']);
            const file = testInfo.outputPath('e16b.csv');
            fs.writeFileSync(file, `${['Key,Amount', '1.23456789012345,1', '123456789012.345,2'].join('\r\n')}\r\n`);
            await open(page, chrome);
            await page.locator('#csv-unknown-file').setInputFiles(file);
            await expect(page.locator('#csv-suggestion').getByRole('heading')).toHaveText('The Schema suggested for e16b.csv');
            await page.locator('#csv-confirm').click();
            await expect(status(page)).toHaveText(/^e16b\.csv: 2 rows read in [\d.]+ s\.$/);
            await setTicked(pane(page).getByRole('checkbox', { name: 'Key', exact: true }));
            await pane(page).getByRole('button', { name: 'Options for Sum of Key', exact: true }).click();
            await page.getByRole('menuitem', { name: 'Move to Column Labels', exact: true }).click();
            await setTicked(pane(page).getByRole('checkbox', { name: 'Amount', exact: true }));
            // One row of values under the Items' headers: 1, 2 and the Grand Total, 3.
            await expect.poll(async () => (await paintedRows(page)).at(-1)?.slice(-3)).toEqual(['1', '2', '3']);

            const cells = rows(page).last().locator('[role=gridcell]');
            const count = await cells.count();
            await cells.nth(count - 3).click({ force: true });
            await cells.nth(count - 1).click({ modifiers: ['Shift'], force: true });
            await page.evaluate(() => navigator.clipboard.writeText('SENTINEL'));
            await cells.nth(count - 1).click({ button: 'right', force: true });
            await page.getByRole('menuitem', { name: 'Copy with headers', exact: true }).click();

            // The write lands a round trip later on the Server host: read once it has.
            await expect.poll(async () => (await readClipboard(page))['text/plain'] ?? 'SENTINEL').not.toBe('SENTINEL');
            const clipboard = await readClipboard(page);
            expect(clipboard['text/plain']).toBe('1.23456789\t1.23457E+11\tGrand Total\r\n1\t2\t3\r\n');
            expect(clipboard['text/html']).toContain('<th>1.23456789012345</th><th>123456789012.345</th><th>Grand Total</th>');
            expect(clipboard['text/html']).not.toContain('1.23457E');
        });

        test(`ADR-0064: the page's two samples, one under the declared Schema and one under a suggested one, read the same trades to the same total (${chrome}) ${chromeHost(chrome)}`, async ({ page }) => {
            await open(page, chrome);
            await page.locator('#csv-sample').click();
            await expect(status(page)).toHaveText(/^trades-2000\.csv: 2,000 rows read/);
            await reportShown(page, chrome);
            // Sum of P&L, in the first layout's #,##0.
            const declared = Number((await paintedRows(page)).at(-1).at(-1).replace(/,/g, ''));

            await page.locator('#csv-unknown-sample').click();
            const suggestion = page.locator('#csv-suggestion');
            await expect(suggestion.getByRole('heading')).toHaveText('The Schema suggested for trades-de.csv');
            await expect(suggestion.locator('tr[data-column="Account"]')).toContainText('leading zeros');
            await page.locator('#csv-confirm').click();
            await expect(status(page)).toHaveText(/^trades-de\.csv: 2,000 rows read/);
            // The pane is a Chrome's Razor under the mud Chrome, drawn a round trip after the pivot takes the new
            // source (ADR-0410): read the boxes once it shows the new source's empty layout, not the first sample's.
            await expect(pane(page).getByRole('checkbox', { checked: true })).toHaveCount(0);
            await setTicked(pane(page).getByRole('checkbox', { name: 'Desk', exact: true }));
            await setTicked(pane(page).getByRole('checkbox', { name: 'P&L', exact: true }));

            // Sum of P&L by desk, in the default General format, which keeps the cents: the report
            // is asked again for each tick, so it is read once its total row carries the sum.
            const suggested = async () => {
                const total = (await paintedRows(page)).at(-1);
                return total?.[0] === 'Grand Total' && total.length === 2 ? Math.round(Number(total[1])) : null;
            };
            await expect.poll(suggested).toBe(declared);
        });
    });
}

// The code blocks a page shows do not depend on the Chrome, so they are read once (ADR-0370 §11).
test(`ADR-0069: the code the page shows is the code it runs @blazor`, async ({ page }) => {
    await open(page, 'builtin');
    const code = await expectCodeIsSource(page);
    expect(code['DemoCsv.cs#schema']).toContain('public static readonly CsvSchema TradeExport = new(');
    expect(code['PivotCsvPage.razor#input']).toContain('<AttachedInputFile');
    expect(code['PivotCsvPage.razor#choose']).toContain('OpenReadStream(MaxFileSize, token)');
    expect(code['PivotCsvPage.razor#read']).toContain('catch (SnapshotException refused)');
    expect(code['PivotCsvPage.razor#suggest']).toContain('CsvSchema.SuggestAsync(');
});
