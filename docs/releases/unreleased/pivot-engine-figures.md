Product: ExPivot
Kind: Added
Docs: expivot/chart
ADR: 0752

The pivot engine writes a figure and an Item for use outside the report: `PivotNumberFormat.Write` writes a number as a
value cell shows it, and `formatPivotFigure` now takes no format too, for Excel's General. `PivotItemKey.ToValue` is the
value an Item's key names. `PivotNumberFormat.ExcelCode` (`excelFormatCode`, now exported by `@ex-grid/pivot-engine` as
well as by `@ex-grid/pivot-xlsx`) is the Excel format code of a .NET number format, and `pivotReportNumbers` the separators
a report's settings write numbers with.
