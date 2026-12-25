Product: ExPivot
Kind: Added
Docs: expivot/layout#items-with-no-data-and-empty-cells
ADR: 0885

A row or column field can lay out its Items with no data, such as a month without a sale, from **Show Items with No Data** in
its menu or `ShowItemsWithNoData` (`showItemsWithNoData`) in a layout. **Empty Cells…** in the Layout menu (`EmptyCells`,
`emptyCells`) says what a cell with no value shows, a dash say, in the report, in a copy and in a written Excel file. An AI can
ask for both through `draw_board`. A Chrome of your own may draw the new panel through its `EmptyCells` (`emptyCells`) part;
without it, ExPivot's own is drawn.
