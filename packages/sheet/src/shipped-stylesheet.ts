// Written by tools/assets/minify.mjs (ADR-0123): do not edit. Edit dotnet/src/ExSheet/Assets/ and run it
// again, and commit what it writes. test/shipped-stylesheet.test.ts checks it against the source.

/** The name of the stylesheet the sheet draws against, by which its notice rules find the notice. */
export const stylesheetName = 'ex-sheet.css';

/** The SHA-256 of that stylesheet's source: the stamp its own notice rule hides the notice for. */
export const stylesheetStamp = '8d4ba2fa4c0e2e12d5d9b9f8395e07c95896f4a21c36f36392f4131c62ad5d96';
