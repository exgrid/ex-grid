// ExSheet, for the README's table of products: Conditional Formats' data bars and icon sets under the toolbar.
import { card, examplePath } from '../example.mjs';
import { cellAt, rowsPainted } from '../grid.mjs';
import { click } from '../studio.mjs';

export default {
  name: 'product-sheet',
  path: examplePath('Sheet/DataBarsAndIcons'),
  viewport: { width: card.width + 40, height: 640 },
  ready: rowsPainted,
  async run(page) {
    await click(page, await cellAt(page, 'C', 2));
    await page.mouse.move(0, 0);
  },
  from: page => page.locator('.ex-sheet-toolbar').first(),
  margin: 6,
  size: card,
};
