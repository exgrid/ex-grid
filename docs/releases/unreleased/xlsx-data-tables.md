Product: Data
Kind: Added
Docs: exsheet/xlsx
ADR: 0833

The `.xlsx` file layer reads a worksheet's Excel Tables, `readTables` (`ReadTables` in .NET): each one's name, range, columns,
totals row, calculated columns, AutoFilter and style. A table is written without a header row, at any cell, and with its
totals, its columns' Formulas, its AutoFilter and its style.
