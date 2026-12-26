# The answer tells the AI what of its Board is cut or out of sight

*Decided 2026-12-24, inside item 68 of the list the user asked for that day (the AI checks the screen it made, and notices by itself
what is cut and what shows `####`). The choices below are the author's; the user judges them by what a model does with them.*

It extends [ADR-0761](0761-draw-boards-answer-tells-the-ai-the-key-figures-of-what-it-drew.md) (what the answer tells) and
[ADR-0800](0800-an-ai-makes-a-sheet-as-a-view-of-a-board.md) (the sheet).

## Context

A model writes a Board without seeing it. The first sheet a small model drew was accepted, and its Total row lay under the edge
(2026-12-24). A column it makes 6 wide shows `####` where a figure is 1,234,568, and nothing told it so: the answer gave the figure.

## Decisions

### 1. It is told in words, worked out, and not shown a picture

`draw_board`'s answer gains a paragraph, "Cut or out of sight, as it is drawn", between what the Board is and its figures. It is
arithmetic over what the grid is given and never measures: the letters' widths ([ADR-0016](0016-column-width-and-overflow.md)), the
rows' height, the Board's layout. So it needs no screen, it is the same in both languages, and it is there in the first answer, before the
model speaks to the user.

A picture would need a browser that photographs its own page, which a page cannot do of itself; it costs a model more tokens
than the Board; and a small model reads `####` out of it less surely than out of a sentence. A host that can take one may hand it
to its model beside the answer; nothing here is in its way.

### 2. What is told

- **A column whose width the Board gives**, in a sheet or a grid, too narrow for its numbers or its dates (`####`), and in a sheet for its
  text: the cells, and the width that shows them. A column with no width is fitted and is never told. In a grid, text that is
  cut shows an ellipsis and is read whole under the pointer, and is not told.
- **A sheet's rows under the edge**, with the height that shows them all where that is at most 1,000 pixels. A longer sheet is
  scrolled, and that is said without a height.
- **A sheet's columns past its right edge**, with the pixels it has and needs.
- **How many of a chart's names are written**, where some are not: a chart turns them before it leaves one out
  ([ADR-0754](0754-every-name-of-a-labels-axis-is-shown-whatever-the-series.md)), so few charts are told of it.
  A name written short, with `…`, is not told: it is whole in the tooltip, and the model has it from the data.

A grid's rows and a pivot's are not told: both are made to be scrolled, and say how many there are.

### 3. Only what is so

- Nothing is said where all is seen: the paragraph is absent, and costs nothing.
- A width the user gave a column is their wish, and is not told.
- What depends on the Board's width is told only where the host says the width, which it does as it tells `ExBoard`. A width guessed
  would tell a model to move what is in sight.

### 4. The model is asked to put it right

One sentence of the definition: it cannot see the screen, and where the answer says that something is cut or out of sight it makes
the column, the row or the view larger and sends the Board again before it answers the user. It is not refused: a Board with a
narrow column is drawn, and the user may have asked for one.

## Consequences

- Told to keep the columns "about 6 characters each", a small model (Haiku, 2026-12-24) read that two headers were cut at 6 and that
  7 shows them, sent the Board again with 7, and was told of nothing more.
- `ExSheet`'s compact Density and its bands are written once more, in `BoardSight` and `board-sight.ts`, since the Board draws its
  sheets at them. `tests/cases/board/sight-call.json` holds the two to each other; a layer 3 test holds them to the screen.
- Row heights of their own (ADR-0870 to 0879) change what is seen: whichever lands later counts them here.
