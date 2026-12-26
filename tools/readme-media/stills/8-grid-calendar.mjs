// A date edited in its cell, for the README's ExGrid section: a double click opens the calendar.
import { examplePath } from '../example.mjs';
import { cellAt, rowsPainted } from '../grid.mjs';

export default {
  name: 'grid-calendar',
  path: examplePath('Grid/DateEditors'),
  viewport: { width: 712, height: 640 },
  scale: 2,
  ready: rowsPainted,
  async run(page) {
    const at = await cellAt(page, 'Traded', 1);
    await page.mouse.dblclick(at.x, at.y);
    await page.getByRole('grid', { name: /2026/ }).waitFor();
    await page.mouse.move(0, 0);
  },
  from: page => page.locator('.ex-grid').first(),
  margin: 4,
  size: { width: 712, height: 342 },
};
