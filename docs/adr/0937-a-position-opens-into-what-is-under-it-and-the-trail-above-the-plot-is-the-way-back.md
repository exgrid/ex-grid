# A position opens into what is under it, and the Trail above the plot is the way back

*2026-12-24, item 19 of the list Akira asked for that day ("support in principle everything the competitors' charts do"): drill down, as Highcharts, Syncfusion and Power BI have it.*

A bar for Americas raises "which desks", and a desk's bar "which traders". A Consumer could answer it already: hear the click ([ADR-0258](0258-the-selection-bridge-follows-the-rows-it-was-made-from.md)), hand another definition. Nothing on the chart said that a bar goes anywhere, nothing said where the reader now stood, and there was no way back
but one the page drew itself. An AI that draws a chart could not ask for it at all.

## Decision

### The page holds what was opened

The names of the positions gone into, outermost first, are held by the page, as everything the user does to a chart is ([ADR-0272](0272-a-chart-holds-no-view-state-it-raises-what-the-user-changed.md)): **`opened` in, `onOpenedChanged` out** with the whole new list. The chart looks nothing up and swaps nothing by itself. The page answers with the definition of what is there, and hands both back together.

- **A definition says which of its positions open**: `axis.opens`, on an axis of labels. A desk with nothing under it does not look as if it had. It is refused beside a heat map, whose cell stands in a row and a column, and on circles, whose slices are series and not positions.
- **A chart opens where `onOpenedChanged` is given and its definition has positions that open**, and nowhere else.
- **Going in or out returns the range to the whole and lets the selection go**, each raised as it always is and before `onOpenedChanged`: both name positions of the axis that is left. A series hidden from the legend stays hidden, being the same series there.

### The Trail

**Above the plot stands the Trail**: `All › Americas › Rates`. Each name but the last is a button that goes back there. It stands wherever the chart opens or was opened, at the top too, where it reads `All` alone: a row that came and went would move the plot under the pointer. It is the chart's own, as the legend is, and no Chrome slot: it is how the reader knows whose bars these are.

### The gestures

| | |
|---|---|
| A click on a point whose position opens | goes in |
| A tap | reads the value, as it always did ([ADR-0930](0930-a-charts-values-are-read-by-arrow-key-and-by-a-tap-as-the-pointer-reads-them.md)); a second one on the same position goes in |
| Enter or Space on it | goes in |
| Backspace on the plots, or a name of the Trail | goes back |

- **A position with no value opens too**, by the click, the tap and the key on it, and raises no point click: a sum whose parts lack one is a gap, and which one lacks is under it.
- **A tap goes in wherever the reading of its position already stands**, so where a pen that hovers has read a bar one tap opens it, and a finger's first tap never does.
- **After going in the keyboard stands on the first position; after going back, on the one it came from.** A name of the Trail pressed by key hands the keyboard to the plots, since that button is gone; pressed by pointer it reads nothing.
- **The tooltip says it**: *Click to open*, *Tap again to open*, *Press Enter to open*, whichever holds. The pointer is a hand over a position that opens.
- **Two clicks of one double click go in once.** Where the page answers at once, the second would land on a bar of the next level that nobody saw; over a circuit it would land on the old one. Neither does anything (spine rule 6).
- **On a selectable chart ([ADR-0935](0935-the-user-selects-points-of-a-chart-by-click-and-by-a-box-and-the-page-holds-them.md)) a plain click goes in where there is somewhere to go, and selects where there is not**, as it already goes into a merged candle. Ctrl, a box and Select points select on either.
- `onPointClick` is raised as before, first.

### What says where the reader stands

**Whatever leaves the page or is heard without it says what was opened.** The summary, the table's caption and the plots' name to a screen reader carry it after the title (`P&L: Americas › Rates`); a file is named so by default (`P&L - Americas - Rates.csv`), where the page gives no name of its own; and a saved picture, which has no Trail, begins its Notes with
*Opened: Americas › Rates*. Bars called Alvarez, Brandt and Chen with nothing over them could be anybody's.

### In a Chart Spec: `axis.drill`

```json
{ "axis": { "values": "labels", "drill": ["desk", "trader"] },
  "series": [{ "id": "pnl", "name": "P&L", "kind": "amount", "data": "trades", "x": "region", "y": "pnl" }] }
```

`drill` names the columns the positions open into, in order. The chart opens on `x`; what is under a region stands by `desk`, and under a desk by `trader`. `readChartSpec(text, tables, { opened })` (`ChartSpec.Read(json, tables, opened)`) reads the chart that stands there, whose `axis.opens` is every position until the last column.

**A bar is the sum of the rows under it.** [ADR-0811](0811-a-chart-spec-splits-a-long-table-into-a-series-a-value-and-names-a-series-look.md) refused to add up what a long table holds twice, because a second row at a position is as likely a mistake, and analytics are the Consumer's ([ADR-0250](0250-exchart-is-a-chart-of-the-familys-data-in-three-packages-drawn-as-its-own-svg.md)). Here the spec says in so many words that a bar
stands for what is under it, and an Amount is the one kind defined by adding up ([ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)). The alternative is a table a level, which a page's code can make and an AI would have to work out figure by figure, which it must not ([ADR-0340](0340-an-ai-composes-a-board-once-and-a-workflow-reuses-it-without-ai.md)).

- **Exactly**, as a Stack's total is, never the sum of doubles; and a Note says how many rows were added up into how many bars, so that a year of days taken for one day is seen.
- **A row with no value leaves its bar without one**, as a missing part leaves a Stack without a total, and a Note counts the bars. A sum of the others would look whole.
- **Only `amount`, on labels.** A rate, a level or a price does not add up, and a VaR does not either: a spec that asks is refused in those words, and a page hands such figures a definition a level.
- **`split`, `stack`, `share`, `cumulative`, `noRow` and `axis.order` are of the level shown**: the largest ten desks of Americas, then the largest ten traders of Rates.
- **What is said of single rows or of the first level's positions is refused beside it**: `groups`, `label`, `key`, `colour`, `size`, `tooltip`, `forecast`, `target`, `referenceLines`, `eventMarks`, `round` and `heatMap`. A region's limit drawn over its desks would be a limit nobody set.
- A row that names nothing in a column stands under `(blank)`, as in a group. A name that no row is under any more is a chart with nothing in it and the Trail still above it: the reader sees where they are and goes back.
- `rowsAt` answers the rows themselves, not their sum ([ADR-0936](0936-a-boards-link-may-start-at-a-chart-whose-selected-points-narrow-by-the-rows-they-were-read-from.md)).

### In a Board

A chart whose spec has a `drill` opens with nothing to wire. **Every series keeps the look it has at the top**, by ADR-0936's Appearance Keys put first. What was opened is part of the **Board Diff**, beside the range and the hidden series, and is dropped, said, where the Board sets the chart's axis anew, reads its series' positions from
other columns, or has fewer columns to open. A name whose rows are gone is not dropped: the chart is of nothing, and says where it stands. The answer to an AI says that a click opens a bar and into what, and which chart the user has opened and to where.

**Where a link starts at such a chart, what was opened narrows as well as what is selected**: the page beside *All › Americas* is about Americas. A selection narrows it further, to its own rows, and going back lets go of what was left. A reader who has gone into Americas and still sees Asia's trades beside it would take them for the bars'.
**What was opened narrows by every row under it**, those `axis.order` left out of the bars included: they are Americas' too. A chart narrowed by another view's link while it is opened stays opened, over the rows let through.

## Considered

- **`onPointClick` alone, as before**, each page with its own way back. Most would have none, and each would look different.
- **A double click to go in, and a click to select.** Nobody finds it, a finger has none that the browser does not take, and on a chart it already returns the range.
- **Opening in place, the desks beside the other regions**, as a pivot does. [ADR-0752](0752-a-pivot-chart-is-the-chart-of-a-pivot-report-made-from-the-report-itself.md) does that for a pivot chart, whose table says which level each bar is of. On a chart alone, bars of two levels side by side read as parts of one whole.
- **A chart that holds all the levels**, as Highcharts' `drilldown.series`. It would hold the page's data, and be the one part of a chart the page cannot see.
- **Animating the bar into its parts.** Item 41 decides on animation for the whole chart. *(2026-12-25: [ADR-0963](0963-a-chart-moves-from-what-it-said-to-what-it-says-only-where-the-page-asks-and-nothing-written-moves.md) does not: the parts are other names, and stand at once.)*
- **Opening a slice of a pie, or a cell of a heat map.** Bars down the side do it with names that can be read.

## What this leaves

A position of dates or numbers opens by narrowing the range to it, and goes no further. Asking a server for the level below is a page's, through `onOpenedChanged`; a Board's chart over a server input draws no bars yet ([ADR-0344](0344-a-chart-source-answers-thinned-points-and-a-board-charts-a-server-input-through-it.md)).
