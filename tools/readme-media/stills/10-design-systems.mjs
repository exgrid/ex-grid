// One pivot under each Chrome, for the README: the same report, Slicers and Fields pane, in the built-in
// controls and in each design system's.
import { examplePath } from '../example.mjs';
import { rowsPainted } from '../grid.mjs';

// Down to the report's first row and no further: the Example of React and the one of Blazor hold different sales, and
// their figures side by side would read as one report that disagrees with itself.
const panel = { width: 760, height: 280 };

const react = (label, suffix, chrome) => ({
  label,
  path: examplePath(`Pivot/Slicers${suffix}`, chrome),
  viewport: { width: panel.width, height: 1000 },
  ready: rowsPainted,
  from: page => page.locator('.ex-pivot').first(),
  size: panel,
});

/** The Slicers Example on the site's own page, which runs it under MudBlazor. */
const slicers = page => page.locator('.docs-example').filter({ has: page.locator('.ex-pivot-slicer') }).first();

export default {
  name: 'design-systems',
  panel,
  panels: [
    react('Built-in', '', 'builtin'),
    react('Mantine, under React', 'Mantine', 'mantine'),
    react('MUI, under React', 'Mui', 'mui'),
    {
      label: 'MudBlazor, under Blazor',
      path: 'expivot/layout',
      viewport: { width: 860, height: 1000 },
      async ready(page) {
        await slicers(page).getByText('MudBlazor', { exact: true }).click();
        await slicers(page).locator('.ex-pivot .mud-button-root').first().waitFor();
      },
      from: page => slicers(page).locator('.ex-pivot').first(),
      size: panel,
    },
  ],
};
