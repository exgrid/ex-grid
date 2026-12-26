// The page one React Example of the Docs Site runs in on its own (ADR-0350 section 12), for the stills: the
// Example alone, under the Chrome named, with nothing of the site around it. And the size the
// pictures in the README's table of products share, so its cells are level.

/** The address of the Example `name` ("Grid/SmallCharts"), under `chrome`. */
export const examplePath = (name, chrome = 'builtin') => `react/index.html?example=${name}&scheme=light&chrome=${chrome}`;

/** A product's picture, in the table of products. */
export const card = { width: 720, height: 420 };
