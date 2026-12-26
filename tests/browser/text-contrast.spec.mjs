import { alterPage, expect, settled, test } from './fixtures.mjs';
import { UNREADABLE } from './text-contrast.mjs';

// The reading every test of the suite carries (text-contrast.mjs, ADR-1010), held to what it must say: it names a text
// nobody could read, on the page as it is and beside an application's stylesheet, and says nothing of what the family
// ships. The tests that open a menu, a dialog or a panel are what it reads on the way.

const lines = (page) => {
    const said = [];
    page.on('console', (message) => { if (UNREADABLE.test(message.text())) said.push(message.text()); });
    return said;
};

test.describe('text whose letters are left to the page', () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'the reading is put into the pages of Chrome and Edge alone (newContext in fixtures.mjs)');
    test.use({ expectedErrors: [UNREADABLE] });

    test('UX-24 / ADR-1010: white letters a page gives every button are named, on the ground a popover paints @behaviour', async ({ page }) => {
        await page.goto('/wide');
        const said = lines(page);
        // What "(Select All)" was until 2026-12-26: no ground of its own, and no word on its letters.
        await alterPage(page, () => {
            const popover = document.createElement('div');
            popover.className = 'ex-popover';
            popover.style.cssText = 'position: fixed; left: 0; top: 0; background: #fff; color: #000;';
            const button = document.createElement('button');
            button.style.background = 'none';
            button.textContent = 'All of them';
            popover.append(button);
            document.body.append(popover);
            return () => popover.remove();
        });
        await expect.poll(() => said.filter((line) => line.includes('"All of them"'))).toEqual([
            expect.stringMatching(/in the dark scheme: .*#ffffff on #ffffff/),
            expect.stringMatching(/beside a page whose buttons are blue with white letters: 1\.00 to 1/),
            expect.stringMatching(/beside a dark page that does not declare its scheme: 1\.\d\d to 1/),
            expect.stringMatching(/beside a class-less framework: 1\.00 to 1/),
        ]);
    });

    test('UX-24 / ADR-1010: a Wrapper\'s popover that wears a header of its own colours is named, where the theme\'s own surface is undone @behaviour', async ({ page }) => {
        await page.goto('/mui');
        const said = lines(page);
        const grid = page.locator('.ex-grid').first();
        await expect(grid.locator('.ex-row').first()).toBeVisible();
        // What a Wrapper's popover did until 2026-12-26: it wore the header's ground, under the design system's own letters.
        await alterPage(page, () => {
            const undone = document.createElement('style');
            undone.textContent = '.ex-popover { --ex-header-background: inherit !important; --ex-header-color: inherit !important; }';
            document.head.append(undone);
            return () => undone.remove();
        });
        await grid.locator('.ex-header-cell', { hasText: 'Trade date' }).locator('.ex-menu-button').click();
        await expect.poll(() => said.filter((line) => line.includes('"Period: (none)"'))).toEqual([
            expect.stringMatching(/in a popover, under a header of its own colours: 2\.\d\d to 1/),
        ]);
    });

    test('UX-24 / ADR-1010: the reading puts every application\'s stylesheet on and takes it off within one task, and the page keeps its own @behaviour', async ({ page }) => {
        await page.goto('/wide');
        await settled(page.locator('.ex-grid').first());
        const said = lines(page);
        const seen = await page.evaluate(async () => {
            const before = document.adoptedStyleSheets.length;
            const counts = new Set();
            const painted = new Set();
            // A text the reading names, because a stylesheet it puts on whitens it; what a frame paints is what stands at its
            // start.
            const text = document.createElement('p');
            text.className = 'ex-popover';
            text.textContent = 'read once';
            document.body.append(text);
            for (let frame = 0; frame < 40; frame += 1) {
                await new Promise((resolve) => requestAnimationFrame(resolve));
                counts.add(document.adoptedStyleSheets.length);
                painted.add(getComputedStyle(text).color);
            }
            text.remove();
            return { before, counts: [...counts], painted: painted.size };
        });
        expect(seen.counts).toEqual([seen.before]);
        expect(seen.painted).toBe(1);
        // It was read in those frames, or they show nothing.
        expect(said.filter((line) => line.includes('"read once"'))).not.toEqual([]);
    });
});
