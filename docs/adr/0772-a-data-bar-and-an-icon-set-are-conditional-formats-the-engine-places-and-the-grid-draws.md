# A data bar and an icon set are Conditional Formats: the engine places them and the grid draws them

*Decided on 2026-12-24. The user chose every kind of Excel's conditional formatting; ADR-0770 is the rules that change
a cell's look and colour scales, and left data bars and icon sets to this one. The drawing in the cell is ADR-0771's.
What follows is this ADR's own, and each Question to Excel is asked as ADR-0208 rules.*

## Decision

### 1. Two more conditions

A Conditional Format's condition may be a **Data Bar** or an **Icon Set** (`CONTEXT.md`). Like a colour scale, each reads the
numbers of the rule's ranges, has no Conditional Look and stops no rule after it. Both are recorded in the Sheet Document
under version 16, the one ADR-0770 takes: no version has been released that reads 16 without them.

A Data Bar holds what Excel's dialog and file do:

- the shortest bar's end and the longest's, each automatic, the lowest (highest) number, a number, a percent, a percentile
  or a Formula;
- its colour, gradient or solid, and an outline's colour where it has one; the colour and the outline's for a negative
  number, each the positive one's unless given;
- the axis: automatic, in the middle, or none, and its colour;
- the direction: by context, left to right, or right to left;
- whether the number is shown beside the bar;
- the shortest and longest length in percent of the cell, 0 and 100 unless a file says otherwise.

An Icon Set holds one of Excel's twenty sets, the step at which each icon after the first begins (a number, a percent, a
percentile or a Formula, reached at it or only above it), whether the order is reversed, and whether the number is shown.
Any icon may be exchanged for one of another set, or for none, as Excel's custom sets are.

### 2. Where a bar lies

Microsoft's documents give the parts and not the arithmetic. What they say is followed: an automatic axis stands "at a
variable position based on the ratio of the minimum negative value to the maximum positive value", positive bars run left
to right from it and negative ones right to left, no axis is drawn where every number has one sign, and with no axis both
run left to right (`XlDataBarAxisPosition`); lengths are shares of the cell's width (`CT_DataBar`). From these:

- The ends are numbers `low` and `high`. An automatic end is the lowest (highest) number or 0, whichever is lower
  (higher), so a bar's length is in proportion to its number. A `low` above `high` shows no bar.
- **Automatic axis.** With `low < 0 < high` the axis stands at `-low / (high - low)` of the width; with `high <= 0` at the
  right edge, otherwise at the left, and is drawn only in the first case. A number's bar takes its share of the side it is
  on: `(n - max(low, 0)) / (high - max(low, 0))` on the right, `(min(high, 0) - n) / (min(high, 0) - low)` on the left.
- **Middle.** The axis stands at one half and is always drawn. Both sides are measured against the larger of `|low|` and
  `|high|`, so equal lengths are equal sizes on either side.
- **None.** One side: `(n - low) / (high - low)`, negative numbers in the same direction.
- A share is held to 0 and 1, then lies between the shortest and the longest length. A number past an end has the end's
  bar. Where the ends are one number every number has the longest, and 0 the shortest, so an automatic range that holds
  only 0 shows no bar.
- The bar's ends are held to the cell's edges too. The axis and the longest length can add up to a rounding past one: -31000 beside
  42000 gave a left end of -5.6e-17. The grid refuses that ([ADR-0771](0771-a-consumer-declares-a-bar-and-an-icon-in-a-cells-appearance-and-the-grid-draws-them.md)), so the Sheet stopped painting and showed figures it no
  longer held *(found and mended 2026-12-25)*.
- Right to left mirrors the whole. By context is left to right, since the grid has no right-to-left sheet.
- A cell of no number has no bar and no axis.

A gradient is full at the axis and thins out towards the bar's tip.

### 3. Which icon

A number takes the icon of the last step it has reached, and the first icon below them all. A percent is that far between
the lowest and the highest number and a percentile is `PERCENTILE.INC`'s, as a colour scale's point is. The steps are asked
from the last to the first, as Excel's dialog reads (*when value is >= 67, otherwise when < 67 and >= 33*). A step whose
Formula answers no number leaves the rule showing nothing.

### 4. What a cell shows

`getShownDrawing` (`GetShownDrawing`) answers the bar and the icon a cell shows and whether its number is hidden, beside
`getShownFormat`. Of several Data Bars the first decides, and so of several Icon Sets; a bar, an icon and a colour scale can
stand on one cell, as in Excel. A number is hidden where the first bar or the first icon says so.

The icons are drawn by ExSheet's Script Core from paths of its own, in the shapes and colours Microsoft's documents describe
(`ST_IconSetType`), not from Excel's artwork. Each has a name in the user's language, which a reader is told with the number.

### 5. The screens

The Conditional Formatting list gains Data Bars before Color Scales and Icon Sets after them, as in Excel: the
twelve presets, six gradient and six solid, and the twenty sets under Excel's four headings. A preset chosen is set at once
over the Selection. The rule dialog has a kind for each, with every part of section 1 but the shortest and the longest length,
which Excel's dialog does not show either: a rule edited keeps the lengths its file gave. One icon is exchanged at its step,
the set then reads Custom, and choosing a set puts its own icons back.

### 6. `.xlsx`

An Icon Set of the first seventeen is a worksheet's own `<cfRule type="iconSet">`; `3Stars`, `3Triangles`, `5Boxes` and a set
with an icon exchanged are written in the extension list, where Excel writes them. A Data Bar is written twice, as Excel
does: the 2007 rule in the worksheet, and in the extension list, joined to it by its identifier, everything 2007 did not
have. On reading, the extension's half decides where there is one. **A 2007 rule alone is read as what it is**: a gradient
with no outline, shortest 10 percent and longest 90, and negative numbers in the same direction, since it can say no other.

The Open Report's `dataBar` and `iconSet` now name only a rule that cannot be read: an end or a step out of bounds, a set
the documents do not list, a colour the file does not give.

## Questions to Excel (ADR-0208)

- An automatic end over numbers of one sign: whether the bar begins at 0.
- The middle axis: whether both sides are measured against the larger of the two.
- The shortest length where the axis is automatic and both signs occur: whether it holds on each side.
- Ends that are equal, or the wrong way round.
- Whether the axis is drawn on a cell whose bar has no length, and with a middle axis and no negative number.
- How a 2007 rule without its extension is drawn over negative numbers.
- Whether an icon shown alone follows the cell's alignment, General included.

## Rejected

- **A Data Bar as a Fill of a computed width.** A Fill is the cell's; Excel shows both.
- **Reading a 2007 rule as a 2010 one.** The bars would be longer than the workbook shows in Excel.
- **Keeping only the presets.** A file made in Excel holds any combination, and one opened and saved would lose it.
