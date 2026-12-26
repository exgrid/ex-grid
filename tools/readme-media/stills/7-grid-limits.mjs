// Numbers with a bar and a mark behind them, for the README's ExGrid section.
import { examplePath } from '../example.mjs';
import { rowsPainted } from '../grid.mjs';

export default {
  name: 'grid-limits',
  path: examplePath('Grid/BarsAndIcons'),
  viewport: { width: 660, height: 640 },
  scale: 2.5,
  ready: rowsPainted,
  from: page => page.locator('.ex-grid').first(),
  margin: 4,
  // Up to the end of Limit used: the next column would be cut before its numbers.
  size: { width: 548, height: 254 },
};
