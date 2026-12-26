# An `.xlsx` worksheet is read into a Snapshot under a Schema, as a CSV is

*Decided on 2026-12-26, in the project thread that builds items 6, 7 and 3 of the data formats the user chose to have built
("all ten", 2026-12-26), for 0.7.0. Item 3 is "an `.xlsx` worksheet as a Snapshot for ExPivot and ExBoard". What is chosen inside
that is this ADR's, and is open to them. It is the ADR of its own that
[ADR-0330](./0330-exsheet-opens-and-saves-xlsx-with-a-reader-and-writer-of-its-own.md) left this to.*

## Context

ExPivot and ExBoard read a Snapshot ([ADR-0064](./0064-the-snapshot-is-the-familys-immutable-data-held-in-columns.md)), and a
Snapshot came from objects, a CSV, a database, Arrow or JSON. The file a user of a pivot most often has is an Excel workbook.
They had to save it as CSV first, which writes each cell as its format shows it: `1,234` for 1234.4, `9/30/26` for a date.

ADR-0330 built the file layer, `ExGrid.Data.Xlsx` and `@ex-grid/data-xlsx`, below ExSheet for this reason: a worksheet's cells
arrive as a stream, under limits, with every file that cannot be read refused by name.

## Decision

### 1. A Schema, declared as a CSV's is

`XlsxSchema.ReadAsync(stream, options)` in C#, `readXlsxSnapshot(schema, file, options)` in TypeScript. Nothing is guessed
(ADR-0064, Q22), and **what it shares with a CSV Schema has the same name and reads alike**: the columns with their `Name`, `Kind`,
`Header`, `Position` and `Caption`, a header row unless `HasHeader` is false, `BlankText` for the whole and for a column,
`RecordKey`. A column of the sheet that no one declared is skipped, and a declared one missing from the header is refused, naming
the header's own near spelling. What a CSV Schema says about reading text (separators, encodings, decimal points, date formats)
is not there, because a cell says it itself.

The options are the workbook's own (`XlsxReadOptions`): its limits, its password
([ADR-1006](./1006-a-workbook-protected-with-a-password-is-opened-with-it-and-saved-without-one.md)), its progress and its pacing.
A workbook already open is read too, so an application can list its sheets and let the user choose, or take several Snapshots
from one file.

- *(Rejected: a method on the Snapshot's own package. `ExGrid.Data` would know the file format, and a page that reads no `.xlsx`
  would load its reader.)*
- *(Not built: a Schema suggested from a file nobody has described, as `CsvSchema.SuggestAsync` suggests one. Nothing here stands
  in its way.)*

### 2. Which cells are read is said, or can be read one way only

- **`Sheet`** names the worksheet. Left out, the only one the workbook shows is read; where it shows several, the read is refused,
  naming them. *Rejected: the first, or the one that was open when the file was saved*, which changes with whoever saved it last.
  A hidden worksheet is read when it is named.
- **`Table`** names an Excel Table, on whichever sheet it stands, and is the surest way: Excel moves its bounds as rows are
  added. Its columns are matched by the names it gives them, and its totals row is no record.
- **`Range`** gives the cells, header row included: `B3:F200`, or `B3` for that cell and everything right of it and below.
- **Without a Range**, the records begin at column A and at the first row that shows a value, and end at the last one that does.
- **An empty row among the records is refused.** Excel ends a list at one, and what stands below may be another table or a note.
  Reading on would add it to the records, and stopping would drop records without a word. Empty rows after the last are none.
- **A Table's totals row among the records of a sheet is refused**, naming the Table: read as a record, it doubles every sum. A
  total row that no Table marks cannot be told from a record, and the Docs Site says so.
- A row that a filter or a user hides is a record. Of merged cells the first holds the value and the others none, as Excel's own
  Formulas and PivotTables read them.

### 3. A cell is read as what it is, and one of another kind is refused

| Kind | Takes |
|---|---|
| Text | Text as written; a boolean as `TRUE` or `FALSE`; a number only where its format shows the number itself (`General`, `0`, `@`) |
| Decimal | A number, to the fifteen significant digits Excel holds; one written as whole digits alone, to its last |
| Double | A number, as the file writes it |
| Integer | A number with no fraction |
| Date | A number that a date format shows, to the millisecond, in the workbook's own date system; a date the file writes as ISO 8601, its offset set aside |
| Boolean | A boolean |

- **A number held as text is refused**, not read. The green triangle in Excel's corner marks the same cell, and Excel's own SUM
  passes over it: a report would be short by it in Excel, and here the read says so. A file whose numbers are text is mended in
  Excel, or read as Text.
- **A number with no date format is no date**, so a year typed as 2026 is not a day of 1905. A date is no number.
- **An account number `4417` shown as `004417` by the format `000000` is refused as Text**, where a CSV would hold `004417`. The
  number is not what the user sees, and rendering Excel's formats is ExSheet's, not the file layer's. *Rejected: `4417`*, which
  looks right and matches nothing.
- **A Decimal is read to fifteen digits** because a file writes 0.29 as `0.28999999999999998`, the same double, and Excel shows
  0.29. A number too large for a Decimal, or so small that it would read as 0, is refused.
- **The 29 February 1900** that Excel counts and no calendar has is refused, and so is a time of day with no date.
- **An Error Value is refused** unless `BlankText` names it (`#N/A`), and a Formula gives the Value the file saved for it. One with
  no saved Value is refused: another program wrote the file, and opening and saving it in Excel gives it one. No Formula is
  computed, since the file layer has no engine.

### 4. Whole or refused, naming the cell

A read yields a Snapshot or fails whole (ADR-0064). What the records hold is refused as a `SnapshotException` (`SnapshotError`) with
the record, counted from one, and the column, as a CSV's is, and its message ends with the cell to look at in Excel: `Row 1,234,
column 'Revenue': 'O823.04' is text, not a number (cell I1235 of 'Sales').` A file that cannot be read is refused as every workbook is
(`XlsxException`, `XlsxError`), and a Schema that contradicts itself before a byte is read.

## Evidence

- 93 shared cases (`tests/cases/xlsx-snapshot`) are answered alike by both packages, refusals to the word.
- 1,000,000 records of five columns (39 MB; an Integer, a Text, a Date, an Integer and a Decimal), measured on a four-core cloud
  machine on 2026-12-26: 2.5 to 3.3 s on .NET 10, and 13 s in Node, of which 10 s are the cells' own reading. The page paints
  meanwhile, but for the last step, which builds the Snapshot's columns in one go: 0.06 s for 200,000 records and 0.35 to 0.6 s for
  1,000,000 in Node.
- On Blazor WebAssembly, the Docs Site published as it ships, in Chrome on the same machine: 5,000 sales of eight columns in 0.4 to
  0.7 s, and 50,000 in 4.0 s.

## Consequences

- `ExGrid.Data.Xlsx` and `@ex-grid/data-xlsx` answer Snapshots. Neither gains a dependency: both stood on the data package already.
- Which Number Formats show a date is asked by ExSheet's reader and by this one, so it moved to the code both compile in.
- The Docs Site's Security page tells a server that opens workbooks from outside what they may cost.
