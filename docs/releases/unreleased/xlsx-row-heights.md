Product: Data
Kind: Added
Docs: exsheet/xlsx
ADR: 0873

The `.xlsx` file layer reads and writes row heights set by hand, in points. A worksheet's reader gives them as runs,
`rowHeights` (`RowHeights`), where a sheet sets one for every row as well, and `addSheet` takes them as `rowHeights` (in
.NET, an `AddSheet` overload taking `XlsxRowHeightRun`s). Where more rows have a height than not, the commonest is
written once for the sheet, so a height on every row is not a million rows in the file.
