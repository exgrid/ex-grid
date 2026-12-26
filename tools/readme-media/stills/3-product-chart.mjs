// ExChart, for the README's table of products: two years of an index as candles, its 25-day average and the volume below.
import { chartsDrawn } from '../chart.mjs';
import { card } from '../example.mjs';

export default {
  name: 'product-chart',
  path: 'exchart/candles',
  viewport: { width: 1360, height: 1000 },
  ready: chartsDrawn,
  from: page => page.locator('.ex-chart').first().locator('svg.ex-chart-svg'),
  margin: 0,
  size: card,
};
