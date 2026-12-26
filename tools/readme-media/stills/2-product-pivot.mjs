// ExPivot, for the README's table of products: a report under its Slicers, the Fields pane closed.
import { card, examplePath } from '../example.mjs';
import { rowsPainted } from '../grid.mjs';

export default {
  name: 'product-pivot',
  path: examplePath('Pivot/Slicers'),
  viewport: { width: card.width, height: 640 },
  ready: rowsPainted,
  async run(page) {
    await page.getByRole('button', { name: 'Field List', exact: true }).click();
    await page.getByText('PivotTable Fields').waitFor({ state: 'hidden' });
    await page.mouse.move(0, 0);
  },
  from: page => page.locator('.ex-pivot-slicers').first(),
  margin: 4,
  size: card,
};
