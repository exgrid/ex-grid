# A Sheet's hidden rows and columns are document data, and the grid is shown the rest

*Decided with the user on 2026-12-22, in the project thread "Finish ExSheet's remaining Later rows", the
second of the rows the user chose to build (ADR-0046's "Hiding rows and columns"). The user chose on a
decision card how far hiding follows Excel (the exchange was in Japanese; it is given here in English)
from three: **as Excel, rows and columns, recorded in the Sheet Document and carried by `.xlsx`, with Hide
and Unhide on the headings and Excel's keys, and copy and the arrows treating hidden cells as Excel
does**; columns alone first, rows with AutoFilter; or hidden by the Consumer's options alone, nothing
recorded. The user chose the first, which was the one recommended. That choice is sections 1, 4 and 5's
frame; the rest, and the one difference from Excel in section 4, are this ADR's own.*

## Context

ADR-0046 left "Hiding rows and columns" as Later, because "selection and copy across hidden cells need
rules of their own". ADR-0046 also holds that rows and columns are places, not things: row 5 stays row 5,
and ExGrid sees a change of values, never a change of order. ADR-0730 has just made Frozen Panes document
data that the Sheet shown hands to the grid as its Pinned Rows and Pinned Columns. AutoFilter, the fourth
row, hides rows too, with rules that differ from a row hidden by hand (Excel copies a row hidden by hand,
and leaves out a row a filter hides).

ExGrid places a row at index × row height (ADR-0013) and has one row height (ADR-0046), so a row cannot be
hidden by giving it no height. It can show a column set that leaves columns out (View State's `columns`).

SUBTOTAL 101 to 111 and AGGREGATE's options that pass over hidden rows are admitted today "while a Sheet
cannot hide a row" and give what 1 to 11 give (ADR-0047's note of 2026-10-10).

## Decision

### 1. Hidden rows and columns are a state of the Sheet, recorded in the Sheet Document

A Sheet holds the rows and the columns that are hidden, each as a set of positions. They are recorded in
the Sheet Document (version 12, `HiddenRows` and `HiddenColumns`, each a list of runs), carried by `.xlsx`
(`<row hidden="1">`, `<col hidden="1">`), and changed by the user's Hide and Unhide and by code. Hiding is
**no undo step** and leaves the stack as it was, as ADR-0730 decided for freezing: Excel undoes neither
the same way across a session, and a step that only shows or hides would let Ctrl+Z take back an edit the
user cannot see. No cell changes; the Formulas that call SUBTOTAL or AGGREGATE, on every Sheet, are computed
again when rows are hidden or shown, since some pass over hidden rows (section 4).

### 2. An insertion or a deletion moves a hidden row with its position

A row inserted above a hidden row moves it down; a deleted row that was hidden is gone; a row inserted
inside a hidden run is shown (Excel shows an inserted row). Columns the same.

### 3. The grid is shown the rows and columns that are not hidden

The Sheet's grid shows its rows in order with the hidden ones left out: grid row *i* is the *i*-th row
not hidden. The Row Heading shows the Sheet's row number, so the numbers skip where rows are hidden, and
the boundary where rows are hidden is marked on the heading, as Excel's double line marks it. Columns are
left out of the grid's column set the same way, their Column Headings keeping their letters.

ExGrid gains what draws the mark and nothing else: `rowHeadingGaps`, a function of a row's position that
answers which edge of its Row Heading rows left out lie beside (`before`, `after` or `both`), and a column's
`headingGap`, the same for its header. The heading draws that edge as a rule twice a heading rule's width,
in `--ex-heading-gap-color` (entered in ADR-0029). It paints only: the grid neither knows nor counts what
the Consumer leaves out, so ExGrid's own index space and arithmetic are untouched. Nothing
moves in the grid's index space when a row is hidden that would not move for a value change: hiding is
a new mapping from grid rows to Sheet rows, and the Selection is mapped through it, not dropped.

A Selection of grid rows *a* to *b* is the Sheet's rows from row(*a*) to row(*b*), the hidden ones between
included, as Excel's selection of rows 4 to 7 over hidden 5 and 6 is 4:7.

### 4. What crosses hidden cells, as Excel

- **The arrows, Tab, Enter, Ctrl+arrow and Page keys** move over shown cells only, as the grid moves over
  its own rows; Ctrl+arrow's block ends are read over shown cells, as Excel's are.
- **Copy** of a range that spans hidden rows or columns copies them (a row hidden by hand is copied by
  Excel; a row AutoFilter hides is not, which is AutoFilter's ADR).
- **Paste and Fill** write the hidden cells inside the target, as Excel's do over rows hidden by hand.
  *Note, 2026-12-24, found while checking SH-91 for the 0.7.0 candidate:* over a Selection the target is the
  Sheet's range between its corners, as for every other write over it. The first build laid a paste over as many
  Sheet rows as the grid showed, so one cell pasted over rows 2 to 5 with 3 and 4 hidden wrote rows 2 and 3 and left
  the shown row 5 as it was. A block that does not repeat whole over that range is refused as any other shape that
  does not fit (ADR-0014). A block pasted onto one cell runs from it through the hidden rows and columns, and the
  Selection then covers the cells shown of what was pasted (`GridPasteIntent.standsIn`), not as many grid rows as the
  block has. Microsoft says of a paste into hidden rows that "you might have to unhide the paste area to see all of
  the copied cells" ([Copy visible cells only](https://support.microsoft.com/en-us/excel/copy-visible-cells-only)).
- **Delete** clears the hidden cells inside the Selection.
- **Find** steps over shown cells only, and Find All lists none the Sheet hides; the Selection Summary
  passes over hidden cells. Both are asked of Excel below.
  *Note, 2026-12-24:* **Replace All writes no hidden cell either**, over the Sheet and over the Workbook: it writes the
  cells Find All lists, and nothing changes where nobody can see it. The first build passed over them within the Sheet
  and wrote them within the Workbook. Microsoft's pages do not say what Excel's Replace All does to a hidden row, so it
  is asked of Excel with Find.
- **The Name Box and Go To** to a hidden cell refuse and say so ("Row 5 is hidden: unhide it to go
  there"): Excel puts the active cell there unseen, and typing then changes a cell nobody can see, which
  the spine's first rule refuses. *(A difference from Excel, said on the Docs Site.)*
- **Formulas** read hidden cells as any other; SUBTOTAL 101 to 111 and AGGREGATE's options that pass over
  hidden rows pass over the Sheet's hidden rows, in both engines, as Excel's do. Hidden columns are read by
  both, as Excel's are.

### 5. Hide and Unhide are on the headings' menu and on Excel's keys

The Row Heading's and the Column Heading's Context Menu gain Hide and Unhide, over the rows or columns the
Selection spans. ExGrid's Context Menu is one, opened over the cells; it offers Hide rows and Unhide rows
where the Selection is whole rows, as a press on the Row Headings makes it, and Hide columns and Unhide
columns where it is whole columns, so they stand where Excel's heading menus would. Ctrl+9 hides the
Selection's rows and Ctrl+0 its columns; Ctrl+( unhides the rows inside the Selection (Ctrl+Shift+0 is not
offered: Windows takes it). The keys are read by the character typed, as the formatting keys are (ADR-0071):
Excel's list names Ctrl+(, which is Ctrl+Shift+9 on a US layout and Ctrl+Shift+8 on a Japanese one. Unhide over a Selection that spans
no hidden row changes nothing. Hiding every row or every column of a Sheet is refused, as Excel shows the
user a Sheet it cannot leave empty-handed otherwise. The handle gains `hideRows`, `unhideRows`,
`hideColumns`, `unhideColumns`; Blazor the same as `…Async`. A Protected Sheet refuses each, from the
menu, the keys and code alike, since the engine is the judge of protection (ADR-0650 section 3); ADR-0650's
Format rows and Format columns allowances are not offered.

### 6. With Frozen Panes and the Consumer's counts

Frozen Panes stay counted in Sheet rows (ADR-0730); the grid's Pinned Rows are the frozen rows that are
shown. A Consumer's `pinnedRowCount` and `pinnedColumnCount` count grid rows and columns, as they do today.

### 7. The grid's words name a row by the Sheet's number *(2026-12-24)*

A line of the Find All list, a cell a Replace could not write and the Cell Editor's name say a row's number. The grid
counted it from its own first row, so over hidden rows a list said "Row 5" of the Sheet's row 6. ExGrid gains
`rowNumber`, a function of a row's position that answers the number its words name the row by, and ExSheet gives the
Sheet's row number wherever rows are hidden or left out, whether or not the Row Headings are shown. Without it a row's
number is its place in the order shown, as before; `aria-rowindex` stays that place.

*(2026-12-26.)* The Row height… form ([ADR-0871](./0871-a-row-is-made-taller-by-its-headings-edge-and-the-consumer-keeps-the-height.md)) is one of those words: its accessible name, which a
screen reader says as it opens, names the row as its Row Heading does, and by `rowNumber` where no Row Headings are
shown. It had counted the place there, so with the headings off and row 3 hidden, it said "Row height, 3" and changed
row 4.

## Questions to Excel (ADR-0208)

Asked on the next Windows run, each built as written above until answered:

- Find over hidden cells, by Values and by Formulas, and Replace All over rows hidden by hand and by a filter.
- The Selection Summary (status bar) over hidden rows.
- Ctrl+arrow from a cell beside a hidden run.

## Rejected

- **Rows of no height.** ADR-0013's geometry multiplies by one height; a row of 0 px would need ADR-0046's
  one row height reopened, for no gain over leaving the row out. *(2026-12-24: it has been reopened, by [ADR-0873](./0873-a-sheets-rows-have-their-own-height-and-a-cells-text-is-placed-in-it.md). The reason that stands is the
  second one: a row left out costs nothing and needs no rule of its own. A hidden row keeps the height recorded for it, and is shown at it again.)*
- **Hidden by the Consumer's options alone.** A file's hidden rows would open shown, and a user could not
  hide a row, which is what ADR-0046's row asked for.

## Consequences

- Every place `packages/sheet` turns a grid position into a Sheet address goes through one mapping, and
  the Row Heading draws a Sheet row number rather than the grid's index.
- AutoFilter (the fourth row) hides rows through the same mapping, with its own copy and fill rules.
- The Sheet Document moves to version 12.
