Product: ExSheet
Kind: Fixed
Docs: exsheet/workbook#hidden-rows-and-columns
ADR: 0731

A row or column inserted or deleted before hidden ones, and the undo of it, keeps the same rows and columns hidden on screen. The grid went on leaving out the places that had been hidden before the change, so it showed what was hidden and left out what stood beside it. The Sheet's own data was right.
