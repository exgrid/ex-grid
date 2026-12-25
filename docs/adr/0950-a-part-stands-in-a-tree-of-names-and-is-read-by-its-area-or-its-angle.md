# A Part stands in a tree of names, and is read by its area or its angle

*2026-12-25, item 31 of the list Akira asked for on 2026-12-24 ("support in principle everything the competitors' charts do"). Decided inside that request, for the user to change.*

## Context

"What is the book made of" has more than one level: asset class, then desk, then position. A pie shows one level of five parts ([ADR-0902](0902-a-pie-is-a-stack-of-shares-drawn-round-and-each-position-is-one.md)); bars that open show one level at a time ([ADR-0937](0937-a-position-opens-into-what-is-under-it-and-the-trail-above-the-plot-is-the-way-back.md)). Two
forms show every level at once, and every product compared has both. A **treemap** cuts a rectangle into rectangles, each as large as its value; it holds hundreds of parts, and with a second value read by colour it is the market map everybody knows. A **sunburst** draws the levels as rings, each
part an angle; it holds fewer, and shows the tree better.

What they commonly get quietly wrong:

- the strip that names a branch is taken out of the branch, so a part of a small branch is drawn smaller than a part of the same value in a large one, by a third and more, in a form whose only claim is that area is value;
- a negative value is drawn by its size, or dropped;
- a part without a value is dropped, and the total written over its branch is of the others;
- a click in the legend takes a branch out, and everything moves and grows;
- a name that does not fit is cut to `Micr…`, or runs over its neighbour's.

ADR-0321 decided that ExChart computes no layout: where a node lies is a column. A treemap's rectangles are no such thing. They say nothing a table could hold, as a bar's height or a slice's angle does not, and no page has them to hand in.

## Decisions

### A Part is a value and its place in a tree

A new Series Kind, **Part**: a quantity that adds up, with the names of what it is in. The chart's axis is one of names, `ChartAxis.Categories`, and **each name is a level** of the tree, outermost first: `Desk`, `Product`, `Trade`.

**A series is a branch of the first level**, Rates or Credit, with a colour, a legend entry and a click that hides it, as a slice of a pie is. Its `parts` hold a value each and a `path`, its names at the levels after the first, beside its Row Key. A part may end at a level before the last, and a series whose one part has an empty path is a part itself.

`parts` on the Chart Definition says how they are drawn, `as` a `treemap`, by default, or a `sunburst`, and what the value is, its `title`. Turning one into the other changes one word.

What a branch comes to is the sum of its parts, added up exactly. The kind declares that the values add up, as an Amount's Stack does ([ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)); a VaR's do not, and it is no Part.

### There is a whole, or nothing is drawn

- **Values of both signs make no whole** ([ADR-0901](0901-a-stack-may-be-read-in-shares-of-its-whole-and-hiding-a-series-changes-no-share.md)): 80 and −20 are not four fifths and one fifth of anything. Nothing is drawn, and the Notes say so and what to do: size by a magnitude, and colour by the value. Values that are all negative, costs, are drawn by their size and written as they are.
- **A part without a value is not drawn, and nothing it is in has a total or a share.** The others are drawn, their sizes right beside one another: a tree of hundreds nearly always lacks one, and a chart that then drew nothing would never be used. The Notes count them, and the tooltip over a branch counts those in it.
- **A part of zero has no area.** The Notes count those too, and the table holds them.
- **Hiding a series leaves its place empty.** The others keep their place, their size and their share, as a pie's do.

### As a treemap

The parts of a branch are laid in rows, the largest first, each row as near to squares as it goes (Bruls, Huizing and van Wijk's squarified treemap). A branch above the last level has a strip at its top with its name and what it comes to, where it is at least four lines of text high; a smaller one has none.

**Area is value over the whole chart, whatever stands around the parts.** The strips and the gaps are room a branch is given beside its parts' own, so that two parts of one value have one area, whichever branches they are in. The rows are chosen once, and the sizes in them are then solved for: a branch's strip is as wide as the branch, whose width is what is asked.

Only here does the chart sort. A place in a treemap has no meaning a reader could lose, and rows in any other order make slivers nobody can compare.

### As a sunburst

A ring for each level, the first innermost, round a hole that holds the total. A part is an arc as wide as its value, from the top clockwise, **in the order it was handed in**, as a pie's slices are; what is in it stands over it in the next ring. A part that ends early leaves the rings outside it empty.

### Names

A part's name is written in it where the whole of it fits, and its value under it where that does too. In a rectangle it takes as many lines as its words need; in a ring one line across or two, one along the radius, or turned to lie along the ring, which is how the widest branch of a thin ring is named. **None is cut, and no word is broken**: `Government bon-ds` is read twice. The Notes say how many parts and how many
branches have no name written, for the pointer to read.

### The colour may be a column's

`colourBy` ([ADR-0320](0320-an-ai-draws-a-chart-by-writing-a-chart-spec-that-names-data-it-never-holds.md)) colours each part by one more value: size by exposure, colour by the day's P&L. All series read one scale in bands and one key, as Profiles do ([ADR-0949](0949-a-row-read-on-several-columns-is-a-line-across-their-scales-or-a-dot-in-every-pair-of-them.md)). A part without that value is empty, with a dashed outline, and the Notes count it: no band is mixed for what nobody knows. The line between two parts is grey then, not the page's: the middle band is nearly the page's own colour, and two parts of it would be one.
**A branch is grey then**: a mean of its parts' would be a figure by a method the chart chose. With no column to colour by, a part is the colour of its series, pale enough for its name to be read on it, and a branch paler than what stands in it; in a sunburst the rings pale from the inside out.

### The pointer, the keys and the click

- The part under the pointer is outlined, and nothing else pales: the colours are what is read. The tooltip names it by its whole path, `Rates › USD › 10Y`, and gives its value, its share of the whole and its share of each branch it is in.
- Over a branch's strip or its arc the tooltip is of the branch: what it comes to, its share, and how many parts it holds.
- Left and Right go from part to part in the order they are drawn, Up and Down to the first part of the next branch ([ADR-0930](0930-a-charts-values-are-read-by-arrow-key-and-by-a-tap-as-the-pointer-reads-them.md)).
- A click on a part raises `onPointClick` and selects it ([ADR-0935](0935-the-user-selects-points-of-a-chart-by-click-and-by-a-box-and-the-page-holds-them.md)). **A click on a branch selects every part in it**, so that a Board's link from *Rates* narrows the page to Rates. A Part's Selected Point holds its place in the series as its position, as a Profile's does. Where the parts wear their series' colours the rest pale, as on every chart; where the colours are values none does, and the chosen are outlined.
- A click where nothing stands, beside the rings or in the place of a part that is hidden, lets the selection go, as ADR-0935 says of every chart.
- A drag does nothing: there is no axis to narrow. For the same reason a Board's `sync` ([ADR-0932](0932-charts-that-share-a-chart-sync-are-read-and-narrowed-together.md)) refuses such a chart, and no Sketch is drawn on one.
- When the data change, a selected part is found again by its Row Key, and one without by its names.

### In the files, the table and the summary

*View as table* and the CSV hold a part a row: a column for each level, the value, and the colour's column. The summary says the form, the levels, how many parts and what they come to, each first branch's share, and the largest part.

### The Chart Spec and `draw_board`

```json
{ "axis": { "values": "labels" },
  "parts": "treemap",
  "series": [{ "id": "mv", "name": "Market value", "kind": "part", "data": "positions",
               "levels": ["asset_class", "desk", "issuer"], "y": "market_value",
               "colour": { "column": "pnl", "scale": "diverging", "centre": 0, "adds": true } }] }
```

- `levels` names the columns, outermost first, each by name or with a `title`. The first is what a series is. One series of the kind makes the chart.
- **Rows of one path are added up into one part**, exactly, as a bar that opens is (ADR-0937), and a Note says how many rows went into how many parts. A row with no value leaves its part without one.
- **Where a part is of several rows its colour is their sum, if the spec says `"adds": true`**, and is refused otherwise by that name: a P&L adds up, and a return in per cent does not.
- An empty cell in a level stands as `(blank)`, and is no shorter path: a table has no way to say that a row ends early.

## What it refuses

By name, where the chart is defined: another kind of series beside a Part, a second panel, the right axis; a path longer than the levels; two parts of one path, and one with parts under it, each of which a reader could not tell from the other; and whatever stands on an axis, in the list ADR-0949 gives for a chart of Profiles.

## Rejected

- **A series that is the whole tree, with colours by position**, as Highcharts and ECharts have it: the legend, the colour by key across charts and the click that hides would be made a second time.
- **Parents named by key**, a row a node with its parent's: a table of leaves with a column a level is what a query gives, and a tree by keys can hold a loop.
- **A total handed in for a branch.** Two figures for one thing: where they differ, one of them is drawn and nothing says which.
- **A mean colour for a branch**, above.
- **"Other" for the small ones**: a sum nobody handed in under a name nobody chose (ADR-0902).
- **An icicle**, the sunburst unrolled: bars that open answer it with names that can be read.

## Later

Going into a branch with the Trail as the way back (ADR-0937), the chart holding what is there; how many levels are shown at once.
