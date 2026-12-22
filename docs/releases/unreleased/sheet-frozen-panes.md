Product: ExSheet
Kind: Added
Docs: exsheet/workbook#frozen-panes
ADR: 0730

A Sheet has Frozen Panes, as Excel's Freeze Panes keeps them: its first rows and columns stay in view while the rest
scrolls. They are the Sheet's, recorded in its Sheet Document (now version 11, `FrozenRows` and `FrozenColumns`) and
carried both ways by `.xlsx`, where a frozen pane used to open unfrozen. The user sets them with the new
`FreezePanesItem` (`'freezePanes'`), Excel's View tab's menu of Freeze Panes, Freeze Top Row and Freeze First Column,
which the default row leaves out; code sets them with `FreezePanesAsync` (`freezePanes`) and `Workbook.FreezePanes`.
Freezing is no undo step, and rows inserted or deleted above the split move it.
