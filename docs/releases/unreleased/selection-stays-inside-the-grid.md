Product: ExGrid
Kind: Fixed
Docs: exgrid/selection
ADR: 0008

Selecting a cell on the last row or in the last column gave a grid exactly as large as its rows and columns both scrollbars, because the outline reached one pixel past it, and the fill handle four. Both lie inside the grid there now, and the outline is as wide on that side as on the others.
