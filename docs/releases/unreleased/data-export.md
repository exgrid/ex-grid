Product: Data
Kind: Added
Docs: exgrid/export#what-goes-in-a-cell
ADR: 1004

`ExportCsv` in `ExGrid.Data` (`exportCsv` in `@ex-grid/data`) writes any table of columns and rows as CSV, and `ExportXlsx` in
`ExGrid.Data.Xlsx` (`exportXlsx` in `@ex-grid/data-xlsx`) as a workbook of one sheet: numbers, dates and booleans as what they are,
text never as a formula. A table no file holds is refused by name. `@ex-grid/data-xlsx` now depends on `@ex-grid/data`.
