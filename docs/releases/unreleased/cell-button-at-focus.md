Product: ExGrid
Kind: Added
Docs: exgrid/columns#cell-buttons
ADR: 0774

A Cell Button can stand beside its cell only while the Focus is on it, as Excel's drop-down for a list does: `atFocus: true` in what `cellButton` answers. It takes no room from the cell's text, and Alt+↓ on the cell presses it. ExGrid for React takes it, as it does `cellButton`.
