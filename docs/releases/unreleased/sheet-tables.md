Product: ExSheet
Kind: Added
Docs: exsheet/workbook#sheet-tables
ADR: 0833

Sheet Tables, Excel's Tables: `=SUM(Sales[Revenue])` and `=Sales[@Revenue]-Sales[@Cost]` read a range of the Sheet by its
columns' names, in every form Excel documents. A table takes in a row typed below it, with its Formulas, and renaming a
header rewrites the Formulas that read it. A drop-down list or a Conditional Format reads a table's column through a
Defined Name that stands for it, and so the rows the table gains. `SheetEdit.DefineTable`, `RenameTable` and `DeleteTable` change tables from code
(`defineTable`, `renameTable` and `deleteTable` in TypeScript).
