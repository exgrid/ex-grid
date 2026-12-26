# A pie is a Stack of shares drawn round, and each position is one

*Item 9 of the list the user asked for on 2026-12-24 ("I do not want to make things like an ugly 3D pie, but in principle support what the
competitors can do"). Decided inside that request, for the user to change. The 3D pie stays out, by the user's word of the same day.*

## Context

A flat pie or a donut is in every product compared: the parts of one whole, for a reader who asks which part is most of it and not by how much. It
compares worse than bars do, and it is still what a report with four regions is asked for.

What pies commonly get quietly wrong is what ADR-0901 found of shares, and one thing more:

- a negative value is drawn by its size, or dropped, and either way the circle is of a whole nobody has;
- a missing part is left out, and every other one grows;
- a click in the legend takes a part out, and the rest are drawn as shares of what is left, with nothing saying so;
- a part too thin to see is not there, and nothing says so either.

[ADR-0901](0901-a-stack-may-be-read-in-shares-of-its-whole-and-hiding-a-series-changes-no-share.md) has just decided the first three for a Stack read in
shares of its whole. A pie is the same figures on a circle.

## Decisions

### `round` on the chart draws its Stack of shares as circles

`round: 'pie'` or `round: 'donut'` on the Chart Definition. Every series is a **slice**, as every series of a stretched bar is a part of it, and **each
position of the axis is a circle of its own**, with its name over it: one position is the pie everybody means, four quarters are four small ones beside
one another, each of its own whole.

So everything a Stack of shares is, a pie is: what a share is of, where there is none, the legend's entries, the colours by key, the tooltip's figures, View
as table, the CSV and the click. A chart is turned from bars to a pie and back by one word.

- Slices run clockwise from the top, in the order the series were handed in. The chart sorts nothing: a Consumer who wants the largest first hands it in first.
- **Hiding a series leaves its place in the circle empty.** The others keep their size and their share.
- **A position with no whole draws an empty ring** where its circle would stand; the Notes say why, and the tooltip over it says which value is missing.
- A slice whose edge is under two pixels long is said to be too thin to see, by count.
- A forecast's slice is paler, in the forecast's pattern.
- A donut is a pie with a hole of 0.6 of its radius.

### A pie has no axes, so what stands on one is refused

By name, where the chart is defined: a series that is no share, a second Stack or a second panel, a Reference Line, an Event Mark, a down axis, and an axis of
dates or numbers, whose positions say how far apart they are where circles say nothing of it. `ChartAxis.Categories` names a pie's positions. The axis' title is
said in the summary and heads its column in the table; no axis is there to write it on.

### Where the circles stand

All circles of a chart have one size, the largest at which every one and its name fit, in as many rows as that takes. Where that is under three lines of
text across, none is drawn and a note says to narrow the range or widen the chart.

### Labels

`pointLabels` writes the share, as on bars, with the series' name where the text asks for it. A label stands **inside its slice where the whole of it fits**, on
a tag, and beside the circle otherwise, with a line to its slice; the circle gives way for it, by no more than half its size, and a label too wide even then is left out and counted, the others keeping their places. Labels
beside a circle are moved apart, never over one another; where there is no height for all, the largest shares keep theirs and the Notes count the rest.

`stackLabels` writes a circle's total: in the hole of a donut where it fits, and under the circle's name otherwise.

### The pointer

A slice under the pointer is outlined, and the tooltip gives its value, its share and the whole's total, opening away from the circle where there is
room so that it covers no other slice. A click raises `onPointClick` with the slice's
series and the circle's position. A drag does nothing: there is no axis to narrow.

### The Chart Spec

`"round": "pie"` or `"donut"` at the top of a spec, over series with a `stack` and `"share": true`. **`x` may be left out**: each row is then a slice of one
circle, named by the stack, which is what a table of regions and amounts is. With `split` one series of the spec is a slice a value of the column.

## Rejected

- **A Series Kind of its own, whose points are the slices**, as in Excel: hiding a slice, its colour, its key, its click and its tooltip would each be made a
  second time for points, and a pie would answer them differently from the bars beside it.
- **Slices sorted by size, and the small ones added up as "Other"**: a sum the Consumer did not hand in, under a name it did not choose (ADR-0250).
- **Rings inside one another**: two wholes compared by arcs of different length. Two circles beside one another, or stretched bars, compare them.
- **A slice pulled out of the circle**: it changes no figure and misplaces the others.

## Later

A gauge, a sunburst and circles whose size is their total; a pivot chart drawn round.

*Note of 2026-12-25, [ADR-0950](./0950-a-part-stands-in-a-tree-of-names-and-is-read-by-its-area-or-its-angle.md):* the sunburst left for later here is drawn: the slices of a pie are one level of a tree, and a **Part** stands in several.

*Note of 2026-12-25, [ADR-0959](./0959-a-value-may-be-read-on-a-dial-an-arc-as-long-as-its-share-of-a-scale-that-says-its-ends.md):* the gauge left for later here is drawn: a dial a name, laid out as the circles are, or a ring of one.

*Note of 2026-12-25, [ADR-0960](./0960-the-names-of-an-axis-may-stand-around-a-middle-and-their-values-are-read-outward-on-one-scale.md):* names stand around a middle in a polar chart as well, each on a spoke of the same width with its value read outward. A slice stays a share of a whole.
