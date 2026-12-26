Product: ExGrid
Kind: Added
Docs: exgrid/export#a-file-of-what-the-grid-shows
ADR: 1004

A grid's whole result can be written as a CSV or an `.xlsx`. `GridTable.ReadAsync` (`readGridTable` in TypeScript) reads every row of
the grid's source under the Filter and the Sorts in force, with the grid's own columns, and `ExportCsv` or `ExportXlsx` writes the
file. `GridTable.Of` (`gridTable`) takes rows you already hold, on a server too. The grid still draws no export button.
