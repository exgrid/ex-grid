# ExSheet opens and saves `.xlsx` with a reader and writer of its own

*(Numbered ADR-0320 until 2026-10-20. That block had been reserved on `main` by ExChart's Chart Spec
first, so this branch moved into the block [`docs/agents/numbering.md`](../agents/numbering.md) reserves
for it. Commit messages before then use the old number.)*

*(Decided with the user, 2026-10-20, in a grilling (Q1 to Q5, then X1 to X4) that stopped half-way
for [ADR-0331](./0331-exsheet-holds-a-workbook-of-sheets-behind-sheet-tabs.md): two answers had only
worked around ExSheet's one Sheet, so the user decided that ExSheet holds a Workbook first. This ADR
was first written as a proposal for one Sheet; it now reads and writes a whole Workbook. The user took
the recommendation of every question except Q5 and X1.)*

[ADR-0046](./0046-exsheet-is-a-general-purpose-sheet-drawn-by-exgrid-as-its-consumer.md) and
[ADR-0048](./0048-a-sheet-document-holds-entries-and-exsheet-holds-the-one-undo-stack.md) left
`.xlsx` to "a separate package when it comes", and
[ADR-0071](./0071-a-sheets-cell-format-is-document-data-painted-on-white-paper.md) left theme colours
to it. This ADR says which packages read and write it, what crosses between a Workbook and a file,
what is refused, and how opening a file takes its place in the Input Order
([ADR-0240](./0240-input-to-one-product-instance-is-taken-in-one-order.md)).

## Decision

### 1. Our own reader and writer, with no dependency

- **The format is a zip of XML parts, and the BCL reads both.** `System.IO.Compression` and
  `System.Xml`'s `XmlReader`/`XmlWriter` are enough, so nothing is added, as `ExGrid.Data`'s CSV reader
  adds nothing ([ADR-0064](./0064-the-snapshot-is-the-familys-immutable-data-held-in-columns.md)).
- **A reader of our own reads only what it understands and refuses the rest by name.** A general
  library models the whole format and leaves the question of what was dropped to whoever maps it; the
  first principle needs it answered part by part, in one place.
- *Rejected:* DocumentFormat.OpenXml (a large assembly in every WebAssembly application that
  references the package) and ClosedXML (the whole workbook held as objects, which does not scale to
  large files). EPPlus is under a commercial licence.

### 2. Two packages: the workbook itself, and ExSheet's mapping over it (Q1)

```
ExGrid.Data.Xlsx   → ExGrid.Data        the file: parts, shared strings, styles, cells read and written as a stream;
                                         a worksheet read into a Snapshot under a Schema (ADR-1002)
ExSheet.Xlsx       → ExGrid.Data.Xlsx, ExSheet.Engine
                                         a Workbook Document read from a file, a Workbook written to one
```

- **The file layer is shared**, so that reading a worksheet into a Snapshot for ExGrid and ExPivot
  later does not read the zip and the XML a second time. It sits beside `ExGrid.Data.Arrow`, in the same
  shape: an application that never touches `.xlsx` carries none of it, and an ExSheet application
  already carries `ExGrid.Data` through ExGrid. *(2026-12-26: it writes an Export Table of `ExGrid.Data`'s as a sheet as well,
  [ADR-1004](./1004-a-table-leaves-the-grid-as-csv-or-xlsx-by-functions-the-application-calls-over-its-own-source.md), so
  `@ex-grid/data-xlsx` now depends on `@ex-grid/data`, as this package always has on `ExGrid.Data`.)*
- **Neither package references a component**, so a server converts files with no Blazor in the process.
- **Choosing a file and delivering the written one are the application's**, as persisting a document
  already is (ADR-0048): `InputFile` gives a stream, and the application sends the written one where
  it wants. ADR-0021's list does not grow.

*Rejected:* the file layer inside `ExGrid.Data`, beside the CSV reader (every grid application would
carry it); the two packages written independently (the file read twice).

### 3. A whole Workbook is opened and saved

Every worksheet becomes a Sheet, in the file's order, and the worksheet shown becomes the Sheet shown.
References across Sheets and 3D References (ADR-0331 §7) are carried as written. *(Q2 first decided
"one worksheet per opening"; ADR-0331 replaced it.)*

### 4. What a workbook holds falls into three kinds

**Carried**: the Sheets and their names; constants (numbers, text, booleans, Error Values); Formulas,
with Excel's stored `_xlfn.` and `_xlws.` prefixes taken off on reading and put back on writing, and
shared formulas expanded into each cell's own; spilled arrays
([ADR-0125](./0125-a-formula-whose-result-is-an-array-spills-as-excel-365s-does.md)) as their anchor's
Formula; Number Formats the engine reads; horizontal alignment; the Font's colour, bold, italic,
underline and strikethrough; solid fills; the border styles ADR-0071 has; column widths, in Excel's
own unit. A workbook on the 1904 date system has its date serials moved to 1900's, which changes no
date.

**Refused by name, and nothing opens** — anything that would change a Value, or the number a cell
shows:

*(2026-12-24: only a file that is not a plain `.xlsx`, one past its limits and a constant no cell holds are refused
now. A Formula or a Number Format the engine does not read opens marked, showing the Value the file saved, unless the
application asks for the refusal, [ADR-0835](./0835-a-cell-of-a-file-that-cannot-be-read-is-marked-and-shows-what-the-file-saved.md).)*

- a Formula the engine cannot read;
- a reference to a defined name that is not carried, to another workbook, or to an Excel Table (§6);
  *(2026-12-24: a defined name was refused whatever it stood for; they are carried now,
  [ADR-0832](./0832-a-defined-name-stands-for-an-absolute-formula-and-is-the-workbooks-or-one-sheets-own.md). So was an Excel Table; one is
  carried as a Sheet Table, and refuses the file only where it is left out and a Formula reads it,
  [ADR-0833](./0833-a-sheet-table-names-a-range-of-a-sheet-and-its-columns.md).)*
- a legacy multi-cell array formula; *(2026-12-24: one opens where ExSheet's spilling Formula fills the same cells
  with the same Values, and a Formula that is not a dynamic array is given the `@` Excel shows,
  [ADR-0834](./0834-a-formula-reads-excels-array-constants-reference-operators-and-at-and-a-files-older-formula-is-given-its-at.md).)*
- **a Number Format the engine does not read** (Q3), as ADR-0048 refuses one in a Sheet Document. A
  cell shown in General instead would show a date as `45000`, or drop a currency symbol, and look
  plausible; *(2026-12-24: the engine reads the codes practical workbooks carry, accounting, elapsed time,
  locales, conditions and fractions among them,
  [ADR-0830](./0830-a-number-format-reads-the-codes-practical-workbooks-carry-and-an-accounting-format-fills-its-cell.md).)*
- a file that is not a plain `.xlsx`: `.xlsm`, `.xlsb`, `.xls`, an encrypted file. *(2026-12-26: an `.xlsm` opens without its macros,
  [ADR-1005](./1005-a-workbook-with-macros-opens-without-them-and-says-so.md); an add-in, `.xlam`, is refused.
  An encrypted file opens with its password, [ADR-1006](./1006-a-workbook-protected-with-a-password-is-opened-with-it-and-saved-without-one.md).)*

The refusal names the Sheet, the cell and what it held, as the CSV reader names a row and a column.

**Not carried, and said**: what changes how a Sheet looks, or what else the file held, but no Value:
font names and sizes, row heights, vertical alignment, wrapping, indent and rotation, merged cells,
pattern and gradient fills, conditional formatting, data validation, notes and comments, hyperlinks,
pictures and charts, frozen panes, hidden rows and columns, protection, print settings, rich-text runs
inside a cell (the text is carried), tab colours, a Sheet's being hidden (it opens shown, ADR-0331 §4),
defined names that stand for what the engine does not read and no Formula reads (ADR-0832), an Excel Table that cannot be a Sheet Table and no Formula reads (its cells are
carried), a table's look (ADR-0833), and the link from a colour to the theme (§8).

A Formula naming a function ExSheet does not support is **carried**: it shows `#NAME?`, which
ADR-0047 already makes the honest answer, and the Open Report lists it, so the application can say so
before the user meets it.

### 5. The Open Report

Reading returns, beside the Workbook Document, the **Open Report**: what was not carried, and the
cells whose functions ExSheet does not support, each with its Sheet and place. The package shows
nothing; the application decides how to tell the user, and the Docs Site's Example shows one way.

### 6. Writing: Values with every Formula, and each Linked Table on a Sheet of its own

- **Every Formula is written with its Value, and the workbook is marked to be calculated in full when
  Excel opens it** (Q4). A workbook is read by programs that do not calculate (previews, data
  libraries), and the Value is what the user saw: ADR-0048's own rule for what goes outward. **Reading
  never takes a stored Value**: every Value is computed again, as for a Sheet Document. *(2026-12-24: but for an
  Unread Cell's, which is marked, [ADR-0835](./0835-a-cell-of-a-file-that-cannot-be-read-is-marked-and-shows-what-the-file-saved.md).)*
- **Writing is taken from the Workbook as it stands**, not from a Workbook Document, because the
  document holds neither Values nor a Linked Table's rows. The Values written are the ones on screen,
  `RAND()`'s included ([ADR-0180](./0180-rand-and-randbetween-draw-from-the-sheet-seed-and-draw-again-at-each-change.md)).
- **Each Linked Table is written as an Excel Table on a worksheet of its own** (Q5), named after it,
  holding its rows as they stand when the file is written. Its Formulas are written as they are, so
  `Positions[PV]` keeps working in Excel. The write is refused by name while a Linked Table has not
  answered (`#GETTING_DATA`), when its rows exceed Excel's 1,048,576, or when its name is already a
  Sheet's. *(Recommended against, and chosen: refusing the write of a Formula that reads a Linked
  Table.)*
- **That worksheet is written for Excel, and is not read back as a Linked Table** (X1). Nothing in an
  `.xlsx` can say that a table is the Consumer's data, and a mark hidden in the file would hold only
  until a rename in Excel or a tool that drops it. Opened again in ExSheet, it is a worksheet whose
  Excel Table Formulas read, which §4 refuses until ExSheet reads Excel Tables. **So a workbook ExSheet
  wrote with a Linked Table in it opens in Excel, and opens in ExSheet only once Excel Tables are
  supported**, by an ADR of their own. *(Recommended against, and chosen: a hidden declaration read
  back as the Linked Table.)*
  *(2026-12-24: Excel Tables are supported, [ADR-0833](./0833-a-sheet-table-names-a-range-of-a-sheet-and-its-columns.md):
  such a workbook opens in ExSheet, the worksheet holding a Sheet Table its Formulas read. It is still not a Linked Table.)*
- *(2026-12-24, [ADR-0891](0891-a-boards-sheet-is-written-as-an-excel-file-where-nothing-draws-it.md).)* **That worksheet's columns
  are as wide as what they hold**, and the caller may name the Number Format of a column, since a Linked Table holds a date
  as its serial and says of no column that it is one.

### 7. The culture is the application's (X2)

A workbook stores numbers and dates in one form in every language, so no Value read from it depends on
a culture. What does is how the user's typing is read afterwards, and how Values are shown (ADR-0331
§2). **Reading takes the Workbook's culture from the application**, which declares it, as a CSV's
encoding is declared rather than guessed (ADR-0064). Writing records none; Excel shows a workbook in
its reader's culture. *Rejected:* guessing from the language a workbook records, which turns a typed
`1,234` into 1.234 when the guess is wrong.

### 8. Theme colours are read as the RGB the file's theme gives them (X3)

A colour that names a theme slot and a tint is resolved, through the workbook's own theme part, to the
RGB value Excel paints, and recorded as that. A document still holds Automatic or RGB only (ADR-0048,
ADR-0071). The link to the theme is listed as not carried; writing records RGB values. *Rejected:*
theme colours in ExSheet's Cell Format (a mechanism of its own in format and paint, for an ADR if it
is ever wanted), and refusing them (nearly every workbook has them).

### 9. Large files, and what a file may not do

- **A worksheet's XML is read as a stream**, cell by cell, never as a document. Shared strings are the
  one part held whole, because cells refer to them by index.
- **Reading works in batches**, reporting progress and yielding between them, as the CSV reader does,
  so a browser application stays responsive while a large file is read.
- **A workbook is untrusted input.** DTDs are prohibited, and the uncompressed size and the cell count
  have limits the application may raise; beyond them the file is refused by name, not read in part.
  The default limits are set from a measurement in the first ticket, not from reasoning.
- *(2026-12-26.)* **An element read whole is read 64 levels deep, and a part that nests deeper is refused by name.** Some parts are
  read as whole elements: a Table, an AutoFilter, conditional formats, validations, comments. Reading one called itself once a
  level, so a file of 4 KB that nested 200,000 elements overflowed the stack, and on .NET an overflow ends the process, a server's
  included. Excel nests fewer than ten.

### 10. Opening a file takes one place in the Input Order (X4)

A file is opened by the application, outside the instance, and read for as long as it takes. If the
application set the `Workbook` parameter when the read finished, a key typed meanwhile would land on
the old Workbook or the new one depending on how long the read took, which the spine's sixth rule
refuses.

- **ExSheet gains a method that replaces its Workbook with one still being read.** The application
  calls it from its Open button's handler, and the replacement takes its place in the Input Order
  there. Inputs behind it wait until the document arrives and are then taken against the new Workbook,
  or refused visibly when what they were taken against no longer holds (ADR-0240 §4).
- **While it is read, the instance says so**, as a paste under way does, and **Escape cancels it**,
  under the exception ADR-0240 §12 accepts for a paste: both outcomes are said aloud. A refused or
  cancelled read leaves the current Workbook as it was.
- When it lands it replaces the whole document, with ADR-0048's consequences: the undo stack is
  cleared, and an open edit is discarded and announced.
- Setting the `Workbook` or `Document` parameter keeps working, for a document the application
  already holds.
- **Writing is taken at its own place in the order**, against the Workbook as the inputs before it left
  it. While an edit is open, it is refused by name, as ADR-0048 refuses the commands that change a
  Sheet: the file would quietly lack what the user is typing. *(Settled by ADR-0048's rule, not put to
  the user.)*

*As built (xlsx ticket 06, 2026-10-21):*

- **The shape.** `ExSheet.OpenAsync(read)` takes the read as a function of a `CancellationToken`, so the
  read starts at the opening's turn in the order, not when the application calls; it returns whether the
  document landed. `ExSheet.SaveAsync(write)` hands the application the Workbook as the inputs before it
  left it, and the application writes the file (`XlsxSaveOptions.Progress` reports the write as it goes).
- **Opening while an edit is open is refused** (`SheetRefusedException`, `EditIsOpen`), as saving is,
  and the edit stays open. *Decided with the user, 2026-10-21*, in place of the discard-and-announce
  this section first said: a document that replaces the one being typed in would quietly lose the typing.
- **Escape cancels the opening when typed against a page that shows it.** From the call on, waiting or
  being read, the Sheet's grid names the opening in its Settled Stamp; a plain Escape typed against it
  cancels the opening, and one typed before the page showed it is an ordinary key (ADR-0240 §12, as built
  for work of the Consumer's). An opening cancelled before its turn ends cancelled, even if an edit was
  opened meanwhile. An Escape that comes too late is answered aloud: the opening had landed, or had
  otherwise ended.
- **Disposing the Sheet cancels the opening**, and nothing lands afterwards.
- `MaxCells` counts every cell written and every row a row format writes, so a sheet of formatted empty
  rows cannot get round it.

*Over the Script Core (2026-10-28, as ADR-0350 section 6 has it):* Blazor's `ExSheet.Script.ExSheet` takes the
opening's place in the order where the application's call reaches the browser. On Blazor Server that is a round
trip after the application's own control was used, since the Sheet's keys no longer cross the circuit behind it.
A key typed in between means the Workbook the page still shows, whose Settled Stamp does not yet name the opening,
as an Escape typed then does (ADR-0240 §12). On WebAssembly the call is made in the task that handles the control,
and nothing comes between.

## Consequences

- Two new shipped packages, packed and smoke-tested as the others are (ADR-0042).
  *(2026-10-24, decided with the user: they are published from `0.2.0`, on the family's train, ADR-0042's
  note of that date.)*
- `CONTEXT.md` gains **Open Report**.
- Round-tripping a workbook through ExSheet loses what §4 lists as not carried. It is said each time, by
  the Open Report, and never silently.
- A workbook ExSheet writes with a Linked Table in it cannot be opened in ExSheet until Excel Tables
  are; that ADR is the next one this one points at. *(2026-12-24: it is ADR-0833, and such a workbook opens.)*
- Reading a worksheet into a Snapshot for ExGrid and ExPivot is left to an ADR of its own, over the same
  file layer. *(2026-12-26: it is [ADR-1002](./1002-an-xlsx-worksheet-is-read-into-a-snapshot-under-a-schema-as-a-csv-is.md).)*
- The Docs Site gains a page for `.xlsx` on ExSheet, with an Example that opens a file, shows its Open
  Report and saves it, and a Change Note is written when it is built.

## Protection is carried *(2026-12-15)*

[ADR-0650](./0650-a-sheet-is-protected-as-excels-is-cells-are-locked-and-a-protected-sheet-refuses-what-would-change-them.md) section 10: a cell format's `<protection locked>` and a
worksheet's `<sheetProtection sheet="1">` are read and written, in the file layer (`XlsxProtection`, the
writer's `protect`) and in ExSheet's mapping. Before, a protected worksheet opened unprotected with one
`protection` line in the Open Report. Now it opens protected, and the Open Report's `protection` line is
said only for what is still not carried, its detail naming which: `password`, `allowances` or `ranges`.
A new kind, `hiddenFormulas`, says a cell's `hidden`. Protect Workbook is not read and not reported.

## Frozen panes are carried *(2026-12-22)*

[ADR-0730](./0730-a-sheets-frozen-panes-are-document-data-shown-as-its-pinned-rows-and-columns.md) section 5: a
worksheet's first `<sheetView>`'s `<pane>` whose `state` is `frozen` or `frozenSplit` opens as the Sheet's Frozen
Panes, and a Sheet's panes are written as Excel writes them (`XlsxFrozenPanes` in the file layer, which ExPivot's
report already wrote, ADR-0640). Before, every frozen pane opened unfrozen with one `frozenPanes` line in the Open
Report. Now `frozenPanes` is said only for what is still not carried, its detail naming which: `split`, a split
that is not frozen, which opens unsplit, or `scrolled`, a frozen pane whose view began below row 1 or right of
column A, which opens frozen from the top.

## Hidden rows and columns are carried *(2026-12-22)*

[ADR-0731](./0731-a-sheets-hidden-rows-and-columns-are-document-data-and-the-grid-is-shown-the-rest.md) section 1: a
row marked `hidden`, every row a sheet does not list where its `sheetFormatPr` hides rows by default (`zeroHeight`),
and a column marked `hidden` or given a width of 0 open as the Sheet's hidden rows and columns, and a Sheet's are
written as Excel writes them. The file layer reads the rows as runs (`XlsxRowRun`) and writes them, listing the shown
rows under `zeroHeight` where more rows are hidden than shown, so a Sheet that hides everything below its data is not a
million `<row>` elements. Before, each opened shown with a `hiddenRows` or `hiddenColumns` line in the Open Report. Now
those kinds are said only of a file that hides every row or every column, which a Sheet cannot show, and which opens
with them shown.

## Groups of rows and columns are carried *(2026-12-24)*

[ADR-0820](./0820-an-xlsx-files-groups-of-rows-and-columns-are-carried-and-exsheet-draws-no-outline.md) section 2: the
outline levels of a file's rows and columns, the marks that a group is collapsed and the side its summary stands on
open with the Sheet and are written again. Before, they were dropped and the Open Report did not say so, which section 4
above does not allow: rows a folded group hid came back hidden with nothing in Excel to open them by. What is still
not carried is `showOutlineSymbols="0"`, said as `view`.

## A `LAMBDA`'s prefixes are carried *(2026-12-24)*

[ADR-0845](./0845-a-lambda-is-a-value-a-formula-calls-and-what-microsofts-pages-leave-open-is-refused.md): beside `_xlpm.`, a
parameter written `[y]` is stored `_xlop.y`, its uses `_xlpm.y`, and a function named where a `LAMBDA` is asked for
`_xleta.SUM`. All three are read and written. A call of a bound name was refused in saving, because the engine read it as
one of an unknown function; it is now saved as `_xlpm.f(2)`. Refused still is a call of a `LET` name inside that name's own
value, whose stored form has not been seen. `_xlop.` and `_xleta.` are taken from two published accounts of files Excel
wrote (XlsxWriter's documentation and Collabora's), not from a file of our own yet.

## Conditional formatting is carried *(2026-12-24)*

[ADR-0770](./0770-a-sheets-conditional-formats-are-document-data-judged-by-the-engine-and-painted-over-its-cell-formats.md) section 6: a
worksheet's `<conditionalFormatting>`, and the conditional formats of its extension list, open as the Sheet's Conditional
Formats and are written as Excel writes them, with their differential formats. Before, every worksheet with one opened
without it and with one `conditionalFormatting` line in the Open Report. Now that line is said only for what is still not
carried, its detail naming which: `dataBar`, `iconSet`, `stdDev`, `formula`, `rule` or `look`. Data bars and icon sets are
carried since [ADR-0772](./0772-a-data-bar-and-an-icon-set-are-conditional-formats-the-engine-places-and-the-grid-draws.md),
so those two name only a rule of that kind that cannot be read. A rule never refuses the file, whatever its Formula holds: section 4 refuses what would change a Value, and a rule changes none.

## Data validation is carried *(2026-12-24)*

[ADR-0773](./0773-a-sheets-data-validations-are-document-data-the-engine-judges-an-entry-with-it-in-and-the-sheet-asks-as-excel-does.md)
section 8: a worksheet's `<dataValidations>`, and those of its extension list, open as the Sheet's Data Validations and are
written as Excel writes them. Before, every worksheet with some opened without them and with one `dataValidation` line in the
Open Report. Now that line is said only for what is still not carried, its detail naming which: `formula`, `rule`, `message` or
`imeMode`. A validation never refuses the file, for the reason a conditional format does not.

## Notes and comments are carried *(2026-12-24)*

[ADR-0776](./0776-a-cell-carries-a-note-or-a-comment-thread-and-the-file-keeps-both-as-excel-does.md) section 6: a worksheet's
notes, and its threads of comments with the workbook's list of persons, open as the Sheet's Annotations and are written as Excel
writes them. Before, every worksheet with some opened without them and with one `notesAndComments` line in the Open Report. Now
that line is said only for what is still not carried, its detail naming which: `look`, `shown`, `mention`, `author` or `unread`.
None refuses the file, a damaged part included, for the reason a conditional format does not.

## Typefaces and sizes are carried, and the workbook's own font with them *(2026-12-24)*

[ADR-0875](./0875-a-cell-may-have-a-font-of-its-own-measured-as-the-grids-is-and-its-row-grows-to-hold-it.md) section 6: the file's first font opens as the Workbook's Normal Font and is written first, where every file was written in Calibri 11 before; a cell format's font that is another opens as the cell's own. `fontNamesAndSizes` in the Open Report now says only a size outside 1 to 409 points and a name
that is blank or longer than 31 characters. Section 3's "counted in the default font's digit" is as it was: widths are counted in the Normal Font's digits on both sides, so the number is the same.

## Row heights, wrapping, vertical alignment and indent are carried *(2026-12-24)*

[ADR-0873](./0873-a-sheets-rows-have-their-own-height-and-a-cells-text-is-placed-in-it.md) section 6: a height set by hand (`ht` beside `customHeight`, and a `sheetFormatPr` that says one for every row) opens as the Sheet's, in points, and a cell format's `vertical`, `wrapText` and `indent` as
its Text Placement. The file layer reads the heights as runs (`XlsxRowHeightRun`) and writes them, the commonest once where more rows have one than not. Before, each opened at one height, on one line, at the bottom, with a line in the Open Report.
Now `rowHeights` says only a height no row can have; `verticalAlignment` only text justified or distributed down its row; and `textLayout` only rotation, shrinking and an indent past 250. Text justified or distributed, which Excel
wraps whatever the file says of wrapping, opens wrapped.

*(The same day, [ADR-0874](./0874-text-runs-over-the-empty-cells-beside-it-in-a-sheet-and-is-centred-across-a-selection.md) section 5:)* `horizontal="centerContinuous"` is carried both ways as Center Across Selection. `horizontalAlignment` in the Open Report now says only fill, justify and distributed.

## Merged cells are carried *(2026-12-24)*

[ADR-0877](./0877-a-sheets-merged-cells-are-one-cell-to-select-edit-and-paint-and-hold-one-entry.md) section 7: a worksheet's `mergeCells` opens as the Sheet's Merged Cells and is written where it has any. **One whose covered cells hold values is not carried**: Excel
hides such values and still counts them in every `SUM`, and a Merged Cell here holds one Entry. Its cells open as cells, each value in view, and `mergedCells` in the Open Report, which said every merge before, now says only those. The borders and the fill a file gives the covered cells are read as any cell's, so unmerging shows them.
