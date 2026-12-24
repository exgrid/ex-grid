Product: ExGrid
Kind: Added
Docs: exgrid/sorting-filtering#this-month--last-30-days
ADR: 0854

A column of dates is filtered by a period, such as this month, last quarter or the last 30 days, in its menu or by name in the Filter Row. A source receives two ordinary clauses with the name beside them in `FilterSpec.period`, and the grid writes the dates again as the day turns, so a saved "this month" is always the month it is. A Chrome of your own that draws the filter panel offers the view's `periods` through `setPeriod`.
