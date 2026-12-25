Product: ExSheet
Kind: Added
Docs: exsheet/workbook#filtering
ADR: 0733

A Sheet filters as Excel's AutoFilter does: the `filter` toolbar item (`FilterItem` in Blazor) or Ctrl+Shift+L turns
it on over the current region, each header cell then carries a button, and its popover sorts, clears, and filters by a
value list or by Text and Number Filters. The handle's `setAutoFilter`, `filterColumn`, `clearAutoFilter` and
`reapplyAutoFilter` (`SetAutoFilterAsync` and the rest in Blazor) do the same from code. The Sheet Document records
it, as its version 13, and `.xlsx` carries it both ways; a file with an AutoFilter now opens with it, its rows left
out as the file hid them. A paste into a filtered table writes the rows shown and none left out, a block's rows laid
onto them one after another; Ctrl+D, Ctrl+R, Ctrl+Enter and Delete reach the same rows, and the Fill Handle dragged
across rows left out is refused.
