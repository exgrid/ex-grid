// Written by tools/assets/minify.mjs (ADR-0123): do not edit. Edit dotnet/src/ExPivot/Assets/ and run it
// again, and commit what it writes. test/shipped-stylesheet.test.ts checks it against the source.

/** The name of the stylesheet the pivot draws against, by which its notice rules find the notice. */
export const stylesheetName = 'ex-pivot.css';

/** The SHA-256 of that stylesheet's source: the stamp its own notice rule hides the notice for. */
export const stylesheetStamp = 'ddcdaa75ed7f066aa83cd738bbf6ee35d593b38111d66dddf5d55463741842df';
