Product: ExSheet
Kind: Added
Docs: exsheet/formatting#row-heights-and-wrapped-text
ADR: 0873

A Sheet's rows have heights of their own, and its text wraps. A Cell Format gains a seventh part, the Text Placement:
Wrap text, top, middle or bottom, and an indent, set from Format Cells' Alignment tab, from six Toolbar Items you place
(`alignTop`, `alignMiddle`, `alignBottom`, `decreaseIndent`, `increaseIndent`, `wrapText`) or by a `CellFormatChange`. A
row is as tall as the wrapped text in it and follows it as the text, a Formula's result or the column's width changes. A
height is set by hand by dragging a Row Heading's edge, by Row height… in points, or by `SheetEdit.setRowHeight`
(`SheetEdit.SetRowHeight`). The Sheet Document records both, as its version 20.
