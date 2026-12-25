Product: ExPivot
Kind: Added
Docs: expivot/values#where-the-values-stand
ADR: 0782

**Σ Values** stands at any place among the fields of Rows or Columns, by dragging it, from its menu, or with
`PivotLayout.ValuesPosition` (`valuesPosition`): over the years it shows every revenue and then every quantity, where it
alternated them under each year before. A model can ask for it with `draw_board`. A layout that says a position is saved
as version 3, which an earlier ExPivot refuses to read; every other layout is saved as before.
