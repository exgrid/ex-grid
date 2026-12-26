# A chart names what happened in a strip of its own, and counts the names it had no room for

*Decided 2026-12-24, inside the work the user asked for that day: in principle ExChart supports every chart feature its
competitors have, and an AI can use every one of them.*

## Context

"Why did it fall in March?" is answered by a date and a few words: a rate decision, a limit raised, a system down. A chart
draws the fall and not the reason, so the reader keeps a second table beside it and matches the dates by eye.

Highcharts Stock draws flags, a series of boxes with a letter in each, on the axis or on another series, stacked where
they share a date, with their text under the pointer. AG Charts, amCharts and TradingView let a developer or a user place texts,
callouts and notes at a point. They share two faults. The words lie over the data, or over one another where the events are
close. And a mark that was left out, or lies outside the range, is not there, and nothing says so.

A [Reference Line](0814-a-chart-draws-the-lines-its-values-are-read-against-and-says-each-ones-name-and-value.md) on the axis of
the positions already says one date with one name. It is what the values are read against, a quarter or a cut-off. It does not carry
a text, and forty of them would fill the plot with names.

## Decisions

### 1. An Event Mark is a position with a name, and a text that says more

- **The position is a date, a number or a category; the name is required and short**: `Rate cut`, `Limit raised`. The **text**, which may be
  left out, is the sentence or two behind it.
- **It is no series**: it has no legend entry and no value, and no axis is widened for it.
- **It may name a series**, and then stands on that series' point: a note on a figure, `Two trades booked twice`, rather than on a day.

### 2. The names stand in a strip above the plot, never over the data

- **The strip is as wide as the plots and as high as its names need**, up to three lines of text and never more than a quarter of the
  chart's height. A chart with no Event Mark has none.
- **Each mark is a dot in the strip with its name beside it, and a line down through every panel** at its position. One that names a series has a
  line that ends at that series' point, with a ring around the point, or at its bar, with a frame around the bar (section 8). A value's label ([ADR-0813](0813-a-series-writes-its-values-beside-the-points-it-names-and-says-what-it-could-not.md))
  stands clear of the ring.
- **A dot whose name is not written draws no line**: thirty lines without a word would only hide the values. Its ring is drawn all the same, since the ring says
  which point is meant.
- **A name lies over no other name, no other dot and no other name's line.** It stands beside its own dot, or a line or two higher with a
  line up to it. The names are placed in four orders: from the latest back and from the earliest on, and in each either on every line to one side of the dot
  before the other side, or on both sides of a line before the next line. The order that leaves out the fewest names, on the fewest lines, is the one drawn, and the same chart is always the same picture.
- **Marks closer than a dot is wide are one dot**, which writes their names together, or the first and how many more, `CPI +2`.

### 3. A name left out is counted, and found

- **The Notes say how many events have no room for their names, and how many lie outside the range drawn.** Up to three of either are named
  with their positions, more are counted: `Events with no room for their names: 40 of 52.`
- **Pointing at a dot or at its name says every event of that dot**, each with its position, its name and its text. The tooltip at a position of the plot says the events
  nearest to that position after its series' values, so no event can be missed between two points. A text is wrapped. Beside values the events take the lines the series leave them, or
  half where the series would take all, and three at most: a name whose text has no room is followed by an ellipsis, the others are counted, `and 4 more events`, and all of it is read at the dot.
- **An event is said with its own date in full.** An axis may write `Jun 2026`, and two events of one month would then read the same, so where the axis writes the day before or after
  alike, the event's date is written as `2026-06-11`; a number is written with every digit it has.
  *Extended 2026-12-24 by [ADR-0816](./0816-a-dates-axis-holds-the-time-of-day-and-names-each-day-once-under-its-times.md):* an event may have a time. On a chart of days it stands at its day and is said with its
  time; and what is said here of an event's date is said of every position now.
- **The summary says them for a screen reader**, up to ten and how many more. **The table and the CSV hold every one in the range**, in a column of their own, `Events`, so
  a reader who cannot point at a dot, or has a file, finds those the strip had no room for.

### 4. An event on a day the axis has no place for

- **On packed dates** ([ADR-0301](0301-candles-stand-on-calendar-time-unless-the-consumer-packs-the-sessions.md)) an event on a day nobody traded stands at the next session, where
  what it did is first seen, and is said with its own date everywhere it is read. So does one on a day no point has where the dates are drawn as categories.
- **Between two categories, or past either end of the range**, it is not drawn and is counted in the Notes.
- **On a series that holds no value at that position**, it is drawn as one that names no series and the Notes say so: the day is right, and a ring where
  there is no point would not be.
- **One about a series the reader hid** is hidden with it.

### 5. What cannot be marked is refused

An Event Mark with no name, or at a position that is no finite number; one at an index past a label axis' last; one on a series the chart
does not have; one on an Observation, whose points share positions, and which names its points itself
(ADR-0813); and one on a series a Chart Source thinned, whose point may
have been left out.

### 6. Appearance is a tone, not a colour

A mark is drawn in the colour of the text and may take the **tone** `negative` or `positive`, as a Reference Line does. The name says what happened, so
nothing is told by colour alone.

### 7. A Chart Spec reads the events from a table, or writes one

`"eventMarks"` is a list, and each entry is one of two:

- **rows of a table**: `{"data": "news", "x": "date", "label": "headline", "text": "detail"}`, a mark a row, the keys naming columns as a series' do. A
  `where` keeps the rows meant, `{"column": "kind", "equals": "Rates"}`, as a Reference Line's does.
- **one the spec writes**: `{"at": "2026-06-01", "name": "Limit raised", "text": "From 4M to 5M"}`.

Either takes `series` and `tone`. An event said in a conversation is in no table, and
[ADR-0814](0814-a-chart-draws-the-lines-its-values-are-read-against-and-says-each-ones-name-and-value.md) let a spec write a limit for the same reason. An event is a claim
that something happened, so **the Notes and the answer say it was written and not read**: `Written in the Chart Spec, not read from the data: Limit raised.`

An entry that is both or neither is refused, and so is a `series` that stands for several, one a value of a `split`, or for an Observation.

**A row with no name is left out and counted**; one with no position is refused, as a series' is. A category no point stands at is said, and so is a `where` that no row matches. The event and the chart are read again
over tomorrow's rows, so what a name's column holds is never refused, and what the spec says of itself is.

Through a Chart Source ([ADR-0344](0344-a-chart-source-answers-thinned-points-and-a-board-charts-a-server-input-through-it.md)) a table of events is refused, since a source answers the points of
a line; one the spec writes is taken, unless it is about a series: whether the source thinned the points is known only once it answered, and a spec is not accepted one day and refused the next. On a Board the events' table is one of its chart's inputs, so a link narrows it with the points: with one desk selected, only that desk's events
stand on the chart ([ADR-0340](0340-an-ai-composes-a-board-once-and-a-workflow-reuses-it-without-ai.md), Q5).

### 8. A mark about a bar frames it

*Added 2026-12-24, with the bars of [ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md) and
[ADR-0751](0751-a-change-is-a-step-of-a-walk-from-one-total-to-the-next.md). Until then a mark whose `series` is an Amount or a
Change was refused.*

- **The whole bar is framed**, two pixels clear of it, in a halo of the background that ends at the bar: a ring at its end would lie half over the bar and half over the one beside it, and in a Stack a part's end is the
  next one's beginning. The halo hides what the frame crosses, since the bars of a group and the parts of a Stack touch.
- **The dot, its name and its line stand over the bar itself**, which in a group is beside the position: two marks at one month, one about the plan and one about the
  actual, are two dots. In a Stack the line runs behind the parts above the one it is about.
- **A position with no bar, or a step of a walk with none, is a series that holds no value there** (section 4): the Notes say so. Where the bars share pixels, the column drawn is framed.
- A bar's label (ADR-0817) stands past the frame.

## Considered and rejected

- **Boxes on the line itself**, as Highcharts' flags on a series: over the data, or over the line of another series.
- **A free place for a text**, in pixels or as a share of the plot, as AG Charts' annotations take. It is right at one width and wrong at the next, and an AI cannot see where it fell.
  Marks a user draws are item 24 of the list the user approved, and a decision of their own.
- **Letters in the marks with the names below the chart**: two places to read, and the eye goes back and forth.
- **Turning the names upright to fit more.** A name on its side is read slower than a count is, and the names of thirty events are not read at all.
- **A Reference Line with a text.** The two differ in what they do when there are many: every Reference Line is drawn and said, and events are gathered and counted.
- **Leaving out the marks whose names do not fit.** The dot costs nothing and says that something happened.

## What this leaves

- **A click on an event**, which would tell the Consumer which one, is with the clicks of the third stage of the list.
- **A span with a text**, such as an outage of three days, is a band's (ADR-0814), which has a name and no text.
- **Bars whose positions run down** ([ADR-0753](0753-a-charts-positions-run-down-its-side-and-its-bars-lie-across.md)): the strip would stand at the side. Until then an Event Mark on such a chart is refused, in a sentence that says so.

*Note of 2026-12-25, [ADR-0962](./0962-a-task-runs-from-one-moment-to-another-in-a-row-of-its-own-name-and-says-where-it-has-no-end.md):* an Event Mark on a chart of tasks is a moment for all of its rows, such as today or a deadline. A milestone is a task's, in a row.
