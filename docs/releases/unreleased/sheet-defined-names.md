Product: ExSheet
Kind: Added
Docs: exsheet/workbook#defined-names
ADR: 0832

Defined Names: `=E7*(1+TaxRate)` reads a name that stands for a cell, a range, a constant or a Formula, the Workbook's or
one Sheet's own. A name for a `LAMBDA` is called, `=WithTax(B2)`, and a drop-down list or a Conditional Format reads a name
as a cell does. Typing a name into the Name Box defines it for the Selection or goes to its cells, completion offers it,
and `SheetEdit.DefineName` and `DeleteName` change names from code (`defineName` and `deleteName` in TypeScript).
