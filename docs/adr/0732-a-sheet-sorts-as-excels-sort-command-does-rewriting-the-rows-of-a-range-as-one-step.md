# A Sheet sorts as Excel's Sort command does, rewriting the rows of a range as one step

*Proposed on 2026-12-22, in the project thread "Finish ExSheet's remaining Later rows", the third of the rows
the user chose to build (ADR-0046's "Sort (rewriting cells)"). The user is asked on a decision card how far
sorting follows Excel, from three: **Sort A to Z and Z to A, and Excel's Sort dialog with several levels, a
header row and case sensitivity, sorting by cell values**; Sort A to Z and Z to A alone, the dialog later;
or the dialog with sorting by a cell's colour and its font's colour too. Built on the first, the one
recommended, while the card is open. Everything below the frame the choice sets is this ADR's own.*

## Context

ADR-0046 rules that ExGrid's own sort is not used on a Sheet: it reorders a view of rows a Consumer owns,
while Excel's sorting "is a command that rewrites cells", and "when ExSheet gets either, it is one of
ExSheet's own commands". Rows are places (ADR-0046): row 5 stays row 5, and ExGrid sees values change,
never an order.

The engine already orders values as Excel's `SORT` and `SORTBY` do (ADR-0125, read against Excel in the
18th Windows run): numbers, then text in Excel's collation (`compareText`, ADR-0047), then booleans, then
Error Values, a blank last whichever the order. A paste already moves a Formula as Excel copies one,
its relative references following it (ADR-0048).

Excel's Sort command, as Microsoft documents it ("Sort data in a range or table", "Default sort orders"):

- sorts the selected range, or, from one cell, the current region round it, guessing whether its first
  row is a header;
- asks, over a selection beside data it does not cover, whether to expand the selection or continue with
  the current one (the Sort Warning);
- orders ascending numbers, text, `FALSE` before `TRUE`, then Error Values, all of them equal, and puts
  blank cells last in either order;
- does not move hidden rows;
- refuses on a protected sheet unless the sheet allows sorting, and refuses several ranges.

## Decision

### 1. Sorting rewrites the rows of one range, as one step

A sort reorders the rows of one rectangle of the Sheet by one or more **Sort Levels**, each a column of the
rectangle and an order, the first deciding first, equal rows keeping their order. Each row's cells move
together, their Entries and Cell Formats, as a paste would place them: a Formula moves as copied, its
relative references following its row, and a reference from elsewhere into the rectangle does not follow
the row it named, as in Excel. It is one step on the undo stack. The Selection stays where it was.
Column widths, Frozen Panes and hidden rows and columns are not changed.

A header row, where the sort has one, is the rectangle's first row and does not move.

**Hidden rows do not move** (ADR-0731): the rows shown are sorted among the places of the rows shown, as
Excel's documentation says ("hidden rows aren't moved when you sort rows"). AutoFilter will hide rows the
same way and sort the rows it shows.

### 2. Excel's sort order, read from the cells' Values

A key is a cell's Value, a Formula's result included, never its displayed text. Ascending: numbers (dates
and times are numbers), text in Excel's collation (`compareText`), `FALSE`, `TRUE`, Error Values, all equal
to one another; descending reverses that. **A blank cell is last in either order.** A Formula whose result
is empty text is not blank: it is text, and sorts before every other text, as `compareText` orders it. Two
texts `compareText` finds equal are equal, unless the sort is **case sensitive**,
where, character by character, a lowercase letter comes before its uppercase, as Excel's Sort Options
say.

Unlike `SORT`, two different Error Values are equal (Excel's documented order for the command), so the
command never refuses for them.

### 3. What is sorted

- **A rectangle of more than one cell is sorted as selected.** Where cells beside it hold data it does not
  cover, which Excel's Sort Warning detects as the current region being wider than the selection, the user
  is asked first, as Excel asks: **Expand the selection** (the default) sorts the current region instead,
  **Continue with the current selection** sorts the rectangle alone.
- **One cell sorts its current region**, the rectangle of cells holding something round it, as Ctrl+A
  finds it. An empty cell with nothing round it is refused with a notice.
- **The header guess.** Sorted from the toolbar or the Context Menu, the first row is taken as a header
  where each of its cells holds text and some column of the rest holds a value that is not text. Excel's
  guess is not documented; this one is ExSheet's own, the Sort dialog's "My data has headers" shows it and
  changes it, and a Consumer's code says it.
- A Selection of whole columns is the rows from the first to the last that hold something in them.

The key column of Sort A to Z and Z to A is the Focus's column, one level.

### 4. Refusals

Nothing is sorted, and the notice says why, where:

- the Selection has several ranges ("This can't be done on multiple selections", Excel's words);
- the Sheet is protected (ADR-0650 has no allowances, and Excel's default refuses sorting);
- the rectangle cuts a Spill Range, or holds part of one ("You can't change part of an array"); a Linked
  Table (ADR-0049) is no cells of the Sheet's, so a sort never reaches it;
- a key cell waits for a Linked Table's data (`#GETTING_DATA`), so where its row goes is not known
  (`waitingForData`, as a copy waiting on it is refused);
- an edit is open;
- the rectangle holds nothing.

From code the same are thrown: a `SheetRefusedError` naming the reason, or a `RangeError` for a level
outside the rectangle.

### 5. Where the user sorts

- **The toolbar's `sort` item**, Excel's Home tab Sort & Filter: Sort A to Z, Sort Z to A and Custom Sort….
  The default toolbar row does not hold it; a Consumer places it, as `freezePanes` (ADR-0730).
- **The Context Menu**: Sort A to Z, Sort Z to A and Custom Sort…, flat, since the core's menu has no
  submenus.
- **The Sort dialog** (Custom Sort…), as Excel's: a list of levels, each a column and an order (A to Z, Z
  to A), with Add Level, Delete Level, Copy Level and the arrows that move a level; "My data has headers",
  which names the columns by their headers when set and by their letters otherwise; and Case sensitive,
  a checkbox in the dialog itself, where Excel puts it behind Options… beside the orientation ExSheet does
  not offer. OK refuses two levels on one column, naming it, as Excel does, and the dialog stays.
  Orientation (left to right) and sorting on a cell's colour, its font's colour or a custom list are
  Later, each by an ADR. The Script Core draws the dialog in the grid's popover frame under every Chrome,
  as it draws the Find panel; a Chrome's own is Later.
- **The Sort Warning**, as Excel's, before a sort from a range of more than one cell that has data beside
  it: Expand the selection, which the keys start on, or Continue with the current selection.
- **Code**: `SheetEdit.sort(range, levels, options)` (C#'s `SheetEdit.Sort`), done as any edit is, by the
  handle's `do` or the Blazor component's `DoAsync`, sorting the range given exactly, with no guess and no
  warning.

Excel binds no key to sorting; neither does ExSheet.

### 6. Both engines

`SheetEdit.sort(range, levels, options)` in TypeScript and C#, held together by shared cases in
`tests/cases/sheet/sort.json`. The Sheet Document does not change: a sort rewrites cells.

## Consequences

- ADR-0046's table row "Sort (rewriting cells) and AutoFilter (hiding rows)" becomes two rows: Sort built
  here, AutoFilter Later.
- A Formula that refers to another row of the range is wrong after a sort, as in Excel; the Docs Site says
  so where it shows sorting.
- The header guess may differ from Excel's on a table whose first row is not all text; the dialog shows
  what was guessed.
