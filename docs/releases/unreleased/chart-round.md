Product: ExChart
Kind: Added
Docs: exchart/series#pies-and-donuts
ADR: 0902

Pies and donuts, flat. `Round = RoundShape.Pie` or `RoundShape.Donut` (`round: 'pie'`, `'donut'`) on a Chart Definition draws a stack of shares as circles: a slice a series, and a circle a position of the axis. Hiding a slice leaves its place empty and changes no other, a position with a missing value, with both signs or with a total of zero is an empty ring that says why, and a slice too thin to see is counted in a note. Labels stand inside a slice or beside the circle, the total in a donut's hole.
