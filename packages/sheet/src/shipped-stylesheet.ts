// Written by tools/assets/minify.mjs (ADR-0123): do not edit. Edit dotnet/src/ExSheet/Assets/ and run it
// again, and commit what it writes. test/shipped-stylesheet.test.ts checks it against the source.

/** The name of the stylesheet the sheet draws against, by which its notice rules find the notice. */
export const stylesheetName = 'ex-sheet.css';

/** The SHA-256 of that stylesheet's source: the stamp its own notice rule hides the notice for. */
export const stylesheetStamp = '84c930e828cbec376fd6f38ea52d3cbf7b52220da2c1872806384b93591675e5';
