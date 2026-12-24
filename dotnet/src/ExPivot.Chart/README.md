# ExPivot.Chart

ExPivot's **Pivot Chart**: the chart of the report a Pivot Layout makes, as a `ChartDefinition` that
`ExChart` draws. The bars show the rows, the order, the filters and the figures of the table. It
references no component, so a server makes the definition with no Blazor in the process.

```csharp
await using var reports = PivotReportSource.From(source);
var chart = await PivotChart.ReadAsync(reports, layout, new() { Stack = true });
```
```razor
<ExChart Definition="chart.Definition" />
```

- **Rows are the positions, column Items and Value Fields the series.** Subtotals and grand totals
  are left out; a collapsed Item is one position.
- **A Value Field is bars from zero**, or a line where you say `Level`, in a panel of its own unless
  you put two together. Its figures are written by its number format.
- **Only what adds up is stacked**: a Sum or a Count, whose Stack then totals the report's own row.
  An Average stays side by side, and a note under the chart says so.
- **Nothing is made up.** An empty cell has no bar, an Error Value is counted in a note, and a
  report filter that hides something is named in one.
- **`PivotChartFollower`** keeps a chart beside a pivot: give it each layout, and it answers with
  each chart, the newest layout's always the one that stands. Give it a report source of its own.
- **`CellOf`** answers the report's row and column a clicked bar was read from.

> **ExPivot.Chart ships with ExPivot, at the same version.** While the version is `0.x`, the API
> may change from one version to the next; each version's
> [Release Notes](https://ex-grid.com/release-notes) say what changed.

## Requirements

.NET 10 or newer. `ExPivot.Engine` and `ExChart.Engine` come with it, at exactly this version. Add
`ExChart`, or `ExChart.MudBlazor`, to draw the chart.
