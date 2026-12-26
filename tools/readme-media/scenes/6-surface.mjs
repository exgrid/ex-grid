// The EURUSD volatility surface: turned with a drag and with the arrow keys, then sliced by a click on a
// short tenor's line, whose smile is drawn as a 2D chart beside it, and by one with Ctrl held on a longer
// tenor's, which lays its smile over the first.
import { click, drag, moveTo, pause, press } from '../studio.mjs';
import { rowsPainted } from '../grid.mjs';
import { chartsDrawn } from '../chart.mjs';

/**
 * The page point of the surface's quote `index`, counted tenor by tenor, each tenor's deltas in order: 1W's
 * five are 0 to 4, 1M's five 5 to 9. A quote the page filled or left a hole has no dot.
 */
async function quote(page, index) {
  const box = await page.locator(`.ex-chart-surface-box circle[data-ex-node="${index}"]`).boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Halfway between two quotes, on the line through both: a click there slices along that line. */
async function between(page, a, b) {
  const [p, q] = [await quote(page, a), await quote(page, b)];
  return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
}

export default {
  name: 'surface',
  path: 'showcase/fx-volatility',
  chromes: ['builtin'],
  // Wide enough for the slice to stand beside the surface and the surface beside the quotes.
  viewport: { width: 1440, height: 640 },
  async ready(page) {
    await rowsPainted(page);
    await page.locator('.ex-chart-surface-box polygon.ex-chart-surface-face').first().waitFor();
    await pause(page, 1200);
  },
  async run(page) {
    const box = await page.locator('.ex-chart-surface-box').boundingBox();
    const centre = { x: box.x + box.width / 2, y: box.y + box.height * 0.55 };
    await pause(page, 400);
    // Turned with a drag, then with the arrow keys.
    await drag(page, centre, { x: centre.x + 50, y: centre.y + 8 }, { steps: 24, after: 500 });
    await drag(page, { x: centre.x + 30, y: centre.y }, { x: centre.x - 40, y: centre.y - 8 }, { steps: 24, after: 500 });
    await press(page, 'ArrowRight', { after: 250 });
    await press(page, 'ArrowRight', { after: 250 });
    await press(page, 'ArrowRight', { after: 250 });
    await press(page, 'ArrowRight', { after: 700 });

    // A click on 1M's line, between 10P and 25P, slices its smile; with Ctrl held, one on 1Y's lays that over it.
    await click(page, await between(page, 5, 6), { after: 900 });
    await chartsDrawn(page);
    await pause(page, 900);
    await page.keyboard.down('Control');
    await click(page, await between(page, 20, 21), { after: 400 });
    await page.keyboard.up('Control');
    await chartsDrawn(page);
    await pause(page, 1400);
  },
};
