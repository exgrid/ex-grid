import { test, expect, circuitQuiet, twoFrames } from './fixtures.mjs';
import { painted, contrast, resolvedColour, sameColour, edgePixels, onDevicePixels, weakestHeadingMarks, hueApart } from './pixels.mjs';

// The Wrapper contract, measured with a real Wrapper (ADR-0030): ExGrid.MudBlazor on
// /mud. The Definition of Done wrote UX-3/6/9 against a "stub Wrapper stylesheet";
// this is the real one. Plus the hover band (UX-13, ADR-0021's fifth entry) and the
// Wrapper's editor inside the core's box (ADR-0010/0030). Console errors fail the run.

const paperA = (page) => page.locator('.demo-paper-a');
const paperB = (page) => page.locator('.demo-paper-b');
const gridA = (page) => paperA(page).locator('.ex-grid');
const gridB = (page) => paperB(page).locator('.ex-grid');

async function open(page) {
    await page.goto('/mud');
    await expect(gridA(page).locator('.ex-row').first()).toBeVisible();
    await expect(gridB(page).locator('.ex-row').first()).toBeVisible();
    // The Wrapper's stylesheet has landed when one of its tokens reaches the root —
    // one the page's own stylesheet does not restate (the header tokens it does).
    await expect.poll(async () => gridA(page).evaluate((g) => getComputedStyle(g).getPropertyValue('--ex-editor-outline').trim()))
        .not.toBe('');
}

test('the painted geometry equals the declared metrics under the real Wrapper stylesheet (UX-3) @blazor', async ({ page }) => {
    await open(page);
    // Dense → Compact: 28px rows, 28px header, 8px padding — nothing in the Wrapper's
    // stylesheet may move them (ADR-0027/0030).
    const measured = await gridA(page).evaluate((g) => ({
        row: getComputedStyle(g.querySelector('.ex-row')).height,
        header: getComputedStyle(g.querySelector('.ex-header')).height,
        cellPadding: getComputedStyle(g.querySelector('.ex-cell')).paddingLeft,
        font: getComputedStyle(g.querySelector('.ex-cell')).fontFamily,
    }));
    expect(measured.row).toBe('28px');
    expect(measured.header).toBe('28px');
    expect(measured.cellPadding).toBe('8px');
    expect(measured.font.toLowerCase()).toContain('roboto');

    // Not dense → Standard: 32px, from the same cascade, and the grid re-anchors.
    await page.locator('#toggle-dense').click();
    await expect.poll(async () => gridA(page).evaluate((g) => getComputedStyle(g.querySelector('.ex-row')).height))
        .toBe('32px');
});

test('nothing under the Viewport transitions or animates with the Wrapper loaded (UX-6) @blazor', async ({ page }) => {
    await open(page);
    const offenders = await gridA(page).evaluate((g) => {
        const out = [];
        for (const el of g.querySelectorAll('.ex-viewport, .ex-viewport *')) {
            const s = getComputedStyle(el);
            if (s.transitionProperty !== 'none' && s.transitionDuration !== '0s') {
                out.push(`${el.className}: transition ${s.transitionProperty}`);
            }
            if (s.animationName !== 'none') {
                out.push(`${el.className}: animation ${s.animationName}`);
            }
        }
        return out;
    });
    expect(offenders).toEqual([]);
});

test('the focus outline and the selection fill stay visible under the Wrapper theme, light and dark (UX-9) @blazor', async ({ page }) => {
    await open(page);
    // The colours the cascade resolved, in whatever syntax it kept them — the dark scheme's is
    // an oklch() — as sRGB bytes.
    const colours = async () => {
        const css = await gridA(page).evaluate((g) => {
            const focus = [...g.querySelectorAll('.ex-focus')].find((el) => el.getBoundingClientRect().width > 0);
            const range = g.querySelector('.ex-range');
            // A range's tint is an element of its own beside its box (ADR-0206).
            const tint = g.querySelector('.ex-range-tint');
            // Each outline is the border of its box of its own, the ::after (ADR-0008, 2026-10-01).
            return {
                focus: getComputedStyle(focus, '::after').borderTopColor,
                focusStyle: getComputedStyle(focus, '::after').borderTopStyle,
                range: range ? getComputedStyle(range, '::after').borderTopColor : null,
                fill: tint ? getComputedStyle(tint).backgroundColor : null,
                ground: getComputedStyle(g).backgroundColor,
                primary: getComputedStyle(g).getPropertyValue('--mud-palette-primary'),
            };
        });
        return {
            ...css,
            focus: await resolvedColour(page, css.focus),
            range: css.range === null ? null : await resolvedColour(page, css.range),
            ground: await resolvedColour(page, css.ground),
            primary: await resolvedColour(page, css.primary),
        };
    };
    const cellAt = (row, column) => gridA(page).locator('.ex-row').nth(row).locator('.ex-cell').nth(column);
    for (const dark of [false, true]) {
        if (dark) {
            await page.locator('#toggle-dark').click();
            await expect(page.locator('#dark-status')).toHaveText('Dark: True');
        }
        // One cell: its Focus outline alone, no tint (ADR-0008, 2026-09-29). Forced, because
        // cells are pointer-events: none by design and the Viewport is the target (README,
        // "Traps this suite has already hit").
        await cellAt(2, 2).click({ force: true });
        // Painted a round trip after the click on the Server host.
        await expect(gridA(page).locator('.ex-focus')).not.toHaveCount(0);
        await expect(gridA(page).locator('.ex-range')).toHaveCount(0);
        const oneCell = await colours();
        expect(oneCell.focusStyle).toBe('solid');
        expect(contrast(oneCell.focus, oneCell.ground), `focus outline against the cell ground, dark=${dark} (${JSON.stringify(oneCell)})`)
            .toBeGreaterThanOrEqual(3);
        if (dark) {
            // Raised from the primary, which misses 3:1 on this surface, and the hue kept.
            expect(contrast(oneCell.primary, oneCell.ground), 'the premise: the dark primary alone misses 3:1').toBeLessThan(3);
            expect(hueApart(oneCell.focus, oneCell.primary), JSON.stringify(oneCell)).toBeLessThanOrEqual(2);
        } else {
            // The palette's primary itself (ADR-0030, 2026-09-29): MudBlazor's is darker than the light scheme's cap
            // of an OKLCH lightness of 0.54 (ADR-0030's note of 2026-11-10), so the cap leaves it as it is.
            expect(oneCell.focus, JSON.stringify(oneCell)).toEqual(oneCell.primary);
        }
        // And as painted, where this page puts it: on the Focus band's tint over the surface,
        // which is lighter than the surface in the dark scheme (ADR-0030 sets the floor to clear
        // that too). The pointer is parked, so no hover band adds to it.
        await page.mouse.move(0, 0);
        await expect(gridA(page).locator('.ex-hover-row')).toHaveCount(0);
        await expect(gridA(page).locator('.ex-focus-row')).not.toHaveCount(0);
        // The outline's top lies above the cell, as Excel's does (ADR-0008, 2026-10-01), so it is
        // read a pixel above the cell's top; the ground beside it is the band's tint in the cell.
        const box = await cellAt(2, 2).boundingBox();
        const cellPixels = await painted(page, { x: box.x, y: box.y - 4, width: box.width, height: box.height + 4 });
        const onBand = {
            outline: cellPixels.at(box.x + box.width / 2, box.y - 1),
            ground: cellPixels.at(box.x + 6, box.y + 6),
        };
        expect(contrast(onBand.outline, onBand.ground), `painted over the Focus band, dark=${dark} (${JSON.stringify(onBand)})`)
            .toBeGreaterThanOrEqual(3);

        // A range: its fill and its one outline, in the Focus outline's colour — the range's
        // own token, --ex-selection-outline, defaults to it and the Wrapper leaves it so.
        await cellAt(3, 3).click({ force: true, modifiers: ['Shift'] });
        await expect(gridA(page).locator('.ex-range')).not.toHaveCount(0);
        const withRange = await colours();
        expect(withRange.range, JSON.stringify(withRange)).toEqual(oneCell.focus);
        expect(withRange.fill, JSON.stringify(withRange)).not.toBeNull();
        expect(withRange.fill).not.toBe('rgba(0, 0, 0, 0)');
    }
});

test('ADR-0029, ADR-0030, #550, #556: a marked Heading\'s letters read 4.5:1 on both its shades, and its line and the Focus outline 3:1, in light and dark, whatever the primary @blazor', async ({ page }) => {
    await open(page);
    // Under the dark scheme the shades are darker than the surface, so the line clears them as it clears the surface
    // and an ExSheet's white Paper (ADR-0030's note of 2026-11-10, its later paragraph).
    const worst = (state) => weakestHeadingMarks(gridA(page), { frame: '.mud-ex-grid', variable: '--mud-palette-primary', state });
    const cellAt = (row, column) => gridA(page).locator('.ex-row').nth(row).locator('.ex-cell').nth(column);
    for (const dark of [false, true]) {
        if (dark) {
            await page.locator('#toggle-dark').click();
            await expect(page.locator('#dark-status')).toHaveText('Dark: True');
        }
        await cellAt(2, 2).click({ force: true });
        await expect(gridA(page).locator('.ex-header-cell.ex-heading-marked:not(.ex-heading-whole)')).toHaveCount(1);
        const marked = await worst('ex-heading-marked');
        expect(marked.letters.ratio, `the letters, part of the column, dark=${dark} (${JSON.stringify(marked.letters)})`).toBeGreaterThanOrEqual(4.5);
        expect(marked.marks.ratio, `the line and the Focus, part of the column, dark=${dark} (${JSON.stringify(marked.marks)})`).toBeGreaterThanOrEqual(3);
        await page.keyboard.press('Control+Space');
        await expect(gridA(page).locator('.ex-header-cell.ex-heading-whole')).toHaveCount(1);
        const whole = await worst('ex-heading-whole');
        expect(whole.letters.ratio, `the letters, the whole column, dark=${dark} (${JSON.stringify(whole.letters)})`).toBeGreaterThanOrEqual(4.5);
        expect(whole.marks.ratio, `the line and the Focus, the whole column, dark=${dark} (${JSON.stringify(whole.marks)})`).toBeGreaterThanOrEqual(3);
    }
});

test('UX-19/UX-9: among several ranges the Focus\'s thin border is the Focus outline\'s colour, the primary in both palettes, with no mapping of its own (ADR-0008, 2026-10-12; ADR-0030) @blazor', async ({ page }, testInfo) => {
    await open(page);
    const scale = await page.evaluate(() => devicePixelRatio);
    expect(scale).toBe(testInfo.project.name === 'chrome-150' ? 1.5 : 1);
    const cellAt = (row, column) => gridA(page).locator('.ex-row').nth(row).locator('.ex-cell').nth(column);
    // The Wrapper names the Focus outline and not this border's own token, which follows the Focus
    // outline where nothing names it (2026-10-12, decided with the user).
    expect(await gridA(page).evaluate((g) => getComputedStyle(g).getPropertyValue('--ex-focus-among-ranges-outline').trim())).toBe('');
    const borderOf = (selector) => gridA(page).evaluate((g, s) => {
        const focus = [...g.querySelectorAll(s)].find((el) => el.getBoundingClientRect().width > 0);
        return getComputedStyle(focus, '::after').borderTopColor;
    }, selector);
    for (const dark of [false, true]) {
        if (dark) {
            await page.locator('#toggle-dark').click();
            await expect(page.locator('#dark-status')).toHaveText('Dark: True');
        }
        // One cell: the Focus outline, the primary (raised in the dark scheme, ADR-0030).
        await cellAt(2, 2).click({ force: true });
        await expect(gridA(page).locator('.ex-focus')).not.toHaveCount(0);
        await expect(gridA(page).locator('.ex-focus-among-ranges')).toHaveCount(0);
        const outline = await borderOf('.ex-focus');
        // A range, then another with Ctrl: the Focus among several ranges, in the outline's colour.
        await cellAt(3, 3).click({ force: true, modifiers: ['Shift'] });
        await cellAt(5, 2).click({ force: true, modifiers: ['ControlOrMeta'] });
        await expect(gridA(page).locator('.ex-focus.ex-focus-among-ranges')).toHaveCount(1);
        const border = await borderOf('.ex-focus-among-ranges');
        expect(border, `dark=${dark}`).toBe(outline);
        if (!dark) {
            // Painted: one Device Pixel of the primary inside the cell, on every side, at the
            // display's scale. The dark scheme's is an oklch() the cascade resolves, compared above.
            const primary = await resolvedColour(page, await gridA(page).evaluate((g) => getComputedStyle(g).getPropertyValue('--mud-palette-primary')));
            expect(await resolvedColour(page, border)).toEqual(primary);
            await page.mouse.move(0, 0);
            await circuitQuiet();
            await twoFrames(page);
            const edges = await edgePixels(page, await onDevicePixels(page, cellAt(5, 2)), primary);
            const gridline = Math.max(1, Math.floor(scale + 1e-9));
            expect(edges, JSON.stringify(edges)).toEqual({ scale, left: [1], top: [1], right: [gridline + 1], bottom: [gridline + 1] });
        }
    }
});

test('a loss is painted in the palette\'s error colour, darkened until it reads as text, by the Consumer\'s tone rule, and only there (ADR-0006, ADR-1010, FN-7a) @blazor', async ({ page }) => {
    await open(page);
    // Every fifth trade is negative in the fixture; the rule marks it, the Wrapper's
    // token colours it, and a gain the rule says nothing about stays the ink colour.
    const loss = gridA(page).locator('.ex-row').nth(4).locator('.ex-cell').nth(2);
    const gain = gridA(page).locator('.ex-row').nth(3).locator('.ex-cell').nth(2);
    await expect(loss).toHaveClass(/ex-tone-negative/);
    await expect(gain).not.toHaveClass(/ex-tone-/);
    const colours = await gridA(page).evaluate((g, [lossIdx, gainIdx]) => {
        const cell = (r) => g.querySelectorAll('.ex-row')[r].querySelectorAll('.ex-cell')[2];
        const probe = document.createElement('span');
        probe.style.color = 'oklch(from var(--mud-palette-error) min(l, 0.44) c h)';
        g.appendChild(probe);
        const error = getComputedStyle(probe).color;
        probe.remove();
        return { loss: getComputedStyle(cell(lossIdx)).color, gain: getComputedStyle(cell(gainIdx)).color, ink: getComputedStyle(g).color, error };
    }, [4, 3]);
    expect(colours.loss).toBe(colours.error);
    expect(colours.gain).toBe(colours.ink);
    expect(colours.loss).not.toBe(colours.ink);
});

test('a theme switch re-renders nothing inside the grid: the rows are the same elements (RR-1) @blazor', async ({ page }) => {
    await open(page);
    const before = await gridA(page).evaluate((g) => {
        const rows = [...g.querySelectorAll('.ex-row')];
        rows.forEach((r, i) => { r.dataset.probe = String(i); });
        return { ground: getComputedStyle(g).backgroundColor, count: rows.length };
    });
    await page.locator('#toggle-dark').click();
    await expect(page.locator('#dark-status')).toHaveText('Dark: True');
    const after = await gridA(page).evaluate((g) => {
        const rows = [...g.querySelectorAll('.ex-row')];
        return { ground: getComputedStyle(g).backgroundColor, probes: rows.map((r) => r.dataset.probe) };
    });
    expect(after.ground, 'the ground recoloured').not.toBe(before.ground);
    // An element re-created by a render loses the probe; the same element keeps it.
    expect(after.probes).toEqual([...Array(before.count).keys()].map(String));
});

test('the row under the pointer is highlighted by an overlay band, in the hovered instance only (UX-13) @blazor', async ({ page }) => {
    await open(page);
    const rows = gridA(page).locator('.ex-row');
    const second = await rows.nth(1).boundingBox();
    const fourth = await rows.nth(3).boundingBox();

    await page.mouse.move(second.x + 60, second.y + second.height / 2);
    const band = gridA(page).locator('.ex-hover-row');
    await expect(band.first()).toBeVisible();
    // Visible is not yet there: a band a real OS cursor put on another row is visible too,
    // until the move's report arrives (UX-16's race, the fifth Windows run).
    await expect.poll(async () => Math.round((await band.first().boundingBox())?.y ?? -1)).toBe(Math.round(second.y));
    const bandBox = await band.first().boundingBox();
    expect(Math.round(bandBox.y)).toBe(Math.round(second.y));
    expect(Math.round(bandBox.height)).toBe(Math.round(second.height));
    // No row carries a class for it (ADR-0029): the band is the overlay's.
    expect(await rows.nth(1).evaluate((r) => r.className)).toBe('ex-row');
    // The other instance did not react (ADR-0018).
    await expect(gridB(page).locator('.ex-hover-row')).toHaveCount(0);

    await page.mouse.move(fourth.x + 60, fourth.y + fourth.height / 2);
    await expect.poll(async () => Math.round((await band.first().boundingBox()).y)).toBe(Math.round(fourth.y));

    // Leave the rows: the band goes.
    await page.mouse.move(5, 5);
    await expect(band).toHaveCount(0);
});

test("the Wrapper's editor opens inside the core's box with the typed character, and commits (ED-4, ADR-0030) @blazor", async ({ page }) => {
    await open(page);
    // Trader is column 1, editable.
    const cell = gridA(page).locator('.ex-row').nth(1).locator('.ex-cell').nth(1);
    await cell.click({ force: true });
    await page.keyboard.type('Q');
    const editor = gridA(page).locator('.ex-editor');
    await expect(editor).toBeVisible();
    const input = editor.locator('input.mud-ex-editor');
    await expect(input).toHaveValue('Q');
    await expect(input).toBeFocused();
    // The control lives inside the box the core handed it: the cell's own (ADR-0028).
    const box = await editor.boundingBox();
    const cellBox = await cell.boundingBox();
    expect(Math.round(box.height)).toBe(Math.round(cellBox.height));
    expect(Math.round(box.width)).toBe(Math.round(cellBox.width));
    // The text sits where the cell's did: the box pads once, the control not again.
    const padding = await editor.evaluate((e) => ({
        box: getComputedStyle(e).paddingLeft,
        input: getComputedStyle(e.querySelector('input')).paddingLeft,
    }));
    expect(padding.box).toBe('8px');
    expect(padding.input).toBe('0px');
    expect(await editor.evaluate((e) => e.querySelector('.mud-input, .mud-textfield') === null)).toBe(true);

    await page.keyboard.type('uinn');
    await page.keyboard.press('Enter');
    await expect(page.locator('#edit-status')).toContainText('Trader=Quinn');
    await expect(gridA(page).locator('.ex-row').nth(1).locator('.ex-cell').nth(1)).toHaveText('Quinn');
});

test('the loading bar is a MudProgressLinear where the core places its seam, only while loading @blazor', async ({ page }) => {
    await open(page);
    await expect(gridB(page).locator('.mud-ex-grid-loading')).toHaveCount(0);
    await page.locator('#toggle-loading').click();
    const bar = gridB(page).locator('.mud-ex-grid-loading');
    await expect(bar).toBeVisible();
    expect(await bar.evaluate((b) => b.classList.contains('mud-progress-indeterminate'))).toBe(true);
    await expect(gridB(page)).toHaveClass(/ex-loading/);
    await page.locator('#toggle-loading').click();
    await expect(bar).toHaveCount(0);
});

test("the paper's corners: rounded with an inset, square flush; the grid's own box is untouched @blazor", async ({ page }) => {
    await open(page);
    const before = await paperA(page).evaluate((p) => ({
        radius: getComputedStyle(p).borderTopLeftRadius,
        padding: getComputedStyle(p).paddingLeft,
        overflow: getComputedStyle(p).overflow,
    }));
    expect(before.radius).not.toBe('0px');
    expect(before.padding).toBe(before.radius);
    // Never clipped: a popover reaching past the paper must survive (UX-11).
    expect(before.overflow).toBe('visible');

    await page.locator('#toggle-square').click();
    await expect.poll(async () => paperA(page).evaluate((p) => getComputedStyle(p).borderTopLeftRadius)).toBe('0px');
    expect(await paperA(page).evaluate((p) => getComputedStyle(p).paddingLeft)).toBe('0px');
});

test('the Wrapper\'s row rule runs on across the Pinned Column, light and dark (ticket 92, ADR-0030) @blazor', async ({ page }) => {
    await open(page);
    await page.mouse.move(0, 0);
    // The rule's line and the ground four pixels above it, near the right edge of the pinned Book
    // and of a scrollable cell — inside the padding, clear of the text — on a few rows.
    const lines = async () => {
        const out = [];
        for (const n of [1, 2, 3]) {
            const row = gridA(page).locator('.ex-viewport .ex-row').nth(n);
            const rowBox = await row.boundingBox();
            const region = await painted(page, rowBox);
            const last = rowBox.y + rowBox.height - 0.5;
            const at = async (locator) => {
                const box = await locator.boundingBox();
                return { rule: region.at(box.x + box.width - 4, last), ground: region.at(box.x + box.width - 4, last - 4) };
            };
            out.push({ pinned: await at(row.locator('.ex-pinned').first()), scrollable: await at(row.locator('.ex-cell:not(.ex-pinned)').nth(1)) });
        }
        return out;
    };
    for (const dark of [false, true]) {
        if (dark) {
            await page.locator('#toggle-dark').click();
            await expect(page.locator('#dark-status')).toHaveText('Dark: True');
            await page.mouse.move(0, 0);
        }
        for (const [n, { pinned, scrollable }] of (await lines()).entries()) {
            // There is a rule to carry: the scrollable cell's line differs from its ground.
            expect(scrollable.rule, `dark=${dark}, row ${n + 1}: the Wrapper's rule shows`).not.toEqual(scrollable.ground);
            // The rule within one level on each channel, and nothing wider. Both lines are the same
            // rule on the same ground, but they are painted along two paths: the pinned cell paints
            // the rule over its own ground, and the scrollable cell lies on the row, which paints it.
            // In the dark scheme the rule is translucent, rgba(255,255,255,30/255) on (55,55,64),
            // and the blend is 78.53 in red and green, half a level from either neighbour. Chrome and
            // Edge on Linux round it to 79 on the pinned cell and 78 on the row, on both hosts.
            // Giving the row an opaque ground of its own did not change that (ticket 92, CI runs
            // 36929390859 and 36934151352). A half-level blend rounded two ways is one level apart.
            // A rule missing from the pinned cell would leave its ground, 23 levels away.
            expect(sameColour(pinned.rule, scrollable.rule, 1),
                `dark=${dark}, row ${n + 1}: the pinned cell's line is the rule (${pinned.rule} beside ${scrollable.rule})`).toBe(true);
            expect(pinned.ground, `dark=${dark}, row ${n + 1}: the grounds above it`).toEqual(scrollable.ground);
        }
    }
});
