Product: ExGrid
Kind: Behaviour
Docs: exgrid/appearance#a-mark-in-a-cell-s-corner
ADR: 0776

Shift+F2 opens no edit: F2 alone does, as in Excel, whose Shift+F2 opens a note. A page can now declare Shift+F2 and Ctrl+Shift+F2 as keys of its own (`DeclaredKeys`, `declaredKeys`), where it was refused by name. A user who edited a cell with Shift+F2 presses F2.
