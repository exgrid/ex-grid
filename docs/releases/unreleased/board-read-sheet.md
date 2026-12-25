Product: ExBoard
Kind: Added
Docs: exboard#a-sheet-to-work-in
ADR: 0805

A model reads the cells of a sheet the user is looking at with a tool of its own, `read_sheet` (`BoardSpec.ReadSheetTool` and `BoardSpec.ReadSheet`, `readSheetTool` and `answerReadSheet`). One cell is answered with its formula and each cell and input it comes from, and what the user set with what the Board had written there. `draw_board` and `read_sheet` say what is worth checking in a sheet, as Excel's Error Checking does: a cell unlike the formula on both sides of it, a total that leaves out a number, a formula that reads an empty cell, a number set as text. An error is told with the cell where it began. A host offers the tool beside `draw_board` where its Boards may hold sheets.
