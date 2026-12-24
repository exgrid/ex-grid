# A Change is a step of a walk from one total to the next

*Third pull request of the charts the user asked for on 2026-12-24
([ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)): the waterfall. What is
decided here was decided inside that request, for the user to change.*

## Context

Yesterday's value was 100, delta added 12, theta took 5, new trades added 9, today's value is 118. A desk reads that as a
row of bars, each starting where the one before it ended, between a bar for the opening value and one for the closing. It is the P&L
explain, the exposure walk, the budget bridge. Its common name is a waterfall, which a credit desk already uses for the
order in which a deal pays.

Every library compared draws one, and all leave the same thing unsaid. **The closing value comes from somewhere else than
the changes**, a revaluation beside a sum of sensitivities, and the two need not agree. Excel draws the closing bar at the
value it was handed, AG Charts and Highcharts draw the sum and take no value; in neither can a reader see that 1.5 is
unexplained.

## Decisions

### A seventh Series Kind, the Change

**A Change is what its position adds to the ones before it.** In code it is `change`, `SeriesKind.Change` in C#. Its bar
stands from where the series had come to, to where the change takes it, and a thin line joins the end of each bar to the
start of the next. The running value is the series' **walk**; it starts at zero, in the order of the axis' positions.

An Amount is what a position holds, and a Change what it adds; ten desks' P&L are Amounts side by side, or Changes that walk
to the firm's.

### A point says that it is a total

A point's `part` says what it is in the walk (`ChartPoint.Part` in C#):

| `part` | Value | Drawn |
|---|---|---|
| `change`, the default | what is added | from where the walk stood |
| `total` | what the walk stands at, handed in: an opening, a subtotal, a closing | a bar from zero, in the series' colour |
| `sum` | none: **the chart adds up** what came before it | the same bar |

**A total is drawn as it was handed in, and the walk goes on from it.** Where the changes before it come to something else,
nothing is adjusted and nothing is hidden: the joining line meets the total's bar beside its end, a note says both figures,
`NPV: the changes bring it to 116.5 at Closing, and its total there is 118.`, and so do the tooltip and the accessible
summary. A desk calls the difference the unexplained; it may chart it as a Change of its own. Two figures that differ only
in the last digits a double holds agree.

**A sum is exact**, as a Stack's total is, and the tooltip says that the chart added it up. It is for changes whose total
nobody handed in, such as desks that walk to the firm's P&L, and an AI is told to ask for one instead of adding up itself.

### A missing change ends the walk until the next total

Where a change has no value, nobody knows where the ones after it stand. They are not drawn, the tooltip still says their
values and names what is missing, and a note says from where to where, `NPV: no value at Vega, so where it stands is not
known until Closing.` The next total starts the walk again. A sum over a missing change is missing.

### Zero

A total's length is its value, so zero is on the axis. A walk from 1,204 to 1,209 then shows nothing but its two ends, so
**a Change series may leave zero** with `fromZero: false`, which an Amount may not: a change's length is true wherever the axis
starts. The axis then shows its break mark, and a note says it, `NPV: the axis does not reach zero, so its totals' bars do
not show their size.` A total that would end on the axis' very foot has the axis go one step further, so that its bar is seen.

### Look

**The three differ by how full they are, so they differ without colour.** A rise is hollow and a fall half filled, both in
the colours of a rising and a falling candle
([ADR-0300](0300-a-price-range-is-one-bar-a-row-refused-where-its-values-disagree.md)), which are the series' own until a
Consumer sets them; a total is solid in the series' colour. A falling candle is solid, but it has no total beside it to be
taken for. A change of nothing is a line where the walk stands, as an Amount of zero is. The legend shows the three beside
one another. No new Visual Token is needed, and a line-style or a marker key is refused on a Change, which has neither.

*Added 2026-12-24.* **After its series, a panel's legend says what the three are**: a hollow box and `Increase`, a half
filled one and `Decrease`, a solid one and `Total`, Excel's words in Excel's order. The user read the first pictures of a
Change and asked what a hollow bar and a filled one were: a difference that shows without colour still has to be told once,
and the chart had told it nowhere.

- The words are laid out as the legend's series are, in its rows or its column, so they never cover a plot, and they make a
  column as wide as they need.
- They are said once a panel however many Changes it draws, in the only Change's look, or in the text's colour where there
  are several. `Total` is said where a point is a total or a sum. `Decrease` is said though nothing fell: whether it is there
  would otherwise change as the data does.
- They hide nothing, so they are no button, and hiding the Change leaves them, so that nothing moves. They explain the drawing
  alone, so a screen reader is not told them: the table and the tooltip say what each row is.
- They are words of the chart's own, `exchart.legend.increase`, `exchart.legend.decrease` and `exchart.legend.total`, which a
  Consumer's `label` may write otherwise; the Japanese that ships says 増加, 減少 and 合計.

### The rest is an Amount's

Changes stand beside a panel's other bars at each position, one width for all, on labels, dates or numbers, upright or on a
Down axis ([ADR-0753](0753-a-charts-positions-run-down-its-side-and-its-bars-lie-across.md)), with every name shown; one value a
position; a click names the bar's series. A Change stands in no Stack. Bars that have no device pixel each are not drawn, with the
note that says so: a column of several changes would show none of them.

The tooltip says the change, and under it where the walk stands, `NPV so far 112`. The table and the wide file hold both, a
column `NPV change` and a column `NPV`; the long file holds what was handed in, or added up, and says of each row whether it
is a `change`, a `total` or a `sum`. In Blazor a .NET `Format` on a Change is
refused in favour of `FormatCode`, because the running value is one the function was never handed.

### The Chart Spec, `draw_chart` and `draw_board`

A series takes `"kind": "change"`, `"total"`, a column of true and false that says which rows are totals, and `"sum"`, the
name of a bar the chart adds after the last row for what they come to, on a labels axis. With `sum`, a table that has no
total row needs none, and no figure in the chart is an AI's arithmetic.

## Rejected

- **Refusing a total that disagrees**, as this ADR first had it: rounded figures rarely add up to the last digit, and a
  chart that then draws nothing tells less than one that says by how much.
- **Drawing the sum in place of the total handed in**, or the total without a word: the reader takes one for the other.
- **Spreading or adding an "Other" bar for the difference**: it is a figure nobody computed.
- **Placing the changes after a missing one backwards from the next total**: the gap left would be read as the missing value.
- **A `waterfall` chart type**, and the word in code: ADR-0253's reason, and the word is taken in this trade. The Docs Site
  says it, for whoever looks for it.
- **Totals as a list of positions beside the points**: a filtered list of points leaves it pointing at others.

## Later

A walk split by a second column in each step (a stacked waterfall), and totals through the selection bridge.

*A value's label on its bar was in this list and is
[ADR-0817](0817-a-bar-carries-its-value-past-its-end-or-inside-it-and-a-stack-says-what-it-comes-to.md).*
