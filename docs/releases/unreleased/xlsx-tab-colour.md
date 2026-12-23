Product: Data
Kind: Added
Docs: exsheet/xlsx
ADR: 0735

The `.xlsx` file layer writes a sheet's tab colour: `addSheet` takes it as `tabColor` (in .NET, an `AddSheet` overload
taking an `XlsxColor`), written as the worksheet's `<sheetPr><tabColor>`.
