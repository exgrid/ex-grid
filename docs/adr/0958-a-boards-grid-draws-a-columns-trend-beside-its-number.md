# A Board's grid draws a column's trend beside its number

*Decided on 2026-12-25, inside item 36 of the list of what other charts can do, which the user asked to be built together
with "keep strengthening AI making charts, sheets and grids". The spelling and what follows were decided inside that request,
for the user to change.*

## Context

"Each desk's P&L this year, and how it went" is a table with a small line in each row. The grid draws one since
[ADR-0956](./0956-a-consumer-declares-a-small-chart-in-a-cell-and-the-grid-draws-it.md), by a function the Consumer writes. An
AI that draws a Board writes no function: it writes JSON, and today it answers that question with a grid and a chart of a
line per desk, which is the picture nobody can read.

A colour by value needs nothing new: a grid's `highlight` has had its paints since
[ADR-0896](./0896-a-boards-grid-and-sheet-highlight-by-value-in-named-looks.md). A key figure has had a `trend` since
[ADR-0760](./0760-a-board-shows-one-figure-large-with-what-it-is-compared-with.md), so an AI knows the word.

## Decision

### 1. A grid's column takes a `trend`

```json
"columns": [
  { "column": "desk" },
  { "column": "pnl", "format": "#,##0", "aggregation": "sum", "trend": { "by": "day", "every": "month" } } ],
"groupBy": ["desk"]
```

```json
{ "column": "dec", "format": "#,##0", "trend": { "of": ["jan", "feb", "mar", "…", "dec"], "as": "columns" } }
```

| member | |
|---|---|
| `by`, `every` | the figure of the row at each value of a column, a date by its day, month, quarter or year: **the same two words, with the same meaning, as a key figure's `trend`** |
| `of` | in place of `by`, the row's own numbers in several columns, in the order written, shown in the grid or not |
| `as` | `line`, unless written; `columns`, a column a number from zero; `winLoss`, columns of one height by each number's sign |

The two are the two shapes a table comes in: long, a row a day, and wide, a column a month.

### 2. Where it is drawn

- **`by` is of the figure a column shows**, so the column has an `aggregation`, and the line stands beside the figure of each group
  and of the grand total. A row of the data holds one value of `by` and draws none, and neither does a group gathered by that column
  itself.
- **`of` stands in every row.** In a group's and the grand total's each number is the column's own aggregation of that one, and without
  an aggregation they draw none.
- It stands at the cell's left in a width of its own, so the number is never written over it (ADR-0956).

### 3. What it says is what the rows say

- **Every row's points stand at the same places**, those the input holds a value of `by` at, whatever a filter or a link leaves, as a
  paint measures against every row of the input (ADR-0896 section 2). So the third point is March in every row, and a row
  without a March has a gap there, never a zero and never a line joined over it. A count there is 0, which is what it counts.
- **Its points add up to the number beside it**, for a sum: both are of the rows the grid shows in that group now.
- **Each row is drawn on a scale of its own.** A desk a tenth of another's size shows its shape, and the heights of two rows do not
  compare. The answer says so to the AI in words, since a reader who asks "which is larger" is to be sent to the number.
- A date's places are evenly spaced, one for each period the input has rows of; a period with none is not there.
- A reader who does not see it is told its first and its last number, its lowest and its highest and where those two stand.

### 4. What is refused, by its path

- `by` without an aggregation; `by` and `of` together, or neither; `every` on a column that is no date.
- `of` on a column that is not a number, naming one the input does not declare or one that is not a number, one twice, or fewer than two;
  and one the column's aggregation has no meaning for, in the words an `aggregation` is refused in.
- `by` a boolean, a column the user fills in, or one the Board computes: its places would move under the reader's eyes.
- More places than can be told apart: 2,000 for a line, as for a key figure's, and 60 for columns. It is refused when the Board is bound,
  naming `every` and a chart as the ways out.
- An input held on a server, as its groups and totals are ([ADR-0801](./0801-a-boards-grid-gathers-its-rows-into-groups-and-totals-them-by-the-boards-word.md)): the grid holds a page of
  its rows. `of` is refused there no more than a look is, since each row answers it by itself.
- A `trend` with `of` in a column that a `highlight` paints a `bar` in: two drawings in one cell cannot be read.

## Rejected

- **A view of its own, or a kind of column.** What the AI is asked for is the number and its line together, and a column that is
  only a line would have no word for what it sorts and filters by.
- **One scale for every row**, written or by default. A total's line beside its groups' would flatten them, and Excel's own default is a
  scale a sparkline. A question about which is larger is what a chart is for.
- **Points placed by the rows shown now.** A chart beside the grid narrows it to March: each row would become one dot in its middle
  and the reader would not know which month it is.
- **A `trend` written beside `highlight`**, as a list naming columns. It would be a second place that says what a column shows; `aggregation`
  and `tone` stand in the column.

## Consequences

- `BoardGridView` gains `trends`, in both engines, beside `highlight`. A Board's grid is drawn by the browser alone, so ExBoard's C# reads a
  trend, refuses it, writes it and says it, and draws none.
- `draw_board`'s schema gains the member, and its answer a sentence of what each trend draws.
- The Definition of Done gains DC-80, and ExBoard's page an Example.
