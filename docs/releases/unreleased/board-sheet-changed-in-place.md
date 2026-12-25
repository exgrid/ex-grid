Product: ExBoard
Kind: Added
Docs: exboard#a-sheet-to-work-in
ADR: 0804

A Board sent again with a changed sheet is merged with what the user typed into it, cell by cell, where the whole sheet was refused. The new Board's cells are taken, the user's stay and are named in the answer, and a cell both changed is refused with both values, until the call names it in `reset`, `"plan!D3"` or `"plan!D2:D4"`. The user's notes, comments, conditional formats and data validations stay too, and a call that would leave a note beside another label is refused. A sheet whose rows or columns the user inserted, removed or sorted is refused as before (`BoardSheetChange.Moved`, `BoardSheetChange.moved`). The sheet changes in the element where it stands, keeps its scroll and its selection, and takes the change as one step of undo.
