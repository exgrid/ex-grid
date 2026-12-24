# A chart's positions run down its side, and its bars lie across

*Second pull request of the bars the user asked for on 2026-12-24
([ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)): the user chose
upright bars for the first and bars lying down for this one. What is decided here was decided inside that request, for
the user to change. The numbers ADR-0751 and ADR-0752 were given to the waterfall and the pivot chart before this one was
written.*

## Context

Sixteen counterparties under upright bars are read with the head on one side, and forty are not read at all: ADR-0750
turns the names to 45°, then to 90°, and then says how many are left out. Laid across, each name is written as a table
writes it, beside its bar, and a longer list takes a taller chart. It is how a ranking, an exposure by counterparty and
an open interest by strike are drawn.

Every library compared draws them. AG Charts has it as a property of each bar series and refuses a mixture; Highcharts
inverts the chart; ECharts has the Consumer swap the two axes' types by hand; MUI X takes a `layout`.

## Decisions

### Which way the positions run is the axis', and the definition's

The axis of positions takes `down: true` (`Down = true` in C#). **Nothing else in the definition changes**: a
series keeps its Series Kind, its Stack, its panel, and `left` or `right` as the name of the axis it reads on. What was
drawn from the foot up is drawn from the left across.

It is not a series' property, because the series of a chart share their positions, and one bar lying beside one standing
has no meaning. It is not the viewer's switch either: a chart has the height its Consumer gave it, and forty names need
another one.

### Names and dates read down, numbers rise

The first category and the earliest date stand at the top, as a table's first row does. **An axis of numbers rises**, as
every vertical axis of numbers does: a strike of 110 stands above one of 100, on categories too.

### What lies

**Amounts and Levels.** An Amount's bar lies from zero to its value, positive to the right, side by side from the top
in the definition's order and end to end in a Stack. A Level is a mark, or the line that joins its marks, at its value
across: a limit or a target over the bars, with its Interval if it has one.

A step, a candle, an Observation and a function are refused by name. Time and intervals run across, a market's candles
too; a scatter that should lie has its two columns swapped; and a function is sampled across the plot.

### Names stand beside the bars, whole

A name stands to the left of its bars and is never turned. The column is as wide as the longest name, up to two
fifths of the chart's width; past that a name is cut with `…` and the tooltip has it whole. Where the chart is too low for a line
of text a name, those that would touch are left out and **a note counts them**, as ADR-0750's upright names do. This holds
for every labels axis that runs down, bars or not. An angle asked for the labels is not applied: there is nothing to
turn them for. The bars keep their width rule, and the Consumer's height decides how thick they are.

### The values' axes lie at the foot and at the head

The left axis lies along the foot of the plot and the right one along its head. A value label is as wide as it is long,
so the axis takes as many round steps as its labels have room for, up to the five an upright one takes, and a label that
would still touch the last is not written.

### Panels stand side by side

Upright panels stand on top of one another because they share the axis under them. Here they share the names at the left,
so they stand side by side, each with its own values' axis: P&L, VaR and notional by desk read along one row. Each
panel's legend is above or below its own plot; legends at the chart's side are one column.

### The pointer reads a row

The guide runs across every panel at the pointer's position. The tooltip opens under the position's bars, or over them
where there is no room, so it never covers what it describes, and lists the series in the definition's order, which is the
bars' own from the top. A drag narrows the positions between the rows it began and ended on. A click on a bar names the
bar.

### The scene

`ChartScene.down` says that the positions run down. A box, a plot's or a legend entry's, is in the chart's own pixels as
before. **Everything placed by a position and a value keeps its two members and they change places**: `x` is where its
position stands, now down the chart, and `y` where its value does, now across it. So everything that reasons in positions
and values, a reading, Thinning, the pointer, is one code for both, and only the drawing turns.

### The Chart Spec, `draw_chart` and `draw_board`

An axis takes `"down": true`, described to an AI as the horizontal bars it would ask for: for long names or many of them.

## Rejected

- **`orientation` on each series**: it can only ever be one value, and two values are one more thing to refuse.
- **Swapping the axes' definitions**, values across and positions up: every rule that names a series' axis, its zero and
  its Stack would be written twice.
- **Turning the whole drawing with a transform**: it turns the text and the markers' shapes too.
- **The last category at the top**, as Excel draws a bar chart: every one of them is then reversed by hand.
- **Switching to lying bars when upright names do not fit**: the drawing would change its shape as a window is resized.

## Later

The other Series Kinds; a target marked across each bar without a line that joins one to the next; and a grid's row height taken for a position's, so that a chart stands beside a grid's rows.
