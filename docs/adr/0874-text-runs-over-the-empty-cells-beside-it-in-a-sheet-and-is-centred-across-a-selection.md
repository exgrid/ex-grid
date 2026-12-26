# Text runs over the empty cells beside it in a Sheet, and is centred across a selection

*Decided on 2026-12-24 in the project thread "Rows of their own height", which was given this part with them: a Sheet's text too long for its cell ended in an ellipsis, where Excel lets it run over the empty cells beside it.
What Excel does is followed; where this ADR says a thing is its own, it is.*

This amends [ADR-0016](./0016-column-width-and-overflow.md) (a text's overflow has a second answer beside the ellipsis), [ADR-0046](./0046-exsheet-is-a-general-purpose-sheet-drawn-by-exgrid-as-its-consumer.md) ("Long text does not
overflow into empty neighbours" is replaced), [ADR-0050](./0050-what-exsheet-asks-of-exgrids-core.md) (one more thing asked of the core), [ADR-0071](./0071-a-sheets-cell-format-is-document-data-painted-on-white-paper.md) (a fifth horizontal alignment) and
[ADR-0330](./0330-exsheet-opens-and-saves-xlsx-with-a-reader-and-writer-of-its-own.md) (`centerContinuous` is carried).

## Context

A person writes a report's title in `A1` and its columns below it. In Excel the title is read whole, over `B1`, `C1` and `D1`, because they are empty. In ExSheet it read `Quarterly rev…`, and every `.xlsx` with a title opened so. The other way people head a table is **Center Across Selection**, which
merges nothing and is what Excel's own advice prefers to a merge; ExSheet opened it as General and named it in the Open Report.

ADR-0046 left this out because each cell of a row is its own box, painted and virtualised by itself, and a text over its neighbours is no cell's.

## Decision

### 1. An Overhang is the part of a cell's text that stands over the empty cells beside it

A cell that shows **text on one line** that is wider than the cell runs on over the cells beside it, as far as the next cell that holds something: to the right when it is aligned left, to the left when it is aligned right, and to both sides when it is centred. Where a cell that holds something stops it, the text ends in the
ellipsis it always had, now at the end of all the room it has.

- **Holding something is having a Value.** A Formula that gives an empty text holds one, and stops the text beside it, as in Excel. A cell with a Fill or Borders and no Value holds nothing: the text runs over its Fill.
- **A number, a date, a boolean and an Error Value never run on**, nor does wrapped text (ADR-0873). A number that does not fit is `####` (ADR-0016).
- **The vertical gridline between two cells a text runs over is not drawn**, as in Excel. A Border recorded there is. An italic text is taken to be 2% wider than its upright letters here, since only those are measured and a gridline stood through the last letter of one that ended on it.
- **It changes nothing but the picture.** The empty cell stays empty: to a press, the Selection, copy, Find, a screen reader and a test that reads the cell's text, which finds none.
- **While the cell is edited, its Overhang is not shown**: the editor holds the text.
- **A cell that shows more than its text keeps the text to itself**: a row's toggle, a Cell Button, a Cell Icon (ADR-0771) and a checkbox (ADR-0850) stand in the room beside it. A Cell Bar and a Cell Mark take no room, and the button a Data Validation shows beside the Focus (ADR-0774)
  stands in no cell, so none of the three stops a text.
- **A pointer resting on a text that is cut reads it whole** (ADR-0859), over any of the cells it runs over; over one that is shown whole, nothing is said.

*(Unlike Excel, and this ADR's own:)* a text that is cut ends in `…`, where Excel's stops at the edge of the next cell as though it were whole. And a text that has to be cut is always read from its beginning: one aligned right or centred that something stops on the left starts there, where Excel cuts the beginning off.

### 2. Center Across Selection is a horizontal alignment

`centerAcross` joins General, Left, Center and Right, last in Format Cells' Horizontal list, as "Centre Across Selection" (Excel's "Center Across Selection", in the spelling of the dialog's other words). A cell so aligned that holds something is centred over itself and the empty cells after it that are so aligned too, in one row. A number is centred so as well, and is judged by the width of all of them: `####` only where they are
together too narrow. A text wider than all of them runs on as a centred one does.

A cell so aligned that also wraps is centred in its own cell (*a question to Excel, below*).

It is set by the dialog and in code; Excel has no button for it and the toolbar gains none. The Sheet Document writes it as `"centerAcross"` from version 20 on, the version ADR-0873 made and no release has yet.

### 3. What the grid gains

- **`nearestHeldCell(row, column, toward)`**: the first column at `column`, or beyond it `toward` the left or the right, whose cell in the row holds something. **Declaring it is what lets a grid's text run on**; without it every text ends in its own cell, as before. An ExGrid's columns are fields of a record, where a long name over an empty amount would read as the amount, so
  no grid but a Consumer's that says so does this.
- **`cellLayout` may answer `centerTo`**: the last column the cell's content is centred across.

The grid never asks a row for its cells one by one to find where a text ends or begins: a Sheet has 16,384 columns and the text over the first one on screen may begin a hundred to the left of it. It asks the Consumer, who knows.

### 4. Each cell a text runs over paints its own piece

The text's box is worked out once per row: where it starts and ends, in the same pixels as the columns. Every painted cell it lies over, the text's own among them, holds the same box, moved by the distance between the two cells, and shows the part that is inside it.

- **Virtualised columns need nothing more**: a cell on screen paints its piece whether or not the cell the text is of is painted.
- **Frozen columns too**: a title in a frozen column runs over the columns beside it, and what scrolls under the frozen ones takes its piece with it, as in Excel's panes.
- **A Fill, a Border, the Focus and the Selection stay each cell's own.**
- The columns' edges lie on Device Pixels (ADR-0090), so two pieces meet with no seam.

A piece in an empty cell is painted from an attribute, by the stylesheet, and hidden from assistive technology. It is not text in the cell.

How far a text reaches is known without measuring it (rule 2 of `CLAUDE.md`): by the widths of the font's glyphs, which the browser measures once per document (ADR-0630), read when the first text that is too long for its cell stands beside an empty one. A Sheet with none reads no font.

Those widths never charge a text less than it takes, whatever weight it is painted at (ADR-0630), and so charge a cell's regular text some 8% more than it takes. A piece too many shows nothing, so every cell the text may reach by them has one. A gridline too few
is seen, so the ones that go are those under the text as it is painted, by each glyph's own width at its weight (`MeasuredFont.paintedWidthPx`). *(Found on the Docs Site's own Example, where a note that ended in one cell took the gridline after the next.)*

### 5. The file

`horizontal="centerContinuous"` is read and written, and is no longer named in the Open Report.

## Questions to Excel (ADR-0208)

Built as written above until the next Windows run answers:

- Whether a hidden column that holds something stops a text (built: it does not; only cells on screen do).
- What a text wider than the cells it is centred across does (built: it runs on, both ways).
- What a wrapped text under Center Across Selection does (built: it wraps in its own cell, centred).
- Whether a cell with a filter button stops a text, and whether its own text runs on (built: it stops one, and its own stays in its cell).

## Rejected

- **One box laid over the row from the cell the text is of.** It is gone when that cell is scrolled away, which is when the reader needs it, and it crosses the edge of the frozen columns.
- **Letting the browser draw past the cell's edge** (`overflow: visible`). The same two defects, and the cells after it paint their Fills over it.
- **Doing it in every ExGrid.** Section 3.
- **Stopping as Excel does, with no mark.** A title cut at a cell's edge reads as a shorter title. ADR-0016's ellipsis says it is cut.

## Consequences

- The Definition of Done gains SH-219 to SH-222.
- **What it costs**, measured on 2026-12-24 in headless Chromium, 3,000 rows by 40 columns scrolled three rows or 20 px a frame: a Sheet full of values the same as before (6.7 to 7.1 ms of script a frame going down, against 7.2 to 7.6); one where every row is three long texts, each over twelve empty cells, 1 ms more script, 1.2 ms more
  layout and 1.2 ms more style a frame.
- **A Sheet with a text too long for its cell, beside an empty one, now needs a document that can measure a glyph.** Every browser does. An emulated one (jsdom, happy-dom) answers no width, and the grid refuses it by name as ADR-0630 has it do, so a Consumer's own
  test of a page with such a Sheet runs in a browser or gives the emulation a glyph's width. A width made up here would put a text's end where it is not.
- `HorizontalAlignment` gains a value in both engines: a Consumer that switches over it handles one more.
