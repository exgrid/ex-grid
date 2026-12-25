Product: ExGrid
Kind: Added
Docs: exgrid/editing#choices--numbers-and-checkboxes
ADR: 0850

A column can say how its cells are written: `editor` (`Editor` in ExGrid for Blazor) gives it a list to choose from, the same on every row or decided by the row, a number with bounds and a step, or a checkbox pressed in the cell. The editor refuses text it cannot read with the reason, and the Edit Intent carries the value it read in `read` (`Read`), so `onEdit` parses nothing.
