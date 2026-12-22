Product: ExGrid
Kind: Added
Docs: exgrid/columns#keeping-a-view
ADR: 0207

`GridViewStateJson.Read` (and `readGridViewStateJson` in `@ex-grid/core`) takes the grid's columns themselves as well as their names, and then refuses a stored view whose parts do not fit the columns they are on: a sort or a condition on an Action or Mark Column, a column sorted twice, an operator the column's type does not offer, a comparison without its operand, and an operand of another type than the column's. Told names alone, it reads as before.
