// ExBoard, for the README's table of products: a quarter's figures, each against its budget and the quarter before,
// over the pivot that narrows them.
import { card, examplePath } from '../example.mjs';
import { rowsPainted } from '../grid.mjs';

export default {
  name: 'product-board',
  path: examplePath('Board/FigureBoardBuiltin'),
  viewport: { width: card.width, height: 1200 },
  ready: rowsPainted,
  from: page => page.locator('.ex-board-title'),
  size: card,
};
