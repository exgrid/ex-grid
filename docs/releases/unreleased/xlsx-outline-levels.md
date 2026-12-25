Product: Data
Kind: Added
Docs: exsheet/xlsx
ADR: 0820

The `.xlsx` file layer reads and writes how a sheet's rows and columns are grouped. A worksheet's reader gives the rows
as runs with their level and whether they mark a group collapsed, `rowOutlineRuns` (`RowOutlineRuns`, also on a
worksheet read whole), and a column range gives its `outlineLevel` and `collapsed`. `addSheet` takes the rows as
`outline` (in .NET, an `AddSheet` overload taking an `XlsxOutline`), with the side a group's summary stands on. A file
whose level is past Excel's seven is refused as malformed.
