// What is asked of a published host before layer 3 drives it (hosts-start.sh): its application starts, and a grid paints
// its rows. The suite cannot ask it cheaply. Its every test waits for a page of its own, so on a host that does not start
// each runner sits until its time is up, with nothing to read until then.
import { expect, test } from '@playwright/test';
import { HOSTING } from './hosting.mjs';

test(`The ${HOSTING} host starts, and a grid paints its rows`, async ({ page }) => {
    const said = [];
    page.on('console', (message) => said.push(`${message.type()}: ${message.text()} (${message.location().url})`));
    page.on('pageerror', (error) => said.push(`error: ${error.message}`));
    await page.goto('/features');
    try {
        await expect(page.locator('.ex-grid .ex-row').first()).toBeVisible();
    } catch (error) {
        throw new Error(`The ${HOSTING} host paints no grid at /features. Its page said:\n${said.join('\n') || 'nothing'}`, { cause: error });
    }
});
