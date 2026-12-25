# A Span lies between two values, and is two marks where its ends have names

*Item 13 of the list the user asked for on 2026-12-24 ("in principle support what the competitors can do"): the range bar and the dumbbell. The bullet chart, the same item's third,
is [ADR-0909](0909-an-amount-may-be-read-against-a-target-of-its-own-at-each-position.md). Decided inside that request, for the user to change.*

## Context

Two pictures need two values at a position:

- **the range bar**: from what to what a quantity ran. A day's low and high, a bid and an offer, the best and the worst scenario;
- **the dumbbell**: one quantity at two moments, or as planned and as it came, and how far it is from the one to the other. Exposure by desk, last year and this.

Neither can be drawn today without a lie. An Amount stands on zero ([ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)), and the usual trick, an
invisible bar with a visible one on top, writes the length in the tooltip where the end is meant, and breaks where the values are negative. An Interval
([ADR-0303](0303-an-interval-belongs-to-a-series-and-says-what-it-means.md)) is drawn around a value, and says how sure it is. Two Levels are two lines from desk to desk.

What such charts get quietly wrong elsewhere: which end is which year is told by colour alone; a desk with only one of the two values is left out, and nobody is told; a low above its high is
drawn as if it were right.

## Decisions

### The Span is a Series Kind of two values at a position

`kind: 'span'` with `spans: [{ x, from, to }]`, as a Price Range is handed in as its rows. It is one kind and not two, because the data is one: two values of one thing at one place. Whether
the ends have names decides the drawing:

- **Without names it is a range**: `from` is the lower and `to` the higher, and one the other way round is refused and named. It is drawn as a bar between them, pale, with a heavy line at each end, so
  that nobody reads its height as the value of a bar from zero.
- **With `ends: { from: '2025', to: '2026' }` it is a pair**: either may be the larger. It is drawn as an open circle at the first, a filled one at the second and a line between, so that it reads in print, and the Notes say which is which:
  `Exposure: the open circle is 2025, the filled one 2026.` This is said once for all the series whose ends are the same.

**A pair that lacks one value shows the other**, a circle with no line, and the tooltip says which is missing: a desk that opened this year is no reason to hide what it has. A range that lacks an end is not
drawn, for a bar needs both, and the tooltip says "missing".

**Its axis does not reach zero** unless `fromZero` asks for it: a Span is read by its places.

### Where it stands

As a Distribution's box does ([ADR-0907](0907-a-distribution-is-a-box-a-position-that-says-what-its-whiskers-reach.md)): on names, numbers or dates, on an axis across or down, beside Amounts and boxes in a place of its own, one a
position. Spans narrower than three pixels are not drawn, and the Notes count them. A Reference Line runs over them, an Event Mark about the series frames the Span, a logarithmic value axis takes them where every value
is above zero.

### What it says

- **The tooltip** gives a range as it is, `98.10 – 104.20`, and of a pair the second as the value and beside it `2026; 2025 5.1, difference -1.9`. The difference is exact, as a Stack's total is.
- **View as table and the CSV** have a column an end, by its name where it has one.
- **The summary** says of ranges how far the values run and which is the widest, and of pairs at how many positions the second is above the first and at how many below, the largest move each way, and at how many only one of the two is there. So an AI that
  draws one is told what the picture shows.

### The Chart Spec

`"kind": "span"`, and its two values are two columns of a row, `"from": "low", "to": "high"`, with `"ends": ["2025", "2026"]` where they have names. A query's answer often has them under each other, a row a desk and
year. Then `"y"` is the value and `"ends": { "column": "year", "values": ["2025", "2026"] }` says which rows are which end; rows of any other value of the column are none, and counted. Two rows of one end at one
position are refused, as for every kind. `split` puts the Spans of each value of a column side by side. `axis.order` ([ADR-0904](0904-names-may-stand-in-the-order-of-a-value-and-a-line-may-say-how-much-of-the-whole-is-reached.md)) takes a Span and
goes by its second value.

### What is refused

By name: a Stack, a share, Segments, an Interval, a Forecast Part, a function, bins, a round chart, a heat map, a marker key (the open and the filled circle are what tells the ends apart), the mean or the median as a Reference Line (of which end?), and
Point Labels, which write one value a point. A pair's line may have a pattern (`line`), and a range has no line. A Chart Spec's `label`, `key`, `colour`, `size` and `tooltip`, which are of one row a point, are refused too,
and so is a Chart Source, which thins lines.

## Rejected

- **`from` on an Amount**: an Amount's promise is that its height is its value.
- **Two kinds, a range and a dumbbell**: they differ in whether the ends have names, and a Consumer who names them has said so.
- **Red and green for down and up**: whether more exposure is good is not the chart's to say. Up and down are told by which circle is filled.
- **An arrow**: its head covers the value it points at.
- **Merging ranges past the pixels into the lowest and the highest**: the days' ranges of a month are not the month's range told as a day's. A Level's Interval, a band, is made for many positions.

## Later

Both values written beside the circles, a Span between two moments on an axis of dates (a task's start and end, which waits for the Gantt chart), and more than two marks at a position.

*Note of 2026-12-25, [ADR-0962](./0962-a-task-runs-from-one-moment-to-another-in-a-row-of-its-own-name-and-says-where-it-has-no-end.md):* what runs between two positions of the axis is a Task, and not a Span, which lies between two values at one.
