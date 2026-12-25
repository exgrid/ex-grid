Product: ExSheet
Kind: Added
Docs: exsheet/xlsx#cells-exsheet-cannot-read
ADR: 0835

`Sheet.unreadMark(address)` (`UnreadMark` in .NET) says why a cell shows what ExSheet did not compute. ExSheet
paints such cells in the Cell States Stale and Missing, and says why at the cell the Focus or the pointer rests on, in
words a Consumer's `label` can replace.
