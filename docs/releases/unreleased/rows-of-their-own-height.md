Product: ExGrid
Kind: Added
Docs: exgrid/appearance#rows-of-their-own-height
ADR: 0870

A row may stand at a height of its own. Answer it from `rowHeightOf` on `GridSource.from` (`RowHeightOf` on what `GridSource.From` returns in C#), name it for the whole result in a fetched page's `rowHeights` (`GridPage.RowHeights`), or hand `rowHeights` in the state of a source of your own (`IRowHeightsSource` in C#). The grid adds the heights up and measures none, so a million such rows scroll as rows of one height do. A row whose source names no height stands at the grid's `rowHeight` as before.
