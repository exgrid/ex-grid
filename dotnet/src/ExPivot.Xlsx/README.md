# ExPivot.Xlsx

ExPivot's **`.xlsx` output**: the report a Pivot Layout makes of a report source's data, written to
a file **as the cells it shows**. It references no component, so a server writes the file with no
Blazor in the process; the file itself is written by `ExGrid.Data.Xlsx`.

```csharp
await using var reports = PivotReportSource.From(source);
await using var file = File.Create("report.xlsx");
var written = await PivotReportXlsxWriter.WriteAsync(reports, layout, file);
```

- **The file is the report, not a PivotTable.** Excel opens plain cells: nothing to refresh, no
  pivot cache, no source data in the file. What is on the sheet is what the report showed.
- **Report filters come first**, one row each, saying `(All)`, the one Item shown or
  `(Multiple Items)`; then one row per header tier, then the report's rows.
- **Labels are text and values are numbers.** An exact value is written from its own digits, an
  Error Value as the error. Group rows, subtotals and grand totals are bold, and a child label in
  the Compact form is indented. A collapsed Item stays collapsed: its children are not in the file.
- **The header rows and the label columns are frozen.**
- **A Value Field's number format** is a .NET format string, and a cell's is an Excel format code.
  `N`, `F`, `P`, `C` and `E` and the custom formats both languages share are written as the code
  that shows the same; any other format is listed in the answer's `NotCarried`, and its cells are
  numbers in General. Excel writes separators as its own locale does.
- **As a PivotTable of Excel's own**, for a reader who will pivot it again: `PivotTableXlsxWriter.WriteAsync(reports,
  layout, file)` writes the report under a PivotTable and every record behind it on a second sheet, and refuses by name
  what Excel would show another figure for.
- **What cannot be written is refused by name**, and nothing reaches the stream: a report the
  source refuses, more rows or columns than a worksheet has, a label a cell cannot hold.

> **ExPivot.Xlsx ships with ExPivot, at the same version.** While the version is `0.x`, the API
> may change from one version to the next; each version's
> [Release Notes](https://ex-grid.com/release-notes) say what changed.

## Requirements

.NET 10 or newer. `ExPivot.Engine` and `ExGrid.Data.Xlsx` come with it, at exactly this version.
