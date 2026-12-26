# A Consumer declares a bar and an icon in a cell's appearance, and the grid draws them

*Decided on 2026-12-24, as the paint ADR-0772 needs: the user chose every kind of Excel's conditional formatting,
data bars and icon sets among them, and neither can be drawn with a Font, a Fill and Borders. How the grid draws the
two is this ADR's own.*

## Context

`cellAppearance` answers a cell's Font, Fill and Borders (ADR-0050 item 15, ADR-0071). A Sheet's data bar is a band
beneath the number whose length follows it, and its icon a small picture beside the number. A Consumer of ExGrid wants
both without a Sheet: a utilisation column with a bar, a status with an arrow. Today that is a Template Column
(ADR-0020), which costs the Consumer's markup per cell, a crossing per cell on Blazor, and the cell's overflow rule.

The grid cannot judge what a bar means: the lowest and highest of a column are the source's knowledge, and the grid
holds a Window of it (spine 3).

## Decision

### 1. Two more parts of a cell's appearance

`CellAppearance` gains `bar` and `icon`, each absent unless given. They come through the seam a Fill comes through:
the same function, the same change signal, the same memoisation of a row (ADR-0003, ADR-0071). C#'s `CellAppearance`
gains `Bar` and `Icon`, which ride on the row's appearance as its other parts do, so nothing new crosses per cell.

A **Cell Bar** says where it lies and what it looks like, never why:

- `from` and `to`, shares of the cell's width from its left edge, 0 to 1, `from` at most `to`. Equal, it has no length
  and only its axis is drawn;
- `colour`, and `borderColour` where it has an outline;
- `fade`, `'left'` or `'right'`: the end towards which its colour thins out into the cell's ground; one solid colour
  unless given;
- `axis`, a dashed line from top to bottom of the cell at a share of its width, in a colour.

A **Cell Icon** is a drawing and its words:

- `paths`, drawn in their order in a box of 16 by 16, each an SVG path with a `fill`, a `stroke` and a `strokeWidth`. A
  path with neither is filled in the text's colour;
- `label`, what the icon says in the Consumer's words, never empty.

The drawing is the Consumer's, because a set of icons is a vocabulary of its own (Excel has twenty) and the grid knows
none of them. A number outside its bounds, a colour that is no RGB, an empty path or label is refused by name, as a
Fill's is.

### 2. A bar lies over the cell's ground and beneath its text

It is painted over everything that is the cell's ground (its Fill, a stripe, a tint, the lines), beneath the Match Mark
and beneath the text, inside the cell by a small inset so that it never touches the lines of its edges. It takes no room:
the text is where it was. The Focus, the Selection and every other overlay stay above it.

The bar is an element of the cell, out of flow, because the cell's backgrounds are a stack of images that every
combination of stripe, state, line and highlight restates (ADR-0071, ADR-0332 section 4). A cell with a bar has one more
element, one with an axis two; a cell with neither has none.

### 3. An icon stands at the cell's left edge and takes room from the text

The icon is as tall as the text is (`cellIconSizePx`, 16 pixels at the comfortable density, resolved with the Grid Metrics
from the font's size) and never taller than its row. Its room is charged as a Cell Button's is (ADR-0734 section 2): to
`paintedText`, to the overflow rule (ADR-0016), and to an Auto width. So a number that does not fit beside its icon is
`####`, never a number half covered.

**An icon beside no text stands where the text would**: at the left, the middle or the right, as the cell's content is
aligned, and at the left where the alignment is `auto`. A Consumer shows a bar or an icon alone by painting no text
(`paintedText` answering `''`), which the grid has always taken.

### 4. A cell with an icon is named by its value and the icon's words

Its accessible name is the text followed by the icon's label (`1,234, up arrow`), and the label alone for a cell of no
text; the drawing itself is hidden from readers. A bar adds nothing to the name: it shows the number again. A cell whose
text is not painted is named by its value, as ADR-0016 has it. Copy, Find and the Cell Editor read the value, and the
editor covers both while it is open.

### 5. Under the rules the grid keeps

Nothing is measured: a bar's ends are percentages and an icon's size comes from the metrics. Neither takes a press or has
a listener. The colours are the Consumer's data, as a Fill's are, written through the CSSOM (ADR-0590); no Visual Token
names them. Under forced colours a bar keeps its outline in the text's colour and loses its fill, so that the number
stays legible (ADR-0582), and an icon keeps its own colours, since the shape carries its meaning.

## Rejected

- **A bar as one more background image.** It would be restated in every rule that stacks a cell's grounds, eleven of
  them today, and a rule that forgot it would lose the bar only in that combination.
- **`value`, `min` and `max` instead of `from` and `to`.** The grid would then hold Excel's rules for negative numbers,
  the axis and percentiles, which are the Sheet's, and any other Consumer's rule would not fit.
- **Icons by name, drawn by the grid.** The names would be Excel's twenty sets inside ExGrid, or a set of its own that
  no Consumer asked for.
- **An image's URL or an icon font for the icon.** Both load something a page's Content Security Policy may refuse, and an
  image cannot take the text's colour.

## Consequences

- `@ex-grid/core` exports `CellBar`, `CellBarAxis`, `CellIcon` and `CellIconPath`; `ExGrid` has the same as records.
- The stylesheet gains `.ex-cell-bar`, `.ex-cell-bar-axis` and `.ex-cell-icon`.
- The Docs Site's ExGrid pages show both, with an Example.

**2026-12-25, with [ADR-0913](./0913-a-value-fields-conditional-formats-are-in-the-layout-and-the-report-says-the-numbers-they-turn-on.md).** ExPivot is a second Consumer of the same twenty icon sets, so
their drawings are `@ex-grid/core`'s, exported as `cellIconSets` and `cellIconDrawings`: data a Consumer may put in an `icon`, which the
grid never reads by name. What is above against icons by name in the grid stands.
