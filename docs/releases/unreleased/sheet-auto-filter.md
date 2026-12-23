Product: ExSheet
Kind: Added
Docs: exsheet/workbook#filtering
ADR: 0733

A Sheet filters as Excel's AutoFilter does: the `filter` toolbar item (`FilterItem` in Blazor) or Ctrl+Shift+L turns
it on over the current region, each header cell then carries a button, and its popover sorts, clears, and filters by a
value list or by Text and Number Filters. The handle's `setAutoFilter`, `filterColumn`, `clearAutoFilter` and
`reapplyAutoFilter` (`SetAutoFilterAsync` and the rest in Blazor) do the same from code. The Sheet Document records
it, as its version 13, and `.xlsx` carries it both ways; a file with an AutoFilter now opens with it, its rows left
out as the file hid them. A paste or a fill across rows left out is refused, where Excel writes into them.
