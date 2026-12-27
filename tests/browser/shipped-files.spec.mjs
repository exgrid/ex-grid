import { test, expect } from './fixtures.mjs';
import { SERVER, BASE_URL } from './hosting.mjs';

// Each package asks for the files it was built with (ADR-0123, rewritten 2026-10-11). What only a
// browser shows, on the DemoHost under both hosts:
//
// - ERR-9: the address each file is asked for at. A Blazor Web App on MapStaticAssets (the Server
//   host) gets the fingerprinted file; a standalone WebAssembly application (the WebAssembly host)
//   the plain path with the file's content hash as ?v=. And where a standalone application puts
//   the stylesheet components: root components in the head, which a page's own HeadContent does
//   not displace. A deploy over a cache is freshness.spec.mjs's.
// - ERR-10: a script that is not the one the grid was built with — another version's, or one older
//   than the stamp — is refused before anything attaches, said in place of the rows and once in the
//   live region, and the page says nothing in its console. Where the host pins the script by
//   integrity in its import map (a Release Blazor Web App on MapStaticAssets), the browser refuses a
//   changed body first, with a console error of its own the test names, and the grid says the same
//   words as for a script that did not load. A missing script is layer 2's: a missing file is a
//   console error of the browser's own.
// - ADR-0411: a product's module over the Script Core refuses a Shared Script of another build the same way,
//   whichever of its two files it is (ADR-1023), though the Shared Script is another package's, imported by the
//   module rather than by the component. A page with a chart and no grid asks for the first file alone.
// - ERR-11: each of the six packages' stylesheet notice — a Wrapper's rendered for the stylesheet its
//   Chrome brings — hidden by its own stylesheet, shown by another version's, and not shown while no
//   stylesheet has arrived.
//
// Every test here serves a file the host does not have, or watches a document from its start, so
// each has a document of its own (ADR-0056).
test.use({ freshDocument: true });

const SCRIPT_REFUSED = 'This page holds another version of the grid\'s script. Reload the page.';
const STYLESHEET_NOTICE = 'This page holds another version\'s stylesheet. Reload the page.';
const ANOTHER_STAMP = '0'.repeat(64);

// The grid's module over the Script Core, as either host serves it: fingerprinted, or with ?v=.
// Never its source map, nor the Shared Script it imports (ADR-0411, the test below ERR-10's).
const SCRIPT = /\/_content\/ExGrid\/ex-grid-core\.min(\.[a-z0-9]+)?\.js(\?v=[0-9a-f]{12})?$/;
const stylesheetOf = (pkg, name) => new RegExp(`/_content/${pkg.replace('.', '\\.')}/${name}\\.min(\\.[a-z0-9]+)?\\.css(\\?v=[0-9a-f]{12})?$`);

/** Serves what `pattern` matches changed by `change`: the host's response, its body decoded and
 * changed, sent as it is with the host's other headers. */
async function serveChanged(page, pattern, change) {
    await page.route(pattern, async (route) => {
        const response = await route.fetch();
        const headers = { ...response.headers() };
        delete headers['content-encoding'];
        delete headers['content-length'];
        await route.fulfill({ status: response.status(), headers, body: change(await response.text()) });
    });
}

/** Serves the grid's script changed by `change`, as a page holding another build of it would. */
const serveScript = (page, change) => serveChanged(page, SCRIPT, change);

/**
 * Whether the host's page pins, by integrity in its import map, the address the grid asks for its
 * script at, read from the page as the host serves it, before the test navigates. The Server host
 * asks for the fingerprinted file (ERR-9), which a Release build of a Blazor Web App on
 * MapStaticAssets pins and `dotnet run`'s does not. The WebAssembly host asks for the plain path with
 * ?v= (ERR-9): its import map pins the plain path and the fingerprinted file, but no entry names an
 * address with a query, so nothing pins the one the grid asks for. Where it is pinned, the browser
 * refuses a changed body before the grid sees it, and the grid hears a script that did not load;
 * where it is not, the grid's own stamp is what refuses it. ERR-10 holds on both, by different tests.
 */
async function scriptIntegrityPinned(page, path) {
    if (!SERVER) return false;
    const html = await (await page.request.get(path)).text();
    const json = /<script type="importmap"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
    if (!json) return false;
    const base = new URL(path, BASE_URL);
    const FINGERPRINTED = /\/_content\/ExGrid\/ex-grid-core\.min\.[a-z0-9]+\.js$/;
    return Object.keys(JSON.parse(json).integrity ?? {}).some((address) => {
        const url = new URL(address, base);
        return !url.search && FINGERPRINTED.test(url.pathname);
    });
}

/** Serves a stylesheet changed by `change`. */
const serveStylesheet = serveChanged;

/** The module's export list, as esbuild writes it: `export{a as attach,b as stamp}`. */
const EXPORTS = /export\{([^}]*)\};?/;

/** The script with its `attach` counted, so a test can say nothing attached. */
function countingAttaches(body) {
    const [statement, list] = EXPORTS.exec(body);
    const entries = list.split(',');
    const local = entries.find((entry) => / as attach$/.test(entry)).split(' as ')[0];
    const counted = 'function __exCountedAttach(...a){globalThis.__exAttaches=(globalThis.__exAttaches??0)+1;'
        + `return ${local}(...a)}`;
    const exports = entries.map((entry) => (/ as attach$/.test(entry) ? '__exCountedAttach as attach' : entry));
    return body.replace(statement, `${counted}export{${exports.join(',')}};`);
}

/** Another version's script: the same module answering another stamp, the one its first line names. */
const anotherVersion = (body) => {
    const stamp = /^\/\*! ex-grid-core\.js sha256:([0-9a-f]{64}) /.exec(body)?.[1];
    expect(stamp, 'the shipped script opens with its stamp').toBeDefined();
    const changed = countingAttaches(body).replaceAll(stamp, ANOTHER_STAMP);
    expect(changed.match(/"0{64}"/g)?.length, 'the shipped script answers the stamp it opens with').toBe(1);
    return changed;
};

/** A script older than the stamp: the module without its `stamp` export. */
const olderThanTheStamp = (body) => {
    const counted = countingAttaches(body);
    const [statement, list] = EXPORTS.exec(counted);
    const kept = list.split(',').filter((entry) => !/ as stamp$/.test(entry));
    expect(kept.length, 'the shipped script exports a stamp to take away').toBe(list.split(',').length - 1);
    return counted.replace(statement, `export{${kept.join(',')}};`);
};

test.describe('ERR-9: the address of each file', () => {
    test(`ERR-9 / ADR-0123: the script and the stylesheets are asked for at ${SERVER ? 'the fingerprinted address' : 'the plain path with the file\'s version'} @blazor`, async ({ page }) => {
        // The grid over the Script Core: its module, at the address of this host, and the two files of the
        // Shared Script the module imports beside it by the Shared Script's own version (ADR-0411, ADR-1023).
        // Every request heard from the document's start: the resource timing buffer of a WebAssembly
        // application is full of the runtime's files before the grid asks for its own.
        const asked = [];
        page.on('request', (request) => { asked.push(request.url()); });
        await page.goto('/wide');
        await expect(page.locator('.ex-grid').first().locator('.ex-row').first()).toBeVisible();

        const links = await page.evaluate(() => [...document.querySelectorAll('head link[rel=stylesheet]')]
            .map((link) => link.getAttribute('href')).filter((href) => /_content\/Ex(Grid|Sheet)\//.test(href)));
        const scripts = asked.map((url) => new URL(url).pathname + new URL(url).search)
            .filter((path) => /^\/_content\/ExGrid\/ex-grid-(core|base|script)\.min[^/]*\.js(\?|$)/.test(path)).sort();
        const shared = ['base', 'script'].map((file) => expect.stringMatching(new RegExp(`^/_content/ExGrid/ex-grid-${file}\\.min\\.js\\?v=[0-9a-f]{12}$`)));

        if (SERVER) {
            // A Blazor Web App on MapStaticAssets: the host's fingerprinted files, served immutable.
            expect(links).toEqual([
                expect.stringMatching(/^_content\/ExGrid\/ex-grid\.min\.[a-z0-9]+\.css$/),
                expect.stringMatching(/^_content\/ExSheet\/ex-sheet\.min\.[a-z0-9]+\.css$/),
            ]);
            expect(scripts).toEqual([shared[0], expect.stringMatching(/^\/_content\/ExGrid\/ex-grid-core\.min\.[a-z0-9]+\.js$/), shared[1]]);
        } else {
            // A standalone application: the plain path, with the file's content hash.
            expect(links).toEqual([
                expect.stringMatching(/^_content\/ExGrid\/ex-grid\.min\.css\?v=[0-9a-f]{12}$/),
                expect.stringMatching(/^_content\/ExSheet\/ex-sheet\.min\.css\?v=[0-9a-f]{12}$/),
            ]);
            expect(scripts).toEqual([shared[0], expect.stringMatching(/^\/_content\/ExGrid\/ex-grid-core\.min\.js\?v=[0-9a-f]{12}$/), shared[1]]);
        }
        // Whichever the address, it is the file the package ships: its stylesheet's notice is hidden.
        await expect(page.locator('.ex-grid > [data-ex-stylesheet="ex-grid.css"]').first()).toBeHidden();
    });

    test('ERR-9 / ADR-0123: a page with a HeadContent of its own keeps the packages\' stylesheets, and adds its own @blazor', async ({ page }) => {
        // /pivot puts ExPivot's stylesheet, and its page's own head, through a HeadContent; on the
        // WebAssembly host ExGrid's and ExSheet's are root components, on the Server host App.razor's.
        const count = (pkg) => page.evaluate((p) => document.querySelectorAll(`head link[rel=stylesheet][href*="_content/${p}/"]`).length, pkg);
        await page.goto('/pivot');
        await expect(page.locator('.ex-pivot .ex-grid').first().locator('.ex-row').first()).toBeVisible();
        expect([await count('ExGrid'), await count('ExSheet'), await count('ExPivot')]).toEqual([1, 1, 1]);

        // Leaving the page takes its HeadContent with it, and nothing of the packages'.
        await page.evaluate(() => window.Blazor.navigateTo('/wide'));
        await page.waitForURL(/\/wide$/);
        await expect(page.locator('head link[rel=stylesheet][href*="_content/ExPivot/"]')).toHaveCount(0);
        expect([await count('ExGrid'), await count('ExSheet')]).toEqual([1, 1]);
        await expect(page.locator('.ex-grid > [data-ex-stylesheet="ex-grid.css"]').first()).toBeHidden();
    });
});

/**
 * The grid's refusal of its script (ERR-10): said in place of the grid by an alert, which is its live
 * region, since no grid was made to hold one; nothing attached, so no grid stands to wait or take a
 * key; and said once per grid, however long the page stands.
 */
async function expectRefused(page) {
    const refusal = page.locator('[data-ex-notice="script"]');
    await expect(refusal.first()).toBeVisible();
    await expect(refusal.first()).toHaveText(SCRIPT_REFUSED);
    await expect(refusal.first()).toHaveAttribute('role', 'alert');
    expect(await page.evaluate(() => globalThis.__exAttaches ?? 0)).toBe(0);
    await expect(page.locator('.ex-grid')).toHaveCount(0);
    await expect(page.locator('.ex-row')).toHaveCount(0);
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    // spec-lint: fixed-wait: the grid's script never attached, so no Settled Mark is written, and nothing marks that no second refusal will come
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 500)));
    // /wide holds one grid.
    await expect(refusal).toHaveCount(1);
}

test.describe('ERR-10: a script that is not the one the grid was built with', () => {
    for (const [what, change] of [['another version\'s script', anotherVersion], ['a script older than the stamp', olderThanTheStamp]]) {
        test(`ERR-10 / ADR-0123: ${what} is refused before anything attaches, said in place of the rows and once in the live region @blazor`, async ({ page }) => {
            test.skip(await scriptIntegrityPinned(page, '/wide'),
                'this host pins the script by integrity, so the browser refuses a changed body first: the next test');
            await serveScript(page, change);

            await page.goto('/wide');

            await expectRefused(page);
        });
    }

    test('ERR-10 / ADR-0123: the script the grid was built with attaches, and nothing is refused @blazor', async ({ page }) => {
        // The script as the host serves it, unchanged: a changed body, even one that only counts,
        // is refused where the host pins the script by integrity.
        await page.goto('/wide');

        const grids = page.locator('.ex-grid');
        await expect(grids.first()).toHaveAttribute('tabindex', /^-?\d+$/);
        // Every grid attached: each takes its tab stop, which a refused grid does not.
        await expect(page.locator('.ex-grid:not([tabindex])')).toHaveCount(0);
        await expect(page.locator('[data-ex-notice="script"]')).toHaveCount(0);
        await expect(grids.first().locator('.ex-row').first()).toBeVisible();
    });

    test.describe('where the host pins the script by integrity', () => {
        test.use({ expectedErrors: [/Failed to find a valid digest in the 'integrity' attribute for resource '[^']*\/_content\/ExGrid\/ex-grid-core\.min[^']*\.js/] });

        test('ERR-10 / ADR-0123: another version\'s script is blocked by the browser, and the grid says so as for a script that did not load, attaching nothing @blazor', async ({ page }) => {
            test.skip(!(await scriptIntegrityPinned(page, '/wide')),
                'this host does not pin the script by integrity: the grid\'s own stamp refuses it, the tests above');
            await serveScript(page, anotherVersion);

            await page.goto('/wide');

            // The changed body never ran: what the grid says is what it says for a script that did not load.
            await expectRefused(page);
        });
    });
});

/** Serves the file `name` of the Shared Script with another build's stamp; answers how often it was asked for. */
async function serveSharedOfAnotherBuild(page, name) {
    const asked = { times: 0 };
    await serveChanged(page, new RegExp(`/_content/ExGrid/${name}\\.min\\.js\\?v=[0-9a-f]{12}$`), (body) => {
        asked.times++;
        const stamp = new RegExp(`^/\\*! ${name}\\.js sha256:([0-9a-f]{64}) `).exec(body)?.[1];
        expect(stamp, `${name} opens with its stamp`).toBeDefined();
        return body.replaceAll(stamp, ANOTHER_STAMP);
    });
    return asked;
}

for (const name of ['ex-grid-base', 'ex-grid-script']) {
    test(`ADR-0411 / ADR-0123: ${name} of another build is refused by ExPivot over the Script Core, said in place of the pivot @blazor`, async ({ page }) => {
        const served = await serveSharedOfAnotherBuild(page, name);

        await page.goto('/script-pivot');

        const refusal = page.locator('[data-ex-notice="script"]');
        await expect(refusal).toBeVisible();
        await expect(refusal).toHaveText(SCRIPT_REFUSED);
        // ExPivot's module took the file from ExGrid's folder, once, and nothing attached over it.
        expect(served.times).toBe(1);
        await expect(page.locator('.ex-pivot')).toHaveCount(0);
    });
}

test('ADR-1023: a page with a chart and no grid asks for the first file of the Shared Script alone @blazor', async ({ page }) => {
    const asked = [];
    page.on('request', (request) => { asked.push(new URL(request.url()).pathname); });
    await page.goto('/chart-candles');
    await expect(page.locator('.ex-chart svg').first()).toBeVisible();

    // The chart's own module is in two files, and a line asks for none of what comes later (ADR-1024).
    const scripts = asked.map((path) => /^\/_content\/Ex\w+\/(ex-[a-z-]+)(?:-[A-Z0-9]{8})?\.min[^/]*\.js$/.exec(path)?.[1]).filter((name) => name !== undefined);
    expect(scripts.sort()).toEqual(['ex-chart-core', 'ex-chart-core-chunk', 'ex-grid-base']);
});

test.describe('ERR-11: each product\'s stylesheet notice', () => {
    // The three products' own notices stand in their roots. A Wrapper has no root of its own
    // (ADR-0062): its Chrome declares the stylesheet it brings, and the root of what it dresses renders
    // the notice — the grid's for ExGrid.MudBlazor and for ExSheet.MudBlazor, whose Chrome is the
    // Sheet's grid's, and ExPivot's for ExPivot.MudBlazor (ADR-0123, 2026-10-11).
    const products = [
        { product: 'ExGrid', path: '/wide', root: '.ex-grid', name: 'ex-grid' },
        { product: 'ExSheet', path: '/sheet', root: '.ex-sheet', name: 'ex-sheet' },
        { product: 'ExPivot', path: '/pivot', root: '.ex-pivot', name: 'ex-pivot' },
        { product: 'ExGrid.MudBlazor', path: '/mud', root: '.ex-grid', name: 'mud-ex-grid' },
        { product: 'ExSheet.MudBlazor', path: '/sheet?chrome=mud', root: '.ex-sheet .ex-grid', name: 'mud-ex-sheet' },
        { product: 'ExPivot.MudBlazor', path: '/pivot?chrome=mud', root: '.ex-pivot', name: 'mud-ex-pivot' },
    ];

    for (const { product, path, root, name } of products) {
        const notice = (page) => page.locator(`${root} > [data-ex-stylesheet="${name}.css"]`).first();

        test(`ERR-11 / ADR-0123: ${product}'s own stylesheet hides its notice @blazor`, async ({ page }) => {
            await page.goto(path);

            await expect(notice(page)).toBeAttached();
            await expect(notice(page)).toBeHidden();
            // Hidden by the stylesheet's own rule, not only by the inline display it starts with.
            expect(await notice(page).evaluate((element) => {
                element.style.removeProperty('display');
                const display = getComputedStyle(element).display;
                element.style.display = 'none';
                return display;
            })).toBe('none');
        });

        test(`ERR-11 / ADR-0123: another version's stylesheet shows ${product}'s notice, with no script @blazor`, async ({ page }) => {
            await serveStylesheet(page, stylesheetOf(product, name),
                (css) => css.replace(new RegExp(`(\\[data-ex-stylesheet="${name}\\.css"\\]\\[data-ex-stamp=")[0-9a-f]{64}`), `$1${ANOTHER_STAMP}`));

            await page.goto(path);

            await expect(notice(page)).toBeVisible();
            await expect(notice(page)).toHaveText(STYLESHEET_NOTICE);
            // The stylesheet's check is the stylesheet's alone: nothing is said in a live region.
            await expect(page.locator('.ex-announce', { hasText: STYLESHEET_NOTICE })).toHaveCount(0);
        });
    }

    test('ERR-11 / ADR-0123: while the stylesheet has not arrived, the notice shows nothing @blazor', async ({ page }) => {
        // A standalone application links the stylesheet once it has started, so the grid can stand,
        // and hear keys, before its stylesheet has arrived: the cold load's unstyled moment, in which
        // the notice shows nothing. A Blazor Web App's prerendered page has the stylesheet in its
        // head, where it holds back the page's scripts, so the page stays prerendered until it
        // arrives, and the grid over the Script Core, drawn in the browser once the page is
        // interactive, does not stand at all: there is no notice to show. The navigation's own wait
        // for an interactive page is therefore awaited only once the stylesheet has been let through:
        // on the Server host it cannot end before.
        let arrive;
        const arrived = new Promise((resolve) => { arrive = resolve; });
        await page.route(stylesheetOf('ExGrid', 'ex-grid'), async (route) => {
            await arrived;
            await route.continue();
        });

        const navigated = page.goto('/wide', { waitUntil: 'commit' });
        try {
            const grid = page.locator('.ex-grid').first();
            if (SERVER) {
                // The prerendered page stands, and no grid in it.
                await expect(page.locator('h1', { hasText: 'Wide' })).toBeAttached();
                await expect(page.locator('.ex-grid')).toHaveCount(0);
            } else {
                await expect(grid.locator('.ex-row').first()).toBeAttached();
                // No stylesheet yet: the grid stands unstyled (its root is not positioned), and the
                // notice is not shown.
                expect(await grid.evaluate((element) => getComputedStyle(element).position)).toBe('static');
                await expect(grid.locator(':scope > [data-ex-stylesheet="ex-grid.css"]')).toBeHidden();
            }
        } finally {
            arrive();
            await navigated;
        }

        const grid = page.locator('.ex-grid').first();
        await expect.poll(() => grid.evaluate((element) => getComputedStyle(element).position)).toBe('relative');
        await expect(grid.locator(':scope > [data-ex-stylesheet="ex-grid.css"]')).toBeHidden();
    });
});
