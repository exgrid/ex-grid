import fs from 'node:fs';
import { alterPage, test, expect, ownContext, twoFrames } from './fixtures.mjs';
import { BASE_URL } from './hosting.mjs';
import { exactColour, painted, paints } from './pixels.mjs';

// ExChart's 3D surface on /surface (tickets 30-34): five deltas by eight tenors, with a hole at
// 25C 5Y. The page keeps the view and the slice, and writes the last event raised under the surface
// (ADR-0272).

const surface = (page) => page.locator('#vol .ex-chart-surface');
const box = (page) => surface(page).locator('.ex-chart-surface-box');
const events = (page) => page.locator('#surface-events');

test.beforeEach(async ({ page }) => {
    await page.goto('/surface');
    await expect(box(page).locator('polygon.ex-chart-surface-face')).not.toHaveCount(0);
    await expect(surface(page)).not.toHaveAttribute('aria-busy', 'true');
    await page.mouse.move(0, 0);
});

/** The page point of a grid point's dot, as the 3D entry drew it, in the surface of `at`. */
async function dot(page, index, at = box(page)) {
    const circle = at.locator(`circle.ex-chart-surface-point[data-ex-node="${index}"]`);
    const frame = await at.boundingBox();
    const cx = Number(await circle.getAttribute('cx'));
    const cy = Number(await circle.getAttribute('cy'));
    return [frame.x + cx, frame.y + cy];
}

test('CH-7, ADR-0274: a missing value is a hole: its point is not drawn, nor the four faces round it @behaviour', async ({ page }) => {
    await expect(box(page).locator('circle.ex-chart-surface-point')).toHaveCount(5 * 8 - 1);
    await expect(box(page).locator('polygon.ex-chart-surface-face')).toHaveCount(4 * 7 - 4);
    await expect(box(page)).toHaveAttribute('aria-label', /with 1 hole where the data has no value\. Lowest 10\.34% at /);
});

test('ADR-0274: the tooltip names the grid point nearest the pointer, each value through its format @behaviour', async ({ page }) => {
    const [x, y] = await dot(page, 0);
    await page.mouse.move(x + 2, y + 1);
    const tooltip = surface(page).locator('.ex-chart-surface-tooltip');
    await expect(tooltip.locator('.ex-chart-tooltip-value')).toHaveText(['10P', '1W', /^\d+\.\d{2}%$/]);
    await page.mouse.move(0, 0);
    await expect(tooltip).toHaveCount(0);
});

/** The view the page last wrote, as numbers. */
async function viewOf(page) {
    const text = await events(page).textContent();
    const [, yaw, pitch, zoom, panX, panY] = /^View: yaw (\S+), pitch (\S+), zoom (\S+), pan (\S+) (\S+)$/.exec(text);
    return { yaw: Number(yaw), pitch: Number(pitch), zoom: Number(zoom), panX: Number(panX), panY: Number(panY) };
}

/** The wall polygons' corners, floor first, as the 3D entry drew them. */
async function walls(page) {
    const all = await box(page).locator('.ex-chart-surface-walls polygon.ex-chart-surface-wall').evaluateAll((polygons) =>
        polygons.map((p) => p.getAttribute('points').split(' ').map((xy) => xy.split(',').map(Number))));
    return all;
}

test('ADR-0274, ADR-0272: a drag turns the surface, a turn for the box\'s height, and the view is raised when it ends @behaviour', async ({ page }) => {
    const before = await box(page).locator('polygon.ex-chart-surface-face').first().getAttribute('points');
    const frame = await box(page).boundingBox();
    await page.mouse.move(frame.x + 40, frame.y + 40);
    await page.mouse.down();
    await page.mouse.move(frame.x + 140, frame.y + 60, { steps: 5 });
    await page.mouse.up();
    await expect(events(page)).toHaveText(/^View: /);
    const view = await viewOf(page);
    expect(view.yaw).toBeCloseTo(-35 + (100 * 360) / frame.height, 0);
    expect(view.pitch).toBeCloseTo(28 + (20 * 360) / frame.height, 0);
    expect(await box(page).locator('polygon.ex-chart-surface-face').first().getAttribute('points')).not.toBe(before);
});

test('ADR-0274: the surface is seen from above, so the walls behind it meet at the floor\'s far corner @behaviour', async ({ page }) => {
    const [floor, wallY, wallX] = await walls(page);
    // The far corner is the floor's highest on screen; both walls stand on it.
    const far = floor.reduce((best, p) => (p[1] < best[1] ? p : best));
    const on = (wall) => wall.some((p) => Math.abs(p[0] - far[0]) < 0.2 && Math.abs(p[1] - far[1]) < 0.2);
    expect(on(wallY)).toBe(true);
    expect(on(wallX)).toBe(true);
});

test('ADR-0274: a drag to the right brings the near side of the surface to the right, and a drag down tips its top toward the viewer @behaviour', async ({ page }) => {
    // 10P at 1W is the corner nearest the viewer at the first view.
    const [x0] = await dot(page, 0);
    const frame = await box(page).boundingBox();
    await page.mouse.move(frame.x + 40, frame.y + 40);
    await page.mouse.down();
    await page.mouse.move(frame.x + 60, frame.y + 40, { steps: 4 });
    await page.mouse.up();
    await expect(events(page)).toHaveText(/^View: /);
    const [x1] = await dot(page, 0);
    expect(x1).toBeGreaterThan(x0 + 5);

    // Seen from higher, the floor's far corner rises against its near one: the floor opens up.
    const span = (floor) => Math.max(...floor.map((p) => p[1])) - Math.min(...floor.map((p) => p[1]));
    const open = span((await walls(page))[0]);
    await page.mouse.move(frame.x + 40, frame.y + 40);
    await page.mouse.down();
    await page.mouse.move(frame.x + 40, frame.y + 70, { steps: 4 });
    await page.mouse.up();
    await expect(events(page)).toHaveText(/^View: /);
    await expect.poll(async () => span((await walls(page))[0])).toBeGreaterThan(open + 5);
});

test('ADR-0274: the surface turns below its floor, to a pitch of -90, and seen from below its top is behind it @behaviour', async ({ page }) => {
    const frame = await box(page).boundingBox();
    await page.mouse.move(frame.x + 40, frame.y + frame.height - 5);
    await page.mouse.down();
    // From the bottom of the box to its top is nearly a whole turn, past the floor's -90 by far, and the release
    // stays on the page: one outside the window is the window's to deliver, which headed Edge under CI did not.
    await page.mouse.move(frame.x + 40, frame.y + 5, { steps: 8 });
    await page.mouse.up();
    await expect(events(page)).toHaveText(/pitch -90,/);
    // The drag turns the surface and nothing else: the axes' labels it passes are not selected as text.
    expect(await page.evaluate(() => String(getSelection()))).toBe('');
    await box(page).focus();
    for (let k = 0; k < 6; k++) await page.keyboard.press('ArrowDown');
    await expect(events(page)).toHaveText(/pitch -60,/);
    // Seen from below the far corner of the box's top is its lowest on screen; both walls stand on it.
    const [top, wallY, wallX] = await walls(page);
    const far = top.reduce((best, p) => (p[1] > best[1] ? p : best));
    const on = (wall) => wall.some((p) => Math.abs(p[0] - far[0]) < 0.2 && Math.abs(p[1] - far[1]) < 0.2);
    expect(on(wallY)).toBe(true);
    expect(on(wallX)).toBe(true);
});

test('ADR-0274: a drag with the right button pans and opens no menu, and draws no slice @behaviour', async ({ page }) => {
    const frame = await box(page).boundingBox();
    await page.mouse.move(frame.x + 40, frame.y + 40);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(frame.x + 40 + frame.width / 10, frame.y + 40, { steps: 4 });
    await page.mouse.up({ button: 'right' });
    await expect(events(page)).toHaveText(/^View: yaw -35, pitch 28, zoom 1, pan /);
    const view = await viewOf(page);
    expect(view.panX).toBeCloseTo(0.1, 2);
    expect(view.panY).toBe(0);
    await expect(surface(page).locator('.ex-chart-surface-slice-chart')).toHaveCount(0);
});

test('ADR-0274: the arrow keys turn the surface, + zooms and Shift with an arrow pans @behaviour', async ({ page }) => {
    await box(page).focus();
    await page.keyboard.press('ArrowRight');
    await expect(events(page)).toHaveText('View: yaw -30, pitch 28, zoom 1, pan 0 0');
    // Down tips the top toward the viewer, as a drag down does.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('+');
    await page.keyboard.press('Shift+ArrowLeft');
    await expect(events(page)).toHaveText('View: yaw -30, pitch 33, zoom 1.25, pan -0.05 0');
    await page.keyboard.press('ArrowUp');
    await expect(events(page)).toHaveText('View: yaw -30, pitch 28, zoom 1.25, pan -0.05 0');
    await surface(page).locator('.ex-chart-surface-reset').click();
    await expect(events(page)).toHaveText('View: yaw -35, pitch 28, zoom 1, pan 0 0');
});

test('ADR-0274: the wheel zooms the surface by how far it moved @behaviour', async ({ page }) => {
    const frame = await box(page).boundingBox();
    await page.mouse.move(frame.x + frame.width / 2, frame.y + frame.height / 2);
    await page.mouse.wheel(0, -100);
    await expect(events(page)).toHaveText('View: yaw -35, pitch 28, zoom 1.1, pan 0 0');
    // A trackpad's small steps add up to the same zoom as one step as far.
    for (let k = 0; k < 4; k++) await page.mouse.wheel(0, -25);
    await expect(events(page)).toHaveText('View: yaw -35, pitch 28, zoom 1.21, pan 0 0');
});

test('ADR-0274: a click on a grid point draws its slice beside the surface, and new data keeps it @behaviour', async ({ page }) => {
    const [x, y] = await dot(page, 0);
    await page.mouse.click(x, y);
    await expect(events(page)).toHaveText(/^Slice: [XY] (10P|1W)$/);
    const chart = surface(page).locator('.ex-chart-surface-slice-chart .ex-chart');
    await expect(chart.locator('g.ex-chart-series')).toHaveCount(1);
    await expect(box(page).locator('.ex-chart-surface-slice polyline')).toHaveCount(1);
    const title = await chart.locator('.ex-chart-toolbar').getAttribute('aria-label');
    expect(title).toMatch(/^Volatility at (10P|1W)$/);

    await page.locator('#next-run').click();
    await expect(chart.locator('.ex-chart-toolbar')).toHaveAttribute('aria-label', title);
    await expect(box(page).locator('.ex-chart-surface-slice polyline')).toHaveCount(1);
});

test('ADR-0274: the slice through the hole breaks there, and the 2D chart has a gap @behaviour', async ({ page }) => {
    // Turned square and seen from above, the 5Y line runs left to right; a click just right of its
    // first point falls on it.
    await box(page).focus();
    for (let k = 0; k < 7; k++) await page.keyboard.press('ArrowRight');
    for (let k = 0; k < 13; k++) await page.keyboard.press('ArrowDown');
    await expect(events(page)).toHaveText(/pitch 90/);
    const [x, y] = await dot(page, 6 * 5);
    await page.mouse.click(x + 6, y);
    await expect(events(page)).toHaveText('Slice: Y 5Y');
    await expect(box(page).locator('.ex-chart-surface-slice polyline')).toHaveCount(2);
});

test('ADR-0282: the drawing is handed over as SVG text with its colours resolved @behaviour', async ({ page }) => {
    await page.locator('#svg-text').click();
    await expect(page.locator('#surface-svg')).toHaveText(/^SVG: \d+ characters, without classes$/);
});

test('ADR-0257: a surface the page interpolated names its method, draws no dot between the quotes, and keeps its hole @behaviour', async ({ page }) => {
    const other = page.locator('#interpolated .ex-chart-surface');
    const otherBox = other.locator('.ex-chart-surface-box');
    await expect(otherBox.locator('polygon.ex-chart-surface-face')).not.toHaveCount(0);
    await expect(other.locator('.ex-chart-notes')).toHaveText('Interpolated by the Consumer: bilinear.');
    await expect(otherBox.locator('circle.ex-chart-surface-point')).toHaveCount(0);
    expect(await otherBox.locator('polygon.ex-chart-surface-face').count()).toBeLessThan(12 * 12);

    await otherBox.scrollIntoViewIfNeeded();
    const frame = await otherBox.boundingBox();
    const face = otherBox.locator('polygon.ex-chart-surface-face').last();
    const [fx, fy] = (await face.getAttribute('points')).split(' ')[0].split(',').map(Number);
    await page.mouse.move(frame.x + fx, frame.y + fy);
    await expect(other.locator('.ex-chart-surface-tooltip .ex-chart-tooltip-note')).toHaveText('interpolated, bilinear');
});

const boxIn = (page, id) => page.locator(`#${id} .ex-chart-surface-box`);

test('ADR-0310: colours that diverge from zero paint below it red and above it blue, and the bar marks zero @behaviour', async ({ page }) => {
    const pnl = boxIn(page, 'pnl');
    await expect(pnl.locator('path.ex-chart-surface-area[class*="ex-chart-diverge-"]')).not.toHaveCount(0);
    await expect(pnl.locator('[class*="ex-chart-heat-"]')).toHaveCount(0);
    await expect(pnl.locator('.ex-chart-surface-bar text').filter({ hasText: /^0$/ })).toHaveCount(1);
    const fill = (k) => pnl.locator(`rect.ex-chart-surface-bar-band.ex-chart-diverge-${k}`).evaluate((e) => getComputedStyle(e).fill);
    await expect.poll(() => fill(0)).toBe('rgb(178, 24, 43)');
    await expect.poll(() => fill(8)).toBe('rgb(33, 102, 172)');
});

test('ADR-0311: a mesh is drawn as its own triangles, with a dot at each node and none where the domain has a hole @behaviour', async ({ page }) => {
    const mesh = boxIn(page, 'mesh');
    await expect(mesh.locator('polygon.ex-chart-surface-face')).toHaveCount(2 * 15);
    await expect(mesh.locator('circle.ex-chart-surface-point')).toHaveCount(25);
    const corners = await mesh.locator('polygon.ex-chart-surface-face').first().getAttribute('points');
    expect(corners.trim().split(/\s+/)).toHaveLength(3);
});

test('ADR-0311: a node is read in the tooltip, and a click on it slices through its position, cutting the triangles @behaviour', async ({ page }) => {
    const section = page.locator('#mesh .ex-chart-surface');
    const mesh = boxIn(page, 'mesh');
    await expect(section).not.toHaveAttribute('aria-busy', 'true');
    await mesh.scrollIntoViewIfNeeded();
    const [x, y] = await dot(page, 12, mesh);
    await page.mouse.move(x, y);
    await expect(section.locator('.ex-chart-surface-tooltip .ex-chart-tooltip-value')).toHaveCount(3);
    await page.mouse.click(x, y);
    await expect(section.locator('.ex-chart-surface-slice-chart .ex-chart g.ex-chart-series')).toHaveCount(1);
    await expect(mesh.locator('.ex-chart-surface-slice polyline')).not.toHaveCount(0);
    await expect(section.locator('.ex-chart-surface-slice-chart')).toContainText("linear on the Consumer's triangles (P1)");
});

test('ADR-0312: an axis and the vertical scale placed by their logarithm are labelled at round values @behaviour', async ({ page }) => {
    const log = boxIn(page, 'log');
    await expect(log.locator('.ex-chart-surface-labels text').filter({ hasText: /^10Y$/ })).toHaveCount(1);
    await expect(log.locator('.ex-chart-surface-labels text').filter({ hasText: /^10$/ })).toHaveCount(1);
    await expect(page.locator('#log .ex-chart-surface-box')).toHaveAttribute('aria-label', /The vertical scale is logarithmic\./);
});

test('CH-97, ADR-0948: seen flat, a surface leaves the wheel to the page, and a click draws the slice under the pointer @behaviour', async ({ page }) => {
    await surface(page).getByRole('button', { name: 'Contour map' }).click();
    await expect(box(page).locator('.ex-chart-contour')).not.toHaveCount(0);
    await expect(events(page)).toHaveText(/^View: /);
    const said = await events(page).textContent();
    await page.mouse.move(...await dot(page, 0));
    await page.mouse.wheel(0, 120);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
    await expect(events(page)).toHaveText(said);
    // Beside the first point along its tenor, where the page now has it.
    const [x, y] = await dot(page, 0);
    await page.mouse.click(x + 12, y);
    await expect(events(page)).toHaveText('Slice: Y 1W');
    await expect(box(page).locator('.ex-chart-surface-slice polyline')).not.toHaveCount(0);
});

/** Where the floor of the surface in `at` lies on the page, seen from above: its left, its right, its top and its bottom. */
async function floorOf(at) {
    const frame = await at.boundingBox();
    const corners = (await at.locator('polygon.ex-chart-surface-wall').first().getAttribute('points')).trim().split(/\s+/).map((p) => p.split(',').map(Number));
    const [xs, ys] = [corners.map((p) => frame.x + p[0]), corners.map((p) => frame.y + p[1])];
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

test('CH-157, ADR-0967: a surface of many faces is painted on a canvas in the colours of its bar, at the values its bar says, and again when a Visual Token changes @behaviour', async ({ page }) => {
    const many = boxIn(page, 'many');
    await expect(many.locator('canvas')).toHaveCount(1);
    await expect(many.locator('polygon.ex-chart-surface-face')).toHaveCount(0);
    await many.scrollIntoViewIfNeeded();
    await page.locator('#many .ex-chart-surface').getByRole('button', { name: 'Above' }).click();
    await page.mouse.move(0, 0);
    await twoFrames(page);
    // u = x² - y², each from -1 to 1: at (0.9, 0.1) it is 0.8, at (0.1, 0.9) -0.8.
    const floor = await floorOf(many);
    const at = (x, y) => [floor.left + ((x + 1) / 2) * (floor.right - floor.left), floor.bottom - ((y + 1) / 2) * (floor.bottom - floor.top)];
    // A place between the lines of the grid, whose colour is its band's alone.
    const colourAt = async (x, y) => {
        const [px, py] = at(x, y);
        return (await painted(page, { x: px - 1, y: py - 1, width: 3, height: 3 })).at(px, py);
    };
    const band = async (k) => exactColour(page, await many.locator(`rect.ex-chart-surface-bar-band.ex-chart-heat-${k}`).evaluate((e) => getComputedStyle(e).fill));
    const [highest, lowest] = [await band(8), await band(0)];
    expect(paints(await colourAt(0.9, 0.1), highest), 'where u is 0.8').toBe(true);
    expect(paints(await colourAt(0.1, 0.9), lowest), 'where u is -0.8').toBe(true);

    // Each change is seen, whenever in a frame it comes: a colour read as it begins to change is the one it becomes.
    for (const colour of [[1, 2, 3], [200, 0, 200], [0, 160, 0]]) {
        await alterPage(page, (to) => {
            const { style } = document.documentElement;
            const was = style.getPropertyValue('--ex-chart-heat-8');
            style.setProperty('--ex-chart-heat-8', `rgb(${to.join(', ')})`);
            return () => { if (was === '') style.removeProperty('--ex-chart-heat-8'); else style.setProperty('--ex-chart-heat-8', was); };
        }, colour);
        await expect.poll(async () => paints(await colourAt(0.9, 0.1), colour)).toBe(true);
    }

    // Its file is a drawing, a shape for each face, and no picture of the canvas.
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#many .ex-chart-download-svg').click()]);
    const svg = fs.readFileSync(await download.path(), 'utf8');
    expect(svg).not.toMatch(/<image|<canvas/);
    expect(svg.match(/<(polygon|path) /g).length).toBeGreaterThan(23 * 23);
});

test('CH-163, ADR-0969: a click with Ctrl held lays another slice over the first, and each has the colour of its line on the surface @behaviour', async ({ page }) => {
    const pnl = boxIn(page, 'pnl');
    const section = page.locator('#pnl .ex-chart-surface');
    await pnl.scrollIntoViewIfNeeded();
    // The first point, sliced along x; then the next line's, laid over it.
    await pnl.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(section.locator('.ex-chart-surface-slice-chart .ex-chart g.ex-chart-series')).toHaveCount(1);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Control+Enter');
    const series = section.locator('.ex-chart-surface-slice-chart .ex-chart g.ex-chart-series');
    await expect(series).toHaveCount(2);
    const strokes = (lines) => lines.evaluateAll((all) => all.map((line) => getComputedStyle(line).stroke));
    const inChart = await strokes(series.locator('path.ex-chart-path'));
    const onSurface = await strokes(pnl.locator('.ex-chart-surface-slice polyline:not(.ex-chart-surface-slice-edge)'));
    expect(new Set(onSurface).size).toBe(2);
    expect(inChart).toEqual(onSurface);
});

test('CH-164, ADR-0969: Enter reads the surface\'s points with the keys, none of which moves the page @behaviour', async ({ page }) => {
    await box(page).scrollIntoViewIfNeeded();
    await box(page).focus();
    await expect(box(page)).toBeFocused();
    const top = await page.evaluate(() => scrollY);
    const tooltip = surface(page).locator('.ex-chart-surface-tooltip .ex-chart-tooltip-value');
    await page.keyboard.press('Enter');
    await expect(tooltip).toHaveText(['10P', '1W', /%$/]);
    await page.keyboard.press('ArrowRight');
    await expect(tooltip).toHaveText(['25P', '1W', /%$/]);
    await page.keyboard.press('End');
    await expect(tooltip).toHaveText(['10C', '1W', /%$/]);
    await page.keyboard.press('PageDown');
    await expect(tooltip).toHaveText(['ATM', '1Y', /%$/]);
    await page.keyboard.press('PageUp');
    await expect(tooltip).toHaveText(['10P', '10Y', /%$/]);
    expect(await page.evaluate(() => scrollY)).toBe(top);
    await expect(events(page)).toHaveText('');
    await page.keyboard.press('Escape');
    await expect(tooltip).toHaveCount(0);
});

test('CH-161, ADR-0969: one finger up a surface scrolls the page and turns nothing, one along it turns it, two zoom it and not the page, and a tap reads the point under it @behaviour', async ({ browser }) => {
    const context = await ownContext(browser, { baseURL: BASE_URL, viewport: { width: 800, height: 600 }, hasTouch: true });
    const page = await context.newPage();
    const errors = [];
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto('/surface');
    await expect(surface(page)).not.toHaveAttribute('aria-busy', 'true');
    const cdp = await context.newCDPSession(page);
    const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    const draw = async (from, to) => {
        for (let f = 1; f <= from.length; f++) await touch('touchStart', from.slice(0, f));
        for (let i = 1; i <= 8; i++) await touch('touchMove', from.map(([x, y], f) => [x + ((to[f][0] - x) * i) / 8, y + ((to[f][1] - y) * i) / 8]));
        await touch('touchEnd', []);
    };
    const place = async (fx, fy) => {
        const frame = await box(page).boundingBox();
        return [frame.x + fx * frame.width, frame.y + fy * frame.height];
    };

    // Up: the page's.
    await box(page).scrollIntoViewIfNeeded();
    const top = await page.evaluate(() => scrollY);
    const [x, y] = await place(0.4, 0.8);
    await draw([[x, y]], [[x, y - 200]]);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(top + 100);
    // The finger was let go in motion, so the page runs on: what is read next is read once it stands.
    const stands = () => page.evaluate(() => new Promise((resolve) => {
        const frames = (last, same) => requestAnimationFrame(() => (same === 5 ? resolve() : frames(scrollY, scrollY === last ? same + 1 : 0)));
        frames(scrollY, 0);
    }));
    await stands();
    await expect(events(page)).toHaveText('');

    // Along it: a turn, and the page stands.
    await box(page).evaluate((e) => { e.scrollIntoView({ block: 'center' }); });
    await stands();
    const stood = await page.evaluate(() => scrollY);
    await draw([await place(0.3, 0.5)], [await place(0.6, 0.5)]);
    await expect(events(page)).toHaveText(/^View: yaw (?!-35,)\S+, pitch 28(\.\d+)?, zoom 1, pan 0 0$/);
    expect(await page.evaluate(() => scrollY)).toBe(stood);

    // Two fingers, three times as far apart.
    await draw([await place(0.4, 0.5), await place(0.5, 0.5)], [await place(0.3, 0.5), await place(0.6, 0.5)]);
    await expect(events(page)).toHaveText(/, zoom [23](\.\d+)?, pan /);
    expect(await page.evaluate(() => window.visualViewport.scale)).toBe(1);

    await surface(page).locator('.ex-chart-surface-reset').tap();
    await expect(events(page)).toHaveText('View: yaw -35, pitch 28, zoom 1, pan 0 0');
    await page.touchscreen.tap(...await dot(page, 0));
    await expect(surface(page).locator('.ex-chart-surface-tooltip .ex-chart-tooltip-value')).toHaveText(['10P', '1W', /%$/]);
    expect(errors).toEqual([]);
    await context.close();
});
