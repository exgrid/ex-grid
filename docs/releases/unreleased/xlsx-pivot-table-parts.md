Product: Data
Kind: Added
Docs: expivot/xlsx#as-a-pivottable-of-excel
ADR: 0889

`ExGrid.Data.Xlsx` and `@ex-grid/data-xlsx` write a PivotTable on a sheet from the text of its definition and its cache's, with `AddPivotTable` (`addPivotTable`): they give the two parts their place in the file and do not read them.
