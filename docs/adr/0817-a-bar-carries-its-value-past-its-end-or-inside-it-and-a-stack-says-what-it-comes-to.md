# A bar carries its value past its end or inside it, and a Stack says what it comes to

*Decided 2026-12-24, inside the work the user asked for that day: in principle ExChart supports every chart feature its
competitors have, and an AI can use every one of them. It takes up what
[ADR-0813](0813-a-series-writes-its-values-beside-the-points-it-names-and-says-what-it-could-not.md) left: until now an Amount, a
Change and any series on an axis that runs down were refused Point Labels.*

## Context

Bars are few, and what is read off them is their figures: six desks' P&L, a waterfall's nine steps. Every library compared writes
them. Excel writes a label over whatever is there, the bar beside it among them, and Highcharts drops the ones that touch without
saying so. A Stack's total is the figure its reader wants first: Highcharts has an option for it, `stackLabels`, and Excel's users
draw it as the label of an invisible series.

## Decisions

### 1. An Amount and a Change take Point Labels as any series does

`first`, `last`, `highest`, `lowest` or `all`, saying the value, the series' name and the position's.

- **First and last are by position**, whatever order the points were handed in: the axis puts bars in order.
- **A Change's highest and lowest are among its changes**: the largest rise and the deepest fall. Its totals are larger than any of
  them by what they are, and would be named every time. Its `first` and `last` are the first and the last bar of the walk, which are its
  opening and its closing where it was handed them. The value is the step's own, as in the tooltip; where the walk stands is read
  off the axis.

### 2. The value stands past the bar's end, or inside it, or nowhere

- **A bar that stands alone in its place carries it past its end**: above a positive one and below a negative one; to the right and
  to the left where the bars lie ([ADR-0753](0753-a-charts-positions-run-down-its-side-and-its-bars-lie-across.md)). The axis gives the
  longest bar's label its room, as it gives a labelled peak's.
- **Never over a longer bar.** A label wider than its bar reaches over the bars beside it, and over one longer than its own it would
  be read as that one's. There it is left out, as it is where the axis was narrowed and the bar runs to the plot's edge, unless it can
  stand **inside its own bar, at the end**: where the bar holds the whole of it, as one that lies nearly always does.
- **In a Stack it stands in the middle of its own part**, where that part holds the whole of it. Its end is the next one's beginning,
  so a label there would name two. The parts too thin for theirs go without, however many they are: ADR-0813 draws none of an `all`
  where less than half of it fits, because nobody could tell which points were dropped, and here the bars themselves show it.
- **Inside a bar it is written on a tag**, a box of the chart's background a little wider than its text. The halo that keeps a label
  readable over a line leaves blots on a filled bar.
- **Otherwise it is left out and counted**, by ADR-0813's rules: no label over another or over a mark, and less than half of an `all`
  is none of it.

### 3. A Stack writes its total: `stackLabels`

`stackLabels: { at: ['all'] }` on the chart (`StackLabels` in C#) has every Stack write what it comes to past its end, on the side
of zero its total stands on. It is the chart's and no series', because a total belongs to none of them. It takes the words of
`pointLabels`; `series` is the Stack's name, which tells two Stacks at one position apart, and `highest` is the largest total.

- **It is the figure the tooltip says**: the exact sum of the parts that are shown, so hiding one in the legend changes it.
- **It stands past the Stack's end and nowhere else.** Inside, it would be read as the last part's. It has its place before the
  parts' own labels.
- **A Stack that lacks a value has no total and no label**, as it has none in the tooltip; the Notes already say which.
- **Where values of both signs stand in a Stack**, no part ends at its total: the line across it marks where that is (ADR-0750), and
  the label says how much.
- A chart in which no series is in a Stack is refused `stackLabels`.

### 4. On an axis that runs down, a label's sides turn with the bars

What stood above a point stands to its right, and what stood below, to its left. A Level's labels there turn the same way, so
the refusal of ADR-0813 is gone for every kind an axis that runs down takes. The last value stands beside its point: the end of
a line that runs down is at the foot of the plot, where the axis' figures are.

### 5. A Chart Spec asks in the same words

`"pointLabels"` on a bar series, and `"stackLabels": {"at": ["all"]}` beside `"series"`.

## Considered and rejected

- **The label's colour turned light on a dark bar**, as AG Charts and Excel do inside a bar. The chart's colours are the stylesheet's
  ([ADR-0027](0027-appearance-travels-in-css-geometry-travels-in-csharp.md)), and no core knows which of them is dark. The tag reads on
  all ten.
- **A choice of where the label stands** (`inside`, `outside`, `middle`). The chart knows which of them is free; the Consumer does not, and
  would choose the one that fits the data of today.
- **A Stack's total as a series' label**, on the topmost series: which one that is changes from position to position, and with the legend.
- **A percentage of the whole beside the value.** It belongs to shares, which ADR-0750 leaves for later.
