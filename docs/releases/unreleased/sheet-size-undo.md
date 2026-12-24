Product: ExSheet
Kind: Fixed
Docs: exsheet#a-sheet-of-a-fixed-size
ADR: 0460

In a Sheet given a size of its own (`sheetSize`, `SheetSize` in Blazor), undoing or redoing rows or columns inserted or
deleted threw a `RangeError` after the step had been taken, and left the Selection where it was. The step's rows or
columns are now selected as far as the Sheet's own edge, as on a Sheet of Excel's size.
