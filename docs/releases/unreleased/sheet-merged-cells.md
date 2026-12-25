Product: ExSheet
Kind: Added
Docs: exsheet/formatting#merged-cells
ADR: 0877

Cells can be merged into one, to select, to type in and to copy as one, from the Context Menu, Format Cells' Alignment tab,
a Toolbar Item you place (`mergeCells`, `MergeCellsItem`: Merge & Centre, Merge Across, Merge Cells, Unmerge Cells) or
`SheetEdit.mergeCells` (`SheetEdit.MergeCells`). A merged cell holds one value and one note, and ExSheet asks before the others are
discarded; none can be put under it afterwards. The Sheet Document records them as its version 22. A Format Cells dialog
of your own may offer the new `merged` choice.
