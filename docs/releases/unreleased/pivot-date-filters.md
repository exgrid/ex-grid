Product: ExPivot
Kind: Added
Docs: expivot/layout#date-filters-and-several-filters-on-a-field
ADR: 0882

A field of dates takes Excel's **Date Filters**: before, after or between days, a quarter or month, or a period told from
today such as last month, this week or year to date. It works in Filters, Columns and Rows, and follows the reader's own day
past midnight unless `Today` (`today`) gives one. A layout can also let a field carry several filters at once, as Excel's
"Allow multiple filters per field" does, so a report can show the ten best days of last month. An AI can ask for both
through `draw_board`.
