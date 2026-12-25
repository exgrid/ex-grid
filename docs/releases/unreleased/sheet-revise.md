Product: ExSheet
Kind: Added
Docs: exboard#a-sheet-to-work-in
ADR: 0804

`SheetHandle.revise(workbook)` in `@ex-grid/sheet` changes the workbook on screen to another one as a single step of undo, with the scroll and the selection kept, and `SheetHandle.cellsMoved` says whether the user has inserted, removed or sorted rows or columns since the sheet was opened.
