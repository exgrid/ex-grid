Product: ExSheet
Kind: Behaviour
Docs: exsheet/xlsx#cells-exsheet-cannot-read
ADR: 0835

A cell of an `.xlsx` that ExSheet cannot read no longer refuses the whole file. A Formula that reads another workbook, say,
opens marked and shows the Value the file saved, which follows no change. What is computed from it is marked too, and
the Open Report lists each in `unreadCells` (`UnreadCells` in .NET). A number in a format ExSheet cannot read is shown as
General, marked. To refuse such a file as before, pass `unreadCells: 'refuse'` to `openXlsxWorkbook`, or an
`XlsxOpenOptions` whose `UnreadCells` is `XlsxUnreadCells.Refuse` to `ReadAsync`.
