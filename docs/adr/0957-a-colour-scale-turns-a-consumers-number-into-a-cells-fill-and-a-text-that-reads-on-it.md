# A colour scale turns a Consumer's number into a cell's Fill, and a text colour that reads on it

*Decided on 2026-12-25, as item 35 of the list the user asked to be built: a table's cells coloured by their numbers, as
Excel's colour scales do.*

## Context

A Sheet, a pivot and a Board's grid have colour scales
([ADR-0770](./0770-a-sheets-conditional-formats-are-document-data-judged-by-the-engine-and-painted-over-its-cell-formats.md),
[ADR-0913](./0913-a-value-fields-conditional-formats-are-in-the-layout-and-the-report-says-the-numbers-they-turn-on.md),
[ADR-0896](./0896-a-boards-grid-and-sheet-highlight-by-value-in-named-looks.md)). A Consumer of ExGrid has `fill`, and works the colour
out by hand. The mixing is a few lines. What goes wrong is the text: a pale Fill under the pale text of a dark page, or black on
a deep blue. And a scale's ends are taken from the rows in sight more often than not, so that a colour changes as the user
scrolls.

## Decision

**`cellColourScale(points)`** in `@ex-grid/core`, and `CellColourScale` in `ExGrid`: a function the grid never calls. Its points are
two at least, each a number and a colour, the numbers ascending. It answers a `CellAppearance` for a number: the `fill` between
the two points around it, as far between their colours as the number is between them, each part of the colour rounded to the
nearest, the first and the last point's beyond the ends; and `fontColour`, black or white, whichever has the greater contrast
to that Fill by WCAG 2's formula. A missing number has no colour: an empty appearance.

- **The points are numbers the Consumer names.** The function takes no rows and works out no lowest or highest, since a grid
  shows a Window of its source and only the Consumer knows whether it has them all. The Docs Site says to work them out once,
  over every row, and shows it.
- **The number stays in the cell.** The colour is beside it and never in its place, so a reader who does not tell the colours
  apart loses nothing.
- **Points out of order, one alone, or a number that is not finite are refused by name.**
- The mixing is the Sheet's, to the last bit, so a number in a grid and in a Sheet has one colour. A shared case file holds
  both engines to it.

## Rejected

- **Named palettes** ("red to green"): a colour's meaning is the Consumer's (ADR-0771), and red for a high number is right for a
  risk and wrong for a gain. The Docs Site's Examples have two to copy.
- **Reading the ends from the source.** `GridSource` holds all of its rows and could; a source over a server cannot, and the
  same code would colour by a page of it.
- **Mixing in a perceptual colour space.** It would differ from Excel's and from the Sheet's for the same points.

## Consequences

- `@ex-grid/core` exports `cellColourScale`, `CellColourPoint` and `CellColourScale`; `ExGrid` has classes of those names, since a Sheet's engine has a `ColourScalePoint` of its own.
- The Docs Site shows it on ExGrid's Appearance page.
