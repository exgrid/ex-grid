// Written by tools/assets/minify.mjs (ADR-0123): do not edit. Edit dotnet/src/ExChart/Assets/ and run it
// again, and commit what it writes. test/shipped-stylesheet.test.ts checks it against the source.

/** The name of the stylesheet the chart draws against, by which its notice rules find the notice. */
export const stylesheetName = 'ex-chart.css';

/** The SHA-256 of that stylesheet's source: the stamp its own notice rule hides the notice for. */
export const stylesheetStamp = '28778525db93bb136da3dc2ea76446f54dce84b14a31f7353bfa5aa2ae3aa5a5';
