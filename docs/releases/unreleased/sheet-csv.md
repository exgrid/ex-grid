Product: ExSheet
Kind: Added
Docs: exsheet/csv
ADR: 1003

ExSheet opens and saves CSV: `CsvWorkbookReader` and `CsvWorkbookWriter` of `ExSheet.Xlsx`, `openCsvWorkbook` and `saveCsvWorkbook` of `@ex-grid/sheet-xlsx`. A field that a number or a date would not hold whole (`00123`, a sixteen-digit reference, `3-4`) stays the text the file has, and the result lists what stayed text and why. A Sheet is saved with its values in full and its dates as `2026-12-30`, which come back as they were.
