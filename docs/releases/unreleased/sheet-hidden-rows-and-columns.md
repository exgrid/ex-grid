Product: ExSheet
Kind: Added
Docs: exsheet/workbook#hidden-rows-and-columns
ADR: 0731

A Sheet hides rows and columns as Excel does: Hide rows and Unhide rows on the Context Menu over whole rows, Hide
columns and Unhide columns over whole columns, Ctrl+9, Ctrl+0 and Ctrl+(, and `hideRows`, `unhideRows`, `hideColumns`
and `unhideColumns` on the handle (`HideRowsAsync` and the rest in Blazor). The Sheet Document records them, as its
version 12, and `.xlsx` carries them both ways; the Row Headings keep the Sheet's numbers and mark where rows are
hidden. A file whose rows or columns were hidden now opens with them hidden, where it opened with every one shown
before. `SUBTOTAL` 101 to 111 and `AGGREGATE`'s options that skip hidden rows now pass over them. The Name Box refuses
a hidden cell, unlike Excel's.
