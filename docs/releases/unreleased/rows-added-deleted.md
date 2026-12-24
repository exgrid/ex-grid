Product: ExGrid
Kind: Added
Docs: exgrid/editing#adding-and-deleting-rows
ADR: 0858

`OnInsertRows` and `OnDeleteRows` (`onInsertRows`, `onDeleteRows`) let the user add and delete rows with Excel's keys and from the right-click menu. `GridSource.From` gains `InsertRows`, `InsertRowsBefore`, `InsertRowsAfter`, `DeleteRows` and `OwnRowsAt` to do it with, and the grid goes to the new row, wherever a sort puts it.
