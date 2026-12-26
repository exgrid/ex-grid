# ExSheet.Xlsx

ExSheet's **`.xlsx` support**: a workbook read into a **Workbook Document**, beside an **Open
Report** of what the file held that was not carried, and a Workbook written back to a file. It
references no component, so a server converts files with no Blazor in the process; the file itself
is read and written by `ExGrid.Data.Xlsx`. A **CSV** is opened and saved as a Sheet too ([below](#a-csv)).

- **Every worksheet becomes a Sheet**, in the file's order, and the worksheet shown is the Sheet
  shown.
- **Constants and Formulas are carried**: numbers, text, booleans and Error Values; Formulas with
  Excel's stored `_xlfn.`, `_xlws.` and `_xlpm.` prefixes taken off, shared formulas expanded into
  each cell's own, and a spilled array as its anchor's Formula. **No stored Value is taken**:
  opening the document computes every Value again.
- **A workbook on the 1904 date system** has its date serials moved to 1900's, which changes no
  date.
- **A cell ExSheet cannot read is marked, and the rest opens**: a Formula the engine cannot read, a reference to a
  defined name that is not carried, to another workbook or to an Excel Table that is not carried, an array formula
  (Ctrl+Shift+Enter) that a spilling Formula would not fill the same cells as, a What-If data table. The cell keeps its
  Formula, shows the Value the file saved, and is marked (`Sheet.UnreadMark`), as is every cell computed from it. A
  Number Format the engine does not read is kept, its number shown in General. `XlsxOpenOptions.UnreadCells` set to
  `XlsxUnreadCells.Refuse` refuses the whole file by name instead.
- **A workbook with macros opens without them** (`.xlsm`, `.xltm`): none is run or kept, the Open Report says so
  (`NotCarriedKind.Macros`), and saving writes a plain `.xlsx`. A Formula that calls a function written in VBA shows
  `#NAME?` unless the application declares a function of that name.
- **A workbook protected with a password opens with it** (`XlsxReadOptions.Password`), and is saved without one.
  `XlsxOpenException.FileRefusal` says `Encrypted` when a password is needed and `WrongPassword` when it is not the one.
- **What no mark can carry is refused by name**, and nothing opens: a constant that is no Value a cell holds, and every
  file the file layer refuses.
- **A Formula the file does not mark as a dynamic array** takes one Value of a range, and opens with the `@` Excel 365
  shows: `=A1:A3*2` as `=@A1:A3*2`.
- **An Excel Table opens as a Sheet Table**, and a Formula reads it in every form a file stores
  (`Sales[@Cost]`, `Sales[[#Totals],[Cost]]`). Its style is kept, not drawn. One that cannot be a
  Sheet Table is listed in the Open Report with why. It is saved as an Excel Table again.
- **The Open Report** lists what was not carried — hyperlinks, defined names that stand for
  what ExSheet does not read, and the rest — and
  the cells whose Formulas name a function ExSheet does not support, which open as `#NAME?`. The
  package shows nothing; the application decides how to tell the user.

- **Cell Formats cross both ways** at cell, row and column level — Number Formats the engine reads,
  alignment, wrapping and indent, the Font's typeface, size, colour and emphasis, solid fills and borders — with column
  widths and the row heights set by hand in Excel's own units, and merged cells. A theme colour is carried as the RGB value the file's theme gives it.
- **Conditional formatting crosses both ways**: the rules that colour a cell, the colour scales, the data
  bars and the icon sets, in Excel's order. A rule ExSheet has no place for — an average by standard
  deviations, a Formula it cannot read — never refuses the file: it is left out, and the Open Report says which.
- **Data validation crosses both ways**: what may be typed, the lists, the input messages and the error
  alerts. A rule whose Formula ExSheet cannot read, or a list with an item that holds a comma, is left out
  and said the same way.
- **Notes and comments cross both ways**: each cell's Note, and its thread with every reply, its author, its
  moment and whether it is resolved. The look of a Note's text, a Note kept open over the Sheet and whom an
  `@` names are left out and said the same way.
- **Saving writes the Workbook as it stands**: every Sheet, each Formula with the Value it shows,
  Excel's prefixes put back, and the workbook marked to be calculated in full when Excel opens it,
  so a program that does not calculate still reads the Values the user saw. Each **Linked Table**
  is written as an Excel Table on a worksheet of its name, holding its rows as they stand, so that
  `Positions[PV]` keeps working in Excel. What cannot be written faithfully is refused by name, and
  nothing is written.

> **ExSheet.Xlsx ships with ExSheet, at the same version.** While the version is `0.x`, the API
> may change from one version to the next; each version's
> [Release Notes](https://ex-grid.com/release-notes) say what changed.

## Requirements

- **.NET 10 or .NET 11.** The package targets `net10.0` and `net11.0`. It reads and writes the same on both, but for one answer that is the runtime's: .NET 11 checks a zip entry's checksum as it is read, so a file with a part that does not match its checksum is refused there, where .NET 10 reads it.
- **`ExSheet.Engine` and `ExGrid.Data.Xlsx`, at exactly this package's version.**

## Install

```sh
dotnet add package ExSheet.Xlsx
```

Add `--prerelease` for a prerelease, a version with a suffix such as `-rc.1`.

## Opening a workbook

```csharp
using System.Globalization;
using ExSheet.Engine;
using ExSheet.Xlsx;

await using var file = File.OpenRead("book.xlsx");
try
{
    var (document, report) = await XlsxWorkbookReader.ReadAsync(file, CultureInfo.GetCultureInfo("en-GB"));
    foreach (var item in report.NotCarried) Console.WriteLine(item.Description);
    foreach (var cell in report.UnsupportedFunctions)
        Console.WriteLine($"{cell.Sheet}!{cell.Cell} names {string.Join(", ", cell.Functions)}, and shows #NAME?");
    foreach (var cell in report.UnreadCells) Console.WriteLine(cell.Description);
    var workbook = Workbook.Open(document);
}
catch (XlsxOpenException refused)
{
    Console.WriteLine(refused.Message);   // The file is protected with a password, and none was given …
}
```

**The culture is the application's.** A workbook stores its numbers and dates in one form in every
language, so no Value read from it depends on a culture; what does is how the user's typing is read
afterwards, and how Values are shown. The application declares it, as a CSV's encoding is declared.

`XlsxReadOptions` passes the file layer's limits, progress and pacing through: the read goes a batch
of cells at a time, reports its progress and yields between slices, and a cancellation token stops
it between them. See `ExGrid.Data.Xlsx` for the limits and what they count.

## Saving a workbook

```csharp
// Written beside the file and moved over it, so a refused Workbook leaves no empty or partial book.xlsx.
var temporary = "book.xlsx.tmp";
try
{
    await using (var file = File.Create(temporary))
        await XlsxWorkbookWriter.WriteAsync(workbook, file);
    File.Move(temporary, "book.xlsx", overwrite: true);
}
catch (XlsxSaveException refused)
{
    Console.WriteLine(refused.Message);   // Sheet 'Trades', cell B2 (=C2+1): The cell shows #CIRC! …
}
finally
{
    File.Delete(temporary);
}
```

**The write takes a snapshot of the Workbook before it first yields** — every Sheet's document, every
Value shown, its spills and each Linked Table's rows — and builds the file from that snapshot, so the
file is the Workbook as it stood when the call was made. It builds a slice at a time, as a read goes:
`XlsxSaveOptions` takes `Progress` (`XlsxSaveProgress`, the elements written of those the file
writes), `SliceBudget` and `Yield`, and the cancellation token stops it between slices with nothing
written. The package is held in memory, compressed, and handed to the stream asynchronously, which
an ASP.NET response body accepts.

- **Every Formula is written with its Value**, `RAND()`'s included, and as a dynamic array over the
  cells it spills into, so Excel computes it as ExSheet does.
- **Each Linked Table is written as an Excel Table** of its name, on a worksheet of its name after
  the Sheets: its columns' names in a header at A1, its rows below as they stand when the call is
  made. A Formula that reads it is written as it is (`SUM(Positions[PV])`), so it reads the table in
  Excel. Opened in ExSheet again, the worksheet holds a **Sheet Table** and the Formulas read that:
  nothing in a file can say that a table is the application's data, so it is not a Linked Table. Its columns are as
  wide as what they hold, up to 60 characters. A Linked Table holds a date as its serial:
  `XlsxSaveOptions.LinkedTableFormat` names a column's Number Format, by the table's name and the column's, and
  without it such a column is written as numbers such as `46380`.
- **Refused by name, with nothing written:** a Linked Table that has not answered (its Formulas
  show `#GETTING_DATA`), one that holds no rows (an Excel Table holds at least one, and its Formulas
  would answer otherwise), more rows than a worksheet holds under its header (1,048,575) or more
  columns than its 16,384, and one whose name is already a Sheet's, one a worksheet cannot have or
  one Excel gives no Table (`A01`); a Formula that reads a Linked Table or a column the Workbook does
  not declare, a column whose name begins or ends with a space or holds `@`, a tab, a line break or
  one of `, : . " { } $ ^ & * + = - < > /` (until Excel is asked how a file stores one), or a
  Linked Table's name on its own (`=SUM(Positions)`, `#NAME?` in ExSheet and the table in Excel); a
  cell that shows `#CIRC!` (a file cannot hold it,
  and Excel would show 0), a Formula Excel
  would not take (longer than its 8,192 characters, a text constant over 255, calls nested past
  64 levels, a call of more than 255 arguments, a name a `LET` binds called
  inside that name's own value), text longer than its 32,767, half of a surrogate pair, a Sheet's name a file cannot
  carry, more cells than `XlsxSaveOptions.MaxCells`, and more uncompressed bytes than
  `XlsxSaveOptions.MaxUncompressedBytes`. Both limits are by default the most a file is read with,
  so what is written opens again; a Sheet formatted on many rows and many columns counts a cell
  wherever a formatted row crosses a formatted column that records a part the row does not.

## A CSV

```csharp
await using var file = File.OpenRead("settlements.csv");
var opened = await CsvWorkbookReader.ReadAsync(file, CultureInfo.GetCultureInfo("en-GB"));
foreach (var kept in opened.KeptAsText)
    Console.WriteLine($"Column {kept.Column + 1}: {kept.Count} kept as text ({kept.Reason}), such as {kept.FirstText} in {kept.FirstCell}");
var workbook = Workbook.Open(opened.Document);

await using var saved = File.Create("saved.csv");
await CsvWorkbookWriter.WriteAsync(workbook, saved);
```

- **A field is a number or a date only where nothing written is lost.** `00123`, a number of more than fifteen digits, `3-4`,
  `+81312345678` and `=A1+1` stay the text the file holds, and `KeptAsText` says so by column and reason.
  `CsvOpenOptions.TextColumns` keeps a whole column as text, and `Culture` says which country's numbers the file holds.
- **One Sheet is saved**, its Values in full and its dates as `2026-09-30`, so the numbers and dates come back as they were. The
  Formulas, the formats and the other Sheets are not in a CSV.

## Opening and saving in an ExSheet

An ExSheet on the page opens a file at its place in the Input Order with `OpenAsync`, and saves at its
own with `SaveAsync`. ExSheet references no file format: the application chooses the file (Blazor's
`InputFile`) and hands over the read still to do, and it sends the written file where it wants.

```razor
<InputFile accept=".xlsx" OnChange="OpenAsync" />
<button @onclick="SaveAsync">Save</button>
<ExSheet @ref="_sheet" @bind-Workbook="_workbook" />

@code {
    private ExSheet? _sheet;
    private WorkbookDocument? _workbook;

    private async Task OpenAsync(InputFileChangeEventArgs e)
    {
        XlsxOpenResult? opened = null;
        try
        {
            // The read takes its place now: what is typed meanwhile waits, and lands on the Workbook it opens.
            if (await _sheet!.OpenAsync(async token =>
            {
                opened = await XlsxWorkbookReader.ReadAsync(e.File.OpenReadStream(10_000_000, token), CultureInfo.GetCultureInfo("en-GB"), null, token);
                return opened.Document;
            }))
            {
                // Show opened.Report.
            }
            // false: Escape cancelled it, and the Workbook is as it was.
        }
        catch (XlsxOpenException refused)
        {
            // Nothing opened; refused.Message names the Sheet and the cell.
        }
    }

    private async Task SaveAsync()
    {
        using var file = new MemoryStream();
        // The Workbook as the inputs before the save left it, its snapshot taken before the writer first yields.
        await _sheet!.SaveAsync(workbook => XlsxWorkbookWriter.WriteAsync(workbook, file).AsTask());
        // Send file.ToArray() where the application wants it.
    }
}
```

- **An opening while a cell is being edited is refused by name** (`SheetRefusedException`), as a save
  is, and nothing is read.
- **While the file is read, the Sheet says so** in its notice and its grid is busy. **A plain Escape in
  the Sheet typed against a page that shows the opening cancels it**, whether it still waits behind earlier
  inputs or is reading: the Sheet's grid shows it from the call on (its Settled Stamp's
  `data-ex-work-placed`), the read's token is cancelled and the Workbook stays as it was. An Escape typed
  against a page that did not yet show it is an ordinary key: what it was typed against decides it, not
  when it arrives. A refused read leaves the Workbook as it was too, and says why; an Escape too late, or
  with nothing to cancel, is said.
- **When the document arrives it replaces the whole Workbook**: the undo stack is cleared, the Linked
  Tables the application declared are gone with it, and `WorkbookChanged` is raised with it.
- **A save while a cell is being edited is refused by name** (`SheetRefusedException`), since the file
  would quietly lack what is being typed.
