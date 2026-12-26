// What a cell can hold, for the README's ExGrid section: a small line, columns, and wins and losses.
import { examplePath } from '../example.mjs';
import { rowsPainted } from '../grid.mjs';

export default {
  name: 'grid-charts',
  path: examplePath('Grid/SmallCharts'),
  viewport: { width: 576, height: 640 },
  scale: 2.5,
  ready: rowsPainted,
  from: page => page.locator('.ex-grid').first(),
  margin: 4,
  size: { width: 576, height: 276 },
};
