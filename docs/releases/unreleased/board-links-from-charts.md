Product: ExBoard
Kind: Added
Docs: exboard#click-a-chart-to-narrow-the-rest
ADR: 0936

A Board's link may start at a chart. Its points are then selected by a click or a box, and narrow the other views to the rows they were read from: a stack's bar its own row, a histogram's bar every row in its bin. A chart over an input held on a server compares the column along its axis and no other. `draw_board` says so to the model. A page that drives a bound Board itself has `selectPoints` and `pointCondition` (`SelectPoints` and `ConditionOfPoints` in .NET).
