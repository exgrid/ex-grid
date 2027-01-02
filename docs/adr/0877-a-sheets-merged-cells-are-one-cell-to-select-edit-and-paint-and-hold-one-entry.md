# A Sheet's merged cells are one cell to select, edit and paint, and hold one Entry

*Decided on 2026-12-24 in the project thread "Rows of their own height", which was given Excel's merged cells with them (item 12 of the gap analysis). What Excel does is followed; where this ADR says a thing is its own, it is.*

This replaces [ADR-0046](./0046-exsheet-is-a-general-purpose-sheet-drawn-by-exgrid-as-its-consumer.md)'s "Merged cells are not supported" and amends [ADR-0011](./0011-selection-is-rectangles-in-index-space-and-is-dropped-on-reorder.md) and [ADR-0012](./0012-anchor-focus-and-keyboard-navigation.md) (a range
holds whole Merged Cells, and the Focus may take more than one cell), [ADR-0048](./0048-a-sheet-document-holds-entries-and-exsheet-holds-the-one-undo-stack.md) (Sheet Document version 22), [ADR-0050](./0050-what-exsheet-asks-of-exgrids-core.md) (one more thing asked of the core),
[ADR-0125](./0125-a-formula-whose-result-is-an-array-spills-as-excel-365s-does.md) (a Merged Cell stops a spill) and [ADR-0330](./0330-exsheet-opens-and-saves-xlsx-with-a-reader-and-writer-of-its-own.md) (`mergeCells` is carried).

## Context

ADR-0046 left merges out because "a merge is a cell that is not a rectangle of one, and Selection is rectangles in index space". Both halves still hold, and neither stands in the way: a merge **is** a rectangle in index space, so a Selection made of rectangles can hold it whole. What it needs is that nothing in the grid
takes "one cell" to mean "one row by one column".

People meet merges in every workbook that was laid out to be read: a title over its columns, a month over its three figures, a department beside its rows. ExSheet opened those with the text in one narrow cell, and named the loss in the Open Report.

## Decision

### 1. A Merged Cell is a rectangle of two or more cells that is one cell

Its **first cell**, at the top left, holds its Entry and its Cell Format. The others are **covered**: they hold no Entry and no Annotation, and what the Merged Cell shows is the first cell's. Two Merged Cells never share a cell.

**Nothing is hidden under a merge.** An Entry is never written into a covered cell: by code it is refused (`mergedCellCovered`), and a paste, a fill or a sort that would is refused before anything is written. Excel lets a covered cell keep a value, which every `SUM` over the range then counts and no reader can see. An Annotation (ADR-0776) is held to the same: none goes onto a covered cell.
*(This ADR's own, and rule 1 of the spine.)*

The Sheet Document records them as `"mergedCells": ["A1:C1", …]` from version 22 on, in row order, and refuses a document where two share a cell, one is a single cell, or a covered cell holds an Entry or an Annotation.

### 2. Merging and unmerging

| Command | What it does |
|---|---|
| Merge & Center | Merges each selected range and centres it. Pressed on a Merged Cell, it unmerges it |
| Merge Across | Merges each row of the range by itself |
| Merge Cells | Merges each selected range, its alignment kept |
| Unmerge Cells | Every Merged Cell in the selection becomes its cells again. The Entry stays in the first |

- **The Entry kept is the first one by rows**, wherever in the range it stands. It moves to the first cell as it is written.
- **The Annotation kept is that Entry's**, moved with it; where it has none, or there is no Entry, the first there is.
- **A merge that would discard an Entry or an Annotation asks first.** `SheetEdit.mergeCells` is refused (`mergeWouldDiscard`) unless its caller says the others may go, and ExSheet asks the user in Excel's words, naming how many cells would lose what they hold.
- **Every cell of the range takes the Cell Format of the cell whose Entry is kept**, its Borders aside, so that unmerging shows one look and a number keeps its Number Format. Borders stay as recorded; those inside the Merged Cell are not drawn.
- A range that holds part of a Spill Range is refused (`mergeCutsArray`), as it is on a Protected Sheet.
- **A range that touches a Sheet Table is refused** (`mergeOverTable`; [ADR-0833](./0833-a-sheet-table-names-a-range-of-a-sheet-and-its-columns.md)), and so is a paste or a fill that would merge there. Each cell of a table is one field of one record, Excel merges none, and a file that does is repaired.
- Each command is one step on the undo stack.

The Toolbar Item `mergeCells` offers all four, for a Consumer to place as ADR-0873's are; the Context Menu offers Merge Cells or Unmerge Cells where one of them would do something; Format Cells' Alignment tab has "Merge cells".

### 3. A range holds whole Merged Cells

A range that would cut a Merged Cell grows until it cuts none, on every gesture that makes one of cells: a press, a drag, Shift with a press or an arrow, Ctrl+Space and Shift+Space, the Name Box, a placement by code. **A press on a Heading does not**: it takes the column or the row it names and no more, as Excel's does, so a title
over eight columns does not make each of them eight wide.

**The Focus on a Merged Cell is its first cell**, and is painted round all of it. The Name Box names the first cell. A Selection of one Merged Cell is one cell to everything that asks whether one cell is selected: Enter moves on from it, a paste is laid from it, Find searches the Sheet.

- **An arrow leaves from the edge it points to**, and remembers the row or column it came by: ↓ from `B1` over a Merged Cell `A2:C2` comes out at `B3`.
- **Shift with an arrow goes on until the range changes**, so no press does nothing inside a Merged Cell.
- **Enter and Tab inside a range visit a Merged Cell once.**
- Ctrl with an arrow counts a Merged Cell that holds something as held in every cell of it.

### 4. The grid is told, and grows no feature

A Grid Source whose rows are places may hand `mergedCells` in its state: rectangles in the positions of that state, so that a Row Sequence Version, its rows and its merges are one answer. The grid paints and selects by them.

**Every cell of a Merged Cell answers for the whole**: asked for a covered cell's value, its text, its alignment or its appearance, the Consumer gives the Merged Cell's. The grid never needs the first cell's row to be in the Window.

It is a seam for ExSheet, as ADR-0874's is. An ExGrid's own columns are fields of records that sort and filter, where a merge would mean another thing after each; what such a grid offers is [ADR-0878](./0878-repeated-values-in-a-column-are-shown-once-and-every-row-still-holds-its-own.md).

### 5. Each cell paints its own piece

As ADR-0874's text does. The Merged Cell's box is worked out in the columns' and the rows' own pixels, and every painted cell of it holds that box, moved by the distance between the two cells, and shows the part inside itself. So rows and columns stay virtualised, a Frozen Pane's edge cuts nothing it should not, and a Merged
Cell a thousand rows tall costs the rows on screen.

- The text is wrapped, cut and judged `####` by the whole width, and stands by its alignment in the whole box.
- No gridline and no Border is drawn inside it. The Borders of its outer edge are those its cells record there.
- The first cell is the `gridcell`, with `aria-colspan` and `aria-rowspan`; the covered ones are hidden from assistive technology and hold no text.
- Its Data Bar, icon and mark (ADR-0771, ADR-0775) are drawn over the whole of it, in a box each of its cells holds as it holds the text's.
- An accounting format's symbol and amount (ADR-0830) stand at the two edges of the whole.
- The Cell Editor lies over all of it.
- Text beside it never runs over it, and its own never runs on (ADR-0874).

### 6. What the Sheet's operations do

| Operation | With Merged Cells |
|---|---|
| Insert rows or columns | Inside one, it grows; before it, it moves |
| Delete rows or columns | It shrinks; left with one cell, it is a cell again. With its first row or column goes its Entry |
| Copy | Carries those wholly inside. As a table for other programs, `colspan` and `rowspan` |
| Paste a block of ExSheet's own | The range pasted over takes the block's; its own go. Refused where it would cut one. A block of one cell goes into a Merged Cell selected alone, which stays. Refused where a Merged Cell it brings would cover an Annotation already there |
| Paste from elsewhere | Goes into the first cell of each; refused where a value would land in a covered cell |
| Fill | Repeats the source's, a Merged Cell counted as one cell of the pattern. Refused where it would cut one, or go over one it does not repeat, or cover an Annotation with one it repeats |
| Ctrl+Enter | Writes the first cells |
| Sort | Refused where the range holds one |
| Paste and fill over rows an AutoFilter leaves out ([ADR-0733](./0733-a-sheets-autofilter-is-document-data-and-filters-rows-the-grid-is-not-shown.md) section 5) | One value goes into a Merged Cell a part of which is shown, in its first cell. One whose rows would be parted, of what is copied or of what is written over, refuses the whole |
| Hide, AutoFilter | The part shown is painted, with the Entry, even where its first row or column is hidden |
| Sheet Table ([ADR-0833](./0833-a-sheet-table-names-a-range-of-a-sheet-and-its-columns.md)) | None is made over a Merged Cell, and one beside a Merged Cell takes in no row or column that it lies in |
| A name given in the Name Box ([ADR-0832](./0832-a-defined-name-stands-for-an-absolute-formula-and-is-the-workbooks-or-one-sheets-own.md)) | One Merged Cell selected is named by its first cell |
| Spill | A Merged Cell in its way makes it `#SPILL!`, and so does an array in one |
| Size to fit, automatic row height, a column widened for a number ([ADR-0047](./0047-the-formula-engine-is-exsheets-own-and-answers-as-excel-or-not-at-all.md)) or fitted on a Board ([ADR-0800](./0800-an-ai-makes-a-sheet-as-a-view-of-a-board.md)) | Its text is not counted, as in Excel, whose AutoFit passes merged cells by: a number typed into one widens no column, and is `####` where the whole has no room for it. *(2026-12-25: the last two did count it, and a total typed into a cell merged over six columns made the first as wide as the total.)* A larger Font on it is counted: each of its rows is as tall as a line of it |
| An AI's change to the Sheet (ADR-0804) | One it writes under is unmerged, in the same step; the others stay |
| Find | Finds it at its first cell. One whose first cell is hidden is passed by, as any hidden cell is |
| `SUM`, the Selection Summary | A covered cell is blank |
| Point mode, Reference Outlines | A press writes the first cell's Reference; the outline goes round the whole |

### 7. The file

`<mergeCells>` is read and written. **A merge in a file whose covered cells hold values, or have Notes or Comment Threads, or that lies over a table's cells, is not carried**: its cells are shown as they are, and the Open Report names it and says why. The figures are Excel's either way.

## Questions to Excel (ADR-0208)

Built as written above until the next Windows run answers:

- Where ↓ comes out of a Merged Cell the Focus came into by an arrow, and by a press.
- Whether Ctrl+Space from a cell grows over a Merged Cell in another row (built: it does).
- What becomes of the Entry when the first row of a vertical merge is deleted (built: it goes with its row).
- What a Reference to the cell whose Entry moved reads after the merge (built: that cell, which is empty).
- What one copied cell does pasted over one Merged Cell (built: goes in, and the merge stays).
- Whether a fill over a target with merges of the same shape is taken (built: it is).
- Where the Focus goes when a Heading is pressed whose first cell on screen is covered by a Merged Cell begun in another column (built: the first cell not covered).
- Whether a larger font on a Merged Cell makes its rows taller (built: it does).
- What the drag of a single merged number does (built: copies, as one cell's does).
- What a name typed into the Name Box stands for with one Merged Cell selected (built: its first cell).

## Rejected

- **One box laid over the cells.** It is gone when its row or column is virtualised away, which is when it is needed; it crosses the edge of the Frozen Panes; and it takes the presses of the cells beneath.
- **`grid-row` and `grid-column` spans, or a table's `rowspan`.** Rows are boxes of their own, painted and skipped by themselves (ADR-0003, ADR-0004). A span ties them together.
- **Keeping the values under a merge**, as Excel does for a file or a format painter's. Section 1.
- **Growing a Heading's selection.** Section 3.
- **Merging in ExGrid.** Section 4.

## Consequences

- The Definition of Done gains SH-227 to SH-229 and SH-250 to SH-255, and VZ-80 to VZ-82 for the grid's part.
- The Sheet Document is version 22.
- A Selection's cell count counts the cells a range covers, covered ones among them, as Excel's status bar counts no blank one: the figures shown are of the Values, and a covered cell has none.
