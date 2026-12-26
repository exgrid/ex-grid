import { test, expect, alterPage, roundTrip, setRoundTrip, watchNextKey, heldDisconnect, closePage, ready } from './fixtures.mjs';
import { SERVER } from './hosting.mjs';

// The harness itself (ADR-0056): a spec file boots the app once, each test mounts its page
// afresh, and whatever a test changes outside its own page the harness puts back — or names.
// The tests come in pairs, and the order is the point: the first leaves something behind, the
// second says what it found. A file's tests run in order on one worker (playwright.config.mjs).
// A second test skips itself when its first has not run in this worker — alone, under --grep or
// --last-failed, it would pass without having tested anything.

function grid(page) {
    return page.locator('.ex-grid').first();
}

// The document a test runs in, told apart by its time origin, which a document keeps for as
// long as it lives: an in-app navigation keeps it, a load gives a new one.
const documentOf = (page) => page.evaluate(() => performance.timeOrigin);
const bootedAt = (page) => page.evaluate(() => new URL(performance.getEntriesByType('navigation')[0].name).pathname);

// What each first test left for its second: the document it ran in.
const left = {};
function leftBy(first) {
    test.skip(!(first in left), `runs after "${first}", whose leftovers it looks for`);
    return left[first];
}

async function openFeatures(page) {
    await page.goto('/features');
    await expect(grid(page).locator('.ex-row').first()).toBeVisible();
}

test('a spec file boots its app once, at the index (ADR-0056) @blazor', async ({ page }) => {
    await openFeatures(page);
    expect(await bootedAt(page), 'the document was loaded at the index, not at the page').toBe('/');
    // Inside the test's own page, so nothing the harness has to put back.
    await grid(page).evaluate((root) => root.setAttribute('data-harness-first', ''));
    left.boots = await documentOf(page);
});

test('the next test mounts its page afresh on the same document (ADR-0056) @blazor', async ({ page }) => {
    const document = leftBy('boots');
    await openFeatures(page);
    expect(await documentOf(page), 'no second boot').toBe(document);
    await expect(grid(page), 'a new grid, not the last test\'s').not.toHaveAttribute('data-harness-first', /.*/);
});

test('what a test changed through the harness is put back when it ends (ADR-0056) @blazor', async ({ page, context }) => {
    await page.setViewportSize({ width: 900, height: 600 });
    await openFeatures(page);
    await alterPage(page, () => {
        const original = navigator.clipboard.writeText;
        navigator.clipboard.writeText = async () => { };
        document.body.style.setProperty('--harness-probe', '1px');
        return () => {
            navigator.clipboard.writeText = original;
            document.body.style.removeProperty('--harness-probe');
        };
    });
    // A key the test never presses: its listener would otherwise hear the next test's keys.
    await watchNextKey(page, 'q');
    await context.grantPermissions(['clipboard-read']);
    await setRoundTrip(150);
    await page.mouse.move(300, 300);
    // Scrolled, text selected, and the keyboard's place at the end of the page: none of which
    // a fresh load has.
    // spec-lint: early-read: reads only what this evaluate itself scrolls, selects and focuses; the pointer move before it changes none of that
    const moved = await page.evaluate(() => {
        window.scrollTo(0, 400);
        // The keyboard first: in Safari a button that takes it drops the selection.
        const buttons = document.querySelectorAll('button');
        buttons[buttons.length - 1].focus();
        getSelection().selectAllChildren(document.querySelector('h1'));
        return { scrolled: scrollY, selected: !getSelection().isCollapsed };
    });
    expect(moved.scrolled, 'the page scrolls at this size, or the next test checks nothing').toBeGreaterThan(0);
    expect(moved.selected).toBe(true);
    left.changes = true;
});

test('the next test finds none of it (ADR-0056) @blazor', async ({ page, browserName }) => {
    leftBy('changes');
    await openFeatures(page);
    const found = await page.evaluate(async () => ({
        writeTextIsNative: Function.prototype.toString.call(navigator.clipboard.writeText).includes('[native code]'),
        probe: document.body.style.getPropertyValue('--harness-probe'),
        clipboardRead: await navigator.permissions.query({ name: 'clipboard-read' }).then((status) => status.state, (refused) => refused.name),
        width: innerWidth,
        scrolled: scrollY,
        selected: getSelection().rangeCount > 0 && !getSelection().isCollapsed,
    }));
    expect(found).toEqual({
        writeTextIsNative: true, probe: '', width: 1280, scrolled: 0, selected: false,
        // Safari and Firefox know no such permission, so none can have been left granted.
        clipboardRead: browserName === 'chromium' ? 'prompt' : 'TypeError',
    });
    // Back to no delay on the Server host; WebAssembly has no round trip to set.
    expect(await roundTrip()).toBe(SERVER ? 0 : null);
    await page.keyboard.press('q');
    // spec-lint: early-read: proves an absence: a key watch left by the last test would have run inside the press's own dispatch, before the press returns
    expect(await page.evaluate(() => window.__keySeen), 'the last test\'s key watch is gone').toBeUndefined();
    // No row under a pointer the last test left over the grid: the pointer is in the corner.
    await expect(grid(page).locator('.ex-hover-row')).toHaveCount(0);
    // The next Tab starts from the top of the document, as it does after a load.
    const first = await page.evaluate(() => [...document.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')]
        .find((el) => el.tabIndex >= 0 && !el.disabled && el.getClientRects().length > 0)?.outerHTML);
    await page.keyboard.press('Tab');
    // spec-lint: early-read: Tab here moves focus by the browser's default action, done within the press, not by the grid
    expect(await page.evaluate(() => document.activeElement?.outerHTML)).toBe(first);
});

test.describe('a change made behind the harness\'s back is named, and the page is not handed on (ADR-0056)', () => {
    test.describe(() => {
        test.use({ expectedLeaks: [/navigator\.clipboard\.write\b/] });
        test('a native stubbed with page.evaluate @blazor', async ({ page }) => {
            await openFeatures(page);
            await page.evaluate(() => { navigator.clipboard.write = async () => { }; });
            left.stubbed = await documentOf(page);
        });
    });

    test('after it, the next test has a document of its own @blazor', async ({ page }) => {
        const document = leftBy('stubbed');
        await openFeatures(page);
        expect(await documentOf(page)).not.toBe(document);
    });

    test.describe(() => {
        test.use({ expectedLeaks: [/document\.hasFocus/] });
        test('a native stubbed on its instance rather than its prototype @blazor', async ({ page }) => {
            await openFeatures(page);
            await page.evaluate(() => { document.hasFocus = () => true; });
        });
    });

    test.describe(() => {
        // Named twice: in the markup, and as a stylesheet the document did not have. One pattern
        // for both, because test.use reads a list whose second item is an object — a RegExp is
        // one — as Playwright's own [value, options] pair.
        test.use({ expectedLeaks: [/harness-leak|stylesheets/] });
        test('an element left in the head @blazor', async ({ page }) => {
            await openFeatures(page);
            await page.evaluate(() => {
                const style = document.createElement('style');
                style.id = 'harness-leak';
                document.head.append(style);
            });
        });
    });

    test.describe(() => {
        // DIR-2's case: the grid's parent is #app on WebAssembly and body on the Server host,
        // and neither is part of the page Blazor removes.
        test.use({ expectedLeaks: [/data-harness-leak/] });
        test('an attribute left on the grid\'s parent @blazor', async ({ page }) => {
            await openFeatures(page);
            await grid(page).evaluate((root) => root.parentElement.setAttribute('data-harness-leak', ''));
        });
    });

    test.describe(() => {
        test.use({ expectedLeaks: [/stylesheets/] });
        test('a rule inserted into a stylesheet, which the markup does not show @blazor', async ({ page }) => {
            await openFeatures(page);
            await page.evaluate(() => document.styleSheets[0].insertRule('.harness-leak { color: red; }'));
        });
    });

    test.describe(() => {
        test.use({ expectedLeaks: [/window\.harnessLeak/] });
        test('a global left on window @blazor', async ({ page }) => {
            await openFeatures(page);
            await page.evaluate(() => { window.harnessLeak = true; });
        });
    });
});

test('a test that leaves a key held hands no page on (ADR-0056) @blazor', async ({ page }) => {
    await openFeatures(page);
    left.keyHeld = await documentOf(page);
    await page.keyboard.down('Shift');
});

test('after it, the next test boots, with no key held (ADR-0056) @blazor', async ({ page }) => {
    const document = leftBy('keyHeld');
    await openFeatures(page);
    expect(await documentOf(page)).not.toBe(document);
    await watchNextKey(page, 'a');
    await page.keyboard.press('a');
    // spec-lint: early-read: watchNextKey's listener runs inside the press's own dispatch, so its answer is in before the press returns
    expect(await page.evaluate(() => window.__keySeen), 'a plain a, not a Shift+A').toBe(true);
});

test('a test that leaves a mouse button held hands no page on (ADR-0056) @blazor', async ({ page }) => {
    await openFeatures(page);
    left.buttonHeld = await documentOf(page);
    await page.mouse.move(5, 5);
    await page.mouse.down();
});

test('after it too, the next test boots (ADR-0056) @blazor', async ({ page }) => {
    const document = leftBy('buttonHeld');
    await openFeatures(page);
    expect(await documentOf(page)).not.toBe(document);
});

test('a test whose console reports an error hands no page on (ADR-0056) @blazor', async ({ page }) => {
    test.fail(true, 'reports an error on purpose, which CON-1 fails: the point is what the next test is given');
    await openFeatures(page);
    left.reported = await documentOf(page);
    await page.evaluate(() => console.error('harness.spec: an error on purpose'));
});

test('after that, the next test boots (ADR-0056) @blazor', async ({ page }) => {
    const document = leftBy('reported');
    await openFeatures(page);
    expect(await documentOf(page)).not.toBe(document);
});

test('a test that fails hands no page on (ADR-0056) @blazor', async ({ page }) => {
    test.fail(true, 'fails on purpose, to see what the next test is given');
    await openFeatures(page);
    left.failed = await documentOf(page);
    expect(false).toBe(true);
});

test('after a failure, the next test boots (ADR-0056) @blazor', async ({ page }) => {
    const document = leftBy('failed');
    await openFeatures(page);
    expect(await documentOf(page)).not.toBe(document);
});

// CON-8 (ADR-0005): ExGrid logs nothing on a healthy path, so a log or an info line from its own
// code fails the test, as an error does (CON-1): a line that names itself, as the module's own
// writes do with [ex-grid], and a .NET log line under an ExGrid category. Written from the test,
// because the product writes none; the harness's verdict is what is under test. A page's own line
// that names no ExGrid code is not the grid's, and passes.
test('CON-8 / ADR-0005: a console.log written by ExGrid fails the test @blazor', async ({ page }) => {
    test.fail(true, 'logs on purpose as ExGrid, which CON-8 fails');
    await openFeatures(page);
    await page.evaluate(() => console.log('[ex-grid] harness.spec: a log line on purpose'));
});

test('CON-8 / ADR-0005: a console.info under an ExGrid category fails the test @blazor', async ({ page }) => {
    test.fail(true, 'logs on purpose under an ExGrid category, which CON-8 fails');
    await openFeatures(page);
    await page.evaluate(() => console.info('info: ExGrid.Components.ExGrid[0] harness.spec: an info line on purpose'));
});

test('CON-8 / ADR-0005: a console.log that names no ExGrid code is not the grid\'s, and passes @blazor', async ({ page }) => {
    await openFeatures(page);
    await page.evaluate(() => console.log('harness.spec: the page\'s own line'));
});

// The harness leaves a Server page's circuit as the page goes, and the page stays the circuit's own until it has gone.
// Taken as disconnected by the page itself, Blazor refused every later call the page made to .NET, "The circuit
// associated with this dispatcher is no longer available.", as an uncaught error heard by the next test (main's CI
// after #534, popovers.spec on the MudBlazor Chrome).
test('a page whose circuit the harness leaves still talks to it until it closes (CON-2, ADR-0451) @blazor', async ({ context }) => {
    test.skip(!SERVER, 'only the Server host runs a circuit to leave');
    const other = await context.newPage();
    const errors = [];
    other.on('pageerror', (error) => errors.push(String(error)));
    await other.goto('/features?chrome=mud');
    await ready(other);

    expect(await heldDisconnect(other)).not.toBeNull();
    // A press, and a column menu opened and closed, each told to .NET. Cells take no pointer: the press goes through
    // to the Viewport, as a user's does (popovers.spec's clickCell).
    await grid(other).locator("[id$='r1c0']").click({ force: true });
    await other.keyboard.press('Alt+ArrowDown');
    await expect(grid(other).locator('.ex-popover')).toHaveCount(1);
    await other.keyboard.press('Escape');
    await expect(grid(other).locator('.ex-popover')).toHaveCount(0);

    await closePage(other);
    expect(errors).toEqual([]);
});

test.describe(() => {
    test.use({ freshDocument: true });
    test('a test that asks for a document of its own loads its page for real (ADR-0056) @blazor', async ({ page }) => {
        await openFeatures(page);
        expect(await bootedAt(page)).toBe('/features');
    });
});
