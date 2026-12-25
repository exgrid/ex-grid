import { test, expect, settled } from './fixtures.mjs';
import { SERVER, API_URL } from './hosting.mjs';

// CSP-1 and CSP-2 (ADR-0590): the grid paints whole under a Content Security Policy that allows no inline style
// and no inline script, on every host. What only a browser shows: the browser refuses an inline style it was asked to
// apply, a `style` attribute written by setAttribute or a `<style>`, says so in a `securitypolicyviolation` and its
// console, and draws the grid without it, a grid with no geometry that looks like a layout defect. The grid writes
// its styles through the CSSOM, which a policy does not govern, so the browser reports nothing and every rule
// stands: the Grid Metrics on the root, the spacer's height, the rows under the header, the Focus outline on its
// cell, a per-cell Fill from the stylesheet the grid writes, and a popover placed beside its button.
//
// Each test serves the page's own document with the policy as the host's response header, so each has a document of
// its own (ADR-0056). A document the test serves this way has no address of the host's for Chrome's Local Network
// Access checks, which then take the Server host's circuit socket to localhost for a public page reaching a local
// one: refused headless, held behind a prompt headed, until the handshake times out. A Consumer's page, served by its
// own server, is not in that position, so the context grants the access and the policy alone is judged.
test.use({
    freshDocument: true, permissions: ['local-network-access'],
    // WebKit's own refusal, below, which it writes to the console as well; not every build of it makes one.
    allowedErrors: async ({ browserName }, use) => { await use(browserName === 'webkit' ? [/^Refused to apply a stylesheet because its hash/] : []); },
});

// The policy a strict Consumer serves, less what each host needs of its own (CSP-1, CSP-2). No 'unsafe-inline'
// anywhere, no 'unsafe-eval'.
const STRICT = [
    "default-src 'self'", "style-src 'self'", "img-src 'self' data:", "font-src 'self'", "object-src 'none'",
    "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
];

/** Serves each page of the app with `policy(body)` as its Content-Security-Policy header, and records every violation
 * the browser reports from the document's start. */
async function underPolicy(page, policy) {
    await page.route((url) => !/\.[a-z0-9]+$/i.test(url.pathname) && !url.pathname.startsWith('/_'), async (route) => {
        if (route.request().resourceType() !== 'document') return route.fallback();
        const response = await route.fetch();
        const headers = { ...response.headers() };
        delete headers['content-encoding'];
        delete headers['content-length'];
        const body = await response.text();
        headers['content-security-policy'] = await policy(body);
        return route.fulfill({ status: response.status(), headers, body });
    });
    await page.addInitScript(() => {
        window.__exViolations = [];
        document.addEventListener('securitypolicyviolation', (event) => {
            window.__exViolations.push(`${event.violatedDirective} at ${event.sourceFile}:${event.lineNumber}: ${event.sample} on ${event.target.nodeName}`);
        });
    });
}

/** Every violation reported but those WebKit 27 makes of itself: every `<select>`, on a page with nothing else on it too,
 * is refused an inline style of the engine's own, reported on the select, or on the document where the select is not in
 * the page yet, and in the console. The filter's panel has one. A style of the grid's own is refused in Chrome as well. */
const violations = async (page, browserName) => (await page.evaluate(() => window.__exViolations))
    .filter((violation) => !(browserName === 'webkit' && /^style-src-attr .* on (?:SELECT|#document)$/.test(violation)));

/** The script-src a Blazor host needs beyond 'self': its import map, an inline script the framework writes, by the
 * hash of the body served, and on WebAssembly the runtime's 'wasm-unsafe-eval' (Microsoft's Blazor CSP guidance). */
async function blazorScriptSource(body) {
    const map = /<script type="importmap"[^>]*>([\s\S]*?)<\/script>/.exec(body)?.[1];
    expect(map, 'the host\'s page carries its import map').toBeDefined();
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(map));
    const hash = Buffer.from(digest).toString('base64');
    return `script-src 'self' 'sha256-${hash}'${SERVER ? '' : " 'wasm-unsafe-eval'"}`;
}

/** The grid's geometry as the browser applied it, read where the declarations land. */
async function geometryStands(grid) {
    await settled(grid);
    const applied = await grid.evaluate((root) => {
        const spacer = root.querySelector(':scope > .ex-scroller > .ex-spacer');
        const header = spacer.querySelector(':scope > .ex-header');
        const row = spacer.querySelector(':scope > .ex-viewport > .ex-rows > .ex-row');
        return {
            rowHeight: getComputedStyle(root).getPropertyValue('--ex-row-height').trim(),
            declared: spacer.style.getPropertyValue('--ex-spacer-height'),
            laidOut: `${spacer.offsetHeight}px`,
            rowBelowHeader: Math.round(row.getBoundingClientRect().top - header.getBoundingClientRect().bottom),
            rowHeightLaidOut: `${Math.round(row.getBoundingClientRect().height)}px`,
        };
    });
    expect(applied.rowHeight, 'the Grid Metrics on the root').toMatch(/^\d+(\.\d+)?px$/);
    expect(applied.laidOut, 'the spacer as tall as declared').toBe(applied.declared);
    expect(applied.rowHeightLaidOut, 'a row as tall as the Grid Metrics say').toBe(applied.rowHeight);
    expect(applied.rowBelowHeader, 'the first row right under the header').toBe(0);
}

/** A press on a cell draws the Focus outline over that cell, and the column's ▾ opens its menu beside it. */
async function gesturesStand(page, grid) {
    const cell = grid.locator("[id$='-r1c1']");
    // A press where a person presses: the cell takes no events of its own, the Viewport over it does.
    const at = await cell.boundingBox();
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    await settled(grid);
    const focus = await grid.locator('.ex-focus').boundingBox();
    expect(focus, 'the Focus outline is drawn').not.toBeNull();
    expect([Math.round(focus.x - at.x), Math.round(focus.y - at.y), Math.round(focus.width - at.width)], 'over the cell pressed')
        .toEqual([0, 0, 0]);
    const button = grid.locator('.ex-menu-button').first();
    await button.click();
    const menu = grid.locator('[role=menu]');
    await expect(menu).toBeVisible();
    const [placed, under] = await Promise.all([menu.boundingBox(), button.boundingBox()]);
    expect(placed.y, 'the menu placed under its header').toBeGreaterThanOrEqual(under.y + under.height - 1);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
}

/** The words of a grid whose filter leaves no row stand in the place of the rows (ADR-0859), not under the grid. */
async function emptyMessageStands(page, browserName) {
    await page.goto('/search?cut=1');
    const grid = page.locator('.ex-grid').first();
    await expect(grid.locator('.ex-row').first()).toBeVisible();
    await grid.locator('.ex-search-box input').fill('nobody');
    await settled(grid);
    await expect(grid.locator('.ex-empty-words')).toBeVisible();
    const placed = await grid.evaluate((root) => {
        const [words, box, fields] = ['.ex-empty', '.ex-scroller', '.ex-filter-row'].map((part) => root.querySelector(part).getBoundingClientRect());
        return { below: Math.round(words.top - fields.bottom), inside: words.bottom <= box.bottom + 1, width: words.width > box.width / 2 };
    });
    expect(placed, 'the words in the place of the rows').toEqual({ below: 0, inside: true, width: true });
    expect(await violations(page, browserName), 'nothing the browser refused of the words').toEqual([]);
}

test('CSP-1 / ADR-0590: the grid paints, takes a press and places its menu under a policy with no inline style or script, and the browser refuses nothing @behaviour', async ({ page, browserName }) => {
    // The React host's own files are all scripts and stylesheets of its origin; Trusted Types is required too, which
    // the grid's script meets by writing no markup into the page.
    await underPolicy(page, () => [...STRICT, "script-src 'self'", "connect-src 'self'", "require-trusted-types-for 'script'"].join('; '));

    await page.goto('/features');
    const grid = page.locator('.ex-grid').first();
    await expect(grid.locator('.ex-row').first()).toBeVisible();
    await geometryStands(grid);
    await gesturesStand(page, grid);

    // Each page is a document of its own, with its own list.
    expect(await violations(page, browserName), 'nothing the browser refused').toEqual([]);
    await emptyMessageStands(page, browserName);

    // A per-cell Fill is a rule of the stylesheet the grid writes, which a document adopts in place of a <style>.
    await page.goto('/appearance');
    const filled = page.locator("#appearance-borders .ex-grid [id$='r4c2']");
    await expect(filled).toBeVisible();
    await settled(filled);
    expect(await filled.evaluate((cell) => getComputedStyle(cell).backgroundColor), 'the yellow Fill applied').toBe('rgb(255, 255, 0)');

    expect(await violations(page, browserName), 'nothing the browser refused').toEqual([]);
});

test('CSP-2 / ADR-0590: the Blazor grid paints, takes a press and places its menu under a policy with no inline style, and the browser refuses nothing @blazor', async ({ page, browserName }) => {
    // Blazor needs its import map's hash, 'wasm-unsafe-eval' on WebAssembly, and its circuit's socket on the Server
    // host, which 'self' allows; the demo pages call the DemoApi beside the host. Not Trusted Types: Blazor's renderer
    // writes a component's markup with innerHTML.
    await underPolicy(page, async (body) => [...STRICT, await blazorScriptSource(body), `connect-src 'self' ${API_URL}`].join('; '));

    await page.goto('/features');
    const grid = page.locator('.ex-grid').first();
    await expect(grid.locator('.ex-row').first()).toBeVisible();
    await geometryStands(grid);
    await gesturesStand(page, grid);

    expect(await violations(page, browserName), 'nothing the browser refused').toEqual([]);
    await emptyMessageStands(page, browserName);
});
