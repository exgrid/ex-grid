Product: ExPivot
Kind: Added
Docs: expivot/chart
ADR: 0752

A Pivot Chart: the chart of a pivot report, with the table's rows, order, filters and figures, and no total beside the
Items it adds up. Two new packages make it, `ExPivot.Chart` for .NET and `@ex-grid/pivot-chart` for npm, and ExChart
draws it: `PivotChart.ReadAsync` (`readPivotChart`) reads a layout's report once, and `PivotChartFollower`
(`followPivotChart`) keeps a chart beside a pivot as the layout and the data change. Bars stand side by side, on top of
one another where the figures add up, or lie across, with the outer row fields' names said once under their Items as in
Excel; a row field of dates is placed in time where you ask for it; and `CellOf` (`cellOf`) leads from a clicked bar to
its row and column of the report.
