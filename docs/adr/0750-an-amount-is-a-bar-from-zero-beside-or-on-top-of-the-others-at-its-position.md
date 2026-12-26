# An Amount is a bar from zero, beside or on top of the others at its position

*Asked for by the user 2026-12-24 (item 1 of the competitor comparison: bars, a waterfall and ExPivot's pivot chart).
The user chose the first pull request's scope the same day, on a decision card: upright bars side by side and stacked,
with bars lying down in a pull request of their own. Everything else here was decided inside that request, for the user
to change.*

## Context

ExChart draws lines, steps, candles and marks. It draws no bars: [ADR-0250](0250-exchart-is-a-chart-of-the-familys-data-in-three-packages-drawn-as-its-own-svg.md)
left them for later, and [ADR-0253](0253-every-series-declares-its-series-kind-and-its-drawing-follows.md) says what is
missing with them, *"an amount at an instant (a cash flow on its date) is not an amount per period; it waits for bars"*.
Each desk's P&L, a notional by counterparty and a cash flow on its date are the first charts a finance desk asks for.
Today a Consumer hands them in as a Level, which joins one desk to the next with a line that claims every value
between them, and `draw_board` tells an AI that a chart draws no bars ([ADR-0723](0723-draw-boards-definition-teaches-a-chart-and-a-pivot-in-full.md)).

Three things a bar chart commonly gets quietly wrong, and that a chart of money must not:

- **A stack with a missing value** is drawn as a shorter stack, and read as a smaller total.
- **A stack with values of both signs** shows its positives and its negatives and no total: 120 above zero and 90 below
  it look like a large day, and the total is 30.
- **A name dropped under a bar**: a tick label left out of a date axis is read off its neighbours. A desk's name is not.

## Decisions

### A sixth Series Kind, the Amount

**An Amount is a quantity that belongs whole to one position**: a desk's P&L, a counterparty's notional, a cash flow on
its date. In code it is `amount`, `SeriesKind.Amount` in C#. It is drawn as an upright bar from zero to its value.

| | |
|---|---|
| **Axis across** | labels, dates or numbers. Points need no order, because nothing joins them, but a position holds one: two amounts at one position are refused by name, `'P&L' has two amounts at Rates`, never added up or drawn one over the other |
| **Zero** | always on its axis. `fromZero: false` is refused, and a logarithmic vertical axis asked for by the viewer stays proportional and says why, as for an Amount per period |
| **Width** | one width for every bar of the chart. It says nothing about time or the gap to the next bar |
| **A missing value** | no bar, and `missing` in the tooltip. A bar shorter than two pixels is drawn two high, so a value of zero stands out of the axis' line and the two differ on screen |
| **What does not belong** | a sampler, an Interval, Segments, `interpolated` and a marker key are refused by name: a bar has nowhere to show them |

An **Amount per period** stays what it is. It is a total over the interval between two positions, drawn per year so
that unequal buckets compare. An Amount claims no interval, so it is not divided, and its bar's equal width does not
suggest one. The two are told apart by the question "over what length of the axis?": CVA by tenor bucket has an answer,
P&L by desk has none. A month's P&L may be either, and as an Amount its months are best placed as labels.

### Beside: each Amount of a panel has a place of its own

The Amounts of one panel stand side by side at each position, in the definition's order, whichever vertical axis they
read on, so no bar ever covers another. The space between two groups is one bar's width, and a bar is at most four
lines of text wide. Where the axis across is not categories, a position's room is the smallest gap between two
positions, and the axis is inset by half of it at each end, so the first and the last bar stand inside the plot.
*(2026-12-25: a panel with a Distribution whose boxes have an outline or dots gives each mark up to twelve lines and leaves a quarter of a mark's width between two groups
([ADR-0947](0947-a-distribution-may-show-how-its-values-lie-as-an-outline-or-one-by-one.md)).)*

Hiding a series gives its place to the panel's other Amounts, which widen. This is the one case where hiding a series
redraws another (CH-2), and leaving a hole where the hidden series was would read as a missing value.

A line, a step or a mark of the same panel is drawn over the bars, at the middle of the group.

**A click on a bar names that bar's series**, wherever on the bar it falls: the nearest value at the pointer's height,
which a click names on a line chart ([ADR-0258](0258-the-selection-bridge-follows-the-rows-it-was-made-from.md)),
would often be the end of the bar beside it. A line drawn over the bars is named within reach of its marker.

### On top: a Stack is named, and adds up only Amounts

Amounts of one panel that name the same **Stack** (`stack: 'Desks'`) share one place, on top of one another in the
definition's order: positive values up from zero, negative ones down from it. Stacks and single Amounts of one panel
stand side by side.

- **Only an Amount stacks.** A Level, a rate or a price added to another is no quantity, and is refused by name.
  *(Corrected 2026-12-24 by [ADR-0900](0900-levels-that-add-up-stand-on-one-another-as-areas-and-no-area-is-drawn-where-one-has-no-value.md): true of a rate and of a price, wrong of a Level,
  which is a quantity at an instant. Levels that name a Stack stand on one another as areas, never with bars.)* So is
  a Stack across the left and the right axis, and one whose series are written by different format codes, because they
  are not one unit.
- **The tooltip says the Stack's total** under its series, `Desks total 30`. The sum is exact, as a Selection Summary's
  is, never the sum of doubles, and is written as the Stack's first series writes its values.
- **So does the accessible summary**, and with it what `draw_board` answers an AI: the highest total and its position,
  the lowest where it is below zero, and where a missing value leaves the Stack with none.
- **Where values of both signs stand in one stack, a line across it marks the total**, and a note says what the line is.
- **A stack that lacks a value has no total.** Its other segments are drawn, the tooltip says which series is missing,
  and a note counts such stacks. The missing value is not taken as zero.
- **In Blazor, a .NET `Format` on a series of a Stack is refused** as it crosses to the browser, by name and with
  `FormatCode` named instead: the total is a value the function was never handed, as a candle's change is (ADR-0420).
- **A total of what is shown.** With a series hidden, the tooltip says `2 of 3 series` beside the total.

A share stack (100%), whose negative values have no meaning, is not offered. *(2026-12-24,
[ADR-0901](0901-a-stack-may-be-read-in-shares-of-its-whole-and-hiding-a-series-changes-no-share.md): it is, and draws no shares where values of both
signs stand.)*

### Names under bars are all shown

On a labels axis with an Amount, no name is silently left out, which the other kinds' axes do where labels would touch.
*(2026-12-24: every labels axis follows this rule now, whatever the series over it:
[ADR-0754](0754-every-name-of-a-labels-axis-is-shown-whatever-the-series.md).)*
Names that do not fit side by side, or would leave the chart, are written at 45°, then at 90°. A name that would
take more than a third of the chart's height, or at 45° pass its left edge, is cut with `…`, and the tooltip has it
whole; names stand at 90° where that keeps more of them. Where even upright names do not fit, the
chart says how many are left out.

### Bars narrower than a pixel

A bar needs a device pixel. Where the bars of one Amount stand closer than that, each pixel column draws from its
lowest value to its highest, zero included, which is what the bars drawn over one another would show, and the tooltip
gives the column's range and count as for any thinned pixel ([ADR-0254](0254-past-the-plots-pixels-a-series-is-thinned-to-its-minimum-and-maximum.md)).
Where several stand side by side or in a stack, no column can show them all: none is drawn, and a note says to narrow
the range or widen the chart, as candles that do not fit do ([ADR-0302](0302-past-the-plots-pixels-candles-merge-into-the-markets-own-periods.md)).

### Look

A bar is filled with its colour slot. A second line-style key makes the fill paler and draws the outline in the key's
dashes, so two series of one colour (before and after) stay apart. The legend and the tooltip show a filled box in
place of a line and a marker. No new Visual Token is needed.

### The Chart Spec, `draw_chart` and `draw_board`

A Chart Spec's series takes `"kind": "amount"` and `"stack"`. Both tool definitions say when to use it, and no longer
say that a chart draws no bars. A Chart Source refuses an Amount by path ([ADR-0344](0344-a-chart-source-answers-thinned-points-and-a-board-charts-a-server-input-through-it.md)): what it keeps of a pixel is a
line's four points, and a bar's row must be whole.

## Rejected

- **A chart type** (`type: 'bar'`): the drawing would be chosen apart from what the numbers are, which is how a rate
  comes to be drawn as a bar from zero. ADR-0253's reason holds.
- **An undivided Amount per period**: ADR-0253 rejected it, and an Amount is not one, because its bar spans no interval.
- **Bars of the two axes overlapping**, as Excel draws a secondary axis: one hides the other.
- **A total of the values there are**, with a mark that it is partial: the figure is what gets quoted, not the mark.
- **Stacking by a flag on the chart**: a panel holds more than one stack (actual beside budget, each by desk).
- **Adding up rows of one position**: grouping is the Consumer's (spine rule 3), or a pivot's.

## Later

A bar coloured by its sign, a click on a bar going to its row, error bars on
bars, and an Amount through a Chart Source. The waterfall is
[ADR-0751](0751-a-change-is-a-step-of-a-walk-from-one-total-to-the-next.md); ExPivot's pivot chart is
[ADR-0752](0752-a-pivot-chart-is-the-chart-of-a-pivot-report-made-from-the-report-itself.md).

*Bars lying down were in this list and are [ADR-0753](0753-a-charts-positions-run-down-its-side-and-its-bars-lie-across.md). A value's
label on its bar was too, and is [ADR-0817](0817-a-bar-carries-its-value-past-its-end-or-inside-it-and-a-stack-says-what-it-comes-to.md),
with what a Stack comes to written past its end.*

*(2026-12-25: a bar may have a piece of its length left out where the Consumer asks for it, and is then cut in two where all can see it
([ADR-0945](0945-a-vertical-axis-may-leave-a-stretch-out-and-the-chart-says-which.md)). It still starts at zero.)*

*(2026-12-25: a date's tick under bars stands at the first bar of its step and says that bar's date. It stood at the calendar's place, so the bar of 30 September stood over `2025-10`
([ADR-0946](0946-a-dates-axis-may-say-each-year-once-under-its-months-and-a-bars-tick-is-its-own.md)).)*

*Note of 2026-12-25, [ADR-0955](./0955-bars-may-stand-back-to-back-each-side-read-by-its-length.md):* an Amount may be `mirrored`: its bars run the other way from zero and its values stay as they are. The Amounts of such a panel are counted a side, so the first of one side faces the first of the other, and a value below zero has no bar there.
