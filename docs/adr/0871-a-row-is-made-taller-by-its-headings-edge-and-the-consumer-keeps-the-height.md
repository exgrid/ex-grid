# A row is made taller by its heading's edge, and the Consumer keeps the height

*Asked for by the user on 2026-12-24 with item 39 of the comparison with other grids and with Excel. The design below is as
built, on top of [ADR-0870](./0870-a-row-may-have-a-height-of-its-own-named-by-the-source-for-the-whole-result.md), which
the user had been shown together with it.*

## Context

ADR-0870 lets a source name a height for a row. This is how a user gives one. Excel's way is known: the lower edge of a row's
heading is dragged, the edge is double-clicked for the height the row needs, a drag on one of several whole rows sets them all, and
Row Height… takes a number. A column already has all of it ([ADR-0016](./0016-column-width-and-overflow.md),
[ADR-0581](./0581-a-columns-menu-moves-and-sizes-it-without-a-drag.md)), reported and never applied by the grid.

## Decision

### 1. `onRowHeightChanged` is heard, or nothing is offered

Without it no Row Heading has a grip and the Context Menu has neither command, as a column has no grip while
`onColumnWidthChanged` is not heard. The grid changes no height: the Consumer keeps it, its source names it, and the row moves then (spine 3).
The bundled source needs three lines for it: a map the page keeps, `rowHeightOf` reading it, and `rowHeightsChanged()`.

### 2. One gesture is said once, with its rows as runs

The change names `rows`, `heightPx` and the Row Sequence Version the rows were read under.

- **Runs, and one call.** A column's width is said once a column, since a grid has tens of them. Ctrl+A and a drag may mean a million rows, which is
  one run (spine 5). Where the row dragged is one of those wholly selected, all of them take the height, as Excel does; otherwise it alone does (FN-12c).
- **By position, with the order it was read in.** The grid may not hold the rows it names, so it cannot hand them. A drag, an
  open form or a menu taken against an order that has moved says nothing: its position is another row's now (ADR-0011, spine 6). The form and
  the menu close when the order moves.
- **`heightPx: undefined` is the height the row needs.** It is what a double click on the edge asks for. The grid does not answer it with a number:
  what a row needs is the source's to say, as every height is. A Consumer that has only the user's heights drops the one it kept.

Rejected: **the height the grid worked out, on a double click.** Size to fit gives a column a number because the user's width is what is
kept. A row's need changes with its text and its columns' widths, and a number kept would be yesterday's.

### 3. The drag

A grip as thick as a header's lies on the Row Heading's lower edge. The guide stands where the row will end, on a Device Pixel, and the row
moves on release, never live. Past 4 px it is a drag, as for a column. **A drag makes no row lower than 10 px**, and neither does the form: under that nothing is left
to press the row or its edge by. A source may name less (ADR-0870).

The guide is painted beside the scroller and not in the scroll content, so that dragging the last row down does not lengthen what scrolls.
Pinned Rows and Held Group Rows have the grip in their bands. A row that has not arrived has none.

### 4. Without a drag: two commands in the Context Menu

**Row height…** (`row-height`) opens the form the Column width form is, on a row; **Fit row height** (`fit-row-height`) is the double click. WCAG 2.2 asks for a path
without a drag (2.5.7) and from the keyboard (2.1.1); ADR-0581 records the user's choice of a menu for a column's, and a row's follows it. A column
has a menu of its own. A row has none, so they stand in the Context Menu, which Shift+F10, a right click and a long press open. They act on the Focus's row by section 2's rule,
and stand where no Row Headings do.

The form refuses what is not a whole number from 10 to 4,096 where it was typed.

## Consequences

- `gridCommandIds` gains `rowHeight` and `fitRowHeight`, and `rowHeightLabelIds` names the form's words, in English and Japanese; `GridCommandIds`
  and `RowHeightLabelIds` in C#.
- `ex-row-resize-guide` joins [ADR-0029](./0029-the-presentation-surface-is-a-short-list-of-classes-and-tokens.md)'s stable classes. It wears `--ex-resize-guide-color`.
- The Definition of Done gains VZ-63 to VZ-65.
