Product: ExBoard
Kind: Added
Docs: exboard#the-draw-board-tool
ADR: 0801

A Board's grid gathers its rows into groups and totals them: `"groupBy": ["desk", "trader"]` in the grid, and `"aggregation": "sum"`, `count`, `average`, `max` or `min` in a column, whose figure stands in each group's row and in a last row that stays in sight. Groups are closed unless `"openLevels"` opens them, and `"grandTotalRow": false` leaves the total out. A selected group narrows a link by every row under it, and an output takes it only when every one of them is selected. `draw_board` offers all four, and its answer tells the figures of the outermost groups and of the total. A grid built at run time (`GridViewSpec` and `ShapedGrid`, `readGridViewSpec` and `shapedGrid`) takes them too. The groups the user opens or closes are part of the Board Diff (`BoardGridChange.Groups`, `groups`), so they stay open over new data and over a Board sent again that groups by the same columns to the same levels.
