# A Sheet's Frozen Panes are document data, shown as its Pinned Rows and Pinned Columns

*Decided with the user on 2026-12-22, in the project thread "Finish ExSheet's remaining Later rows". The
user chose to build ExSheet's remaining Later rows, and chose on a decision card where a Sheet's frozen
panes are held (the exchange was in Japanese; it is given here in English) from two: **in the Sheet
Document, as Excel's file holds them, changed by the user's Freeze Panes and carried by `.xlsx`, with a
Consumer's own counts winning where it gives them**; or in the Consumer's options alone, with nothing the
user can change and a file's panes only read. The user chose the first, which was the one recommended and
had been built while the card was open. What Freeze Panes does at the Focus, what an insertion does to the panes, that
freezing is no step, and what `.xlsx` leaves out are this ADR's own, inside that frame.*

This carries out [ADR-0600](./0600-pinned-rows-are-the-leading-and-trailing-rows-of-the-result.md)'s
section 8, and amends [ADR-0046](./0046-exsheet-is-a-general-purpose-sheet-drawn-by-exgrid-as-its-consumer.md)'s
table (frozen rows leave Later; three rows built since are marked so),
[ADR-0048](./0048-a-sheet-document-holds-entries-and-exsheet-holds-the-one-undo-stack.md) (the Sheet
Document's version 11), [ADR-0100](./0100-the-sheet-toolbar-ships-as-an-opt-in-part-of-exsheet.md) (one
more Toolbar Item), [ADR-0330](./0330-exsheet-opens-and-saves-xlsx-with-a-reader-and-writer-of-its-own.md)
(frozen panes are carried) and [ADR-0331](./0331-exsheet-holds-a-workbook-of-sheets-behind-sheet-tabs.md)
(a copied Sheet keeps them).

## Context

ADR-0046 put "Frozen rows" in Later because ExGrid had no Pinned Rows. ADR-0600 gave it them, as the
leading and trailing rows of the result, and left ExSheet's half to its own change: "ExSheet takes the
leading count as the Sheet's frozen rows, and its reader and writer carry a frozen `<pane>` … ExSheet's
Freeze Panes command is decided there."

Until now a Sheet's pinned columns were a Consumer option, `pinnedColumnCount`, as on any grid. That is
not where Excel keeps them. In Excel, Freeze Panes is a command of the View tab, the panes belong to the
sheet's window and are saved with the file (`<sheetView><pane state="frozen">`), and every sheet of a
workbook has its own. A file opened with frozen panes opens frozen. ExSheet's reader said instead that a
sheet "has frozen panes, which are not carried".

## Decision

### 1. Frozen Panes are a state of the Sheet, recorded in the Sheet Document

Each Sheet holds **how many of its leading rows and leading columns are frozen**: `Sheet.frozenRows` and
`Sheet.frozenColumns`, 0 for none, set together by `Workbook.freezePanes(sheet, rows, columns)`. A count
is a whole number from 0 to one less than Excel's edge (1,048,575 rows, 16,383 columns), or it is refused
by name. The Sheet Size ([ADR-0460](./0460-a-sheet-may-be-given-a-smaller-size-and-nothing-is-held-past-it.md))
does not bound them: a grid holding fewer rows than are frozen pins what there is (ADR-0600 section 2).

The Sheet Document records them as `"frozen": { "rows": 2, "columns": 1 }`, written only where either is
above 0, at **version 11**. A document of an earlier version opens with nothing frozen, which is what it
was. A copy of a Sheet is frozen as its original is, as Excel's copy is; a new Sheet is not.

**Freezing is not an operation a user undoes**, as in Excel, where Freeze Panes leaves Undo as it was. It
returns no step, and, unlike protection (ADR-0650 section 2), **it leaves the undo stack as it is**: no
step put back after it can write where it could not before, since the panes change what is shown and
nothing a cell holds. It is refused while an edit is open (`EditIsOpen`), as Excel's View tab is.

A Protected Sheet may be frozen and unfrozen: Excel's sheet protection does not reach the window.

### 2. An insertion or a deletion moves the split with the rows above it

The split lies between two rows (two columns), and the frozen rows are rows of the Sheet like any other.
**Rows inserted above the split are frozen with the rows around them; rows deleted above it leave the
count with them.** Rows inserted at the split or below it, and rows deleted below it, leave the count as
it was. So inserting a row inside a frozen heading keeps the whole heading frozen, and inserting one under
it adds a scrolling row, not a frozen one. Columns are the same.

Undoing the insertion or the deletion puts back the counts it found, **when the counts are still the ones
it left**; where a Freeze Panes changed them since, the user's later choice stands.

### 3. ExSheet shows the Sheet's panes as Pinned Rows and Pinned Columns

The Sheet shown is drawn with its frozen rows as the grid's leading Pinned Rows and its frozen columns as
its Pinned Columns (ADR-0600, ADR-0004). Another Sheet shown brings its own panes. Everything ADR-0600
decided holds: the frozen rows are rows of the Selection, copy and paste like any other; while the room
left would hold less than a row, pinning is suspended (section 5).

**A Consumer's counts win.** ExSheet's `pinnedColumnCount`, which it had, and `pinnedRowCount`, which it
gains, fix the panes for every Sheet when either is given, an axis not given at 0; the Sheet's own panes
are still recorded and saved, and Freeze Panes is offered to no user, since nothing it set would show.
An application that never gave them shows each Sheet's own.

Blazor's `PinnedColumnCount` was an `int` whose 0 crossed to the browser always; it becomes an `int?`,
null by default, and crosses only when set, with `PinnedRowCount` beside it. An application that set it
keeps its markup; one that read it as an `int` reads an `int?`, which the Change Note says.

Freeze Panes sets the Sheet's state, not the grid's view, so the leading count stays out of View State,
which ADR-0600 section 2 had expected Freeze Panes to bring into it.

### 4. Freeze Panes is a Toolbar Item, and a command of the handle

**`freezePanes`** is a Toolbar Item (ADR-0100), a menu holding Excel's three choices in Excel's order and
words: **Freeze Panes** (Unfreeze Panes where the Sheet has a pane frozen), **Freeze Top Row** and
**Freeze First Column**. It is not in the default row, which is Excel's Home tab; a Consumer places it in
a row of its own, whose KeyTip is Excel's View tab's, W, where the item's is F, as Excel's Alt, W, F is. It
cannot be pressed while an edit is open or while the Consumer's counts fix the panes, and says why.
In a row beside Font Colour, whose KeyTip FC begins with F, the toolbar is refused by name, as any two
colliding KeyTips are (ADR-0100).

- **Freeze Panes** freezes the rows above the Focus cell and the columns left of it. With the Focus at
  A1 it would freeze nothing, and the notice says so. *(Excel splits the window at its middle there; that
  needs the window's size in rows, which ExSheet does not ask the grid for. A known difference.)*
- **Freeze Top Row** freezes row 1 and no column; **Freeze First Column** column A and no row.
- **Unfreeze Panes** freezes nothing.

The handle has the same: `freezePanes(rows, columns, sheet?)` and Blazor's `FreezePanesAsync`, naming the
Sheet as `protectSheet` does (ADR-0331 section 6). Each raises `onWorkbookChanged`, as a protection does.

**What Excel does and ExSheet does not.** Excel freezes the rows between the top of the window and the
active cell: rows scrolled out above stay out of reach until the panes are unfrozen. ExSheet's frozen rows
are the Sheet's first rows, wherever the window stands, as a Pinned Row is the result's first. A Sheet
frozen at row 500 freezes 499 rows, which the grid suspends below a screenful (ADR-0600 section 5).

### 5. `.xlsx` carries frozen panes both ways

The reader takes a worksheet's first `<sheetView>`'s `<pane>` whose `state` is `frozen` or `frozenSplit`:
the frozen rows are those above the split, `ySplit` rows below the view's top-left cell, and the columns
the same with `xSplit`. The writer writes the Sheet's panes as Excel does, `<pane xSplit ySplit
topLeftCell activePane state="frozen">`, which `@ex-grid/data-xlsx` and `ExGrid.Data.Xlsx` already write
for ExPivot (ADR-0640).

The Open Report still says what is not carried as it was: **a split that is not frozen** (`state="split"`,
two panes the user scrolls each way) opens unsplit; and **a frozen pane scrolled from the top**, whose rows
above the view were out of reach, opens with those rows frozen too. Each is `frozenPanes`, with its detail.

## What was not asked of Excel

Microsoft documents the three commands, what Freeze Panes takes from the active cell, and that the panes
are saved with the workbook ([Freeze panes to lock rows and columns](https://support.microsoft.com/en-us/office/freeze-panes-to-lock-rows-and-columns-dcf8a5c4-de4d-4a7b-8d1b-5be6e4fbfe5f)).
That Freeze Panes leaves Undo as it was, and what an insertion inside the frozen rows does to the split,
are ExSheet's own rules here, read from how Excel is used and not from a recorded run. No corpus case
claims Excel's answer for them. A Windows run may ask; an answer that differs is then a recorded
difference or a change to this ADR.

## Rejected

- **The Consumer's options alone** (the card's other choice). A file's frozen panes would be read and
  shown, but a user could not change them and saving would drop them, which is what the reader warns
  about today.
- **Frozen rows outside the rows** (ADR-0600's option B): a frozen row of a Sheet is typed in, copied and
  formatted like any other.
- **Freezing at the window, as Excel's rows scrolled out of reach.** ExGrid's Pinned Rows are the result's
  first rows; a band starting further down would be a second kind of Pinned Row, which ADR-0600 refused.
- **A Context Menu command.** Excel's is on the View tab only; ExSheet's Toolbar is where its ribbon's
  commands live.

## Consequences

- `Sheet` gains `frozenRows` and `frozenColumns`, `Workbook` gains `freezePanes`, and `SheetDocument` its
  `frozen` part, in both languages. The Sheet Document is at version 11.
- ExSheet's options gain `pinnedRowCount`, its handle `freezePanes`, its Toolbar commands `freezePanes`;
  Blazor's ExSheet gains `PinnedRowCount`, `FreezePanesAsync` and `FreezePanesItem`.
- `ExSheet.Xlsx` and `@ex-grid/sheet-xlsx` read and write frozen panes; `frozenPanes` in the Open Report
  now names only what is not carried.
- The glossary gains **Frozen Panes**.
- The Definition of Done gains SH-83 to SH-87.
