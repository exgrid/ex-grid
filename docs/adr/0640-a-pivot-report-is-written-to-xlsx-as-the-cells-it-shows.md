# A Pivot Report is written to `.xlsx` as the cells it shows

*Decided with the user, 2026-12-15, in the project thread "Finish ExPivot later rows and Excel output". The
user asked for the report's Excel output, which no ADR held: it stood neither in
[ADR-0059](./0059-expivot-is-a-pivot-table-drawn-by-exgrid-as-its-consumer.md)'s first version nor in
its Later column. Section 1 was put to the user as a choice (the report as cells, a real Excel
PivotTable, or cells now with the PivotTable listed as Later), and the user chose **the report as
cells**. The writers were built on that option, the one recommended, while the choice was open.*

This amends [ADR-0059](./0059-expivot-is-a-pivot-table-drawn-by-exgrid-as-its-consumer.md)'s packages
and its table of what ExPivot holds, [ADR-0330](./0330-exsheet-opens-and-saves-xlsx-with-a-reader-and-writer-of-its-own.md)
section 2 (who stands on the file layer) and the Definition of Done's DA-1 and §29.

## Context

A user who has laid a report out in ExPivot wants to hand it on: to a colleague without the
application, into a deck, into a workbook that already holds last month's. Today the only way out is
Copy, which carries the Selection as text and as HTML numbers
([ADR-0005](./0005-copy-refuses-rather-than-truncates.md)) and is capped at a million cells. The
research of 2026-12-10 found the same request open on other pivots (Telerik's Blazor PivotGrid, "export
to Excel", 40 votes, still in development).

The family already writes `.xlsx` with no dependency: `@ex-grid/data-xlsx` and `ExGrid.Data.Xlsx` are
the file layer, and `@ex-grid/sheet-xlsx` and `ExSheet.Xlsx` map a Workbook onto it (ADR-0330). ADR-0330
section 2 put the file layer in a package of its own so that ExGrid and ExPivot could stand on it
later.

## Decision

### 1. The file holds the report's cells, not an Excel PivotTable

The worksheet holds what the report shows: its labels, its header tiers, its values as numbers, its
subtotals and grand totals, laid out as the report's form lays them out. It is not a PivotTable part
over a cache of the records.

- **A report's numbers are ExPivot's, computed under ADR-0060's rules, and the file carries those
  numbers.** A PivotTable part is recomputed by Excel from the records when the file opens. The file
  would then show Excel's totals, under Excel's rules for what a field's Items are, and not the ones
  the user was looking at.
- **A server's Pivot Source holds no records in the browser.** It answers Leaf Aggregates
  ([ADR-0066](./0066-expivot-asks-a-pivot-source-and-a-server-answers-with-leaf-aggregates.md)), and a
  PivotTable's cache needs every record. Cells are written for every source.
- **The file layer writes cells today.** A PivotTable needs three more kinds of part (the cache's
  definition, its records, the table's definition) and the rules that keep them consistent, in both
  writers.

*Rejected for now:* a real PivotTable, which a reader could pivot again in Excel. It is a different
feature (handing over the data with a starting layout, where this one hands over a report) and can be
decided on its own later, for the bundled source alone. *(Decided 2026-12-24 as a second function beside this one, for any source
that answers its records whole: [ADR-0889](./0889-a-pivot-report-is-also-written-as-a-pivottable-of-excels-own.md).)*

### 2. Two packages, beside ExSheet's

```
@ex-grid/pivot-xlsx   → @ex-grid/pivot-engine, @ex-grid/data-xlsx
ExPivot.Xlsx          → ExPivot.Engine, ExGrid.Data.Xlsx
```

- **Neither references a component**, so a server writes a report with no browser and no Blazor in the
  process: a scheduled report, a file attached to a message.
- **An application that never writes a file carries none of it**: `@ex-grid/pivot` and `ExPivot` do not
  reference either package, and the pivot's own script does not grow.
- **Delivering the file is the application's**, as it is for a Workbook (ADR-0330 section 2): the
  write returns the file, and the application downloads it, posts it or stores it. ExPivot draws no
  export button of its own. The Docs Site's Example shows the button a Consumer adds.
- The references point one way, as [ADR-0019](./0019-one-repository-many-packages.md) requires. DA-1's
  list of who may reference `ExGrid.Data.Xlsx` gains `ExPivot.Xlsx`.

### 3. The write asks a report source for one Window of the whole report

The write is a function of a report source
([ADR-0151](./0151-server-pivots-send-report-windows-and-share-the-local-engine.md)), a Pivot Layout
and the report's display settings. It asks the source for a single Window that holds every row.

- **One Window is one Report Version.** A report written from several Windows could mix two versions
  of live data; the source would have to be asked again from the start each time the data moved, and a
  report over data that ticks faster than it is written would never finish (the spine's sixth rule: an
  outcome never depends on timing).
- **Pending Rows are asked for, not written as pending.** Over a server that answers Sibling Windows
  (ADR-0370 section 3), a Window of the whole report moves each Sibling Window to hold every sibling,
  which the server answers or refuses under its own caps. A refusal is the write's refusal.
- **The report is the source's as it stands when written, under the layout handed in.** It is not a
  copy of what a component on screen holds: with live data the file may be one change newer than the
  screen. The settings (locale, words, Order Key policies) are the ones the application gives its
  component, handed in the same way.
- **The request marks no changes** (`markChanges: false`): a file has no Change Highlight.

### 4. How the report lies on the sheet

One worksheet, named by the application or `Pivot Report`.

- **The report filters come first**, as Excel puts them above a PivotTable: one row for each field in
  the Filters Area, its caption in the first column and what it shows in the second: `(All)`, the one
  Item shown, or `(Multiple Items)`, in the report's words. An empty row follows them. A file leaves
  the application, and a total that leaves without saying what it was filtered by reads as the total
  of everything. Hidden Items of a row or column field need no line: the Items the report shows are
  its rows and its headers.
- **The column header** takes one row per tier and one for the leaf headers. A Header Group's label
  stands in the first cell of its span, on its tier's row, and no cells are merged, as Excel's own
  PivotTable merges none unless asked. A label column's header stands on the leaf row.
- **A row's labels** are written in the label columns, as the text the report shows, a number Item's
  and a date Item's included: a label is a name, and Excel would show a number cell under its own
  General and its own locale where the report shows the field's format. The same holds for a header.
  The Compact form's indent is the cell's indent, one level per level, which is how Excel itself draws
  the Compact form.
- **A value cell is a number, an Error Value, or empty.** A number computed exactly is written from its
  own digits, any other as the shortest text that reads back as the same double. Excel holds fifteen
  significant digits of what it reads. `#DIV/0!` and `#NUM!` are written as error cells, so that a
  formula over them in Excel answers as it would over Excel's own.
- **The header rows and the label columns are frozen**, as they are pinned on screen.
- **Bold says what a row is**: the header, a group row, a subtotal and a grand total, the rows the
  grid paints in a heavier weight ([ADR-0024](./0024-row-kind-is-a-declared-role-not-a-hierarchy.md)). No colour is written: the report's colours are Visual Tokens of the application's
  theme ([ADR-0027](./0027-appearance-travels-in-css-geometry-travels-in-csharp.md)), which a file does
  not have.
- **A column is as wide as its longest text**, counted in characters (a wide East Asian character as
  two) with a margin, because a value column at Excel's default width shows `####` for most money. It
  is an estimate: Excel measures in its own font.
- **A collapsed Item stays collapsed**: its one row carries its totals, as on screen. The file has no
  expand button and no rows it does not show.

### 5. A number format is carried where Excel has the same one, and said where it has not

A Value Field's number format is a .NET format string (ADR-0060). A cell's format in a file is an Excel
format code. They overlap but are not one language.

- **Carried**: no format (Excel's General, which ADR-0060's General already answers as); a Show Values
  As percentage with no format of its own (`0.00%`); a custom format made of digit placeholders, the
  decimal point, the group separator, `%`, quoted or escaped literal text, an exponent and up to three
  sections; and the standard formats `N`, `F`, `P`, `E` and `C` with their precision, each
  laid out as the report's culture lays it out: where the sign, the percent sign and the currency symbol
  stand, how many decimals, whether digits are grouped. The currency symbol is written as text. Up to
  thirty decimals, which is what a format code takes.
- **Not carried, and said**: any other format. Its cells are written as numbers in General, and the
  write's answer lists each Value Field whose format was not carried, with the format. This is
  ADR-0330 section 4's third kind: what changes how a cell looks, and no Value.
- **The file's numbers are shown under Excel's locale, not the report's.** A format code names the
  group and decimal separators by position, and Excel writes them, the minus sign and the percent sign
  as its own locale does, and groups digits by threes. A report laid out under `de-DE` opens in an
  English Excel with English separators and the same numbers.
- **`excelFormatCode` and `ExcelFormatCode.Of` are public**, so an application can tell its user which
  formats a file will carry before it is written.

*Rejected:* writing a value as the text the report shows. The text would always match the screen, and
the cells would no longer sum.

### 6. What refuses the write

By name, with nothing written, never a file cut short (the spine's first rule):

- the report source's own refusal, passed on with its kind and sentence: the source's caps, an Order Key
  that failed, a server that did not answer;
- a report of more rows than a worksheet's 1,048,576 or more columns than its 16,384, once the filter
  and header rows and the label columns are counted;
- a label, a header or a caption longer than the 32,767 characters a cell of Excel holds, or holding
  half of a surrogate pair, which a file cannot carry. The refusal names the row;
- rows the source left unanswered (Pending Rows it did not fill): a file holds no row it cannot show;
- a sheet name Excel would not take, which is the file layer's own refusal (a `TypeError`, an
  `ArgumentException`), as for any sheet it is asked to add;
- the application's abort signal or cancellation token.

The first four are a `PivotXlsxError` or a `PivotXlsxException`, whose reason is `source`,
`tooManyRows`, `tooManyColumns` or `text`. In .NET nothing reaches the stream: the file layer hands it
bytes only when the write completes.

### 7. What the file layer gains

`createXlsxWriter`'s `addSheet`, and `XlsxWriter.AddSheet`, take the rows and columns a sheet's view
freezes. Both writers write the same `pane`, held by the shared cases, as every part is (ADR-0330,
ADR-0370 section 2). ExSheet's writer does not use it yet: carrying a Sheet's frozen panes is
[ADR-0600](./0600-pinned-rows-are-the-leading-and-trailing-rows-of-the-result.md)'s.

## Considered options

- **A real Excel PivotTable** (section 1).
- **The write inside `@ex-grid/pivot` and `ExPivot`, behind a toolbar button.** One gesture for the
  user and nothing for the Consumer to write. Every pivot application would carry the zip and XML
  writers, and the component would deliver a file, which ADR-0330 left to the application. ExChart
  draws download buttons of its own, for a picture of what is on screen; a report file is data leaving
  the application, which is the application's to allow.
- **The write as a method of the component's handle, over the report it holds on screen.** The file
  would be exactly the screen's Report Version. A whole-report Window asked of the component's own
  report source would replace the Window it holds for its next comparison (ADR-0153), and the Blazor
  component's report lives in the browser while its Consumer's code and `ExPivot.Xlsx` live in .NET.
  A function of the source and the layout is the same on both platforms.
- **Several Windows, written as they arrive.** Less held in memory at once. Section 3 says why not; the
  report is already bounded by the source's caps.
- **Outline levels on the rows, so that Excel's own ± collapses a group.** Excel's outline puts its
  summary row below or above for the whole sheet, and a report mixes group rows, subtotal rows and
  collapsed Items. Left out until asked for.

## Consequences

- **`ExPivot.Xlsx` and `@ex-grid/pivot-xlsx` are packed, checked and published with the family**, at
  its version and from its tag.
- **ADR-0059's table gains a row**, "The report written to `.xlsx`", and its Later column a row for a
  real Excel PivotTable only if the user chooses to list it.
- **§29 of the Definition of Done gains PV-51 to PV-54** (what is written, the formats carried and
  said, the refusals, the two writers alike), and DA-1 names `ExPivot.Xlsx`.
- **The two writers are held together by shared cases**, as a reader and a writer of `.xlsx` have no
  differential run: `tests/cases/pivot/xlsx.json` (a data set, a layout, and the styles, shared strings
  and sheet written, or the refusal) and `xlsx-formats.json` (a format, a culture, the code). ExPivot.Xlsx
  writes the answers. Its test project compiles the engine's case reader, so `ExPivot.Engine` shows it
  its internals, as it shows them to the differential runs' oracle.
- **The Docs Site's ExPivot pages gain "Write a report to .xlsx"**, with an Example whose button writes
  the report on screen's layout and downloads it.
- **Nothing here is asked of Excel.** The file's cells are the report's, and how Excel shows a format
  code is Excel's.
