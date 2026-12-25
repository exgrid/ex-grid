Product: ExBoard
Kind: Added
Docs: exboard#a-grid-that-highlights-by-value
ADR: 0896

A Board's grid highlights by value, in `highlight`: a `look` of `bad`, `warning` or `good` on the rows a `when` holds on, the whole row or the columns it lists, and a `paint` of a column's numbers against one another, a `bar` in each cell or a ground from red to green (`highGood`, `lowGood`) or from white to blue (`strength`). `draw_board` offers it, and its answer says how many rows each look falls on.
