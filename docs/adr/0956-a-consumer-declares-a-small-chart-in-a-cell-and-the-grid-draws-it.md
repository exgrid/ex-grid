# A Consumer declares a small chart in a cell, and the grid draws it

*Decided on 2026-12-25, as item 36 of the list of what other charts can do, which the user asked to be built: a small line
or small bars in a cell, a row's own trend beside its figures. How it is drawn, and by whom, is this ADR's own.*

## Context

Excel calls it a sparkline, and AG Grid and MUI X ship one: a row of a table with its last twelve months beside its
total, read down the column without opening a chart. ExGrid's cells draw a band and a small drawing
([ADR-0771](./0771-a-consumer-declares-a-bar-and-an-icon-in-a-cells-appearance-and-the-grid-draws-them.md)), and
neither is a series of numbers. What is left is a Template Column (ADR-0020) with the Consumer's own markup per cell.

Two things decide the shape. A grid shows hundreds of cells and scrolls at sixty frames a second, so the cost was measured
before anything was decided. And the grid cannot judge what a small chart says: which numbers it is of, and whether two
rows are drawn against one scale, is the Consumer's knowledge (spine 3).

### Measured first

20 columns by 33 rows, 660 cells painted, 30 numbers a cell, Chrome in a cloud container of four cores without a GPU, the
median of three runs, in milliseconds of the main thread's work a frame (2026-12-25;
the page's scroll of three rows a frame, and its jump of a whole page):

| What a cell draws | 3 rows a frame, 4 columns | 3 rows a frame, all 20 | a page a frame, 4 columns | a page a frame, all 20 |
|---|---|---|---|---|
| its text alone | 6.7 | 6.7 | 15.3 | 15.3 |
| a Cell Bar (ADR-0771) | 7.7 | 12.1 | 19.6 | 38.5 |
| one SVG with one path, a line | 7.8 | 14.4 | 20.7 | 41.5 |
| one SVG with one path, columns | 8.3 | 15.1 | 22.0 | 43.6 |
| the same with two dots more | | 15.6 | | 48.8 |
| an element cut by `clip-path` | | 21.7 | | 52.3 |
| a canvas | | 58.5 | | 187.4 |

One SVG of a path a colour costs what a Cell Bar costs, a little more in script and less in style. Four columns of them kept
every frame, at 16.7 ms from one to the next; in all 20 the machine painted one every 28 ms, where text and bars alone kept
60 a second. A canvas per cell took 63 ms. Measured again as built, with the row's change signal reading each drawing: 9.1 and
14.9 ms at three rows a frame, 23.0 and 45.2 ms at a page.

## Decision

### 1. One more part of a cell's appearance

`CellAppearance` gains `sparkline`, a **Cell Sparkline**, through the seam a Fill, a Cell Bar and a Cell Icon come through:
the same function, the same change signal, the same memoisation of a row. It is

- `paths`, drawn in their order, each an SVG path with a `fill`, a `stroke` and a `strokeWidth`, as a Cell Icon's are, in a
  box of 100 by 100 stretched over its place in the cell. A line keeps its thickness however the box is stretched, in
  pixels, with round ends, so a line of no length is a round dot;
- `label`, what it says in the Consumer's words, never empty;
- `widthPx`, a width of its own in pixels, where it stands beside the text; stretched over the whole cell unless given.

It is drawn over the cell's ground and its Cell Bar and beneath its text, inside the cell by a small inset. Stretched over the
whole cell it takes no room, and a Consumer shows it alone by painting no text (`paintedText` answering `''`). In a width of its
own it stands at the cell's left, after an icon, and its room is the icon's rule (ADR-0771 section 3): the text keeps out from
under it, an Auto width counts it, and a number that does not fit beside it is `####`, never written over the drawing.

A cell with one is named by its value, then an icon's words, the sparkline's and a mark's. The drawing is told to no reader.

### 2. `cellSparkline` makes one from numbers

`@ex-grid/core` exports `cellSparkline(values, options)`, and `ExGrid` the same as `CellSparkline.Of`: numbers in, a Cell
Sparkline out, a function the grid never calls. The rules below are what it adds, held on both engines by shared cases.

- **Three kinds**: `line`; `columns`, one a number from zero; and `winLoss`, a column of one height up or down by the
  number's sign, nothing for a zero.
- **A column stands on zero**, as a chart's bar does
  ([ADR-0750](./0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)): its scale always
  holds zero, given ends or not. Excel's columns start at the lowest number unless told otherwise, so that 98 beside 100
  looks like nothing beside a full column.
- **A line lies between its own lowest and highest** unless `low` and `high` are given. Rows drawn each on its own scale show
  their shapes and cannot be compared by height. The Consumer that wants them compared works out the two ends once, over all
  rows, and gives them. A number outside ends that were given is refused, never drawn at the edge as if it stood there.
- **A missing number is a gap**, `null`: a line breaks there, and one number alone between gaps is a dot. Nothing is joined
  over it and it is never a zero.
- **Dots** on a line at the `first`, the `last`, the `lowest` and the `highest` number, each in the colour given for it, and a
  colour for a column there; `negativeColour` for columns below zero; `axis`, a line at zero where zero is within the
  scale.
- **The words are the Consumer's**: `label` is asked for and not made up. The grid has no words for a trend, and what
  matters about it (from where to where, over which months) is known to the Consumer alone.
- **More numbers than a cell has pixels**: a line of more than 200 numbers keeps the lowest and the highest of each
  hundredth of its length, so that a spike is never lost and what is drawn does not grow. Columns of more than 200 numbers are
  refused, naming the line.

### 3. Under the rules the grid keeps

Nothing is measured: the box is stretched by its viewBox and the place is a percentage. There is no listener, no tooltip on a
point and no press: the whole of it is a glance, and what is to be read exactly stands in a chart (ExChart). Colours are the
Consumer's, written as attributes. Under forced colours it is drawn in the text's colour.

## Rejected

- **A part of ExChart in each cell.** A scene, axes and a pointer per cell, for a drawing 24 pixels high; and the core
  would depend on the chart.
- **`values` in the appearance, drawn by the grid.** The grid would hold the scale, the gaps and the dots, and a Consumer with
  another drawing (a band of a range, a target) would be back at a Template Column. The helper is where the rules live, and the
  seam stays a drawing.
- **Its place as shares of the cell's width**, as a Cell Bar's. Built first and taken back: a share says nothing of how long
  the number beside it is, so an Auto width would have had to be guessed at, and a long number stood on the drawing.
- **A canvas**, by the measurement above.
- **A default label** such as "trend": a reader would be told that there is something, and not what.
- **Smooth lines**: a curve between two numbers says there were others between them (ADR-0253).

## Consequences

- `@ex-grid/core` exports `CellSparkline`, `cellSparkline` and `CellSparklineOptions`; `ExGrid` has the same as records.
- The stylesheet gains `.ex-cell-sparkline`.
- A Sheet draws none yet: Excel's sparklines in an `.xlsx` are still named in the Open Report as left out (ADR-0330).
- The Docs Site shows it on ExGrid's Appearance page, with an Example in both Chromes.
