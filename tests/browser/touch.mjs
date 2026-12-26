import { expect, ownContext } from './fixtures.mjs';
import { BASE_URL } from './hosting.mjs';

// Touch as a phone makes it, shared by the touch specs of both hosts (touch.spec.mjs, touch-blazor.spec.mjs): Chrome's
// touch emulation, driven with Input.dispatchTouchEvent, which gives a tap its compatibility events as a phone does.

// Where an element stands against the visual viewport, both read in the page in the layout viewport's coordinates (on a
// phone the visual viewport can be panned inside a wider layout viewport): 'inside', or the two rectangles. A frame is
// placed from the browser's visual viewport reports, which arrive after the pan a focus or a tap may make, so a test
// waits for the settled answer with expect.poll rather than reading it once.
export const inVisualViewport = (locator) => locator.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const left = visualViewport.offsetLeft;
    const top = visualViewport.offsetTop;
    const inside = box.left >= left && box.right <= left + visualViewport.width && box.top >= top && box.bottom <= top + visualViewport.height;
    return inside ? 'inside' : JSON.stringify({ box: [box.left, box.top, box.right, box.bottom], view: [left, top, visualViewport.width, visualViewport.height] });
});

export async function phone(browser, viewport = { width: 800, height: 900 }, path = '/editable-rows') {
    const context = await ownContext(browser, {
        // By default a window as wide as the page's grid, so every cell a test touches is on screen; the frame test
        // below asks for a phone's width.
        baseURL: BASE_URL, viewport, hasTouch: true, isMobile: viewport.width < 800,
    });
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const page = await context.newPage();
    const errors = [];
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto(path);
    const grid = page.locator('.ex-grid').first();
    await expect(grid.locator('.ex-row').first()).toBeVisible();
    const cdp = await context.newCDPSession(page);
    const touch = (type, point, timestamp) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: point === undefined ? [] : [point], timestamp });
    // The middle of a cell, read where it stands now: a tap is aimed where the user sees the cell.
    const centre = async (row, column) => {
        const cellBox = await grid.locator(`[id$='r${row}c${column}']`).boundingBox();
        return { x: Math.round(cellBox.x + (cellBox.width / 2)), y: Math.round(cellBox.y + (cellBox.height / 2)) };
    };
    const tap = async (row, column) => {
        const point = await centre(row, column);
        await touch('touchStart', point);
        await touch('touchEnd');
    };
    // A double tap, its events saying when a finger made them: the second press 80 ms behind the first lift. The grid takes
    // two taps for one gesture by those times (ADR-0700 section 4). Between two taps sent one after the other the page paints
    // and is read for its colours, which took a slow machine longer than the grid gives a finger.
    const doubleTap = async (row, column) => {
        const point = await centre(row, column);
        const lifted = Date.now() / 1000;
        await touch('touchStart', point, lifted - 0.16);
        await touch('touchEnd', undefined, lifted - 0.12);
        await touch('touchStart', point, lifted - 0.04);
        await touch('touchEnd', undefined, lifted);
    };
    // A long press: the contact is held until the menu it raises stands, then lifted. Nothing waits a set time; the
    // grid's own long-press time is what the menu waits for.
    const longPress = async (row, column) => {
        const point = await centre(row, column);
        await touch('touchStart', point);
        await expect(grid.locator(':scope > .ex-popover[role=menu]')).toBeVisible();
        await touch('touchEnd');
    };
    return { context, page, grid, tap, doubleTap, longPress, centre, touch, errors };
}
