// The kinds of chart, for the README's ExChart section: a page of the Docs Site made for it, whose charts are
// the site's own Examples drawn small.
export default {
  name: 'chart-kinds',
  path: 'figure/chart-kinds',
  viewport: { width: 1800, height: 900 },
  scale: 1.5,
  async ready(page) {
    await page.locator('.kinds-page section').first().waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('.kinds-page section')].every(s => s.querySelector('svg')) &&
      document.querySelectorAll('.ex-chart[aria-busy="true"]').length === 0);
  },
  frame: '.kinds-page',
};
