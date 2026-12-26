# A chart draws the lines its values are read against, and says each one's name and value

*Decided 2026-12-24, inside the work the user asked for that day: in principle ExChart supports every chart feature its
competitors have, and an AI can use every one of them.*

## Context

"Is it over the limit?" is asked of a chart more often than any other question, and a chart of one series cannot answer it. A
Consumer who wants a limit today hands in a series of two equal points, which then stands in the legend, in the tooltip and in the
files as if it were data. AG Charts has cross lines, Highcharts plot lines and plot bands, Syncfusion strip lines, Telerik
plot bands, and Power BI and Tableau also draw the average. They share three faults. A line past the axis' end is not there, and
nothing says so. The name is written wherever it falls, over the data or over another name. And the number is the Consumer's to
write into the name, so it stops being true when the limit moves.

## Decisions

### 1. A Reference Line is a value with a name

- **A line stands at one value; a band lies between two**, or on one side of one: above a limit, below zero. Both are a
  **Reference Line** of the Chart Definition, not of a series.
- **The name is required and says what it is**: `Limit`, `Target`, `Quarter 3`. The chart writes the value after it, `Limit: 5.25M`,
  by the format code its axis is written by, with every digit the value has: a limit of 5,250,000 on an axis written `5.0M`
  is never `5.3M`.
- **It stands on the left or the right axis of a panel, or on the axis of the positions**, where it is a date, a number or a
  category and runs through every panel unless it names one. There its label is the name alone, since the axis it stands on says
  where it is.
- **On a chart whose positions run down** ([ADR-0753](0753-a-charts-positions-run-down-its-side-and-its-bars-lie-across.md)) a line on a value axis
  stands upright and one on the positions lies across, each with its label along it.
- **It is no series**: it has no legend entry, no line in the tooltip and no column in the files. Hiding a series leaves it where it is, until
  its axis has no series left to show and goes with it. The summary says each one, so a screen reader and an AI hear it.

### 2. It is never missing in silence

- **The axis reaches it.** A limit twice as high as every value is drawn, and the values are seen to be far below it. A Consumer whose
  limit would flatten the chart says `reach: false`.
- **One that lies outside what the chart shows is said in the Notes**, for whichever reason: `reach: false`, a range the viewer narrowed
  the chart to, a day the packed axis left out. `Not shown, being outside the range drawn: Limit: 50.0M.`
- **A logarithmic axis cannot place one at zero or below**, and stays proportional, as it does for a series' value, naming the line.
- **A label lies over no other label and no mark**, as a Point Label does
  ([ADR-0813](0813-a-series-writes-its-values-beside-the-points-it-names-and-says-what-it-could-not.md)). It is placed along the
  line, above it or below it, where it crosses the least of what is drawn, after the last, highest and lowest values, which have
  fewer places to stand, and before a series' `all`. **No other Reference Line runs through it or as near it as its own**: of
  four limits a few pixels apart, a label between two is read as either, while two at one value are named above it and below. One that finds no place is said in the Notes with its value.

### 3. What it cannot stand on is refused

A line on an axis no series reads on, or in a panel there is not; one with no name, with neither a value nor an end, or with both; a
band that ends before it starts. And a line on an axis where an Amount per period is drawn: its heights are amounts a year
([ADR-0253](0253-every-series-declares-its-series-kind-and-its-drawing-follows.md)), and a limit of 5M a month drawn there at 5M would look
broken twelve times over when it was kept.

### 4. Appearance is a tone, not a colour

A Reference Line is drawn in the colour of the text, thinner than a series and never dashed, since dashed is a series' own pattern. It
may take the **tone** `negative` or `positive`, the two words of
[ADR-0006](0006-grid-owns-a-generic-cell-state-vocabulary.md)'s vocabulary a Board's grid takes too
([ADR-0721](0721-a-boards-grid-tones-a-number-column-by-its-sign.md)), and the theme says what they look like. The name says what the tone
means, so nothing is told by colour alone. It is drawn under every line and mark, and **over the bars of an Amount or a Change
([ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)), which would hide it where they pass it**; a band's box lies
under them, and no label covers a bar's end.

### 5. An average is a helper's, and says how it was made

ExChart computes nothing on its own ([ADR-0250](0250-exchart-is-a-chart-of-the-familys-data-in-three-packages-drawn-as-its-own-svg.md)). A
helper the Consumer calls answers the Reference Line at the **mean** or the **median** of a series' values, carrying its **method**, which the
Notes say: `Average: the mean of the 12 values of Actual.` It is of every value the series holds and does not move as the viewer narrows the
chart, so one name never means two numbers. An Amount has one, a bar's height each. It is refused for one in a Stack, where a bar
stands on the others', and for a Change, whose values are steps; for a rate over an interval and for an amount per period, whose values stand for
intervals that may differ in length; for a candle, which has four; for a function; and for a series a Chart Source thinned, whose
points are not all there.

### 6. A Chart Spec names where the value is, or writes it

`"referenceLines": [{"name": "Limit", "at": …}]`, or `"from"` and `"to"` for a band, with `axis`, `panel`, `tone` and `reach` as above. A
value is one of:

- **a column's**, `{"data": "limits", "column": "limit", "where": {"column": "desk", "equals": "Rates"}}`. The rows it names must hold one
  value: a column of different limits is refused, saying how many it holds, never drawn at the first;
- **a statistic**, `{"mean": "pnl"}` or `{"median": "pnl"}`, the id of a series of the spec, as the whole of a line's `at`: the line stands on
  that series' own axis, so nothing else says where. A split series, which has as many means as values, is refused;
- **a number the spec writes**, `5000000`; on the axis of the positions, a date as `"2026-07-01"` or a category by its name.

[ADR-0320](0320-an-ai-draws-a-chart-by-writing-a-chart-spec-that-names-data-it-never-holds.md) decided that a spec holds no numbers, so that an AI that
copies data cannot drop a digit of it, and later that a setting of the drawing is not data. A limit said in a conversation, "draw a line at five
million", is in no table. *The user was asked on 2026-12-24, with "only from the data" and "only written" beside it, and chose both.* So the
number is taken, and **the Notes and the answer say it was written and not read**: `Limit: 5000000 is written in the Chart Spec, not read from the
data.` It is said with the digits the spec has, before any format is put on it. A reader who knows the limit sees a wrong one at once, which no
reader could of a wrong figure among a million. A date or a category says where, and is no data's value, so it is not said.

**A value the data does not hold leaves the line out and is said, and the chart is drawn**: `Limit is not shown: "limit" of "limits" holds no value
where "desk" is "Credit".` So is a category no point stands at, and a mean of a series with no value. A saved Board is drawn again over tomorrow's
rows, and a chart that was right yesterday is not refused because a limit was withdrawn. A band whose one end is not there is left out whole,
since what remained would be a band open to that side. What the line says of itself, its axis and its panel, is refused all the same.

Through a Chart Source ([ADR-0344](0344-a-chart-source-answers-thinned-points-and-a-board-charts-a-server-input-through-it.md)) a column's value and a
statistic are refused, since a source answers a thinned line and no single cell. A number written is taken.

On a Board, a limit's table is one of its chart's inputs, so a link narrows it as it narrows the points
([ADR-0340](0340-an-ai-composes-a-board-once-and-a-workflow-reuses-it-without-ai.md), Q5): with another desk selected, one desk's limit is not drawn
against the other's figures, and the Notes say so.

## Considered and rejected

- **A series of two equal points**, what a Consumer does today: it is data to everything that reads the chart.
- **Leaving the axis where the series put it and drawing nothing**, as Highcharts and AG Charts do. A chart whose limit is not on it looks
  like a chart that has none.
- **An arrow at the edge for a line that lies outside**: it says which way and not how far. The Notes say the value.
- **Colouring the points past a limit.** That is a series' own colour changing with its value, which stage 1 leaves to
  [ADR-0320](0320-an-ai-draws-a-chart-by-writing-a-chart-spec-that-names-data-it-never-holds.md)'s colour from a column.
- **A limit that changes over time.** It is a rate over an interval, a series, and its steps are already drawn.
- **The mean of the range shown.** It would change with a drag under one name.

## What this leaves

- **A limit that differs from bar to bar** is no line of the chart's: it is the Amount's target
  ([ADR-0909](0909-an-amount-may-be-read-against-a-target-of-its-own-at-each-position.md)).
- **Single events**, a flag at a date with its text, are the next decision (ADR-0815).
- **Point Labels on bars**, which ADR-0813 adds next, take their places before a line's label as every other last or highest value does.

*Note of 2026-12-25, [ADR-0959](./0959-a-value-may-be-read-on-a-dial-an-arc-as-long-as-its-share-of-a-scale-that-says-its-ends.md):* on a gauge a line stands across every dial and a band beside its arc. There is no room there for a label, so the Notes say the name and the value of each.

*Note of 2026-12-25, [ADR-0960](./0960-the-names-of-an-axis-may-stand-around-a-middle-and-their-values-are-read-outward-on-one-scale.md):* in a polar chart a line of values is a ring, and a band what lies between two. There is no margin there for a label, so the Notes say the name and the value of each.
