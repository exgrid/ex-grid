Product: ExPivot
Kind: Added
Docs: expivot/export#one-report--read-once
ADR: 0886

A report can leave ExPivot as CSV, on paper or as a PDF, and as a PNG picture, whole and not only the rows on screen. **CSV**
and an HTML page come from `PivotReportTable` (`pivotReportTable`) in the engine, on a server too. **Print** is `PrintAsync`
(`printPivotReport`): it cuts a wide report to pages that repeat its labels and headers, and the browser's dialog saves it as a
PDF. **A picture** is `PictureAsync` (`pivotReportPicture`), in the colours the pivot has on the page.
