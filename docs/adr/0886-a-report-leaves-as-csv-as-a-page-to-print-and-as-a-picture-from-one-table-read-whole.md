# A report leaves as CSV, as a page to print and as a picture, each from one table read whole

*Asked for by the user, 2026-12-24: item 53 of the enhancement list, writing to PDF, CSV and pictures, and printing.*

A report left ExPivot as a copy of the Selection or as an `.xlsx` file ([ADR-0640](./0640-a-pivot-report-is-written-to-xlsx-as-the-cells-it-shows.md)).
Printing the page printed the part of the report the Viewport showed, since the grid draws only its Window. A program that
reads CSV, a mail that wants a picture and a meeting that wants paper had nothing.

## 1. One table, read once, and writers over it

**`pivotReportTable(source, layout, options)` (`PivotReportTable.ReadAsync`) reads the whole report** from a report source as
one Window, so it is one Report Version, as ADR-0640 section 3 has it. The table is plain data: what each report filter shows,
the header's tiers, and each row's role, labels and values, a value as the text shown and as its locale-free number. A report
the source refuses, or leaves Pending Rows in, is refused by name (`PivotTableError`, `PivotTableException`).

Every writer is a function of that table. An application that offers three formats reads the report once and offers the same
figures in all three, and one that wants a format ExPivot does not write, Markdown or a slide, writes it from the same table.
The table and the two writers that make text are the engine's, on both platforms, so a server writes them with no browser.

**ExPivot still draws no export button**: offering a file and delivering it are the application's (ADR-0640 section 2).

## 2. CSV

`pivotReportCsv(table, options)` (`table.ToCsv(options)`) lays the report out as the `.xlsx` sheet does: the report filters and
an empty row, the header's tiers, the leaf headers, the rows.

- **Values are numbers in full by default**, in invariant digits, as ExChart's CSV writes them; `values: 'text'` writes what the
  report shows. An Error Value is its text, and an empty cell is what the layout says it shows (ADR-0885).
- **`filters: false` leaves the filters out**, for a program that wants the header first. `repeatItemLabels` is the layout's
  own setting, so a reader that needs every row's labels sets it on the layout it hands in.
- **`delimiter`** is a comma, a semicolon or a tab: an Excel under a locale with a decimal comma opens semicolons.
- A byte-order mark first, and rows ended by CR LF, as ExChart's.
- **`sanitizeFormulas`, off unless set**, is [ADR-0591](./0591-what-is-copied-or-exported-is-the-data-as-it-is-and-a-formula-in-it-is-the-consumers-to-neutralise.md)'s
  opt-in, on the same terms.

## 3. A page to print, which is how a PDF is made

`pivotReportHtml(table, options)` (`table.ToHtml(options)`) writes a document of its own: a title, the report filters, and the
report as an HTML table with headers a screen reader follows. It asks nothing of the network and holds no script.

**`printPivotReport(table, options)` in the browser, and `PrintAsync` on the Blazor component, print that document** and
leave the page alone. Every browser that prints also saves a PDF from the same dialog, and a server hands the document to
whichever renderer it already has. *Rejected: writing PDF ourselves.* A PDF carries its fonts, and a report's labels are in any
script: it would be a font subsetter and a text shaper to repeat what the browser does.

**With a `paper`, the document is cut to pages as Excel prints a sheet wider than its paper.** A browser cuts off a table
wider than the page and says nothing, and a figure missing from paper is not noticed. So the value columns are dealt into as
many tables as the paper's width needs, each beginning a new page and repeating the label columns; every page repeats the
header rows and carries its number. `paper` is A4, A3, Letter or Legal, `orientation` portrait or landscape. Printing takes A4
landscape unless told. A document written without a paper is one table.

**Widths are an estimate in whole numbers**, the same on both platforms and on the generous side: 0.73 of the font's size a
character. The browser may widen a column to its longest figure, which never wraps; a label too long for its column wraps.
*The first build took 0.6 and fixed the columns at it: in a font with wide digits the figures ran into each other.*

**A strict page prints too** ([ADR-0590](./0590-the-familys-scripts-write-every-style-through-the-cssom-so-a-content-security-policy-refuses-none.md)).
The document is made element by element in an empty frame, and its stylesheet goes in through the CSSOM. *Rejected: the frame's
`srcdoc`*, which a page that requires Trusted Types refuses, and whose `<style>` a policy refuses in silence: the report would
print unstyled.

## 4. A picture

`pivotReportPicture(table, options)` in the browser, and `PictureAsync` on the Blazor component, paint the whole report to a
PNG on a canvas, at the screen's Device Pixel unless `scale` says otherwise. **`look` names the pivot on the page**: the
picture takes its colours and font as they are painted there, in every Chrome and colour scheme; without it, black on white.
The Blazor component is its own `look`.

It measures its own text, on its own canvas, on the call and never on the path to a paint, so CLAUDE.md's rule on measuring
holds: no cell of the grid is measured and no layout is read.

**A picture a browser cannot hold is refused by name**, never handed over blank or cut: past 32,767 pixels a side or
268,435,456 in all, or where the browser gave none back. A report that long is for paper or a file.

*Rejected: SVG*, whose text would be laid out again in whatever fonts the reader has, and so could overlap. *Rejected:
photographing the grid's own DOM*, which holds the Window and not the report.

## 5. What a report filter shows is said alike in every file

A Date Filter on a field in Filters
([ADR-0882](./0882-a-field-of-dates-is-filtered-by-its-days-and-a-field-may-carry-several-filters.md)) reached the band and not
the `.xlsx`, whose sheet would have read `(All)` over a total of one month. The engine now says it for every file, as the band says it:
`pivotReportFilterText` (`PivotReportTable.FilterTextAsync`).
