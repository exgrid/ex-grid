import { test, expect, settled } from './fixtures.mjs';

// A whole report printed and painted (ADR-0886): PV-95 and PV-96. What the document says is the shared cases'
// (tests/cases/pivot/report-files.json); what only a browser says is here. The figures laid out on paper do not run into
// each other in the font the browser has, all of it stands within the page's width, the page keeps nothing of the frame,
// and a picture comes back at the size asked for or refused. On the React host the page is served under a strict Content
// Security Policy (ADR-0590), which refuses a stylesheet or markup handed over as text.

test.use({ viewport: { width: 1400, height: 1100 }, freshDocument: true, permissions: ['local-network-access'] });

const report = (page) => page.locator('.ex-pivot .ex-pivot-sheet > .ex-grid').first();

/** Answers `print()` in every frame with what the frame shows when it is called, in place of the browser's dialog, which
 * no test can close. */
async function hearPrints(page) {
    const heard = [];
    await page.exposeFunction('__exPrinted', (shown) => { heard.push(shown); });
    await page.addInitScript(() => {
        window.print = () => {
            const tables = [...document.querySelectorAll('.ex-report')];
            const shown = {
                title: document.querySelector('h1')?.textContent,
                fontSize: getComputedStyle(tables[0]).fontSize,
                widest: Math.max(...tables.map((table) => table.getBoundingClientRect().width)),
                figures: document.querySelectorAll('.ex-report tbody .ex-value').length,
                spilt: [...document.querySelectorAll('.ex-report .ex-value')].filter((cell) => cell.scrollWidth > cell.clientWidth).length,
                headers: tables.map((table) => [...table.querySelectorAll('thead tr:last-child th')].map((cell) => cell.textContent)),
            };
            void window.top.__exPrinted(shown).then(() => { window.dispatchEvent(new Event('afterprint')); });
        };
    });
    return heard;
}

function judge(heard, columns) {
    expect(heard).toHaveLength(1);
    const [shown] = heard;
    expect(shown.title).toBe('P&L <by desk>');
    expect(shown.fontSize, 'the document\'s own 9pt').toBe('12px');
    // A4 landscape within its margins, in CSS pixels.
    expect(shown.widest).toBeLessThanOrEqual((842 - 56) * 4 / 3);
    expect(shown.figures).toBeGreaterThan(0);
    expect(shown.spilt, 'figures wider than their column').toBe(0);
    // Every page's table begins with the label column, and together they hold every value column once.
    for (const headers of shown.headers) expect(headers[0]).toBe('Row Labels');
    expect(shown.headers.flatMap((headers) => headers.slice(1))).toHaveLength(columns);
}

test('PV-95, PV-96 / ADR-0886, ADR-0590: the whole report prints with no figure over another and paints at the scale asked, under a strict policy @behaviour', async ({ page }) => {
    await page.route((url) => url.pathname === '/pivot', async (route) => {
        if (route.request().resourceType() !== 'document') return route.fallback();
        const response = await route.fetch();
        const headers = { ...response.headers() };
        delete headers['content-encoding'];
        delete headers['content-length'];
        headers['content-security-policy'] = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-src 'none'; require-trusted-types-for 'script'";
        return route.fulfill({ status: response.status(), headers, body: await response.text() });
    });
    await page.addInitScript(() => {
        window.__exViolations = [];
        document.addEventListener('securitypolicyviolation', (event) => { window.__exViolations.push(`${event.violatedDirective}: ${event.sample}`); });
    });
    const heard = await hearPrints(page);
    await page.goto('/pivot?scale=2');
    await expect(report(page).locator('.ex-row').first()).toBeVisible({ timeout: 30_000 });
    await settled(report(page));

    await page.locator('#pivot-print').click();
    await expect(page.locator('#pivot-written')).toHaveText('Printed.');
    judge(heard, Number(await report(page).locator('[role=grid]').getAttribute('aria-colcount')) - 1);
    await expect(page.locator('iframe')).toHaveCount(0);

    await page.locator('#pivot-picture').click();
    await expect(page.locator('#pivot-written')).toHaveText(/^A picture of \d+ by \d+ pixels\.$/);
    const [, width, height] = /of (\d+) by (\d+)/.exec(await page.locator('#pivot-written').textContent());
    expect(Number(width) % 2 + Number(height) % 2, 'two of the picture\'s pixels to a CSS pixel').toBe(0);
    // Every row, those the Viewport does not draw included.
    const rows = Number(await report(page).locator('[role=grid]').getAttribute('aria-rowcount'));
    expect(Number(height)).toBeGreaterThan(rows * 14 * 2);
    expect(await page.evaluate(() => window.__exViolations)).toEqual([]);
});

test('PV-96 / ADR-0886: a picture no canvas holds is refused by its size @behaviour', async ({ page }) => {
    await page.goto('/pivot?scale=200');
    await expect(report(page).locator('.ex-row').first()).toBeVisible({ timeout: 30_000 });
    await page.locator('#pivot-picture').click();
    await expect(page.locator('#pivot-written')).toHaveText(/would be \d+ pixels tall, which is more than a browser paints/);
});

test('PV-95, PV-96 / ADR-0886: PrintAsync prints the report on screen, and PictureAsync hands .NET a picture larger than a circuit\'s message, or says why not @blazor', async ({ page }) => {
    const heard = await hearPrints(page);
    await page.goto('/script-pivot?scale=2');
    await expect(report(page).locator('.ex-row').first()).toBeVisible({ timeout: 30_000 });
    await settled(report(page));

    await page.locator('#script-pivot-print').click();
    await expect(page.locator('#script-pivot-written')).toHaveText('Printed');
    judge(heard, Number(await report(page).locator('[role=grid]').getAttribute('aria-colcount')) - 1);

    await page.locator('#script-pivot-picture').click();
    await expect(page.locator('#script-pivot-written')).toHaveText(/^A picture of \d+ by \d+ pixels, more than 32 KB$/);

    await page.goto('/script-pivot?scale=200');
    await expect(report(page).locator('.ex-row').first()).toBeVisible({ timeout: 30_000 });
    await settled(report(page));
    await page.locator('#script-pivot-picture').click();
    await expect(page.locator('#script-pivot-written')).toHaveText(/would be \d+ pixels tall, which is more than a browser paints/);
});
