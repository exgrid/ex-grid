Product: ExBoard
Kind: Breaking
Docs: exgrid/columns#columns-built-at-run-time
ADR: 0801

A row of a grid built at run time may stand for a group or for the grand total, where the grid's spec groups or totals its rows, so code that reads a row asks what it is first. In TypeScript `ShapedRow` is a union told apart by `kind`: `row.snapshot` and `row.at` are there once `row.kind === 'detail'`, and code that reads them without asking no longer compiles; `ShapedDetailRow` is the row it was. In C# `ShapedRow.Page`, `At` and `Position` throw an `InvalidOperationException` on a row whose `Kind` is `Group` or `Total`, which names its rows in `Rows`. The rows of a spec that writes neither read as before.
