# ExSheet is a general-purpose sheet, drawn by ExGrid as that grid's Consumer

*(Decided with the user, 2026-09-27, in the design grilling that started ExSheet. It settles the
question [ADR-0019](./0019-one-repository-many-packages.md) left open — "Is ExSheet a sibling of
ExGrid, or a Consumer of it?" — and the reserved row in the Definition of Done's §21.)*

**ExSheet is a general-purpose spreadsheet**, not a component shaped around one screen's data. It
holds a **Sheet** of cells addressed `A1`, the **Entries** a user put into them, and a formula
engine that computes their **Values**. **It shows them by rendering one ExGrid, as that grid's
Consumer**: ExSheet holds and computes, ExGrid paints, selects, navigates and reports.

```
application  (ExSheet's Consumer: hands over and persists the Sheet Document, supplies Linked Tables)
   ↓ Sheet Document / Linked Tables          ↑ changes
ExSheet      (holds the Sheet, computes Values — ExSheet.Engine)
   ↓ pushes a Window of sheet rows            ↑ Edit Intents, paste, fill, ...
ExGrid       (painting, Selection, Focus, keyboard, clipboard, Chrome seams)
```

## Why a sheet at all, when the real Excel sits next to it

`CONTEXT.md` gives this as the reason ExGrid has no formula engine: "with the real Excel sitting
next to it, there is no reason to reimplement a worse formula engine". That sentence still holds
for ExGrid. ExSheet has to answer it, and does so on two grounds:

- **It is inside the application.** No file goes out and comes back. The application decides where
  the Sheet Document is stored, who may open it, and which cells may be written
  ([ADR-0048](./0048-a-sheet-document-holds-entries-and-exsheet-holds-the-one-undo-stack.md)).
- **Its Formulas can read the application's own data, live** — through **Linked Tables**
  ([ADR-0049](./0049-linked-tables-are-the-consumers-data-read-by-key.md)). This is the thing the
  real Excel next to it cannot do without an export, and it is why ExSheet is worth building.

## Why a Consumer, not a sibling

Three shapes were on the table in ADR-0019:

- **A Consumer of ExGrid** — chosen.
- **A shared kernel extracted into a package both use** — rejected for now. Nothing yet shows a
  part of ExGrid that ExSheet needs and a Consumer cannot reach. The changes ExSheet does need are
  few and each is an opt-in declaration on ExGrid
  ([ADR-0050](./0050-what-exsheet-asks-of-exgrids-core.md)); if one ever cannot be expressed that
  way, the kernel question reopens with a concrete case.
- **A separate implementation** — rejected. It would duplicate virtualisation, Selection, the
  keyboard, the clipboard and every Chrome seam, and the two copies would drift.

ADR-0007 already made the grid report an Edit Intent and wait for the Consumer to push back new
rows, and ADR-0019 observed that ExSheet is "precisely a Consumer that owns a mutable cell model".
The push interface is what makes this possible without a kernel.

How ExSheet maps a Sheet onto ExGrid:

- **Columns `A` … `XFD` are Columns ExSheet builds.** Each one's accessor returns that sheet column's
  Value from the row. ExGrid already virtualises columns
  ([ADR-0004](./0004-cap-the-cells-touched-per-frame.md)), so 16,384 of them cost only what is on
  screen. Their headers are the **Column Headings**.
- **A Window is a run of sheet rows**, each a sparse set of cells. An edit hands back a new
  instance for every row whose Values changed, which is ADR-0007's third link.
- **Row numbers are the Row Headings**, a band ExGrid paints beside the rows, outside the column
  index space (ADR-0050).

## Rows and columns are places, not things

In a Sheet, "row 5" is a position, and it stays row 5 whatever is put into it. **Inserting a row
at 5 changes the contents of every row from 5 downwards; it does not move any row.** ExGrid
therefore sees a change of values, not a change of order. The Row Sequence Version does not move,
and the Selection stays where it was in index space
([ADR-0011](./0011-selection-is-rectangles-in-index-space-and-is-dropped-on-reorder.md)). That is
what Excel does: after inserting at row 5, the selection is on the new, empty row 5. Columns work
the same way. `A`…`XFD` are positions, so inserting a column changes values and leaves the set of
visible columns as it was.

The alternative was rows as objects that move when a row is inserted above them. That bumps the
Row Sequence Version on every insertion. The Selection would be dropped each time, which is the
friction ADR-0019 recorded, and ExGrid's core would have to change to carry it across.

**What this rules out: ExGrid's own sort and filter are not used on a Sheet.** They reorder a view
of rows the Consumer owns. In Excel, sorting is a command that rewrites cells, and AutoFilter
hides rows. When ExSheet gets either, it is one of ExSheet's own commands.

## One row height, and Excel's full extent

**Every row of a Sheet has the same height.** ExGrid's virtualisation positions a row at
index × row height ([ADR-0013](./0013-fixed-row-height.md)), and so do the selection overlay and
the editor. Excel lets each row have its own height, and grows a row when its text wraps. **ExSheet
does not, and this is a known difference from Excel**, not an omission. Heights per row would mean
rewriting ADR-0013: a prefix sum over a million rows, and every piece of geometry that relies on
the multiplication. A Consumer who asks for this is the trigger to reopen it, with measurements.

*(2026-12-24, asked for by the user: reopened, with measurements, by [ADR-0870](./0870-a-row-may-have-a-height-of-its-own-named-by-the-source-for-the-whole-result.md)
for ExGrid and [ADR-0873](./0873-a-sheets-rows-have-their-own-height-and-a-cells-text-is-placed-in-it.md) for a Sheet. A row may have a height of its own, set by hand in points or as tall as its wrapped text, and the known difference is gone. The paragraph
above is kept as it was written. What the next one says of the full extent holds, a Sheet's heights now being summed.)*

**A Sheet shows Excel's full extent: 1,048,576 rows × 16,384 columns**, held sparsely. The browser
can scroll 2^25 px, and ExGrid refuses a result taller than that by name rather than clipping it
(VZ-8). 1,048,576 rows fit at any row height up to 31 px; the default is 28 px. **A row height at
which the full extent does not fit is refused by name.** The Sheet is not quietly made shorter.

*(2026-11-02, decided with the user for issue #511: a Consumer may now give a Sheet fewer rows and columns, the Sheet
Size, by [ADR-0460](./0460-a-sheet-may-be-given-a-smaller-size-and-nothing-is-held-past-it.md). Without one, a Sheet
is Excel's full extent as this section says, and nothing above changes. With one, nothing is held past it, the address
space stays Excel's, and the row-height ceiling counts the Sheet's own rows. The section is kept as it was written.)*

## One Sheet for now

An ExSheet holds one Sheet. **References already carry the Sheet** (`Sheet2!A1`), both in the
grammar and in how the engine records them
([ADR-0047](./0047-the-formula-engine-is-exsheets-own-and-answers-as-excel-or-not-at-all.md)). A
workbook of several Sheets can then be added without changing what anyone has written. When it
comes, **the engine belongs to the workbook, not to an ExSheet instance.** Two ExSheets on one
page showing two Sheets of one workbook share one dependency graph, because inserting a row in one
Sheet has to rewrite the References to it in the other.

*(2026-10-20, decided with the user: an ExSheet now holds a Workbook of several Sheets, by
[ADR-0331](./0331-exsheet-holds-a-workbook-of-sheets-behind-sheet-tabs.md). The engine belongs to
the Workbook, as this section foresaw; one ExSheet shows the whole Workbook behind Sheet Tabs,
rather than two ExSheets sharing one. The section is kept as it was written.)*

## Consequences

- **ADR-0019's open question is closed**, and the package layout gains `ExSheet.Engine` beside
  `ExSheet` (ADR-0047). The reference direction stays one-way: `ExSheet` → `ExSheet.Engine`, and
  `ExSheet` → `ExGrid`. `ExSheet.Engine` references nothing of ours. *(Note of 2026-10-28: `ExSheet`
  may also take `ExGrid.Data`, which came later and lies under `ExGrid` with no dependency of its own
  ([ADR-0064](./0064-the-snapshot-is-the-familys-immutable-data-held-in-columns.md)), so the direction
  stays one-way. Blazor's ExSheet over its Script Core reads a Selection Summary's figures into
  `ExGrid.Data`'s `AggregateResult`, as ExGrid hands them.)*
- **What ExSheet asks of ExGrid's core is listed in one place**, ADR-0050. Each item is an opt-in
  declaration, so a plain ExGrid Consumer sees no change.
- **Cell formatting starts at number formats and alignment.** Excel's number format codes
  (`#,##0.00`, `yyyy-mm-dd`) and horizontal alignment are in the first version; a date is a
  number with a date format, so without format codes there are no dates. **Fonts, fills and
  borders are not in it.** A colour a user picks is document data, not a colour passed to the
  component as a C# parameter, so [ADR-0027](./0027-appearance-travels-in-css-geometry-travels-in-csharp.md)
  does not forbid it. But per-cell styling is paid for on every painted cell
  ([ADR-0003](./0003-cells-are-plain-markup-by-default-not-components.md)). It waits for a
  `spikes/render-bench` mode that measures it, and an ADR that reads the result.
  *(Replaced 2026-09-30, decided with the user, by
  [ADR-0071](./0071-a-sheets-cell-format-is-document-data-painted-on-white-paper.md). Fonts, fills
  and borders are now in the first version. The measurement is still the precondition, but only for
  how they are painted, and no longer for whether they are in. The bullet is kept as it was
  written.)*
- **Merged cells are not supported.** A merge is a cell that is not a rectangle of one, and
  Selection is rectangles in index space (ADR-0011).
  *(2026-12-24, asked for by the user: replaced by [ADR-0877](./0877-a-sheets-merged-cells-are-one-cell-to-select-edit-and-paint-and-hold-one-entry.md). A merge is itself a rectangle in index space, so a
  Selection of rectangles holds one whole. The bullet is kept as it was written.)*
- **What the first version holds**, beyond this ADR's own decisions:

  | | First version | Later | Why later |
  |---|---|---|---|
  | Inserting and deleting rows and columns | ✓ | | |
  | Pinned Columns (frozen panes, columns) | ✓ | | ExGrid has them |
  | Frozen rows | ✓ | | built since [ADR-0730](./0730-a-sheets-frozen-panes-are-document-data-shown-as-its-pinned-rows-and-columns.md) (2026-12-22): a Sheet's Frozen Panes, rows and columns, recorded in its document and its `.xlsx` and shown as Pinned Rows ([ADR-0600](./0600-pinned-rows-are-the-leading-and-trailing-rows-of-the-result.md)). *(Before: Later, "ExGrid has no pinned rows; a core change".)* |
  | Hiding rows and columns | ✓ | | built since [ADR-0731](./0731-a-sheets-hidden-rows-and-columns-are-document-data-and-the-grid-is-shown-the-rest.md) (2026-12-22): rows and columns hidden as Excel's are, recorded in the Sheet's document and its `.xlsx`, the grid shown the rest. *(Before: Later, "Selection and copy across hidden cells need rules of their own".)* |
  | Sort (rewriting cells) | ✓ | | built since [ADR-0732](./0732-a-sheet-sorts-as-excels-sort-command-does-rewriting-the-rows-of-a-range-as-one-step.md) (2026-12-22): Excel's Sort A to Z, Sort Z to A and Sort dialog, rewriting the rows of a range as one step. *(Before: Later, with AutoFilter, as "ExSheet's own commands, above".)* |
  | AutoFilter (hiding rows) | ✓ | | built since [ADR-0733](./0733-a-sheets-autofilter-is-document-data-and-filters-rows-the-grid-is-not-shown.md) (2026-12-22): Excel's AutoFilter, a button in each header cell ([ADR-0734](./0734-a-consumer-declares-a-cell-button-the-grid-draws-it-and-notifies-its-press.md)), value lists and Text and Number Filters, recorded in the Sheet's document and its `.xlsx`, the rows it leaves out not shown to the grid. *(Before: Later, as "ExSheet's own command, above".)* |
  | Conditional formatting | ✓ | | built since [ADR-0770](./0770-a-sheets-conditional-formats-are-document-data-judged-by-the-engine-and-painted-over-its-cell-formats.md) (2026-12-24): Excel's rules that colour a cell, and colour scales, recorded in the Sheet's document and its `.xlsx`. Data bars and icon sets since [ADR-0772](./0772-a-data-bar-and-an-icon-set-are-conditional-formats-the-engine-places-and-the-grid-draws.md). *(Before: not a row of this table; ADR-0071 listed it as not in it.)* |
  | Data validation | ✓ | | built since [ADR-0773](./0773-a-sheets-data-validations-are-document-data-the-engine-judges-an-entry-with-it-in-and-the-sheet-asks-as-excel-does.md) (2026-12-24): what may be typed into a cell, its Input Message, its Error Alert and the drop-down of a list, as Excel's, recorded in the Sheet's document and its `.xlsx`. *(Before: not a row of this table.)* |
  | Notes and comments | ✓ | | built since [ADR-0776](./0776-a-cell-carries-a-note-or-a-comment-thread-and-the-file-keeps-both-as-excel-does.md) (2026-12-24): the note and the comment thread of a cell, with its replies and whether it is resolved, as Excel's, marked in the cell's corner and recorded in the Sheet's document and its `.xlsx`. A pane that lists them all, and a note kept open over the Sheet, wait for being asked for. *(Before: not a row of this table.)* |
  | Find and replace | ✓ | | built since [ADR-0332](./0332-find-reaches-every-product-replace-is-a-write-asked-of-the-consumer-and-the-matches-in-view-are-marked.md) *(Before: Later; the row had not followed, corrected 2026-12-22.)* |
  | Protecting cells | ✓ | | built since [ADR-0650](./0650-a-sheet-is-protected-as-excels-is-cells-are-locked-and-a-protected-sheet-refuses-what-would-change-them.md) (2026-12-15): cells are Locked and a Sheet is protected, as in Excel, without a password. *(Before: Later, because `Editable` was per column; ADR-0520 made it ask the row.)* |
  | Several Sheets (a workbook) | ✓ | | built since [ADR-0331](./0331-exsheet-holds-a-workbook-of-sheets-behind-sheet-tabs.md) *(Before: Later; the row had not followed, corrected 2026-12-22.)* |
  | Reading and writing `.xlsx` | ✓ | | built since [ADR-0330](./0330-exsheet-opens-and-saves-xlsx-with-a-reader-and-writer-of-its-own.md), a separate package (ADR-0048) *(Before: Later; the row had not followed, corrected 2026-12-22.)* |
  | Spilled arrays (Excel 365's dynamic arrays) | ✓ | | in the first version since [ADR-0125](./0125-a-formula-whose-result-is-an-array-spills-as-excel-365s-does.md) (2026-10-03) |

  *(Row changed 2026-10-11, when the Docs Site's Roadmap began reading this table
  ([ADR-0191](./0191-the-roadmap-is-read-from-the-tickets-and-the-adrs-and-carries-no-dates.md)).
  It read: Later, "refused with `#VALUE!` until an ADR of their own (ADR-0047, settled
  2026-09-27)". ADR-0125 moved spilled arrays into the first version on 2026-10-03, and they shipped
  in `0.1.0-beta.2`; the table had not followed.)*

- **ExSheet is built alongside ExGrid**, before ExGrid's sign-off. A change ExSheet needs in the
  core is made through an ADR, and it has to be right for a plain ExGrid Consumer as well.

## Settled while building *(2026-09-27, decided with the user)*

- **A cell's kind is per cell.** In Excel one column holds a text heading above a column of
  amounts. ExGrid decided a value's kind (`ColumnType`) per column, and that kind is what
  right-aligns a number and turns a number that does not fit into `####`. So ExSheet asks the core
  for a per-cell kind ([ADR-0050](./0050-what-exsheet-asks-of-exgrids-core.md), item 6). The
  alternatives were rejected. Declaring every column Text would cut amounts with an ellipsis,
  which is quietly wrong. Template Columns would give Space the Interactive meaning and break
  entry.
- **Long text does not overflow into empty neighbours; it is cut with an ellipsis.** This is a
  known difference from Excel. A truncated text is visibly truncated, so it is the safe side, and
  painting across cell boundaries would reach outside the row's own cells.
  *(2026-12-24: replaced by [ADR-0874](./0874-text-runs-over-the-empty-cells-beside-it-in-a-sheet-and-is-centred-across-a-selection.md), asked for by the user. A text runs over the empty cells beside it, as in Excel, each cell painting its own piece of it, and
  is cut with the ellipsis only where a cell that holds something stops it.)*
- **A Sheet has a name**, `Sheet1` by default, recorded in the Sheet Document. A Reference
  qualified with it resolves; any other qualifier is `#REF!` until there are several Sheets.
- **An inserted row takes the formatting of the row above it, and an inserted column that of the
  column to its left**, as Excel's default does. Entries are never copied.
  *(2026-10-01: Borders are the exception. Excel gives an inserted row the Fill of the row above and
  not its Borders, as the eleventh Windows run observed
  ([ADR-0071](./0071-a-sheets-cell-format-is-document-data-painted-on-white-paper.md)).)*
- **`ExSheet.Engine` is not published by the release workflow** while ExSheet is outside the
  release (Definition of Done §2). The package smoke check still packs it, on its own feed.
  *(Changed 2026-10-03, decided with the user: ExSheet's three packages ship as prereleases with
  ExGrid, at its version and from its tag
  ([ADR-0042](./0042-prereleases-ship-before-sign-off-and-only-a-stable-version-waits-for-it.md)).
  The package check packs them into the release feed.)*

- **Column widths are part of the Sheet Document** *(decided the same day)*. In ExGrid a column
  width is View State, a person's setting over data someone else owns. In a Sheet it is part of the
  document, as in Excel's files. So widths are recorded, and move with inserted and deleted columns
  as formats do. A width the user never set stays default and is not recorded.
- **A style can be applied to several ranges in one step**, whole columns and rows included. It is
  one undo step, like any other operation.

- **A recorded width says whether the user set it** *(decided with the user, 2026-09-27)*. A width
  set by an entry that widened the column is recorded, so the document reopens as the user saw it.
  It stays **automatic**, and a longer entry widens it again. Only a width the user set (a drag, a
  size to fit, a command) is **custom** and stops automatic widening. Excel keeps the same
  distinction in its files (`customWidth`). This refines the bullet above: "a width the user never
  set" is automatic, and it is recorded as such.
  *(2026-09-27, second Windows run: a column widened by a typed **number** is marked custom in
  Excel's file. ExSheet records it as custom too, so a longer entry no longer widens it, and the
  automatic width above is left to documents that already hold one; see ADR-0047, "What the second
  observation settled".)*
  *(2026-09-28, third Windows run, decided with the user: Excel widens such a column again for a
  longer number, CW-028, while its file still marks it custom. The note above is withdrawn, and a
  recorded width has **three** kinds. **Default**: never set, not recorded. **Widened by entry**:
  set by an entry that widened the column, recorded, marked `customWidth` as Excel marks it, and
  widened again by a longer entry, as the first form of this bullet said. **Set by the user**: a
  drag, a size to fit or a command, recorded, marked, and never widened by an entry. A width set by
  the user replaces one widened by entry; an entry never turns a user's width back into the other
  kind. A document saved under the withdrawn 2026-09-27 rule marked an entry's width custom, and
  reopens with it as the user's; accepted, since no such document exists outside this repository.)*
  *(2026-10-12, the seventeenth Windows run, b10: **a column inserted to the right of a width widened
  by entry takes that width as set by the user.** Excel wrote the inserted column `customWidth`
  without `bestFit`, while the column to its left kept `bestFit` (CW-023). `bestFit` is the flag
  ECMA-376 gives a column that a typed number widens again, so Excel's inserted column holds the
  width as one the user set, not one an entry widened. Deletion moves a width with its kind (CW-025:
  `bestFit` kept), and undo puts a width back of its kind (CW-026: `bestFit` back). A Sheet Document
  saved before keeps the kinds it recorded. Whether a longer number then leaves the inserted column
  as it is, and still widens the column to its left, goes to the next keys run (CW-030 to 032).)*
