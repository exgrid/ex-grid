Product: Data
Kind: Added
Docs: data#from-an--xlsx-worksheet--under-a-schema
ADR: 1002

A worksheet of an `.xlsx` is read into a Snapshot, so ExPivot and ExBoard draw it without a CSV in between: `XlsxSchema.ReadAsync` in
`ExGrid.Data.Xlsx`, `readXlsxSnapshot` in `@ex-grid/data-xlsx`. The Schema names an Excel Table, a sheet or a range, and each column's
kind, as a CSV's does. A cell of another kind, an empty row among the records and an Error Value nobody named refuse the read, naming the
cell.
