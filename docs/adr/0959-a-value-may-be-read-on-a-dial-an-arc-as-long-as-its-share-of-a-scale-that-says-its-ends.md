# A value may be read on a dial, an arc as long as its share of a scale that says its ends

*2026-12-25, item 37 of the list Akira asked for on 2026-12-24 ("support in principle everything the competitors' charts do"): "how much of the limit is used". Bars laid round
one dial are half of item 38. Decided inside that request, for the user to change.*

## Context

One number against what it may reach: a limit's use, a service level, a tank. AG Charts, MUI X, Highcharts and ECharts draw a **gauge** for it, and Highcharts several values as rings of one.

A bar with a target ([ADR-0909](0909-an-amount-may-be-read-against-a-target-of-its-own-at-each-position.md)) says the same and compares better, and it is still a dial that a wall of screens is asked for. AG's
linear gauge **is** that bar, and is there already.

What dials commonly get quietly wrong:

- **a value past the scale's end is drawn at its end**, so 180 of 100 looks like 100 of 100;
- **the scale's ends are not written**, and three quarters of an arc is then three quarters of nothing;
- **each dial of a row has a scale of its own**, and the longer arc is the smaller number;
- **an arc is filled from an end that is not zero**, so its length is no share of anything;
- **a colour says good or bad**, and nothing says where it changes;
- **a value that is missing is an empty dial**, which is what zero looks like.

## Decisions

### `gauge` on the chart reads its one series on dials

`gauge: { as: 'dials' }` on the Chart Definition, over **one series of kind Amount or Level** on an axis of names. **Each name has a dial of its own**, all of one size and **on one scale**, laid out as a pie's circles are
([ADR-0902](0902-a-pie-is-a-stack-of-shares-drawn-round-and-each-position-is-one.md)). One name is the gauge everybody means.

It is a way to draw a series and not a kind of one. So the target, the table, the CSV, the Row Keys, the click and the summary are the bars', and a chart is turned from bars to dials and back by one word.

`as: 'rings'` lays **every name on one dial**, a ring each from the outermost in, on the one scale. An outer ring is longer than an inner one of the same value, so it is read by its angle, which the scale's ticks are for.

### What the arc is

- **An Amount fills its arc from zero** to its value; below zero it runs the other way from it. The scale always holds zero.
- **An Amount with a target is read as its share of it**: zero at the start, and **100% at one angle in every dial**, with a line across there as over a bar. So the dials compare, though each limit is another.
- **A Level is a place and has no length**, so its dial has a **needle's mark** at the value and no filled arc. Its scale need not hold zero, and nothing but the page can say where it begins and ends: `from` and `to` are required.

### The scale holds everything on it

It ends at a round number past the largest value, and in shares at 100% or, where one is past that, at a round share beyond. `from` and `to` ask for ends; `from` is a Level's alone, and with a target `to` is a share, 1.2 for 120% and never below 1. **They are the least the scale
holds and never cut a value off**: where one lies past them the scale goes on to a round number beyond it, and a Note names whose value it is.

**Both ends are written under the ends of the arc**, in the series' Format Code, and the ticks between them around it where every one has room. On rings they stand past the ends of the arc. Where a dial's have no room the Notes say them.

### What is written

The value stands in the middle, as large as fits, and the name over the dial. With a target the share is the large one, `84%`, and under it what it is of, `42,000 of 50,000`, in one line or in two. Shares are written as ADR-0909's are: `>99.9%` and
`>100%` where 100% would say what is not so. A name wider than its dial's room is broken in two lines between its words. On rings the name and the share or the value stand at the ring's start, in the quarter the scale leaves free, and what it is of is the tooltip's to say; the rings come nearer the middle where that makes room for a name at each.

What has no room is left out, never cut, and the Notes count it.

- **No value**: an empty track with `no value` written in it, and the Notes name them.
- **No share**, of a target that is missing, zero or below, or of an amount below zero: an empty track with the value and under it why there is no share, `no Limit` or `of 0`, and the Notes name them. A share of such a pair is no number. On rings, and in a dial too small for both, it says `no share` and not the value, which among percentages would be read as one.

### Reference Lines stand on the scale

A value of the chart's own ([ADR-0814](0814-a-chart-draws-the-lines-its-values-are-read-against-and-says-each-ones-name-and-value.md)) is a line across every dial, and a band an arc in its tone along the outside of the track. With a target they are shares, as in a Stack of
shares: a warning at 0.8 is 80% of each limit. There is no margin for a label, so **the Notes say each one's name and value**. The scale reaches them, as an axis does.

**The arc keeps its series' colour.** Whether it is past a line is seen against the band beside it, whose tone the page chose, and is said in words. The chart does not know whether more is better.

### The pointer, the keys and the click

The tooltip over a dial or a ring is the bar's: the name, the series, its value and `84% of Limit 50,000`. The arrow keys go along the names, and up and down a row of dials. A click chooses the one point, and one
where nothing stands lets the selection go. A drag does nothing, and a Board's `sync` refuses such a chart, as with every chart that stands along no axis.

### The Chart Spec and `draw_board`

```json
{ "axis": { "values": "labels" },
  "gauge": "dials",
  "series": [{ "id": "use", "name": "Exposure", "kind": "amount", "data": "desks", "x": "desk", "y": "exposure", "target": { "name": "Limit", "column": "limit" } }] }
```

`"gauge"` is `"dials"`, `"rings"`, or an object of `as`, `from` and `to`. **`x` may be left out** where the table is one row: the dial is then named by the series.

## What it refuses

By name, where the chart is defined: a second series, a kind that is neither, positions that are no names or stand in groups, a stack, bins, a second panel, the right axis, an Interval, a Forecast Part, Point Labels, segments, a marker, a colour or
a size read from a column, an axis that runs down, opens, has a Navigator or a Crosshair, an axis break, an Event Mark, a Reference Line at a position, `from` on an Amount, a Level without both ends, and ends that are not in order.

## Rejected

- **A scale of its own for each dial.** The arcs of a row are compared whether or not they can be. A Consumer who wants it draws a chart each.
- **A needle for an Amount**: it hides that the length is the value, and covers the number in the middle.
- **The arc in the colour of the band its value lies in**: two dials a hair apart are red and green, and the reader is told the judgement and not the number.
- **Rounded ends, which reach past the value** by half the ring's width, and an arc cut into blocks, which rounds it.
- **A shadowed or glossy face**: nothing on it is data.

## Later

A second series on the same dials, such as last year's as a thinner ring; several targets a dial.
