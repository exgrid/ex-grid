# A table leaves the grid as CSV or `.xlsx` by functions the application calls over its own source

*Asked for by the user, 2026-12-26, in the project thread on the data formats the family reads and writes: item 5 of the ten
chosen to keep level with other grids, for 0.7.0. The sections were decided while building, on two lines set for all ten: no new
package or dependency, and functions the application calls, never a button of the grid's.*

ExGrid had no way to a file. A copy carries the Selection and is capped
([ADR-0005](./0005-copy-refuses-rather-than-truncates.md), which says "a separate export feature is required"), and the Docs
Site's Export page held writers of seventy lines to copy, one in C# and one in TypeScript. Every grid it is compared with
writes both files in a call. ExPivot already does, from a table read whole
([ADR-0886](./0886-a-report-leaves-as-csv-as-a-page-to-print-and-as-a-picture-from-one-table-read-whole.md)).

This amends ADR-0005's consequence above, [ADR-0591](./0591-what-is-copied-or-exported-is-the-data-as-it-is-and-a-formula-in-it-is-the-consumers-to-neutralise.md)
(one more CSV under it), and the Definition of Done's DA-1; its criteria are section 37 there.

## 1. One Export Table, made from the grid's own columns, and writers over it

```
readGridTable(source, columns, options)   GridTable.ReadAsync(source, columns, …)   the source's whole result
gridTable(rows, columns, options)         GridTable.Of(rows, columns, …)            rows already in hand, as on a server
exportCsv(table, options)                 ExportCsv.WriteAsync(table, stream, …)
exportXlsx(table, options)                ExportXlsx.WriteAsync(table, stream, …)
```

- **An Export Table is plain data**: columns, each with a name, a header, a value and the text it shows; every row; and, where
  the grid has them, the Header Groups as lines above the headers and which rows stand out. It knows no grid, so a page without
  one makes it by hand, and a format the family does not write is written from the same table.
- **It lives with the data, and so does the CSV writer**: `@ex-grid/data` and `ExGrid.Data`. The workbook's writer stands on the
  file layer, `@ex-grid/data-xlsx` and `ExGrid.Data.Xlsx`. The two functions that know a grid are `@ex-grid/core`'s and
  `ExGrid`'s. So **no package is added, the grid gains no dependency on `.xlsx`**, and a page that writes only CSV loads none of
  it. `@ex-grid/data-xlsx` now depends on `@ex-grid/data`, as `ExGrid.Data.Xlsx` has on `ExGrid.Data` since ADR-0330.
- **The grid still draws no button and writes no file** ([ADR-0001](./0001-consumer-pushes-the-window-grid-does-not-fetch.md)).
  It holds a Window. What is handed in is the application's source and its columns: the list the grid is handed, in the user's
  order and without what the user hid. An Action Column and a Mark Column hold no value and are left out; a Template Column is
  its value.
- **The whole result or a refusal.** `readGridTable` reads the result under the Sort and Filter in force. It waits for an
  answer in flight, so a Filter the user has just set is the file's too. A source that holds the result whole answers from it.
  One that fetches is asked for every row **in one request**, so the file is one answer and not pages taken at different
  moments, and for one row past the last, so a result that grew meanwhile is not taken for whole. Another number of rows than
  the source said is refused (`source`). *Rejected: paging through the source*, which would weld two states of a live table into
  one file that looks right.
- **Header Groups are lines above the headers**, a label in the first cell of its span. *Rejected: merged cells*, which break
  sorting a spreadsheet by the column under them, and which a CSV has none of.
- **Group and total rows stay in**, because they are rows of the result, and stand out in bold in an `.xlsx`. A collapsed group
  stays collapsed: its rows are not in the result.

## 2. A cell is what its value is

A value is read by what it is, never by what its column declares: a column called a number that holds a text writes the text.
Both platforms read alike, and the shared cases hold them to the same bytes.

| Value | In both files |
|---|---|
| Any of .NET's numbers; a `number`, a `bigint`, an exact decimal `{ mantissa, scale }` | A number in invariant digits and full precision |
| `bool`; `boolean` | A boolean |
| `DateOnly`, `DateTime`, `DateTimeOffset`; a Temporal date, date-time, zoned date-time or instant, a `Date` | A date, as the clock of its own offset shows it. A `Date` and an instant are written in UTC, as the grid shows them |
| `null`, `undefined`, `DBNull` | Nothing |
| A string, a time of day, and any other value by its own text | Text |

A function, a symbol and an invalid `Date` are no value: they are refused, naming the row and the column. *Rejected: writing the
text a cell shows*, except where a CSV is asked for it: `12,500` is twelve and a half in half of Europe.

## 3. CSV

RFC 4180: UTF-8 behind a byte order mark, without which Excel reads the machine's code page, lines ended by CR LF, a field
quoted where it holds the separator, a quote or a line break. A date is `2026-09-30`, with ` 12:00:00` where it has a time and
`+09:00` where it has an offset; the space, not ISO's `T`, is what a spreadsheet reads as a date. A line of one empty field is
written `""`, since a reader takes a line with nothing in it for no row.

- `values: 'text'` (`ExportCsvValues.Text`) writes what the screen shows. `separator` is the CSV reader's own list. `headers` and
  `byteOrderMark` may be turned off for a program that asks for neither.
- **`sanitizeFormulas`, off unless set**, is ADR-0591's opt-in, by the same two patterns as ExChart's and ExPivot's. It reads the
  **value's** kind: a number, a date or a boolean is never changed, whatever text it shows, and a header is a text like any other.

## 4. `.xlsx`

One sheet, through the family's own writer.

- **A number is a number Excel sums, a date a date it sorts, a boolean a boolean, and text is a shared string**, which Excel
  never evaluates whatever it begins with, so nothing is sanitised here.
- **`numberFormats` gives a column Excel's format code.** The grid's `format` is the application's own function, which no
  spreadsheet can run, so nothing is guessed from it. Without a code a number is General, and a date `yyyy-mm-dd`, with
  `hh:mm:ss` where it has a time. Excel's dates have no offset: the clock is written, and the offset said after it as literal text
  in the format code, so it is read and the date still sorts.
- **Excel's calendar begins in 1900.** An earlier date is written as its text. A number that is not finite is `#NUM!`, never a
  text that looks like data.
- **The headers are bold and frozen, and each column is as wide as what it holds**, up to 60 characters of text: a date in a
  column too narrow shows as hashes in Excel too. The widths are an estimate in whole numbers, the same on both platforms.
- **`tableName` makes the rows an Excel Table**, with its filter buttons and banded rows. Off unless named, because a Table has
  rules of its own: headers that differ and are not empty, and at least one row. A result of no rows is its headers alone.

## 5. Refused whole, by name

`ExportError` and `ExportException` say why (`text`, `tooManyRows`, `tooManyColumns`, `source`; and `value` in JavaScript, whose
rows may hold anything), and name the row and the column. A text longer than a cell's 32,767 characters, half of a surrogate
pair, and more rows or columns than a sheet has are refused, never cut or wrapped onto a second sheet.

**Every cell is read before anything is written**, so in .NET a refused table leaves the stream as it was, and an HTTP response
is still the application's to answer. That costs a second pass over the values, which also gives the `.xlsx` its styles and widths.
The headers of an Excel Table and the names of the sheet and the Table are checked as they are written, by the file layer.

## 6. In slices

A write yields every 30 ms, as a load does ([ADR-0064](./0064-the-snapshot-is-the-familys-immutable-data-held-in-columns.md)),
reports the rows written, and is cancelled between slices (`signal`, a `CancellationToken`), yielding nothing.

Measured on 2026-12-26 in the build container, a million rows of eight columns: `exportCsv` 3.3 s and 72 MB, `exportXlsx` 18 to 19 s
and 42 MB, both in Node with no slice over 53 ms; `ExportCsv` 0.9 to 1.4 s and `ExportXlsx` 7 s on .NET 10. In a browser that size is
better written on the server, by the same functions.

## Not taken

- **A menu command, a button or a download by the grid.** Offering a file and delivering it are the application's.
- **Only the selected rows or columns.** `gridTable` takes any list of rows and of columns, so a Selection is the application's
  to hand in.
- **Fills, fonts and borders in the `.xlsx`**, and a row's or a cell's own appearance. The file is the table's values. It can be
  taken later, from the same table.
- **Not checked in Excel**: no machine that builds the family has it. The files are read back by the family's own reader and
  opened in LibreOffice Calc. Excel shows fifteen digits of a number, so an identifier longer than that belongs in a text column.
