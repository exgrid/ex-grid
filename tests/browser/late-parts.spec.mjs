import { readFile } from 'node:fs/promises';
import { alterPage, test, expect, savedName } from './fixtures.mjs';

// The parts of a chart that are loaded when one first asks for them (ADR-1024). What a chart draws, says and answers while one is on its way, and after one that did not
// come, is layer 2's (packages/chart/test/late-parts.test.ts). Here is what only a browser shows, over the files a host really serves: which of them a page asks for and
// when, that a chart holds its room while its own drawing comes, and what stands on the page where a file is not to be had. A browser asks once for a module and holds it
// for as long as the document lives, so every test has a document of its own.
test.use({ freshDocument: true });

/** The React host's files of the late parts, as Vite names them by their modules. */
const latePart = /\/assets\/((?:profile|part|flow|gauge|polar|map|stage|node|task)-drawing|sketch-pad|saving)-[^/]+\.js$/;

/** The later script of ExChart's Blazor package, which holds every one of them. */
const laterScript = /\/_content\/ExChart\/ex-chart-core-(later)-[A-Z0-9]{8}\.min[^/]*\.js$/;

/**
 * What each engine says of a module it could not have, and what its console says of the file besides. The reason a chart gives is the browser's own words, and only
 * Chromium's and Firefox's name the file.
 */
const NOT_HAD = {
    chromium: { reason: 'Failed to fetch dynamically imported module: .+', console: [/Failed to load resource/] },
    webkit: { reason: 'Importing a module script failed\\.', console: [/Failed to load resource/] },
    firefox: { reason: 'error loading dynamically imported module: .+', console: [] },
};

/** The late files `page` asks for from now on, in order, by the name `pattern` reads. */
function askedFor(page, pattern) {
    const asked = [];
    page.on('request', (request) => {
        const name = pattern.exec(new URL(request.url()).pathname)?.[1];
        if (name !== undefined) asked.push(name);
    });
    return asked;
}

/** The CSV one click on `chart` saves. */
async function savedCsv(page, chart) {
    const [download] = await Promise.all([page.waitForEvent('download'), chart.locator('.ex-chart-download-csv').click()]);
    expect(savedName(download)).toMatch(/\.csv$/);
    return readFile(await download.path(), 'utf8');
}

test('ADR-1024, CH-169: a page of lines asks for no part of another chart, and for what saves a file once, when one is first saved @behaviour', async ({ page }) => {
    const asked = askedFor(page, latePart);
    await page.goto('/chart');
    const chart = page.locator('#exposure .ex-chart');
    await expect(chart.locator('g.ex-chart-series')).toHaveCount(5);
    await expect(chart).not.toHaveAttribute('aria-busy', 'true');
    expect(asked).toEqual([]);

    const first = await savedCsv(page, chart);
    expect(asked).toEqual(['saving']);
    expect(await savedCsv(page, chart)).toBe(first);
    expect(asked).toEqual(['saving']);
});

test('ADR-1024, CH-169: a map holds the room it is drawn in, unseen and busy, until what draws it has come, and is then drawn in that room @behaviour', async ({ page }) => {
    const asked = askedFor(page, latePart);
    let answer;
    const answered = new Promise((resolve) => { answer = resolve; });
    await page.route(latePart, async (route) => {
        await answered;
        await route.continue();
    });
    await page.goto('/chart-map');
    const chart = page.locator('.ex-chart');
    const stage = chart.locator('.ex-chart-stage');
    await expect(stage).toHaveAttribute('aria-busy', 'true');
    await expect(stage.locator('.ex-chart-svg').first()).toBeHidden();
    const room = await stage.boundingBox();
    // Firefox gives a box in the figures it lays out by, 560.00003 for 560.
    expect(room.width).toBeCloseTo(900, 2);
    expect(room.height).toBeCloseTo(560, 2);

    answer();
    await expect(chart.locator('.ex-chart-map-region').first()).toBeVisible();
    await expect(stage).not.toHaveAttribute('aria-busy', 'true');
    // Its Notes come with it, under it, as the drawing finds what they say.
    expect(await stage.boundingBox()).toEqual(room);
    // The user may draw on no chart of this page, and has saved none.
    expect(asked).toEqual(['map-drawing']);
});

test.describe('where a file is not to be had', () => {
    test.use({
        expectedErrors: async ({ browserName }, use) => use(NOT_HAD[browserName].console),
        expectedPageErrors: async ({ browserName }, use) => use([new RegExp(NOT_HAD[browserName].reason)]),
    });

    test('ADR-1024, CH-170, spine rule 1: a map whose drawing did not come says so under the room it would have taken, draws nothing, and is drawn with the next update once it can be had @behaviour', async ({ page, browserName }) => {
        await page.route(latePart, (route) => route.fulfill({ status: 404, body: '' }));
        await page.goto('/chart-map');
        const chart = page.locator('.ex-chart');
        await expect(chart.locator('.ex-chart-notes')).toContainText(new RegExp(`A part of this chart could not be loaded \\(${NOT_HAD[browserName].reason}\\)\\. Reload the page\\.`));
        const stage = chart.locator('.ex-chart-stage');
        await expect(stage).not.toHaveAttribute('aria-busy', 'true');
        await expect(stage.locator('.ex-chart-svg').first()).toBeHidden();

        // The server can be reached again: the page's next update asks it once more, and nothing of what was said stays.
        await page.unroute(latePart);
        await page.locator('#change').click();
        await expect(chart.locator('.ex-chart-map-region').first()).toBeVisible();
        await expect(chart).not.toContainText('could not be loaded');
    });

    test('ADR-1024, CH-170, spine rule 1: a 3D surface whose script did not come says so in its place @blazor', async ({ page, browserName }) => {
        await page.route(laterScript, (route) => route.fulfill({ status: 404, body: '' }));
        await page.goto('/surface');
        const said = page.locator('#vol .ex-chart-source-refusal');
        await expect(said).toHaveText(new RegExp(`^A part of this chart could not be loaded \\(${NOT_HAD[browserName].reason}\\)\\. Reload the page\\.$`));
        await expect(page.locator('.ex-chart-surface')).toHaveCount(0);
        // In the chart's own text colour, whatever the page gives its paragraphs (ADR-1010).
        await alterPage(page, () => {
            const sheet = new CSSStyleSheet();
            sheet.replaceSync('p { color: rgb(243, 244, 246); }');
            const stood = [...document.adoptedStyleSheets];
            document.adoptedStyleSheets = [...stood, sheet];
            return () => { document.adoptedStyleSheets = stood; };
        });
        expect(await said.evaluate((text) => getComputedStyle(text).color === getComputedStyle(text.parentElement).color)).toBe(true);
    });
});

test('ADR-1024, CH-169: a Blazor page of lines asks for no later script until a file is saved, and one script then serves the page\'s surfaces too @blazor', async ({ page }) => {
    const asked = askedFor(page, laterScript);
    await page.goto('/chart');
    const chart = page.locator('#exposure .ex-chart');
    await expect(chart.locator('g.ex-chart-series')).toHaveCount(5);
    await expect(chart).not.toHaveAttribute('aria-busy', 'true');
    expect(asked).toEqual([]);

    expect((await savedCsv(page, chart)).split('\n').length).toBeGreaterThan(100);
    expect(asked).toEqual(['later']);

    asked.length = 0;
    await page.goto('/surface');
    await expect(page.locator('#vol .ex-chart-surface polygon.ex-chart-surface-face').first()).toBeVisible();
    await expect(page.locator('.ex-chart-surface')).toHaveCount(6);
    expect(asked).toEqual(['later']);
});
