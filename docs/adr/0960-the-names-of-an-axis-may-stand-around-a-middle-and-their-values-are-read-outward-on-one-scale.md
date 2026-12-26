# The names of an axis may stand around a middle, and their values are read outward on one scale

*2026-12-25, item 38 of the list Akira asked for on 2026-12-24 ("support in principle everything the competitors' charts do"): "several ratings compared in one shape", a radar chart, and bars standing in a circle.
Decided inside that request, for the user to change.*

## Context

A **radar chart** gives each name a spoke and joins a series' values into a closed shape: a fund's return, risk, liquidity, cost and governance beside another's. A **radial column chart** stands a bar at each spoke, for names that go round:
the hours of a day, the months, the points of a compass. AG Charts, Highcharts, ECharts and Kendo draw both; ECharts and Highcharts call the plane *polar*.

Both are read less exactly than the same values along an axis, and are asked for all the same: a profile of ratings is known by its shape, and what comes round again has no first and last.

What they commonly get quietly wrong:

- **each spoke has a scale of its own**, so a shape says nothing but how the scales were chosen;
- **the middle is not zero**, and nothing says so: a shape three times as large is a tenth more;
- **a missing value is drawn at the middle**, or skipped by a line from the one before it to the one after;
- **the rings are circles while the lines between spokes are straight**, so two equal values are joined by a line that dips below their ring;
- **a bar widens as it goes out**, as a slice does, so that twice the value is four times the ink;
- **the filled shape is read by its area**, which changes when the names change places.

## Decisions

### `polar` on the chart stands its names around a middle

`polar: {}` on the Chart Definition, over an axis of names. The first name stands at the top and the others follow clockwise, evenly. It is a way to draw series and no kind of one, as a gauge is
([ADR-0959](0959-a-value-may-be-read-on-a-dial-an-arc-as-long-as-its-share-of-a-scale-that-says-its-ends.md)): the table, the CSV, the Row Keys, the click and what the chart answers are those of the same series along an axis, and one word turns the chart
from one to the other. The kind says what is drawn:

- **Levels are shapes**: a point on each spoke, joined to its neighbours by straight lines, the last to the first. This is the radar chart.
- **Amounts are bars**, from zero outward along the spokes, beside or on top of one another as they are along an axis ([ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)).

A chart has one or the other. Lines through bars around a middle cross them at every angle.

### One scale for every spoke, and its rings say it

Every spoke has the same scale, so that a value is as far out on one as on another. **Each round number of it has a ring, with the number written beside it**, and the scale is read in as few steps as leave room for every number. Columns of different units are no radar: Profiles draw a scale for each
([ADR-0949](0949-a-row-read-on-several-columns-is-a-line-across-their-scales-or-a-dot-in-every-pair-of-them.md)), and ratings are given as ratings.

- It holds zero, and **the middle is zero**, or the lowest round number below the values where some are below zero; the ring at zero is then drawn stronger.
- `to` says where it ends, as 5 for ratings out of five: without it the outer ring is a round number past the largest value, and a chart of threes would look like full marks. `from` says where it begins, for Levels alone, and a Note then says **what the middle is**.
- Both are the least it holds. Where a value lies past one, the scale goes on to a round number and a Note names whose it is, as on a dial.

**Rings are drawn as the marks are read.** Around shapes they are straight from spoke to spoke, so a line between two equal values lies along the ring. Around bars they are circles.

### A bar is as wide at its end as at its foot

A bar around a middle is a bar: **its area is its value**, and one twice as large has twice the ink. So it does not widen as a slice does, and the bars stand on a ring of their own, a little way out from the middle, where all of them have room side by side.
That ring's number is written within it, so that it covers the foot of none.
Below zero it goes in from the ring at zero.

### What is missing is not drawn, and no line runs over it

A shape **stops at the spokes on either side of a missing value** and is open there, its fill left out, and the Notes name whose it is. A bar that is missing is no bar. Nothing stands at the middle but a value that is what the middle says.

Fewer than three names make no shape: the points and the line between them are drawn, and a Note says so.

### Filled only where it is asked for

`fill: true` fills each shape faintly, so that one of several is told apart where they cross. It is off by default, because the area of a shape is no figure: it changes with the order of the names.

### Names stand outside the rings

Each stands beside its spoke, level and in up to three lines where it is long, over no other name, over no ring's number and inside the chart, as the names of a chord diagram do ([ADR-0953](0953-a-chord-diagram-draws-flows-both-ways-around-a-ring-of-names.md)).
What has no room is left out whole, and the Notes count it.

A Reference Line of values is a ring, and a band what lies between two; the Notes say each one's name and value, there being no margin for a label.

### The pointer, the keys and the click

The pointer reads **the name whose spoke it is nearest to, and every series there**, as along an axis; the point or the bar nearest to it is outlined, and a click chooses that one. Where it is on a line, a point or a bar and not merely nearest to one, that
series stands out and the others are paled ([ADR-0931](0931-the-series-the-user-points-at-stands-out-from-the-others.md)); a shape is not followed by its inside, which others share. The left and right keys go around, from the last name on to the first, and up and
down from series to series at one name, outward and inward. A drag chooses and narrows nothing, and a Board's `sync` refuses such a chart, as with every chart that stands along no axis.

### The Chart Spec and `draw_board`

```json
{ "axis": { "values": "labels" },
  "polar": { "to": 5, "fill": true },
  "series": [{ "id": "scores", "name": "Score", "kind": "level", "data": "ratings", "x": "criterion", "y": "score", "split": "fund" }] }
```

`"polar"` is an object of `fill`, `from` and `to`, and may be empty. The answer to the model gives the scale, what the middle is and every series' values by name; past eight names, the highest and the lowest of each. `draw_board` says how many of the names have room, as it does of names along an axis.

## What it refuses

By name, where the chart is defined: a kind that is neither, Levels beside Amounts, positions that are no names or stand in groups, a second panel, the right axis, a Stack of Levels or of shares, bars back to back, a target, an Interval, a Forecast Part, Point Labels, an
interpolation, a value held between points, segments, a colour or a size read from a column, `fromZero: false` (say `from`), an axis that runs down, opens, has a Navigator or a Crosshair, an axis break, an Event Mark, a Reference Line at a position, `fill` or
`from` over Amounts, and ends that are not in order.

## Rejected

- **A scale for each spoke**, as ECharts' indicators have. It is what makes a radar chart say whatever its author wants.
- **Bars that widen as slices do** (a rose, or Nightingale's chart), read by their radius: they overstate what is large. By their area they are true and cannot be read against a ring.
- **Bars laid round a middle, each on a ring of its own**: a gauge's rings draw them.
- **Smoothed shapes**: a curve between two names is a value nobody has ([ADR-0253](0253-every-series-declares-its-series-kind-and-its-drawing-follows.md)).
- **A default fill.**

## Later

Values written beside the points; where the first name stands; dates and years around a middle; a wind rose, whose Stacks are bands of speed.
