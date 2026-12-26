# A Sheet's rows have their own height, and a cell's text is placed in it: vertical alignment, wrapping and indent

*Decided on 2026-12-24 in the project thread "Rows of their own height", under the user's word of that day: if rows of their own height can be supported at
all beside virtualisation, design them with care and build them. ADR-0870 to ADR-0872 and ADR-0879 showed that they can, in ExGrid. This is the same in ExSheet. What Excel does is followed;
where this ADR says a thing is its own, it is.*

This amends [ADR-0046](./0046-exsheet-is-a-general-purpose-sheet-drawn-by-exgrid-as-its-consumer.md) ("One row height" is replaced),
[ADR-0071](./0071-a-sheets-cell-format-is-document-data-painted-on-white-paper.md) (a Cell Format gains a part, and Format Cells' Alignment tab its controls),
[ADR-0048](./0048-a-sheet-document-holds-entries-and-exsheet-holds-the-one-undo-stack.md) (the Sheet Document's version 20),
[ADR-0050](./0050-what-exsheet-asks-of-exgrids-core.md) (two more things asked of the core), [ADR-0057](./0057-references-are-outlined-in-colour-while-a-formula-is-edited.md) and
[ADR-0879](./0879-the-cell-editor-holds-the-lines-of-its-text-and-alt-enter-breaks-one.md) (References in an editor of lines are coloured, and Alt+Enter makes one),
[ADR-0330](./0330-exsheet-opens-and-saves-xlsx-with-a-reader-and-writer-of-its-own.md) (row heights, vertical alignment, wrapping and indent are carried),
[ADR-0650](./0650-a-sheet-is-protected-as-excels-is-cells-are-locked-and-a-protected-sheet-refuses-what-would-change-them.md) (a Protected Sheet refuses a row's height as it does a column's width) and
[ADR-0100](./0100-the-sheet-toolbar-ships-as-an-opt-in-part-of-exsheet.md) (six Toolbar Items a Consumer places).

## Context

ADR-0046 gave every row of a Sheet one height because ExGrid had one, and named what would reopen it: a Consumer who asks, with measurements. ADR-0071 left wrapped text and vertical alignment out for the same
reason: a Sheet could not grow a row for them, so they would cut text. ADR-0870 measured a million rows of their own heights at the cost of rows of one.

An `.xlsx` a person made by hand nearly always holds a wrapped note, a tall title row, or both. It opened with its notes cut to one line.

## Decision

### 1. Text Placement is the seventh part of a Cell Format

A Cell Format gains its **Text Placement**: the **vertical alignment** (top, centre or bottom), whether the text **wraps**, and the **indent**, a whole number from 0 to 250. The defaults are Excel's: bottom, not
wrapped, 0. It is one part as the Font is: recorded at the three levels, cell over row over column, with each of its three set by itself by a `CellFormatChange`; undone, copied, pasted, filled and given to an
inserted row as the rest of the format is (ADR-0047, ADR-0071).

Excel's Justify and Distributed, its text rotation and Shrink to Fit are not in it. The Open Report names them, as before.

**An indent moves text aligned left or right**, from the side it is aligned to, three spaces of the Sheet's font for each step, which is what the file format says a step is. Under General and Center it moves nothing. So setting an indent by
hand on a cell that is neither sets Left with it, as Excel's button and dialog do, and so does one set in code: an outline of indents under General would show none, and nobody would be told.

**The toolbar's two buttons step each cell from its own indent**, as Excel's `InsertIndent` does: an outline indented 0, 1 and 2 becomes 1, 2 and 3, never one flat 1. In code it is `indentBy` in a `CellFormatChange`, from -250 to 250, which stops at 0 and at 250; it is never given together
with `indent`. A step up sets Left as above.

*(2026-12-25: **an indent wider than its column gives way to it.** Built without a limit, it widened the cell and pushed the rest of the row out from under its headers, and on a number it stopped the grid. A text keeps as much of its indent as leaves an em, where the ellipsis
that says it is cut can stand, and its lines are broken in that room. A number is judged with its whole indent, and one that does not fit is `####` over the whole cell, with no indent, since `####` says nothing of where the number would stand. The recorded indent is as it was, and so is
what an Auto width and Size to fit make room for.)*

### 2. A row's height is automatic, or set by hand

- **Set by hand**: recorded in points, more than 0 and at most 409.5, Excel's unit and Excel's most. A drag of the Row Heading's edge, the Row height… form and `setRowHeight` record one. It is a step of the undo stack, as a column's
  width is. A row inserted below takes it (ADR-0046's rule for widths). It is held as runs, so a height set on every row of a Sheet is one entry.
- **Automatic**: everything else. Nothing is recorded. The row is the Sheet's row height, or as tall as the tallest wrapped text in it. A double click on the edge and Fit row height make a row automatic again.

**An automatic height is worked out from what the row shows, every time**: when a cell of it is typed in or recalculated, when a format changes, and when a column's width does. Excel fits a row at an edit and keeps that number until the next one, so a column
made narrower leaves its text cut until somebody fits the row again. Here nothing an automatic row holds is ever cut. *(Unlike Excel, and this ADR's own.)*

A point is 4/3 of a CSS pixel, whatever the Density, as Excel's is at 100%. The Sheet's `rowHeight` stays the height of a row nothing else says, in pixels.

A row height of 0 is Excel's hidden row; it is refused with words that name Hide (ADR-0731). A height that would make the Sheet taller than a grid can scroll (ADR-0870) is refused by name where the user sets it. Where a file or a document asks for one,
its rows are drawn as tall as they can all be, and the document keeps what it says.

### 3. Only text wraps

A number, a date, a boolean and an Error Value stay on one line, `####` when a number does not fit, as Excel shows them (ADR-0016). Text a Formula gives wraps as typed text does. A line break in a cell that does not wrap shows as a space, as before.

**A text committed with a line break turns wrapping on for its cell**, in the same step, as Excel does. So Alt+Enter works in every cell of a Sheet.
On a Protected Sheet the text is written and nothing is formatted, since ADR-0650 refuses every format there.

### 4. What the grid gains

- **`cellLayout`**, a per-cell declaration beside `cellAlign` (ADR-0050, item 7): whether the cell's text wraps, where it stands vertically, and an indent in pixels. It is the Sheet's
  seam: a Consumer that holds every cell. A column's `wrap` (ADR-0872) stays the declaration for a grid whose columns are of one kind, and cells of an ExGrid still have no vertical alignment of their own but through it (HG-13).
- **`GridRowFit.heightOf(row, columns)`**: the height a row's text asks for in the columns named. A Sheet knows which of its cells wrap and names those, never sixteen thousand columns a row. A column of Auto width has no width to break lines in, so a grid refuses one beside `cellLayout`; a Sheet has none.
- **`rowHeightUnit`**: what the Row height… form counts in, so the Sheet's says points.
- **`breaksLines`**: Alt+Enter in a cell edited on one line makes its editor one of lines, for a Consumer that will wrap the cell when it hears the edit (ADR-0879 section 2 is why a plain grid does nothing).

The font is read for this only once a cell that holds text wraps: a Sheet with no wrapped text costs what it did (ADR-0872's Measured Font is asked for lazily).

**In a row of the grid's height the three alignments are one picture**: text stands where it always did, so no Sheet drawn before this moves by a pixel. In a taller row, top is that place, bottom is as far from the lower edge as that place is from its own, and centre is between. In a lower
row text is centred on it and cut on both sides. Wrapped lines that a height set by hand leaves no room for are read from the first line, whatever their alignment: the last lines of a note with its beginning cut would read as the whole of it.

### 5. How a user reaches it

- **Format Cells, Alignment**: Vertical, Indent and Wrap text join Horizontal. Wrap text is a check box, mixed where the Selection differs; Vertical and Indent show the Focus cell's, as Horizontal does. Only what was touched is set (ADR-0071).
- **The Sheet Toolbar**: Top, Middle and Bottom Align, Decrease and Increase Indent and Wrap Text, with Excel's KeyTips (AT, AM, AB, 5, 6 and W). **They are items a Consumer places, not part of the default row** (ADR-0100): with the six in it the row is 790 px wide under MudBlazor, and a Sheet of 720 px
  lost Comma and Format Cells off its end *(measured 2026-12-24)*. One of the three alignments is always pressed, Bottom by default; pressing the one that is pressed goes back to Bottom.
- **The Row Headings**: the drag, the double click, Row height… and Fit row height, as ExGrid has them (ADR-0871), over every whole row the Selection holds.
- **Code**: `SheetEdit.setRowHeight` and `setRowHeights` through the handle's `do`, and `CellFormatChange` with `verticalAlignment`, `wrap`, `indent` and `indentBy`. No height (`null`, `undefined` in TypeScript) makes the rows automatic. A Protected Sheet refuses each (ADR-0650).

### 6. The file

`<row ht customHeight="1">` is a height set by hand. `ht` without `customHeight` is one Excel worked out for its own font, and is not read: the row is automatic here too. `<sheetFormatPr customHeight="1" defaultRowHeight>` is a height set on every row that has none of its own. Writing says the same
back, and writes no height for an automatic row, which Excel then fits as it opens the file.

- **Where more rows of a Sheet have a height set by hand than not**, the commonest height is written once, as `sheetFormatPr`'s, and never a million `<row>` elements. An automatic row is then listed with `ht="15"` and no `customHeight`, or it would take that height.
- **A row of `ht="0"` opens hidden**, as a column of no width does (ADR-0731).
- **A height past 409.5 opens at 409.5**, and one that is no height at all (negative, not a number) leaves the row automatic. The Open Report names both (`rowHeights`, the rows in its detail).
- **An indent past 250 opens at 250**, and is named (`textLayout`, with rotation and shrinking).
- **Text justified or distributed**, down its row or across its cell, opens wrapped, because Excel wraps such text whatever `wrapText` says. Down the row it stands at the bottom and is named (`verticalAlignment`); across it is General and is named as before (`horizontalAlignment`).

## Questions to Excel (ADR-0208)

Built as written above until the next Windows run answers:

- Whether a row inserted below a row of a height set by hand takes it.
- What Increase Indent does over cells of different indents (built: each cell takes one more than its own).
- Whether text pasted from outside with line breaks in a cell wraps that cell (built: it does not; only what is typed does).
- What pressing Top Align again does (built: the cell goes back to Bottom).
- Whether an indent recorded under General moves the text.
- Whether Excel fits a row without `ht` as it opens the file.

## Rejected

- **Recording an automatic height.** It is a figure worked out from widths, a font and a text, each of which moves; recorded, it is wrong the next time one does, and another Density or another Chrome's font reads it as a decision.
- **Wrap as an own part beside alignment, and vertical alignment as a third.** Every level, step, clipboard and file place would name three parts for what Excel's file and dialog hold as one.
- **Text of a default row moved to the bottom by Excel's few pixels.** It changes every Sheet's picture for nothing a user asked for.

- **The six Toolbar Items in the default row.** Measured, and in section 5: a Sheet that shows its default toolbar today would lose two commands off its right end.

## Consequences

- The Sheet Document is version 20 (15 to 19 are other work's, claimed in the same weeks). `"rowHeights"` holds the runs, and a cell, row or column its `"placement"`.
- *(2026-12-24, [ADR-0875](./0875-a-cell-may-have-a-font-of-its-own-measured-as-the-grids-is-and-its-row-grows-to-hold-it.md): an automatic row is as tall as its largest text needs too, wrapped or not, held or empty.)*
- The Definition of Done gains SH-210 to SH-218, and HG-13 names `cellLayout` as the one place vertical alignment is said.
- `ExSheet.Engine`'s and `@ex-grid/sheet-engine`'s Cell Format gains `placement`, `XlsxWorksheet` and the file layer's writer gain `rowHeights`.
