# A Consumer declares a mark in a cell's corner, and the grid draws it

*Decided on 2026-12-24, as the paint ExSheet's notes and comments need
([ADR-0776](./0776-a-cell-carries-a-note-or-a-comment-thread-and-the-file-keeps-both-as-excel-does.md)). It is ExGrid's own, for any
Consumer.*

## Context

A cell that has something said about it, a note, a comment, an open question, says so in Excel by a small triangle in its
top-right corner. ExGrid shows a sentence about a cell once the Focus or the pointer rests on it (`cellMessage`, ADR-0034), and
has nothing that tells a reader which cells are worth resting on. A Cell State colours the whole cell and means something about its
Value; a Cell Icon (ADR-0771) takes room from the text, so a number that fitted would become `####` the moment somebody wrote a
note on it.

## Decision

`CellAppearance` gains `mark` (C#'s `Mark`), a **Cell Mark** (`CONTEXT.md`), absent unless given: its `colour`, and its `label`, what
it says in the Consumer's words, never empty.

- It is a triangle in the cell's top-right corner, half the text's size, in its colour. **It takes no room**: the text is where it
  was, and no overflow or Auto width changes. It lies over the cell's ground and its bar and beneath the text, so a digit that reaches
  the corner stays legible over it.
- It comes through the seam a Fill comes through, and rides on the row's appearance on Blazor, as a bar and an icon do: the same
  memoisation of a row, and nothing new crosses per cell.
- A cell with one is named by its Value and the mark's words, after an icon's: `2480, has a note`.
- Under forced colours it is drawn in `CanvasText`.
- It keeps the corner beside a Cell State that marks the same one, Modified or Generated (ADR-0006, ADR-0893): the state's mark stands
  to its left, so that neither hides the other.
- What the mark is about is not the grid's: it neither shows nor holds the sentence, which `cellMessage` answers as it does for any cell.
- A colour that is no RGB and an empty label are refused by name, as a Cell Icon's are.

## Rejected

- **Deriving the mark from `cellMessage`**: the grid asks why for one cell at a time, and asking for every painted cell is what ADR-0034
  rejected.
- **A place and a shape the Consumer chooses.** Two marks in one cell, or one at the lower left, would be four more questions about what
  each covers; the corner is where Excel's readers look. A second part can be added when a Consumer has the need.
- **A Cell Icon in the corner**: an icon is read with the number and takes its room on purpose.

## Consequences

- `CellAppearance` gains a part in both languages; the stylesheet gains the corner's drawing.
