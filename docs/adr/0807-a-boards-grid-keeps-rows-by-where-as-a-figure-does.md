# A Board's grid keeps rows by `where`, as a figure does, and the user sees it as a filter

*Decided 2026-12-24, inside the work the user asked for that day: that an AI makes grids as well as sheets and charts. The choices
below are the author's; the user judges them by the screen they make.*

It extends [ADR-0342](0342-a-grid-builds-its-columns-at-run-time-from-a-sources-shape.md) (a grid's spec) and takes its words from
[ADR-0760](0760-a-board-shows-one-figure-large-with-what-it-is-compared-with.md) and
[ADR-0762](0762-a-figure-over-a-server-is-merged-from-the-leaves-the-server-answers.md) (a figure's `where`).

## Context

A small model (Haiku), given `draw_board`'s definition and nothing else, was asked for a grid of December's breaks on
2026-12-24. It got the key, the columns to fill in, their choices and the output right at once. It was then refused 32 times
over the filter, and gave up. The definition said "A grid filter, in the View State's JSON", and that JSON is the shape a
**View State** is saved in: `{"columns": {"day": {"combinator": "And", "clauses": [{"operator": "GreaterThanOrEqual", "value":
{"type": "DateTime", "value": "2026-12-01T00:00:00.0000000", "kind": "Unspecified"}}, …]}}}`. It is exact, so that a saved view reads
back as it was, and nobody writes it by hand.

The same definition teaches a figure's `where`, `{"day": {"from": "2026-12-01", "to": "2026-12-31"}}`, which models write
correctly.

## Decisions

### 1. A grid takes `where`, in a figure's words

A list of values, or a range with both ends in it; a Blank is `null` in a list; text is matched without regard to case; a date
written without a time stands for its whole day; every condition holds. What a figure refuses, a grid refuses in the same
sentence. One thing is a figure's alone: `null` for a column, which lifts a condition of the figure compared with. A grid has
none to lift.

### 2. It is the grid's filter

`where` is read into the View State's `filter` before anything else sees it. The header shows it and the column menu changes or
lifts it; the Board Diff keeps what the user did when the Board is sent again; a Board written back writes `filter`. A second way
of narrowing, out of the user's sight, would show a part of the rows as though it were all of them.

So **the grid must show every column it keeps rows by**, and a call that leaves one out is refused, naming the column and
why.

### 3. `filter` stays, and not beside `where`

A Board a host saved, or one written back, holds `filter`, and is read as it was. A grid with both is refused: the two could
disagree, and neither is the other's correction. The definition tells a model to write `where`.

### 4. The answer names it

"opened filtered on day and desk" stands in the sentence that describes the grid. The key figures say how many rows are left,
as they did.

## Considered and not taken

- **Describing the View State's filter in the definition.** Thirteen operators, a combinator and sixteen operand types, sent with
  every conversation, for what a list and a range say. A condition `where` cannot say (text that contains a word) the
  user sets from the column menu.
- **Leaving the hidden column's filter in place and saying so in the answer.** The model would know, and the user would not.

## Consequences

- The same small model, asked for December's trades of two desks to approve, with the figure above them, wrote `where` on both views and
  was accepted on its first call (2026-12-24).
- `GridWhere` in C# and `grid-where.ts` in the Script Core write the filter, held to each other by `tests/cases/board/grid-where.json`.
- No public member is added: `where` is a word of the spec, not of the packages.
