Product: ExBoard
Kind: Added
Docs: exboard#an-excel-file--with-no-screen
ADR: 0891

A Board's sheet is written as an Excel file where nothing draws it, on a server or in a scheduled job: `ToWorkbook(now)` of a bound sheet (`toWorkbook` in TypeScript) answers a workbook with its formulas computed over the rows and its columns as wide as what they show, and ExSheet's `.xlsx` writer writes it. The model calls `draw_board` as before.
