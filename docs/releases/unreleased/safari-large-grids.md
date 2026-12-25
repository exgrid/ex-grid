Product: ExGrid
Kind: Fixed
Docs: exgrid/data
ADR: 0350

In Safari, a grid over a source of many rows takes a Change Batch without stopping: with a million rows each one held the page for about 2.6 seconds, and now takes about a millisecond. A list of more than 1,000 rows or columns that a source hands out is no longer frozen: it is `readonly` to TypeScript, and a write to it no longer throws.
