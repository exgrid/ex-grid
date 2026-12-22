Product: ExGrid
Kind: Added
Docs: exgrid/columns#cell-buttons
ADR: 0734

A value cell can carry a Cell Button at its right edge, as an Excel table's header cell carries its drop-down:
`cellButton(row, column)` names the cells and what each shows (the ▾, a funnel or an arrow), and a click, a tap or
Alt+↓ on the cell calls `onCellButtonPress` with `openPopover` to stand your own popover under the cell. The cell's
text keeps clear of the button, so a number that does not fit beside it shows `####`. ExGrid for React takes it; the
Blazor component does not yet.
