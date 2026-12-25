# A Value Field's Conditional Formats are in the layout, and the report says the numbers they turn on

*Asked for by the user, 2026-12-24: item 49 of the enhancement list, conditional formatting in ExPivot. It follows ExSheet's
([ADR-0770](./0770-a-sheets-conditional-formats-are-document-data-judged-by-the-engine-and-painted-over-its-cell-formats.md),
[ADR-0772](./0772-a-data-bar-and-an-icon-set-are-conditional-formats-the-engine-places-and-the-grid-draws.md)) in what a rule is and
how it looks. What is a pivot's own is below, and each reading of Excel waits for a Windows run.*

## Context

Excel puts a rule on a PivotTable over *All cells showing "Sum of Revenue" values*, and the rule goes on holding when the report is
pivoted, because it names the Value Field and not cells. ExPivot paints every figure alike, so a reader looks for the largest by eye.

Two things differ from a Sheet. **A pivot has no Formulas**, so an operand is a number. And **the screen holds a Window of the
report**: the lowest and the highest number may stand on rows it was never sent (ADR-0152).

## 1. A rule belongs to a Value Field, in the layout

A Value Field carries `conditionalFormats` (`ConditionalFormats`), an ordered list, the first rule first. It moves with the Value
Field, leaves with it, is saved with the report, and `draw_board` can ask for it. A layout with one is version 8 of the layout's
JSON; one without is written as before.

A rule is a condition, the look it sets where that holds, and which cells it is over:

| Condition | Holds where |
|---|---|
| `cell` | the figure compared with one number, or two: Excel's eight operators |
| `top` | the figure is among the top or bottom N, or N percent, of the rule's figures |
| `average` | the figure is above or below the average of the rule's figures, equal to it included or not |
| `error` | the cell shows an Error Value |
| `colourScale` | every figure: a Fill between two or three points |
| `dataBar` | every figure: a bar as long as it is large |
| `iconSet` | every figure: the icon of the step it has reached |

A look is a Font colour, bold, italic, underline, strikethrough and a Fill. A point, an end and a step stand at the lowest or the
highest figure, a number, a percent of the way between them, or a percentile.

**`cells` says which figures the rule is over: `items`, the cells under no total, unless it says `all`.** A grand total is the sum of
the others: in one scale with them it takes the darkest colour and every other cell the palest, and the scale shows nothing. A user who
wants the totals in says so. A collapsed Item's cell is one of `items`: nothing stands under it in the report.

## 2. The report says the numbers a rule turns on, and the screen judges each cell

**The engine gathers a rule's figures over the whole report, and the report's metadata carries what they come to** as
`conditionalScales`: for each rule, the lowest and highest, each point's number, the figure the top N ends at, or the average. A cell's
look is then a function of its rule, those few numbers and its own figure, and a row crosses as it did.

- Both engines gather, held together by shared cases; a report source on a server therefore sends what the client could not know.
- The judging, one function in the Script Core, is what both platforms paint by (ADR-0370).
- A figure is the one the cell shows: under a Show Values As, the percentage and not the sum beneath it. An empty cell and an Error
  Value take no part, and the text of an empty cell (ADR-0885) takes no look.
- **A change of the data that moves a scale moves cells it does not name.** The metadata is a new one, so the rows on screen are
  painted again where their look moved, and no other.
- Where the rows of a report are asked for in Sibling Windows (ADR-0370 section 3), nobody has every figure. A rule that needs one
  the report does not hold is not judged, and the pivot says so in its message line; a scale over the rows that happen to be here
  would change its colours as the user scrolls.

Where several rules hold on a cell, each part of the look comes from the first that sets it, as in ADR-0770.

## 3. What draws it

ExGrid's `cellAppearance`, with the bar and the icon of
[ADR-0771](./0771-a-consumer-declares-a-bar-and-an-icon-in-a-cells-appearance-and-the-grid-draws-them.md). A subtotal's own paint
stands beneath a look, and the Change Highlight above it.

**A rule that sets a Fill and no Font colour paints black or white text, whichever reads better on that Fill.** In the dark scheme a
figure is light, and on the pale end of a colour scale it could not be read; Excel has no dark grid to answer for. A look that names its
Font colour keeps it.

## 4. The screens

**Conditional Formatting…** is in a Value Field's menu, and in the report's Context Menu on a value, where it is about that value's
field. The panel lists the field's rules in their order and adds, edits, moves and deletes them. OK applies the list as one gesture.

## What it leaves out

- **Text, date and duplicate rules and a Formula**: a pivot's values are numbers, and it has no Formula language.
- **Excel's third choice of cells**, one row field's and one column field's crossing, and *Top 10 for each group*.
- **The rule in a written `.xlsx`**: the file has the figures without the looks, and the page says so.
