Product: Data
Kind: Added
Docs: exsheet/xlsx
ADR: 0731

The `.xlsx` file layer reads and writes the rows a sheet hides. A worksheet's reader gives them as runs,
`hiddenRowRuns` (`HiddenRowRuns`, also on a worksheet read whole), counting every row a sheet does not list where it
hides rows by default (`zeroHeight`). `addSheet` takes them as `hiddenRows` (in .NET, an `AddSheet` overload taking
`XlsxRowRun`s) and writes a hidden row whether or not it holds a cell; where more rows are hidden than shown, the sheet
hides rows by default and lists the shown ones, as Excel writes a sheet whose unused rows are hidden.
