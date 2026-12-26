# ExGrid.Data.Xlsx

The cells of an **`.xlsx` workbook**, read and written as a stream, with **no dependency** outside
.NET: `System.IO.Compression` reads the zip, and `XmlReader` and `XmlWriter` its parts. It is the
file layer of the Ex family's `.xlsx` support: ExSheet maps a workbook to its own through
`ExSheet.Xlsx`, and a server converts files with no Blazor in the process.

- **The model is the file's own.** A number is its text, a Formula its stored text (with Excel's
  `_xlfn.` prefixes), a style an index into the styles part. Nothing is interpreted.
- **A worksheet is read as a stream**, a batch of cells at a time, never as a document. The shared
  strings are the one part held whole, because cells refer to them by index.
- **Reading works in slices**, reporting progress and yielding between them — the shared strings
  as `OpenAsync` reads them, then each worksheet — so a browser application keeps painting while a
  large file is read.
- **A file it cannot read faithfully is refused by name**, and nothing of it is read: not a zip,
  an Excel add-in (`.xlam`), a binary workbook (`.xlsb`), an Excel 97–2003 workbook
  (`.xls`), a protected workbook without its password, Strict Open XML, a part that declares a DTD, a part that is not
  well-formed, and a file past the size or cell-count limit.

- **A workbook with macros (`.xlsm`, `.xltm`) is read without them.** Its VBA project is never
  opened; `HasMacros` says that the file holds one.
- **A workbook protected with a password is read with it** (`XlsxReadOptions.Password`), as Excel 2007 and later
  encrypt one: AES, under Agile or Standard encryption. `XlsxRefusal.Encrypted` says that a password is needed,
  `WrongPassword` that it is not the one, `UnsupportedEncryption` that none would help. Nothing is written encrypted.

> **`ExGrid.Data.Xlsx` ships beside `ExGrid.Data`, at the same version.** While the version is
> `0.x`, the API may change from one version to the next; each version's
> [Release Notes](https://ex-grid.com/release-notes) say what changed.

## Requirements

- **.NET 10 or .NET 11.** The package targets `net10.0` and `net11.0`. It reads and writes the same on both, but for one answer that is the runtime's: .NET 11 checks a zip entry's checksum as it is read, so a file with a part that does not match its checksum is refused there, where .NET 10 reads it.
- **`ExGrid.Data`, at exactly this package's version.**

## Install

```sh
dotnet add package ExGrid.Data.Xlsx
```

Add `--prerelease` for a prerelease, a version with a suffix such as `-rc.1`.

## A table in one call

```csharp
await ExportXlsx.WriteAsync(table, stream, new()
{
    SheetName = "Trades",
    TableName = "Trades",                                     // an Excel Table, with filter buttons
    NumberFormats = new Dictionary<string, string> { ["Pv"] = "#,##0.00" },
}, token);
```

`table` is an `ExportTable` of `ExGrid.Data`: your own columns over your own rows, or an ExGrid grid's whole result
(`GridTable.ReadAsync(source, columns)` in `ExGrid`). Numbers, dates and booleans are cells of their own kind, text is text,
the headers are bold and frozen, and each column is as wide as what it holds. What a worksheet cannot hold refuses the write
by name (`ExportException`) before a byte is written.

## A worksheet as data

```csharp
var schema = new XlsxSchema(
[
    new XlsxSchemaColumn("Account", SnapshotKind.Text),
    new XlsxSchemaColumn("Balance", SnapshotKind.Decimal),
    new XlsxSchemaColumn("Opened", SnapshotKind.Date) { Header = "Opened on" },
])
{
    Table = "Accounts",                 // an Excel Table; or Sheet = "2026", Range = "B3:F200"
    BlankText = ["n/a", "#N/A"],
    RecordKey = "Account",
};

Snapshot snapshot = await schema.ReadAsync(stream, new XlsxReadOptions { Progress = progress }, token);
```

A Schema is declared as `ExGrid.Data`'s `CsvSchema` is, and nothing is guessed. A cell is read as what it is: a number held as text,
a number that no date format shows in a Date column, an Error Value that `BlankText` does not name and a Formula with no saved
Value refuse the read, naming the row, the column and the cell (`SnapshotException`). So do an empty row among the records and an
Excel Table's totals row, because reading past either would add what is no record. A workbook already open (`XlsxReader`) is read
the same way, so an application can list its `Sheets` first and let the user choose.

## Reading

```csharp
using ExGrid.Data.Xlsx;

await using var file = File.OpenRead("book.xlsx");
using var book = await XlsxReader.OpenAsync(file, new XlsxReadOptions { Progress = progress }, token);

Console.WriteLine($"{book.Sheets.Count} sheets, '{book.Sheets[book.ActiveSheet].Name}' shown");
using var sheet = book.OpenSheet(0);
while (await sheet.ReadAsync())
{
    foreach (var cell in sheet.Cells)
        Console.WriteLine($"{cell.Reference}: {cell.Formula?.Text ?? cell.Text ?? cell.Value}");
}
```

`OpenAsync` reads the workbook part (the sheets in order, the one shown, the 1904 date system and
the defined names), the shared strings, the styles and the theme. `OpenSheet` then reads one
worksheet's cells: its column widths come first, `ConditionalFormats` holds its conditional
formatting and `DataValidations` its data validation once every cell is read, and `OtherElements` lists what else it holds
(hyperlinks, print settings, extensions and the rest), none of which
is read: each comes as an `XlsxElement` with its attributes, its text and its first children, enough
for the program reading the file to judge whether it holds anything that matters to it.
`ReadTables` answers a worksheet's Excel Tables: each one's name, range, columns, totals row and style.
`ReadComments` reads what a worksheet says about its cells: its notes, and its threads of comments with who
wrote each and when. `AddNote` and `AddCommentThread` write them, in the parts Excel has for them.

A stream that cannot seek — a browser's `IBrowserFile` stream, a request body — is copied into
memory first, as far as the size limit allows. An Excel 97–2003 file, or a protected one whose
password is not given, is told apart by its header and directory: a stream that cannot seek is
read no further than the last sector they need. A protected file is decrypted into memory whole.

### Limits

A workbook is untrusted input. Beyond either limit the file is refused by name, never read in part;
an application raises them for files it trusts.

| Option | Default | Counts |
|---|---|---|
| `MaxUncompressedBytes` | 1 GiB | every part's uncompressed bytes, as the zip declares them; a part is never read past what it declares |
| `MaxCells` | 10,000,000 | the cells of every worksheet, as they are read |

A protected file says how often its password is hashed, up to the format's own 10,000,000 times (Excel writes 100,000). A
server that opens files from outside passes a cancellation token with a time limit.

### Styles and colours

`Styles` holds the custom Number Formats, the fonts (colour, bold, italic, underline,
strikethrough, name and size), the fills, the borders (Excel's thirteen line styles) and the cell
formats with their alignment. A colour is kept as the file writes it — an RGB value, a theme slot,
an indexed entry or automatic, each with a tint — and `Theme.Resolve` gives the RGB value it
paints, through the workbook's own theme.

## Writing

```csharp
await using var output = File.Create("out.xlsx");
await using var book = XlsxWriter.Create(output, new XlsxWriteOptions { FullCalculationOnLoad = true });
var sheet = book.AddSheet("Trades", [new XlsxColumn(0, 0, Width: 18)]);
sheet.Write(new XlsxCell(0, 0, XlsxCellType.SharedString, null, Text: "Notional"));
sheet.Write(new XlsxCell(1, 0, XlsxCellType.Number, "1000000.25"));
sheet.Write(new XlsxCell(2, 0, XlsxCellType.Number, "1000000.25", Formula: new XlsxFormula("SUM(A2:A2)")));
await sheet.FlushAsync();   // between batches of a large sheet
await book.CompleteAsync();
```

Cells are written row by row, left to right. Text written as a shared string is gathered into the
shared strings part; every write to the output stream is asynchronous, so an ASP.NET Core response
body takes it directly.

**An Excel Table** is added to a sheet before its header's row is written, and its header's cells
are then written as text equal to its columns' names; the writer refuses a header cell that is not,
and a sheet that ends without one. The table part, the sheet's relationship to it and its content
type are written for it, with an AutoFilter and Excel's default table style. Its name follows
Excel's rules for a Table's, and no other table or defined name of the workbook has it.

```csharp
var positions = book.AddSheet("Positions");
positions.AddTable(new XlsxTable("Positions", HeaderRow: 0, FirstColumn: 0, ["Desk", "PV"], DataRows: 1));
positions.Write(new XlsxCell(0, 0, XlsxCellType.SharedString, null, Text: "Desk"));
positions.Write(new XlsxCell(0, 1, XlsxCellType.SharedString, null, Text: "PV"));
positions.Write(new XlsxCell(1, 0, XlsxCellType.SharedString, null, Text: "EMEA"));
positions.Write(new XlsxCell(1, 1, XlsxCellType.Number, "1000000.25"));
```
