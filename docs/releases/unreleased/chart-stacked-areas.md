Product: ExChart
Kind: Added
Docs: exchart/series#stacked-areas
ADR: 0900

Stacked areas. Levels that name the same `Stack` (`stack`) are drawn as areas on one another, and one Level alone in a stack as a filled area from zero. The tooltip gives each series' own value and the exact total, a click names the series whose area it falls in, and `PointLabels` and `StackLabels` write values and totals. Where a series has no value the whole stack has a gap and a note counts the positions; positive and negative values stand on their own sides of zero, with a line at the total. Rates and prices are still refused in a stack, as are bars and areas in the same one.
