Product: ExSheet
Kind: Added
Docs: exsheet/xlsx#cells-exsheet-cannot-read
ADR: 0835

A Workbook opened with such cells saves each Formula as its file spelled it. One the new file cannot hold, as one that reads
another workbook, refuses the save and names the cell. `unreadFormulas: 'values'` (`XlsxSaveOptions.UnreadFormulas` in
.NET) writes the Value it shows in its place.
