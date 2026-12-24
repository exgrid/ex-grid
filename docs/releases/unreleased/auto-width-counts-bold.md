Product: ExGrid
Kind: Behaviour
Docs: exgrid/appearance#font--fill-and-borders-per-cell
ADR: 0875

An Auto width and Size to fit count a cell your `CellAppearance` makes bold at the bold widths. They counted it at the
regular ones, so a column fitted to bold figures could still show `####`. Such a column is now a few pixels wider.
