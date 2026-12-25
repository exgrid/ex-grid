Product: ExGrid
Kind: Added
Docs: exgrid/appearance#small-charts-in-cells
ADR: 0956

A cell's appearance can hold a `Sparkline` (`sparkline`), a small chart behind the text, or beside it in a width you give it, which an Auto width counts. It is drawn under every Chrome, in ExGrid for React and for Blazor. `CellSparkline.Of` (`cellSparkline`) makes one from a row's numbers: a line with dots at the numbers you name, columns from zero, or wins and losses. A missing number is a gap. Its scale is the row's own, or one you give for every row. A screen reader is told the words you give it.
