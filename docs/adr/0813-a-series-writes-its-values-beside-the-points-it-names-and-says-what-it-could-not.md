# A series writes its values beside the points it names, and says what it could not

*Decided 2026-12-24, inside the work the user asked for that day: in principle ExChart supports every chart feature its
competitors have, and an AI can use every one of them.*

## Context

A chart in a report or in a chat's answer is read without a pointer. The two figures its reader wants, where the line stands
now and where it peaked, are in the tooltip only. AG Charts, Highcharts, ECharts, Syncfusion and Excel all write values on the
chart. They differ in what they do when the values do not fit: Excel and ECharts write them over one another, Highcharts drops
some and says nothing, and all of them write every point by default, which past a dozen points is a texture and no figures.

## Decisions

### 1. A series says which points carry a Point Label, and what it says

- **Which**: `first`, `last`, `highest` and `lowest`, any of them together, or `all`. Nothing is labelled unless a series asks.
  They are taken among the points drawn, so narrowing the chart moves the labels with it, and a point reached twice at the same
  height is labelled where it comes first, as the summary names it.
- **What it says**: the `value` by default, and before it the `series`' name and the point's own `name`, which is what the
  tooltip's heading calls the point: its name, or its position as the axis writes it. `VaR, 31 Mar 2026: 12.5M`.
- **A value is written as the tooltip writes it**, by the series' format, never shortened to fit. A Consumer who wants `12.5M`
  gives the series that format, and then the axis, the tooltip and the label agree
  ([ADR-0810](0810-a-scales-ticks-tell-their-step-apart-and-a-vertical-axis-takes-its-series-format-code.md)).
- **What cannot be said is refused.** An Observation's points have no first or last; a Price Range's candle holds four prices, so
  `all` has no one to write; a function has no points of its own. A Price Range's `highest` is its highest high, its `lowest`
  its lowest low, and its `first` and `last` a close.
- **An Amount per period's label is the amount**, as in its tooltip, while its height is an amount a year
  ([ADR-0253](0253-every-series-declares-its-series-kind-and-its-drawing-follows.md)). The Notes say so wherever such labels are.

### 2. No label lies over another, and what was left out is said

- **A label stands above, below or beside its point**: above a peak, below a trough, and where that is taken, on the side
  where it crosses the fewest lines, the line at zero among them. It stays inside the plot, its letters in a halo of the
  background and its spaces on a patch of it: a line that shows through the space of `FX: $600K` reads as a minus sign.
- **It never covers a mark, and stands nearer its own point than any other.** Two series a few pixels apart, `112` and `110`, are
  the case: a label squeezed between them reads as the other one's figure, so it goes to a side where only its own point is
  near, or nowhere.
- **The last values stand at the right of the plot, level with their lines' ends**, where nothing is drawn: the plot gives them the
  room, as it gives an axis' labels theirs, up to half of the width they share. Ends that lie closer than a line of text are moved
  apart in their order, and one moved away is joined to its line's end by a thin line of the series' colour. All of a panel's that
  need the room stand there or none does, so a column of ends is read as one. Categories keep them beside their points, and so does
  a panel whose right axis has that place.
- **The axis gives a labelled peak its room**: it takes another step where the label would leave the plot, and never past zero
  for a label's sake.
- **A label that finds no place is left out, and the Notes count them**, in one line for the chart: `Labels left out, which would
  lie over another label or a mark: Actual 2 of 12, Credit 1 of 1.` The last, the highest, the lowest and the first are placed before
  any series' `all`.
- **Where less than half of an `all` finds a place, none of it is drawn**: `Labels at all points do not fit and are not drawn: Plan.
  Narrow the range or widen the chart.`
  A label here and there among a thousand points tells a reader nothing of why those. Points a Chart Source thinned
  ([ADR-0344](0344-a-chart-source-answers-thinned-points-and-a-board-charts-a-server-input-through-it.md)) are not all there, so `all` of them is
  never drawn; the last, the highest and the lowest are kept by its thinning and are.

### 3. Text is never measured on the way to a paint

A label's width is the estimate every other label of the chart is placed by, from the document's one reading of the font
([ADR-0630](0630-the-browser-measures-each-font-once-per-document-so-a-grid-takes-any-size-and-family.md)).

### 4. A Chart Spec asks for them in the same words

`"pointLabels": {"at": ["last", "highest"], "text": ["series", "value"]}`. The key is not `labels`, because a Chart Spec's `label`
already names the column of an observation's names, which `"text": ["name"]` writes on the chart.

## Considered and rejected

- **Every value by default.** It is what the competitors do, and what their users turn off.
- **Labels in their series' colour.** Several of the ten colours are too pale for text. A label is told apart by where it stands,
  and by the series' name where it is asked for.
- **A function that writes a label**, as AG Charts' `formatter`: a chart in the browser of a Blazor application cannot call .NET, and a
  label that says another figure than the tooltip is a chart that contradicts itself. The series' format is that function.
- **Abbreviating on its own** (`12.5M` for 12,480,312): the reader could not tell that it was rounded.

## What this leaves

- **Bars.** A bar's value above its end, and a Stack's total, belong to the bars of
  [ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md) and
  [ADR-0751](0751-a-change-is-a-step-of-a-walk-from-one-total-to-the-next.md), built at the same time, and are added next. The
  placing takes any point with its reach and its sides, so a bar's end is one more of them. **Until then an Amount or a Change that
  asks for Point Labels is refused, and so is any series on an axis that runs down**
  ([ADR-0753](0753-a-charts-positions-run-down-its-side-and-its-bars-lie-across.md)), where a label's sides are other ones.
