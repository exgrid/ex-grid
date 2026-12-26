// Rows as a tree with each parent's total, for the README's ExGrid section, opened two levels.
import { examplePath } from '../example.mjs';
import { rowsPainted } from '../grid.mjs';

export default {
  name: 'grid-tree',
  path: examplePath('Grid/AccountTree'),
  viewport: { width: 720, height: 640 },
  scale: 2.4,
  ready: rowsPainted,
  async run(page) {
    await page.getByRole('button', { name: 'Open two levels' }).click();
    await page.mouse.move(0, 0);
  },
  from: page => page.locator('.ex-header').first(),
  margin: 4,
  // Up to the end of Actual: a column the picture's edge would cut is left out of it.
  size: { width: 600, height: 288 },
};
