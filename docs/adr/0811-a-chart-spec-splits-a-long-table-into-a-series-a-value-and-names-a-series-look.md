# A Chart Spec splits a long table into a series a value, and names a series' look

*Decided 2026-12-24, inside the work the user asked for that day: in principle ExChart supports every chart feature its
competitors have, and an AI can use every one of them. Measured first, by having `draw_board` draw what a chat would ask
for ([ADR-0810](0810-a-scales-ticks-tell-their-step-apart-and-a-vertical-axis-takes-its-series-format-code.md)).*

## Context

"Show me the P&L by desk" over a table of Date, Desk and PnL was refused: `'P&L' has its points out of order at position
739621`. The table is the shape a query answers in, one row a day and desk, and a Chart Spec could draw it only once it
had been made wide, one column a desk. An AI cannot do that without knowing the desks, which a tool's answer may not tell
it, and the refusal did not say what was wrong. Vega-Lite, Plotly Express, ECharts' datasets and Power BI's Legend well all
take the long table and one column to tell the lines apart.

A Chart Spec could not say a series' look either ([ADR-0256](0256-a-series-look-is-chosen-by-three-appearance-keys.md)), so a limit could not be dashed, nor a plan stand in its
actual's colour.

## Decisions

### 1. `split` names a column, and each of its values is a series

`{"id": "pnl", "name": "P&L", "kind": "level", "data": "daily", "x": "Date", "y": "PnL", "split": "Desk"}` draws a line a
desk.

- **The rows of one value, in the table's order, are one series**, in the order the data first shows the values, as a
  labels axis has them (ADR-0251). Every kind takes it, and what a row carries (its interval, its label, its key) goes
  with the row. A position still holds one value: a value of the column with two rows at one position is refused.
  *(2026-12-24: where the axis names a `drill` the spec says that a bar stands for the rows under it, and they are added up,
  [ADR-0937](0937-a-position-opens-into-what-is-under-it-and-the-trail-above-the-plot-is-the-way-back.md).)*
- **Its identity is `id/value`** (`pnl/Rates`), so a series hidden from the legend stays hidden when the rows change.
- **It is named by its value alone where the spec has one series, and `P&L · Rates` where it has more.** One measure
  needs no name on every line, and the title says it; two need to be told apart, in the tooltip as in the legend.
- **Its colour key is its value**, so a desk keeps its colour in every panel and in every split (ADR-0256). A second split
  in the same panel is dashed, the next dotted, so that a desk's plan is not its actual's twin; an observation's values
  take a marker each beside their colour, so that colour is never alone. **A bar has no pattern**, so a second split of
  bars in a panel, a desk's budget beside its P&L, gives each of its values a colour of its own.
- **An Amount's values stand beside one another, or in one Stack where the series names one ([ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)), and a Change's are a
  walk each ([ADR-0751](0751-a-change-is-a-step-of-a-walk-from-one-total-to-the-next.md))**, each with the `sum` the series asks for after its last row.
- **A row with no value there is `(blank)`**, as ExPivot names it, and is drawn: a row left out would be missing from the
  chart with nothing said.
- **At most 50 values.** A column of trade ids would make a line a trade, whose names and colours say nothing; the refusal
  says how many there are, and the AI names another column or narrows the rows. The number is a judgement, five times
  round the ten colours, and not a measured cost.
- **`split` is not said with `edges`, `colour` or `size`.** An edge joins nodes of one series, and the values have the colours.
  A size read from a column is scaled within its series, so two desks' bubbles would be drawn on two scales and compared
  as if on one.
- **Over a Chart Source ([ADR-0344](0344-a-chart-source-answers-thinned-points-and-a-board-charts-a-server-input-through-it.md)) it is refused**, as a colour and a size are: the values are known only from every row.
  Asking a source for its values first is a later step.

### 2. Two rows at one position are refused in the data's words

A series of any kind but an observation whose rows meet at one position is refused at `x`, naming the two rows, the
position as the axis has it, and `split` where the spec names none. It is the mistake an AI makes with a long table, and
the refusal is what it corrects itself by.

### 3. A series says its line's pattern, its marker's shape, and whose colour it takes

- **`line`** is `solid`, `dashed`, `dotted` or `dashDotted`; **`marker`** is `circle`, `square`, `diamond` or `triangle`.
- **An Appearance Key that is a pattern's or a shape's own name takes that slot**, wherever it stands in the
  definition. It took the next slot, so a limit keyed `dashed` in a chart with no other key was drawn solid. Any other
  key takes the next slot, as before. ADR-0256's keys stay names of slots: what a slot looks like is still the
  stylesheet's.
- **`colourAs` names another series**, whose colour this one takes: a plan dashed in its actual's colour. A colour itself is
  never said (ADR-0320), and a key of free text would invite `"red"`, which would be drawn blue; a name of a series can be
  checked, and one the spec does not hold is refused. A split series neither takes nor gives one: its values have theirs.
- **What would draw nothing is refused**: a `line` or a `marker` on an amount, a change or a price range, and a `line` on
  an observation without edges.

## Considered and rejected

- **Making the table wide in the reader, a column a desk.** Desks trade on different days, so a wide table fills the days
  a desk has no row on with gaps, and a gap says a value is missing where there was never one.
- **`name · value` always.** With one measure it repeats a word on every entry of the legend, which is the first thing a
  reader has to read past.
- **Totalling the values past a limit as "Other".** The chart would aggregate, which is the Consumer's (ADR-0250).
- **Splitting by two columns.** A column that joins the two says it now; nothing here prevents a list later.

## What this leaves

- **A value's colour follows the order the data first shows it.** Rows narrowed to other desks can hand a desk another
  colour. It is so for every definition made again from other rows, and is not solved for a split alone.
  *(Solved for a chart a Board narrows, and for whoever asks, on 2026-12-24:
  [ADR-0936](0936-a-boards-link-may-start-at-a-chart-whose-selected-points-narrow-by-the-rows-they-were-read-from.md).)*
- **Bubbles told apart by a group's colour.** They need one size scale, and one size key, over several series.
- **A forecast's part of a line**, drawn apart from what was measured, is a decision of its own: a split by scenario
  draws two lines with a gap between them.
