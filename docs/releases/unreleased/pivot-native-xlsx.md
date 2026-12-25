Product: ExPivot
Kind: Added
Docs: expivot/xlsx#as-a-pivottable-of-excel
ADR: 0889

A report can be written to `.xlsx` as a **PivotTable of Excel's own**, with `PivotTableXlsxWriter` in `ExPivot.Xlsx` and `writePivotTableXlsx` in `@ex-grid/pivot-xlsx`, so a reader goes on pivoting it in Excel. The file holds the report and, on a second sheet, every record behind it, those the report filters out included. A report Excel would show another figure for, such as one with a Distinct Count, is refused by name; the report as cells is still written for every layout.
