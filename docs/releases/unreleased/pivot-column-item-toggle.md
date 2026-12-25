Product: ExPivot
Kind: Added
Docs: expivot/layout#expand-and-collapse--hidden-items--sorting
ADR: 0781

An outer Item over the columns collapses and expands from its own `−` and `+` in the header, or with
**Alt+Shift+↑** and **Alt+Shift+↓** from a cell under it, and the Focus stays on its row. A report with one Value
Field shows a collapsed column Item's label in the row of its own field, as Excel does, where it stood in the lowest
header row before.
