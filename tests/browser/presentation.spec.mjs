import { test, expect, alterPage, circuitQuiet, twoFrames, holdAnswers, settled } from './fixtures.mjs';
import { painted, sameColour } from './pixels.mjs';
import { expectActiveDescendant, gridElement } from './keyboard.mjs';
import { sheet, openSheet, pressCell as pressSheetCell, editor as sheetEditor } from './sheet-helpers.mjs';

// The presentation contract, measured (ADR-0027/0028/0029/0031): tokens win where the
// contract says they win, the painted geometry equals the declared geometry, nothing
// under the Viewport animates, forced colors keep every state tellable, and the grid
// stays an LTR island inside an RTL page. Console errors fail the run, as everywhere.

function grid(page) {
    return page.locator('.ex-grid').first();
}

async function open(page) {
    await page.goto('/features');
    await expect(grid(page).locator('.ex-row').first()).toBeVisible();
}

test('geometry tokens are inline and read-only: an ancestor or stylesheet cannot move them (UX-2) @behaviour', async ({ page }) => {
    await open(page);
    // Read as an assertion that waits, never once: on the first boot the first row can be painted
    // again between the locator's finding it and the read, and a row no longer in the document has
    // no computed height (ADR-0220).
    const firstRow = grid(page).locator('.ex-row').first();
    await expect(firstRow).toHaveCSS('height', '24px');

    // On body and in the head, which outlive the page: alterPage takes both off as the test
    // ends (ADR-0056).
    await alterPage(page, () => {
        document.body.style.setProperty('--ex-row-height', '60px');
        // A stylesheet rule on the element the token lives on, as UX-2's
        // verification says. (A rule re-declaring the token on a DESCENDANT — or an
        // !important — can still displace it by CSS's own cascade; recorded as the
        // known limitation in ADR-0029's corrections, not silently passed over.)
        const sheet = document.createElement('style');
        sheet.textContent = '.ex-grid { --ex-row-height: 60px; }';
        document.head.append(sheet);
        return () => {
            document.body.style.removeProperty('--ex-row-height');
            sheet.remove();
        };
    });

    // The inline declaration wins; the painted row height is unchanged.
    await expect(firstRow).toHaveCSS('height', '24px');
});

// A density change on /density (ADR-0028): each preset's resolved Grid Metrics, from
// GridMetrics.Resolve's table — the row and header tier heights, the cell padding and the
// font size. The page's one Header Group makes the band two tiers tall.
const PRESETS = {
    standard: { row: 32, header: 32, padding: 8, font: 14 },
    comfortable: { row: 40, header: 40, padding: 12, font: 14 },
    excel: { row: 20, header: 20, padding: 4, font: 12 },
    compact: { row: 28, header: 28, padding: 8, font: 14 },
};

/** What the grid on /density painted: every row's box, the header band and its cells, the
 * spacer the row arithmetic sizes, the Selection's outline and the Focus, each beside the
 * cells it stands over. */
function paintedGeometry(page) {
    return grid(page).evaluate((g) => {
        const box = (el) => {
            // To 1/64 px, which Chrome and Safari lay out in, and between two of which no length of Firefox's, in sixtieths,
            // falls halfway: a rect is single precision, and Firefox's shows it (32.00003).
            const [left, top, right, bottom, width, height] = ['left', 'top', 'right', 'bottom', 'width', 'height']
                .map((side) => Math.round(el.getBoundingClientRect()[side] * 64) / 64);
            return { left, top, right, bottom, width, height };
        };
        const shown = (selector) => [...g.querySelectorAll(selector)].map(box).find((r) => r.width > 0) ?? null;
        const cell = g.querySelector('.ex-cell');
        return {
            token: g.style.getPropertyValue('--ex-row-height'),
            rows: [...g.querySelectorAll('.ex-row')]
                .map((row) => ({ index: Number(row.getAttribute('aria-rowindex')), ...box(row) }))
                .sort((a, b) => a.index - b.index),
            header: box(g.querySelector('.ex-header')),
            leaves: [...g.querySelectorAll('.ex-header-cell')].map(box),
            group: box(g.querySelector('.ex-header-group')),
            padding: getComputedStyle(cell).paddingLeft,
            font: getComputedStyle(cell).fontSize,
            spacer: box(g.querySelector('.ex-spacer')),
            range: shown('.ex-range'),
            focus: shown('.ex-focus'),
            from: box(g.querySelector("[id$='r1c0']")),
            to: box(g.querySelector("[id$='r3c1']")),
        };
    });
}

test('UX-3 / ST-3 / ADR-0027 P6, ADR-0028: after each density change the rows, header band and Selection are painted at the resolved Grid Metrics, at every preset @behaviour', async ({ page }) => {
    await page.goto('/density');
    await expect(grid(page).locator('.ex-row').first()).toBeVisible();
    // A range over rows 1-3 of Book and Trader, the Focus at its top left.
    await grid(page).locator("[id$='r1c0']").click({ force: true });
    await expectActiveDescendant(grid(page), /r1c0$/);
    await grid(page).locator("[id$='r3c1']").click({ force: true, modifiers: ['Shift'] });
    await expect(page.locator('#density-status')).toHaveText('Density: Compact');

    for (const [name, m] of Object.entries(PRESETS)) {
        await page.locator(`#density-${name}`).click();
        await expect.poll(async () => (await paintedGeometry(page)).rows[0]?.height, `${name}: the rows repaint`)
            .toBe(m.row);
        await circuitQuiet();
        const p = await paintedGeometry(page);
        const at = (what) => `${name}: ${what}`;

        // The arithmetic's Row Height: the spacer it sizes is the band plus 200 rows of it.
        expect(p.token, at('the inline Geometry Token')).toBe(`${m.row}px`);
        expect(p.spacer.height, at('the spacer the row arithmetic sizes')).toBe(2 * m.header + 200 * m.row);
        // The painted Row Height: every painted row is that tall and stands one row below the last.
        expect(p.rows.length, at('rows are painted')).toBeGreaterThan(3);
        for (const [i, row] of p.rows.entries()) {
            expect(row.height, at(`row ${row.index} height`)).toBe(m.row);
            if (i > 0) expect(row.top - p.rows[i - 1].top, at(`row ${row.index} pitch`)).toBe(m.row);
        }
        // The band: two tiers, the group one tier tall, the covered leaves one tier, the uncovered
        // leaf (Notional) the band.
        expect(p.header.height, at('the band')).toBe(2 * m.header);
        expect(p.group.height, at('the group tier')).toBe(m.header);
        expect(p.leaves.map((leaf) => leaf.height), at('the leaves')).toEqual([m.header, m.header, 2 * m.header]);
        expect(p.rows[0].top, at('the first row starts under the band')).toBe(p.header.bottom);
        expect(p.padding, at('cell padding')).toBe(`${m.padding}px`);
        expect(p.font, at('font size')).toBe(`${m.font}px`);
        // The Selection's outline covers rows 1-3 of Book and Trader exactly, and the Focus its
        // top left cell: the overlay's arithmetic and the rows' paint are one number.
        expect(p.range, at('the Selection is painted')).not.toBeNull();
        expect({ left: p.range.left, top: p.range.top, right: p.range.right, bottom: p.range.bottom }, at('the Selection'))
            .toEqual({ left: p.from.left, top: p.from.top, right: p.to.right, bottom: p.to.bottom });
        expect(p.range.height, at('the Selection is three rows')).toBe(3 * m.row);
        expect({ left: p.focus.left, top: p.focus.top, width: p.focus.width, height: p.focus.height }, at('the Focus'))
            .toEqual({ left: p.from.left, top: p.from.top, width: p.from.width, height: m.row });
    }
});

// A document of its own, so the listener is on window before the grid attaches: the loop at attach
// counts as much as one after a density change, and the harness's console capture never sees it
// (Chrome raises it on window only). On WebAssembly the first gutter report, told from inside the
// observer's callback, rendered the gutter's strip there and looped on /density (2026-10-13). The
// resizes stay in this test's own context.
test.describe(() => {
    test.use({ freshDocument: true });
    test('CON-4 / ADR-0013: no ResizeObserver loop error from attach through density changes and window resizes @behaviour', async ({ page }) => {
        await page.addInitScript(() => {
            window.__exgridErrorEvents = [];
            window.addEventListener('error', (e) => window.__exgridErrorEvents.push(String(e.message)));
        });
        await page.goto('/density');
        await expect(grid(page).locator('.ex-row').first()).toBeVisible();

        const viewport = page.viewportSize();
        const sizes = [{ width: 900, height: 600 }, { width: 520, height: 420 }, viewport];
        for (const [step, name] of Object.keys(PRESETS).entries()) {
            await page.locator(`#density-${name}`).click();
            await expect.poll(() => grid(page).locator('.ex-row').first().evaluate((row) => row.getBoundingClientRect().height))
                .toBe(PRESETS[name].row);
            // A resize of the window between density changes: the Stretch grid's width follows it.
            if (step < sizes.length) {
                await page.setViewportSize(sizes[step]);
                await expect.poll(() => grid(page).evaluate((g, width) => Math.round(g.getBoundingClientRect().right) <= width, sizes[step].width))
                    .toBe(true);
            }
            await twoFrames(page);
        }
        await circuitQuiet();
        await twoFrames(page);
        expect(await page.evaluate(() => window.__exgridErrorEvents)).toEqual([]);
    });
});

test('a Visual Token set on an ancestor recolours the paint (UX-5, the paint half) @behaviour', async ({ page }) => {
    await open(page);
    const before = await grid(page).locator('.ex-header')
        .evaluate((el) => getComputedStyle(el).backgroundColor);

    await alterPage(page, () => {
        document.body.style.setProperty('--ex-header-background', 'rgb(200, 12, 12)');
        return () => document.body.style.removeProperty('--ex-header-background');
    });

    const after = await grid(page).locator('.ex-header')
        .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(after).toBe('rgb(200, 12, 12)');
    expect(after).not.toBe(before);
});

test('nothing inside the Viewport transitions or animates (UX-6) @behaviour', async ({ page }) => {
    await open(page);

    const offenders = await page.evaluate(() =>
        [...document.querySelectorAll('.ex-viewport, .ex-viewport *')]
            .map((el) => ({
                cls: el.className,
                transition: getComputedStyle(el).transitionProperty,
                duration: getComputedStyle(el).transitionDuration,
                animation: getComputedStyle(el).animationName,
            }))
            .filter((s) => s.animation !== 'none'
                || (s.transition !== 'none' && !/^0s(, 0s)*$/.test(s.duration))));
    expect(offenders).toEqual([]);
});

test('UX-7 / ADR-0027, ADR-0029: under forced colors every Cell State and Row Kind stays tellable without its background, on /cells @behaviour', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'Safari has no forced colours: Playwright answers the media query there, and nothing discards a ground');
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/cells');
    await expect(grid(page).locator('.ex-row').first()).toBeVisible();
    await expect(grid(page).locator('.ex-row-total')).toBeVisible();

    // What forced colors leave: the text's colour, weight, style and decoration, and the
    // outline. A background image is discarded, so it is not read — a state or a kind whose
    // only mark is its ground comes out the same as a plain cell here and fails.
    const looks = await grid(page).evaluate((g) => {
        const describe = (el) => {
            if (!el) return null;
            const s = getComputedStyle(el);
            return [s.color, s.fontWeight, s.fontStyle, s.outlineStyle, s.outlineColor, s.textDecorationLine].join('|');
        };
        const plain = ':not([class*=ex-state])';
        const detail = '.ex-row:not(.ex-row-group):not(.ex-row-total)';
        return {
            // The Cell States, on detail rows.
            normal: describe(g.querySelector(`${detail} .ex-cell${plain}`)),
            stale: describe(g.querySelector(`${detail} .ex-state-stale`)),
            missing: describe(g.querySelector(`${detail} .ex-state-missing`)),
            error: describe(g.querySelector(`${detail} .ex-state-error`)),
            modified: describe(g.querySelector(`${detail} .ex-state-modified`)),
            // The Row Kinds, each read on its Book cell, as the plain one above is.
            group: describe(g.querySelector(`.ex-row-group .ex-cell${plain}`)),
            total: describe(g.querySelector(`.ex-row-total .ex-cell${plain}`)),
            groupGround: g.querySelector('.ex-row-group .ex-cell') && getComputedStyle(g.querySelector('.ex-row-group .ex-cell')).backgroundImage,
        };
    });
    const { groupGround, ...kinds } = looks;
    // The forced-colors emulation took: the group row's tint, a background image, is gone. Every layer of the
    // cell's ground is `none`, the tint's and a Split Fill's (ADR-0490) alike.
    expect(groupGround.split(',').every((layer) => layer.trim() === 'none'),
        `the browser discards the group tint under forced colors: ${groupGround}`).toBe(true);
    // Every state and kind is on the page — none is passed for being absent — and no two look alike.
    for (const [name, look] of Object.entries(kinds)) {
        expect(look, `${name} is on /cells`).not.toBeNull();
    }
    const values = Object.values(kinds);
    expect(new Set(values).size, JSON.stringify(kinds, null, 1)).toBe(values.length);
});

// A cell's message as painted (ADR-0034's note of 2026-12-08, issue #579). /cells?messages=1 gives every cell in a
// state a sentence. Until the note, every message was painted in the error colour, so a description read as a Reject.
test('ED-17d / ADR-0034: an Error cell\'s message is painted in the error colour, and a Stale, a Missing or a Modified cell\'s as a description in the header\'s, on /cells @behaviour', async ({ page }) => {
    await page.goto('/cells?messages=1');
    const g = grid(page);
    await expect(g.locator('.ex-row').first()).toBeVisible();
    const detail = '.ex-row:not(.ex-row-group):not(.ex-row-total)';
    const message = g.locator('.ex-message');
    const sentences = {
        stale: 'As of the last close: this batch did not reach the book.',
        missing: 'No close of business figure was received.',
        error: 'The close of business figure failed its check.',
        modified: 'Overridden by the desk.',
    };
    // The pointer rests on a cell of each state in turn; each message is read once it is that cell's and the grid
    // has settled.
    const looks = {};
    for (const [state, sentence] of Object.entries(sentences)) {
        await g.locator(`${detail} .ex-state-${state}`).first().hover({ force: true });
        await expect(message).toHaveText(sentence);
        await settled(g);
        looks[state] = await message.evaluate((box) => {
            const s = getComputedStyle(box);
            return { text: s.color, line: `${s.outlineStyle} ${s.outlineColor}` };
        });
    }
    const { header, error } = await g.evaluate((root, rows) => ({
        header: getComputedStyle(root.querySelector('.ex-header')).color,
        error: getComputedStyle(root.querySelector(`${rows} .ex-state-error`)).color,
    }), detail);
    // The two looks can be told apart on this page: the header's text is not the error colour.
    expect(header).not.toBe(error);
    expect(looks.error, 'an Error cell\'s message, text and line, is the error colour its cell is painted in').toEqual({ text: error, line: `solid ${error}` });
    for (const state of ['stale', 'missing', 'modified']) {
        expect(looks[state].text, `a ${state} cell's message is the header's text`).toBe(header);
        expect(looks[state].line, `a ${state} cell's message has a line of its own, not the error's`).toMatch(/^solid /);
        expect(looks[state].line).not.toBe(`solid ${error}`);
    }
});

// Tone and Cell State on /tones (ticket 84): the page's theme sets the tone tokens on an element
// around the grid and leaves every Cell State at the grid's default. Rows: a gain 0, a loss 1, and
// a flat value 2, which has no tone. Columns: Book 0 (pinned), then one per state, every cell in
// it in that state.
const TONED = { gain: 0, loss: 1, flat: 2 };
const STATE_COLUMN = { normal: 1, stale: 2, error: 3, modified: 4 };

const rgbOf = (css) => css.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);

/** How far a painted pixel lies from every mix of a colour with the ground: 0 for anti-aliased
 * text in that colour, whatever its coverage. */
function offLine(pixel, ground, colour) {
    const towards = colour.map((v, i) => v - ground[i]);
    const from = pixel.map((v, i) => v - ground[i]);
    const along = towards.reduce((sum, v) => sum + v * v, 0);
    const coverage = Math.min(1, Math.max(0, from.reduce((sum, v, i) => sum + v * towards[i], 0) / along));
    return Math.hypot(...from.map((v, i) => v - coverage * towards[i]));
}

/** A cell's ground, in its left padding, and its most inked pixels — the farthest from that
 * ground — as painted, in device pixels. */
async function inkOf(page, locator, count = 6) {
    const box = await locator.boundingBox();
    const region = await painted(page, box);
    const ground = region.at(box.x + 2, box.y + box.height / 2);
    const pixels = [];
    for (let j = 0; j < Math.floor(box.height * region.scale); j++) {
        for (let i = 0; i < Math.floor(box.width * region.scale); i++) {
            pixels.push(region.at(box.x + (i + 0.5) / region.scale, box.y + (j + 0.5) / region.scale));
        }
    }
    const distance = (pixel) => pixel.reduce((sum, v, i) => sum + Math.abs(v - ground[i]), 0);
    return { ground, inked: pixels.sort((a, b) => distance(b) - distance(a)).slice(0, count) };
}

test('a toned Stale or Error cell paints in its state\'s colour under a theme that sets the tone tokens (ADR-0006, ADR-0029) @behaviour', async ({ page }) => {
    await page.goto('/tones');
    const cellAt = (row, column) => page.locator(`.ex-grid [id$='r${row}c${column}']`);
    await expect(cellAt(TONED.loss, STATE_COLUMN.error)).toHaveClass(/ex-tone-negative/);
    await expect(cellAt(TONED.gain, STATE_COLUMN.error)).toHaveClass(/ex-tone-positive/);
    await expect(cellAt(TONED.flat, STATE_COLUMN.error)).not.toHaveClass(/ex-tone-/);
    await page.mouse.move(0, 0);
    const colourOf = async (row, column) => rgbOf(await cellAt(row, column).evaluate((el) => getComputedStyle(el).color));

    // The theme is in effect: an ordinary gain and loss paint the tone's colours, not the text's.
    const text = await colourOf(TONED.flat, STATE_COLUMN.normal);
    const tones = { gain: await colourOf(TONED.gain, STATE_COLUMN.normal), loss: await colourOf(TONED.loss, STATE_COLUMN.normal) };
    expect(tones.gain, 'the theme paints a gain').not.toEqual(text);
    expect(tones.loss, 'the theme paints a loss').not.toEqual(text);

    for (const state of ['stale', 'error']) {
        // The state's own colour, on the flat value, where no tone competes with it.
        const own = await colourOf(TONED.flat, STATE_COLUMN[state]);
        expect(own, `${state} paints a colour of its own`).not.toEqual(text);
        for (const tone of ['gain', 'loss']) {
            const toned = cellAt(TONED[tone], STATE_COLUMN[state]);
            await expect(toned).toHaveClass(new RegExp(`ex-state-${state}`));
            expect(await colourOf(TONED[tone], STATE_COLUMN[state]), `a ${state} ${tone}, as the cascade resolved it`).toEqual(own);
            // And on the screen: its most inked pixels are the state's colour, not the tone's.
            const { ground, inked } = await inkOf(page, toned);
            for (const pixel of inked) {
                expect(offLine(pixel, ground, own) < offLine(pixel, ground, tones[tone]),
                    `a ${state} ${tone}: ${pixel} over ${ground} is the tone's ${tones[tone]}, not the state's ${own}`).toBe(true);
            }
        }
    }
    // The state's other marks stay with its colour: Stale's slant, Error's wavy underline.
    await expect(cellAt(TONED.loss, STATE_COLUMN.stale)).toHaveCSS('font-style', 'italic');
    await expect(cellAt(TONED.loss, STATE_COLUMN.error)).toHaveCSS('text-decoration-style', 'wavy');

    // Modified paints no colour of its own but a mark in the cell's top right corner, which no tone
    // touches: the same on a gain, a loss and a flat value, and absent from an ordinary cell.
    const corner = async (row, column) => {
        const box = await cellAt(row, column).boundingBox();
        const region = await painted(page, box);
        return region.at(box.x + box.width - 1.5, box.y + 1.5);
    };
    const mark = await corner(TONED.flat, STATE_COLUMN.modified);
    expect(sameColour(mark, await corner(TONED.flat, STATE_COLUMN.normal), 8), 'Modified paints its mark').toBe(false);
    for (const tone of ['gain', 'loss']) {
        expect(sameColour(await corner(TONED[tone], STATE_COLUMN.modified), mark, 1), `a modified ${tone} keeps the mark`).toBe(true);
    }
});

// The Modified mark (ADR-0029's fourth correction, 2026-10-07). It was an inset box-shadow, which
// drew a band along the whole top and right edges rather than a corner, and which a colour in its
// token — ExGrid.MudBlazor's — turned into no mark at all.
test('the Modified mark is a triangle in the top right corner alone, in the colour its token names (UX-20, ADR-0029, ADR-0006) @behaviour', async ({ page }) => {
    await page.goto('/tones');
    const cellAt = (row, column) => page.locator(`.ex-grid [id$='r${row}c${column}']`);
    await expect(cellAt(TONED.flat, STATE_COLUMN.modified)).toHaveClass(/ex-state-modified/);
    await page.mouse.move(0, 0);

    // Each spot read in the Modified cell and in the Normal cell of the same row, so a column rule,
    // the row's ground or a stripe is the same in both and only the mark can differ.
    const spots = {
        corner: (box) => [box.x + box.width - 1.5, box.y + 1.5],
        'top edge, halfway': (box) => [box.x + box.width / 2, box.y + 1.5],
        'right edge, halfway': (box) => [box.x + box.width - 1.5, box.y + box.height / 2],
        'below the triangle': (box) => [box.x + box.width - 1.5, box.y + 9],
        'left of the triangle': (box) => [box.x + box.width - 9, box.y + 1.5],
    };
    const read = async (column) => {
        const box = await cellAt(TONED.flat, column).boundingBox();
        const region = await painted(page, box);
        return Object.fromEntries(Object.entries(spots).map(([name, at]) => [name, region.at(...at(box))]));
    };
    const modified = await read(STATE_COLUMN.modified);
    const normal = await read(STATE_COLUMN.normal);
    expect(sameColour(modified.corner, normal.corner, 8), 'the corner carries the mark').toBe(false);
    for (const name of ['top edge, halfway', 'right edge, halfway', 'below the triangle', 'left of the triangle']) {
        expect(sameColour(modified[name], normal[name], 2), `${name}: ${modified[name]} against ${normal[name]}`).toBe(true);
    }

    // The token is a colour, as every Cell State token is, and the mark is painted in it. Set
    // above the grid, where a Wrapper's stylesheet sets it, and taken back as the test ends.
    await alterPage(page, () => {
        document.body.style.setProperty('--ex-state-modified-mark', 'rgb(0, 160, 0)');
        return () => document.body.style.removeProperty('--ex-state-modified-mark');
    });
    const box = await cellAt(TONED.flat, STATE_COLUMN.modified).boundingBox();
    const region = await painted(page, box);
    expect(sameColour(region.at(box.x + box.width - 1.5, box.y + 1.5), [0, 160, 0], 8), 'the mark takes its token\'s colour').toBe(true);

    // The mark's cell is its containing block at no specificity: a Pinned Column's cell that is
    // Modified stays sticky. Read in one synchronous step, so no render sees the class.
    const position = await page.evaluate(() => {
        const pinned = document.querySelector('.ex-grid .ex-cell.ex-pinned:not(.ex-state-modified)');
        pinned.classList.add('ex-state-modified');
        const value = getComputedStyle(pinned).position;
        pinned.classList.remove('ex-state-modified');
        return value;
    });
    expect(position).toBe('sticky');
});

// The Generated mark (ADR-0893): a value an AI wrote is told from one the user changed by the mark's shape, not by its colour
// alone. The star is 9px, a pixel in from the corner; each arm is about a pixel wide halfway out, so what lies between two arms
// is the cell's ground, which a triangle, a square or a disc in that corner would cover.
test('the Generated mark is a four-pointed star in the top right corner, in the colour its token names (UX-20, ADR-0893) @behaviour', async ({ page }) => {
    await page.goto('/board-asked');
    const list = page.locator(`[data-ex-view="list"]`);
    const team = (id) => list.locator('.ex-viewport [role=row]').filter({ has: page.getByText(id, { exact: true }) }).locator('[aria-colindex="3"]');
    await list.getByRole('button', { name: 'Have the AI fill in Team' }).click();
    await page.locator('#answer').click();
    await expect(team('C-1')).toHaveClass(/ex-state-generated/);
    await expect(team('C-5')).not.toHaveClass(/ex-state-/);
    // Out of the cells, so that no row is painted as the pointer's.
    await page.mouse.move(0, 0);
    await alterPage(page, () => {
        document.body.style.setProperty('--ex-state-generated-mark', 'rgb(0, 160, 0)');
        return () => document.body.style.removeProperty('--ex-state-generated-mark');
    });

    const centre = (box) => [box.x + box.width - 5.5, box.y + 5.5];
    const from = (dx, dy) => (box) => { const [x, y] = centre(box); return [x + dx, y + dy]; };
    const star = { centre: from(0, 0), 'the arm up': from(0, -2), 'the arm right': from(2, 0), 'the arm down': from(0, 2), 'the arm left': from(-2, 0) };
    const ground = {
        'between up and right': from(3, -3), 'between right and down': from(3, 3), 'between down and left': from(-3, 3), 'between left and up': from(-3, -3),
        'the top edge, halfway': (box) => [box.x + box.width / 2, box.y + 1.5],
        'the right edge, halfway': (box) => [box.x + box.width - 1.5, box.y + box.height / 2],
    };
    // The same spots of a cell nobody has filled in, so that the column's rule is in both and only the mark can differ.
    const read = async (id, spots) => {
        const box = await team(id).boundingBox();
        const region = await painted(page, box);
        return Object.fromEntries(Object.entries(spots).map(([name, at]) => [name, region.at(...at(box))]));
    };
    const [marked, beside, plain] = [await read('C-1', star), await read('C-1', ground), await read('C-5', { ...star, ...ground })];
    expect(sameColour(marked.centre, [0, 160, 0], 8), `the centre takes its token's colour: ${marked.centre}`).toBe(true);
    // An arm is narrower than a pixel at its edges, so it is judged by being green, not by the token's exact colour.
    for (const name of Object.keys(star)) expect(sameColour(marked[name], plain[name], 60), `${name}: ${marked[name]} against ${plain[name]}`).toBe(false);
    for (const name of Object.keys(ground)) expect(sameColour(beside[name], plain[name], 2), `${name}: ${beside[name]} against ${plain[name]}`).toBe(true);
});

test('under a dark scheme the untouched grid stays readable (UX-8) @behaviour', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await open(page);

    const contrast = await page.evaluate(() => {
        const cell = document.querySelector('.ex-cell');
        const s = getComputedStyle(cell);
        const parse = (c) => c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
        const luminance = ([r, g, b]) => {
            const f = (v) => {
                v /= 255;
                return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
            };
            return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
        };
        const text = luminance(parse(s.color));
        const ground = luminance(parse(getComputedStyle(document.querySelector('.ex-grid')).backgroundColor));
        const ratio = (Math.max(text, ground) + 0.05) / (Math.min(text, ground) + 0.05);
        return { ratio, color: s.color };
    });
    expect(contrast.ratio, JSON.stringify(contrast)).toBeGreaterThanOrEqual(4.5);
});

test('inside an RTL ancestor the grid stays an LTR island (DIR-2) @behaviour', async ({ page }) => {
    await open(page);
    // The grid's parent is #app on WebAssembly and body on the Server host, neither of which
    // leaving the page clears: alterPage puts the direction back as the test ends (ADR-0056).
    await alterPage(page, () => {
        const parent = document.querySelector('.ex-grid').parentElement;
        const was = parent.getAttribute('dir');
        parent.setAttribute('dir', 'rtl');
        return () => (was === null ? parent.removeAttribute('dir') : parent.setAttribute('dir', was));
    });

    // The overlay still lands on its cell to within a pixel.
    await grid(page).locator("[id$='r1c1']").click({ force: true });
    // On a Server circuit the Focus is painted a round trip after the click.
    await expectActiveDescendant(grid(page), /r1c1$/);
    const alignment = await page.evaluate(() => {
        const g = document.querySelector('.ex-grid');
        const cell = g.querySelector("[id$='r1c1']");
        const focus = [...g.querySelectorAll('.ex-focus')]
            .map((el) => el.getBoundingClientRect())
            .find((r) => r.width > 0);
        const c = cell.getBoundingClientRect();
        return { dx: Math.abs(focus.left - c.left), dy: Math.abs(focus.top - c.top) };
    });
    expect(alignment.dx).toBeLessThanOrEqual(1);
    expect(alignment.dy).toBeLessThanOrEqual(1);

    // Columns still flow left to right: the first header starts left of the second.
    const headers = await page.evaluate(() =>
        [...document.querySelectorAll('.ex-grid .ex-header-cell')].slice(0, 2)
            .map((el) => el.getBoundingClientRect().left));
    expect(headers[0]).toBeLessThan(headers[1]);
});

// How far a letter's box may reach into the next one's: WebKit answers it in whole pixels, Chromium within half of one.
const LETTER_PX = 1;

/** The Arabic Trader on /features — عمر, three letters — read where it is painted: its cell's
 * box, the Trader header's, and each letter's box in logical order, from the text itself. */
function arabicLayout(page) {
    return grid(page).evaluate((g) => {
        const cell = [...g.querySelectorAll('.ex-cell')].find((el) => el.textContent.trim() === 'عمر');
        const header = [...g.querySelectorAll('.ex-header-cell')].find((el) => el.textContent.trim() === 'Trader');
        const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
        let text;
        while ((text = walker.nextNode()) && !text.data.includes('ع'));
        const start = text.data.indexOf('ع');
        const letters = [0, 1, 2].map((i) => {
            const range = document.createRange();
            range.setStart(text, start + i);
            range.setEnd(text, start + i + 1);
            const r = range.getBoundingClientRect();
            return { left: r.left, right: r.right };
        });
        const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, width: r.width }; };
        return { id: cell.id, cell: box(cell), header: box(header), letters, direction: getComputedStyle(cell).direction };
    });
}

test('DIR-3 / ADR-0031: an Arabic value reads right to left inside its cell, and the cell does not move, under an RTL page @behaviour', async ({ page }) => {
    await open(page);
    const before = await arabicLayout(page);

    await alterPage(page, () => {
        const parent = document.querySelector('.ex-grid').parentElement;
        const was = parent.getAttribute('dir');
        parent.setAttribute('dir', 'rtl');
        return () => (was === null ? parent.removeAttribute('dir') : parent.setAttribute('dir', was));
    });
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector('.ex-grid').parentElement).direction))
        .toBe('rtl');
    const after = await arabicLayout(page);

    for (const [when, layout] of [['in an LTR page', before], ['in an RTL page', after]]) {
        // The cell is an LTR cell: the grid is an island (ADR-0031).
        expect(layout.direction, when).toBe('ltr');
        // The value reads right to left: its first letter, ع, stands rightmost, its last, ر,
        // leftmost — the bidi algorithm inside an LTR context, as Excel shows it.
        const [first, second, third] = layout.letters;
        expect(first.left, `${when}: ع stands right of م`).toBeGreaterThanOrEqual(second.right - LETTER_PX);
        expect(second.left, `${when}: م stands right of ر`).toBeGreaterThanOrEqual(third.right - LETTER_PX);
        // Every letter is inside its cell.
        for (const letter of layout.letters) {
            expect(letter.left, when).toBeGreaterThanOrEqual(layout.cell.left);
            expect(letter.right, when).toBeLessThanOrEqual(layout.cell.right);
        }
        // The cell stands under its own column's header.
        expect(layout.cell.left, `${when}: the cell is under Trader`).toBe(layout.header.left);
        expect(layout.cell.width, when).toBe(layout.header.width);
    }
    // And the RTL page moved neither the cell nor its letters.
    expect(after.id).toBe(before.id);
    expect(after.cell).toEqual(before.cell);
    expect(after.letters).toEqual(before.letters);
});

test('a Header Group label is centred, and nothing aligns it vertically (HG-13, ADR-0032) @behaviour', async ({ page }) => {
    await open(page);
    await expect(grid(page).locator('.ex-header-group').first()).toBeVisible();
    await circuitQuiet();
    await settled(grid(page));

    // The band is built again whenever the header is painted, so a rectangle a locator resolved may be
    // out of the document by the time it is read, where every computed property reads "" (seen on
    // CI's Edge, Server host). The rectangle standing is found and read in one operation.
    const painted = await grid(page).evaluate((root) => {
        const style = getComputedStyle(root.querySelector('.ex-header-group'));
        return { textAlign: style.textAlign, verticalAlign: style.verticalAlign };
    });

    expect(painted.textAlign).toBe('center');
    // The other half of HG-13 is the absence of a knob, which the layer-1 surface test
    // holds; what a browser can say is that nothing is being aligned vertically here —
    // the row height is fixed (ADR-0013), so the option would have nothing to do.
    expect(painted.verticalAlign).toBe('baseline');
});

test("the editor's box is exactly the cell's (ED-9) @behaviour", async ({ page }) => {
    await open(page);
    await grid(page).locator("[id$='r0c1']").click({ force: true });
    await page.keyboard.press('F2');
    // Painted by the render F2 asked for — a round trip away on the Server host.
    await expect(grid(page).locator('.ex-editor')).toHaveCount(1);

    const boxes = await page.evaluate(() => {
        const g = document.querySelector('.ex-grid');
        const cell = g.querySelector("[id$='r0c1']").getBoundingClientRect();
        const editor = g.querySelector('.ex-editor').getBoundingClientRect();
        return { cell, editor };
    });
    expect(Math.abs(boxes.editor.left - boxes.cell.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(boxes.editor.top - boxes.cell.top)).toBeLessThanOrEqual(1);
    expect(Math.abs(boxes.editor.width - boxes.cell.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(boxes.editor.height - boxes.cell.height)).toBeLessThanOrEqual(1);
    await page.keyboard.press('Escape');
});

test('the pointer leaving the grid stops the auto-scroll (SL-14/SL-15) @behaviour', async ({ page }) => {
    await open(page);
    const g = grid(page);
    const box = await g.locator('.ex-scroller').boundingBox();

    // Drag from a top cell into the bottom band and hold. The drag's move handler arrives with
    // the render that answered the press (ADR-0008): on a circuit a move made before it is not
    // heard, and a pointer then held still in the band scrolls nothing (CI, Server host, chrome,
    // 2026-10-02). So the drag moves once the host has said all it will about the press.
    await page.mouse.move(box.x + 60, box.y + 60);
    await page.mouse.down();
    await circuitQuiet();
    await page.mouse.move(box.x + 60, box.y + box.height - 6, { steps: 4 });
    await expect.poll(() => g.locator('.ex-scroller').evaluate((el) => el.scrollTop)).toBeGreaterThan(0);

    // Leave the grid with the button still down: the scroll stops where it was.
    await page.mouse.move(box.x + 60, box.y + box.height + 200, { steps: 4 });
    // The scroll may still step until the host has heard the pointer leave: read where it stopped
    // once the host has said all it will.
    await circuitQuiet();
    const atLeave = await g.locator('.ex-scroller').evaluate((el) => el.scrollTop);
    // spec-lint: fixed-wait: the pointer's leaving is no input the gate takes, and the band's steps run on the script's own timer, which the Settled Mark does not cover (ADR-0220, As built); nothing marks that no further step will come
    await page.waitForTimeout(800);
    const afterWait = await g.locator('.ex-scroller').evaluate((el) => el.scrollTop);
    expect(afterWait, 'no runaway scroll after the pointer left (SL-14)').toBe(atLeave);

    // Return with the button released: the drag is over and stays over.
    await page.mouse.up();
    await page.mouse.move(box.x + 60, box.y + box.height - 6);
    await circuitQuiet();
    // spec-lint: fixed-wait: the pointer's return with the button up is no input the gate takes, and the band's steps run on the script's own timer, which the Settled Mark does not cover (ADR-0220, As built); nothing marks that no scroll will start
    await page.waitForTimeout(400);
    expect(await g.locator('.ex-scroller').evaluate((el) => el.scrollTop)).toBe(afterWait);
});

// The same leaving made at machine speed, before the press is answered: the drag's moves are held
// behind the press and handed on at its turn, and the leaving with them, after the last. Handed on
// ahead of them, it stopped nothing, and the move in the band armed a scroll that never ended
// (WB-13, Server host, CI, 2026-10-21).
test('a drag that leaves the grid before its press is answered stops the auto-scroll at its turn (SL-14, ADR-0240) @blazor', async ({ page }) => {
    await open(page);
    const g = grid(page);
    const box = await g.locator('.ex-scroller').boundingBox();

    // On a circuit the host's answers are held across the gesture, so every move and the leaving
    // are made while the press is unanswered, however fast the browser takes them (ADR-0220).
    await holdAnswers(true);
    await page.mouse.move(box.x + 60, box.y + 60);
    await page.mouse.down();
    await page.mouse.move(box.x + 60, box.y + box.height - 6, { steps: 4 });
    await page.mouse.move(box.x + 60, box.y + box.height + 200, { steps: 4 });
    await page.mouse.up();
    await holdAnswers(false);
    await settled(g);
    await circuitQuiet();

    // Stopped by the leaving within a step or two of the move in the band: far short of a page, where
    // a scroll nothing stopped runs on to the last row.
    const { atRest, page: onePage } = await g.locator('.ex-scroller')
        .evaluate((el) => ({ atRest: el.scrollTop, page: el.clientHeight }));
    expect(atRest, 'the scroll stopped when the pointer left (SL-14)').toBeLessThan(onePage);
    // spec-lint: fixed-wait: the band's steps run on the core's own timer, which the Settled Mark does not cover (ADR-0220, As built); nothing marks that no further step will come
    await page.waitForTimeout(800);
    expect(await g.locator('.ex-scroller').evaluate((el) => el.scrollTop), 'no runaway scroll after the pointer left (SL-14)')
        .toBe(atRest);
});

test('the Blazor error UI never appears (CON-5) @blazor', async ({ page }) => {
    await open(page);
    const display = await page.locator('#blazor-error-ui')
        .evaluate((el) => getComputedStyle(el).display);
    expect(display).toBe('none');
});

// ---------------------------------------------------------------------------------------------
// UX-4 (ADR-0029): the classes the core paints under its root are exactly ADR-0029's — the stable
// table, the internal list with what later ADRs entered in either there, and the internal names,
// prefixes and families its section of 2026-10-11 lists. Transcribed from the ADR, never from the
// stylesheet or the markup: a class the grid paints that nothing names is one a Wrapper could take
// for a contract, or one no decision ever made, and it fails the walk by name.

/** ADR-0029's stable table, with the entries added there by ADR-0043, ADR-0050/0051, ADR-0052,
 * ADR-0068 and ADR-0125. */
const STABLE_CLASSES = [
    'ex-grid', 'ex-loading',
    'ex-header', 'ex-header-cell', 'ex-header-group',
    'ex-align-left', 'ex-align-center', 'ex-align-right',
    'ex-row', 'ex-placeholder', 'ex-row-group', 'ex-row-total', 'ex-row-stripe',
    'ex-cell', 'ex-cell-numeric', 'ex-pinned',
    'ex-state-stale', 'ex-state-missing', 'ex-state-error', 'ex-state-modified', 'ex-state-generated',
    'ex-tone-positive', 'ex-tone-negative',
    'ex-formula-bar-borrowed', 'ex-changed',
    'ex-range', 'ex-focus',
    'ex-action', 'ex-interactive', 'ex-action-chosen',
    'ex-mark', 'ex-mark-all',
    'ex-editor', 'ex-editing',
    'ex-resize-guide', 'ex-drop-indicator',
    'ex-row-heading', 'ex-headings-corner', 'ex-formula-bar', 'ex-name-box', 'ex-fill-handle',
    'ex-size-tip',
];

/** ADR-0029's internal list, with the entries added there by ADR-0050/0051, ADR-0057, ADR-0058,
 * ADR-0130, ADR-0170 and ADR-0008 (2026-10-12 and 2026-10-13). */
const INTERNAL_CLASSES = [
    'ex-scroller', 'ex-spacer', 'ex-viewport', 'ex-gap', 'ex-selection', 'ex-selection-pinned',
    'ex-header-groups-pinned', 'ex-focus-row', 'ex-pager', 'ex-status', 'ex-mark-count',
    'ex-resize-grip', 'ex-menu-button', 'ex-popover', 'ex-popover-list', 'ex-popover-actions',
    'ex-editor-pinned', 'ex-announce',
    'ex-summary', 'ex-summary-figure', 'ex-summary-pending', 'ex-summary-declined',
    'ex-summary-menu', 'ex-summary-menu-item', 'ex-summary-menu-shown', 'ex-summary-menu-tick',
    'ex-formula-bar-text', 'ex-name-box-form', 'ex-fill-target',
    'ex-completion', 'ex-completion-list', 'ex-completion-item', 'ex-completion-selected', 'ex-completion-hint',
    'ex-point', 'ex-range-single',
    'ex-reference-outline', ...[1, 2, 3, 4, 5, 6, 7].map((n) => `ex-reference-${n}`),
    'ex-reference-text', 'ex-reference-text-line', 'ex-reference-text-cell', 'ex-reference-text-bar',
    'ex-reference-text-shown', 'ex-reference-pointed',
    'ex-pointed-at', 'ex-point-dashes',
    'ex-copied-range',
    // ADR-0029, "The classes UX-4's walk found unnamed" (2026-10-11): internal, every one.
    'ex-ceiling-probe', 'ex-focus-wrap', 'ex-hashes', 'ex-hover-row', 'ex-message', 'ex-select-all', 'ex-wrapped', 'ex-editor-lines',
    'ex-value-list', 'ex-mark-result', 'ex-editor-away', 'ex-point-on-reference',
    'ex-key-field', 'ex-key-field-layer', 'ex-key-field-held', 'ex-key-field-composing',
    // The same section: the selection's tint and the pinned shade layer (ADR-0206).
    'ex-range-tint', 'ex-shade-pinned',
    // The Focus among several ranges (ADR-0008 of 2026-10-12, entered in ADR-0029).
    'ex-focus-among-ranges',
    // The Heading Mark (ADR-0008 of 2026-10-13, entered in ADR-0029): each box, the edge its line is
    // on, the header band's pinned layer and the Row Headings' layer.
    'ex-heading-mark', 'ex-heading-mark-column', 'ex-heading-mark-row', 'ex-heading-marks-pinned', 'ex-heading-marks-rows',
    'ex-heading-marked', 'ex-heading-whole', 'ex-heading-state', 'ex-headings-corner-marked',
    // A Blazor Chrome's Razor fragment, moved into its slot (ADR-0410), and a paste waiting for its answer (ADR-0240
    // section 12), both entered in ADR-0029.
    'ex-razor-slot', 'ex-pasting',
    // A Reference Outline's grips (ADR-0480, entered in ADR-0029): each edge's strip and corner's square.
    'ex-reference-grip', 'ex-reference-square',
    ...['top', 'bottom', 'left', 'right', 'topLeft', 'topRight', 'bottomLeft', 'bottomRight'].map((kind) => `ex-reference-grip-${kind}`),
    // The Focus column band (ADR-0008 of 2026-11-03, entered in ADR-0029).
    'ex-focus-column',
    // A compact header's Header Box where the column has no menu button (ADR-0500, entered in ADR-0029).
    'ex-header-state',
    // An error's message, told from a description (ADR-0034 of 2026-12-08, entered in ADR-0029).
    'ex-message-error',
    // The Grid Element and the rowgroup boxes it owns (ADR-0610, entered in ADR-0029).
    'ex-table', 'ex-rows',
    // A heading beside rows or columns left out (ADR-0731, entered in ADR-0029).
    'ex-heading-gap-before', 'ex-heading-gap-after',
    // The edge between two Row Headings that sets a height (ADR-0871, entered in ADR-0029).
    'ex-row-resize-grip', 'ex-row-resize-guide',
    // A cell with a vertical alignment, and the Reference Text of an editor of lines (ADR-0873, entered in ADR-0029).
    'ex-placed', 'ex-reference-text-lines',
    // A text that runs over the empty cells beside it (ADR-0874, entered in ADR-0029).
    'ex-overhang', 'ex-overhang-edited', 'ex-overhung', 'ex-overhung-on',
    // A Row Panel (ADR-0876, entered in ADR-0029).
    'ex-row-panel', 'ex-row-panel-slot', 'ex-row-panel-empty',
    // The painted cells of a Merged Cell and its text (ADR-0877, entered in ADR-0029).
    'ex-merged', 'ex-merged-on', 'ex-merged-down', 'ex-merged-rows', 'ex-merged-lines', 'ex-merged-text', 'ex-merged-drawing',
    // The cells of a Value Run (ADR-0878, entered in ADR-0029).
    'ex-repeated', 'ex-repeated-on',
];

/** The same section's prefixes: every popover part not named above, and every part of Find. */
const INTERNAL_PREFIXES = ['ex-popover-', 'ex-find-'];

/** And its families, generated from a Sheet's document data: the Fill, the Font and the Border
 * sides (a side, a style and a colour), each named by its colour as six hex digits; and a Split
 * Fill, named by its two colours, upper-left then lower-right (ADR-0490). */
const INTERNAL_FAMILIES = [
    /^ex-lined$/,
    /^ex-fill-[0-9a-f]{6}$/,
    /^ex-fill-[0-9a-f]{6}-[0-9a-f]{6}$/,
    /^ex-font-(x|[0-9a-f]{6})b?i?u?s?$/,
    /^ex-l[trbl]-[a-z]+-[0-9a-f]{6}$/,
];

const NAMED_CLASSES = new Set([...STABLE_CLASSES, ...INTERNAL_CLASSES]);

/** Whether ADR-0029 names a class: in the stable table, by an internal name, by an internal
 * prefix, or as one of the internal families. */
const named = (name) => NAMED_CLASSES.has(name)
    || INTERNAL_PREFIXES.some((prefix) => name.startsWith(prefix))
    || INTERNAL_FAMILIES.some((family) => family.test(name));

/**
 * Notes every class worn under a grid root from now until the test ends, the root's own
 * included, each with where it was first seen: a MutationObserver on the body, so a class that
 * comes and goes — a Placeholder, a guide held during a drag, a popover — is caught as it is
 * painted, without a wait. A class outside the grid's namespace counts only outside a cell: a
 * Template Column's markup is the Consumer's (ADR-0020). Through alterPage, which takes the
 * observer and its record off as the test ends (ADR-0056).
 */
async function watchClassesWorn(page) {
    await alterPage(page, () => {
        const worn = new Map();
        const note = (element) => {
            if (!(element instanceof Element) || !element.closest('.ex-grid')) {
                return;
            }
            const inCell = element.closest('.ex-cell') !== null;
            for (const name of element.classList) {
                if ((name.startsWith('ex-') || !inCell) && !worn.has(name)) {
                    worn.set(name, `${element.tagName.toLowerCase()} on ${location.pathname}${location.search}`);
                }
            }
        };
        const walk = (node) => {
            if (node instanceof Element) {
                note(node);
                node.querySelectorAll('*').forEach(note);
            }
        };
        const observer = new MutationObserver((records) => {
            for (const record of records) {
                if (record.type === 'attributes') {
                    note(record.target);
                } else {
                    record.addedNodes.forEach(walk);
                }
            }
        });
        observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
        document.querySelectorAll('.ex-grid').forEach(walk);
        window.__exClassesWorn = worn;
        return () => {
            observer.disconnect();
            delete window.__exClassesWorn;
        };
    });
}

test('every class under the root is one ADR-0029 names, stable or internal (UX-4) @behaviour', async ({ page, context }) => {
    test.setTimeout(180_000);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const at = (row, column, n = 0) => page.locator('.ex-grid').nth(n).locator(`[id$='r${row}c${column}']`);

    // /features: the editable, source-bound grid with Header Groups, a Focus band and the
    // clipboard. Watched from its first paint.
    await open(page);
    await watchClassesWorn(page);
    const features = grid(page);
    // A range, copied: its dashes stand while the clipboard holds it (ADR-0170). Only a browser
    // with the clipboardchange event draws them — Chrome and Edge from 143 — and the grid asks the
    // browser as below. An older build, Playwright's own Chromium among them, draws none: the walk
    // says so in an annotation and goes on without them, and the installed Chrome and Edge reach
    // them.
    const clipboardWatched = await page.evaluate(() => typeof globalThis.ClipboardChangeEvent === 'function'
        && typeof navigator.clipboard?.addEventListener === 'function');
    await at(0, 1).click({ force: true });
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('ControlOrMeta+C');
    if (clipboardWatched) {
        await expect(features.locator('.ex-copied-range')).not.toHaveCount(0);
    } else {
        test.info().annotations.push({
            type: 'UX-4: not reached',
            description: `ex-copied-range: this browser (${context.browser()?.version() ?? 'unknown'}) has no clipboardchange event, so the grid draws no Copied Range (ADR-0170)`,
        });
    }
    // A second range beside it, two cells wide: a range of one cell is painted as the Focus
    // alone, with no ex-range of its own. The Focus now stands among several ranges.
    await at(3, 2).click({ force: true, modifiers: ['ControlOrMeta'] });
    await page.keyboard.press('Shift+ArrowRight');
    await expect(features.locator('.ex-range')).toHaveCount(2);
    await expect(features.locator('.ex-focus-among-ranges')).toHaveCount(1);
    // The Cell Editor, typed into, and left.
    await at(0, 1).click({ force: true });
    await page.keyboard.type('X');
    await expect(features.locator('input.ex-editor')).toHaveValue('X');
    await expect(features).toHaveClass(/\bex-editing\b/);
    await page.keyboard.press('Escape');
    await expect(features.locator('input.ex-editor')).toHaveCount(0);
    // A flagged value and its message on the Focus (ADR-0034).
    await at(0, 2).click({ force: true });
    await page.keyboard.type('-5');
    await page.keyboard.press('Enter');
    await expect(at(0, 2)).toHaveClass(/ex-state-error/);
    await at(0, 2).click({ force: true });
    await expect(features.locator('.ex-message')).toHaveCount(1);
    // The Context Menu, the column menu and the find panel, each opened and closed.
    await at(0, 1).click({ button: 'right', force: true });
    await expect(features.locator('[role=menu]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(features.locator('[role=menu]')).toHaveCount(0);
    await features.locator('.ex-menu-button').first().click();
    await expect(features.locator('.ex-popover')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(features.locator('.ex-popover')).toHaveCount(0);
    await at(0, 0).click({ force: true });
    await page.keyboard.press('ControlOrMeta+f');
    await expect(features.locator('.ex-popover-find')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(features.locator('.ex-popover-find')).toHaveCount(0);
    // A resize held on its guide, and a header held over its drop indicator (gestures.spec.mjs).
    const trader = await features.locator('.ex-header-cell').nth(1).boundingBox();
    await page.mouse.move(trader.x + trader.width - 2, trader.y + trader.height - 10);
    await page.mouse.down();
    await page.mouse.move(trader.x + trader.width + 38, trader.y + trader.height - 10, { steps: 4 });
    await expect(features.locator('.ex-resize-guide')).toBeVisible();
    await page.mouse.up();
    // spec-lint: early-read: only the header band's left and top are used, which a column's resize does not move
    const header = await features.locator('.ex-header').boundingBox();
    await page.mouse.move(header.x + 55, header.y + 42);
    await page.mouse.down();
    await page.mouse.move(header.x + 600, header.y + 42, { steps: 8 });
    await expect(features.locator('.ex-drop-indicator')).toBeVisible();
    await page.mouse.up();

    // /cells: Cell States, Row Kinds, a pinned column, Templates and Actions; Space enters a cell
    // with several actions and one is chosen (ADR-0037).
    await page.goto('/cells');
    const cells = grid(page);
    await expect(cells.locator('.ex-row').first()).toBeVisible();
    await at(0, 0).click({ force: true });
    for (let i = 0; i < 6; i++) {
        await page.keyboard.press('ArrowRight');
    }
    await expect(gridElement(cells)).toHaveAttribute('aria-activedescendant', /r0c6$/);
    await page.keyboard.press(' ');
    await expect(cells.locator('.ex-action-chosen')).toHaveCount(1);
    await page.keyboard.press('Escape');

    // /tones: a gain and a loss; /stripes: the stripes and the hover band.
    await page.goto('/tones');
    await expect(grid(page).locator('.ex-tone-negative').first()).toBeAttached();
    await page.goto('/stripes');
    await expect(grid(page).locator('.ex-row-stripe').first()).toBeAttached();
    await at(2, 1).hover({ force: true });
    await expect(grid(page).locator('.ex-hover-row').first()).toBeAttached();
    await page.mouse.move(0, 0);

    // /marks: the Mark Column and its header.
    await page.goto('/marks');
    await expect(grid(page).locator('.ex-mark-all')).toBeAttached({ timeout: 15_000 });

    // /appearance: a Consumer's Fills, Fonts and Borders, painted as the core's own classes.
    await page.goto('/appearance');
    await expect(page.locator("#appearance-borders .ex-grid [id$='r0c0']")).toHaveText('Hair');

    // /sheet: the Headings, the Formula Bar and its Name Box, the fill handle, completion, and a
    // Formula's Reference Outlines and coloured text (ADR-0050/0051/0057).
    await openSheet(page);
    const sheetGrid = sheet(page);
    await pressSheetCell(sheetGrid, 'F2');
    await expect(sheetGrid.locator('.ex-fill-handle')).toBeAttached();
    await page.keyboard.type('=SU');
    await expect(sheetGrid.locator('.ex-completion')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(sheetEditor(sheetGrid)).toHaveCount(0);
    await pressSheetCell(sheetGrid, 'F2');
    await page.keyboard.type('=A1+B2:C3');
    await expect(sheetGrid.locator('.ex-reference-outline')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(sheetEditor(sheetGrid)).toHaveCount(0);

    // D1: the whole-axis shade and all-selected corner are distinct internal states.
    await sheetGrid.locator('.ex-headings-corner').click({ force: true });
    await expect(sheetGrid.locator('.ex-headings-corner-marked')).toHaveCount(1);
    await expect(sheetGrid.locator('.ex-heading-state.ex-heading-whole').first()).toBeAttached();

    const worn = new Map(await page.evaluate(() => [...window.__exClassesWorn]));
    // The walk reached what it set out to: a list that stopped exercising a state would pass
    // while checking nothing. What it does not put on — Placeholder rows, the pager, the Size Tip,
    // the change mark, and a loading grid, met only in passing — is named in the README.
    const reached = ['ex-grid', 'ex-header', 'ex-header-cell', 'ex-header-group', 'ex-row', 'ex-cell',
        'ex-cell-numeric', 'ex-pinned', 'ex-state-error', 'ex-state-stale', 'ex-state-missing', 'ex-state-modified',
        'ex-row-group', 'ex-row-total', 'ex-row-stripe', 'ex-tone-negative', 'ex-tone-positive', 'ex-status', 'ex-range', 'ex-focus', 'ex-focus-among-ranges', 'ex-editor', 'ex-editing', 'ex-action', 'ex-action-chosen',
        'ex-mark', 'ex-mark-all', 'ex-resize-guide', 'ex-drop-indicator', 'ex-row-heading', 'ex-headings-corner',
        'ex-formula-bar', 'ex-name-box', 'ex-fill-handle', 'ex-popover', ...(clipboardWatched ? ['ex-copied-range'] : []),
        'ex-completion', 'ex-reference-outline', 'ex-reference-grip', 'ex-reference-square',
        'ex-heading-mark', 'ex-heading-mark-column', 'ex-heading-mark-row', 'ex-heading-marks-pinned', 'ex-heading-marks-rows',
        'ex-heading-marked', 'ex-heading-whole', 'ex-heading-state', 'ex-headings-corner-marked'];
    expect(reached.filter((name) => !worn.has(name)), 'states the walk set out to reach and did not').toEqual([]);

    // Each kind of name the section lists was met, so none of them is a pattern that matches nothing.
    const met = (test) => [...worn.keys()].some(test);
    expect({
        prefixes: INTERNAL_PREFIXES.filter((prefix) => !met((name) => name.startsWith(prefix) && !NAMED_CLASSES.has(name))),
        families: INTERNAL_FAMILIES.filter((family) => !met((name) => family.test(name))).map(String),
    }, 'internal prefixes and families the walk never met').toEqual({ prefixes: [], families: [] });

    const unnamed = [...worn].filter(([name]) => !named(name)).map(([name, where]) => `${name} (${where})`).sort();
    expect(unnamed, 'classes painted under the root that ADR-0029 names nowhere').toEqual([]);
});

