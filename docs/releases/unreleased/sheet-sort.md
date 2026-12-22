Product: ExSheet
Kind: Added
Docs: exsheet/workbook#sorting
ADR: 0732

A Sheet sorts as Excel's Sort command does, rewriting the rows of a range as one step that one undo puts back: Sort A
to Z, Sort Z to A and Custom Sort… on the Context Menu and on the toolbar's new `SortItem` (`'sort'`), Excel's Sort
Warning where data stands beside a range, and Excel's Sort dialog with several levels, a header row and case
sensitivity. Code sorts with `SheetEdit.Sort` (`SheetEdit.sort`), done through `DoAsync` or the handle's `do`. The
Context Menu over a Sheet now ends with the three sort commands before Format Cells.
