# A Distribution is a box a position, that says what its whiskers reach

*Item 12 of the list the user asked for on 2026-12-24 ("in principle support what the competitors can do"). Decided inside that request, for the user to
change.*

## Context

How the days of five desks are spread, beside one another: a histogram ([ADR-0903](0903-a-numbers-axis-may-be-divided-into-bins-and-a-histogram-counts-what-each-holds.md))
shows one desk well, and five of them badly. A box plot says each in five figures: the lower quartile and the upper, which half of the values lie between, the
median, and two whiskers. Every product compared has one.

What box plots commonly get quietly wrong:

- **nobody is told what the whiskers reach.** The last value within one and a half times the box, the lowest and the highest, the 5th and the 95th percentile and the 9th and
  the 91st are all in use, and the same data has another picture in each;
- **the quartiles are computed one of nine ways**, and which is not said: Excel's own chart takes another than `QUARTILE`;
- **a box of four values looks like a box of four thousand**;
- **values past the whiskers are left out**, and nothing says that there were any;
- **five figures in the wrong order are drawn as they come**, a median outside its box.

## Decisions

### The Distribution is a Series Kind, handed in as boxes

`kind: 'distribution'` with `distribution: { whiskers, boxes }`, as a Price Range is handed in as its rows ([ADR-0300](0300-a-price-range-is-one-bar-a-row-refused-where-its-values-disagree.md)).
A box is `low`, `lowerQuartile`, `median`, `upperQuartile` and `high` at a position, and may have a `mean`, the values `beyond` its whiskers one by one, and the `count` of the
values it stands for.

- **`whiskers` says what they reach, and is required**, as an Interval's meaning is ([ADR-0303](0303-an-interval-belongs-to-a-series-and-says-what-it-means.md)):
  `the lowest and the highest value`. `quartiles` says how the quartiles were computed. The Notes say both, on every chart, once for all the series that say the same:
  `Daily P&L: a box holds the middle half of the values (QUARTILE.INC), the line in it is the median, the cross the mean, and the whiskers reach the last value within 1.5 times the box's length.`
- **A box whose figures disagree is refused** and named: a median outside the quartiles, a whisker that ends inside the box, a value beyond that is not. Two boxes at one position are,
  too. **One that lacks a figure is no box**, and the tooltip says "missing".
- **A box that stands for fewer than five values is counted in the Notes**: it is drawn from fewer figures than it shows. This is known where the boxes say their `count`.
- **Its axis does not reach zero** unless `fromZero` asks for it: a box is read by its place and not by its length from anywhere.

### How it is drawn

The box in a pale fill of the series' colour, opaque, so that no grid line runs through it, with a line around it; the median a heavy line across; the whiskers thin, each with a cap half as wide as the
box; the mean a cross; each value beyond an open circle. Told apart by shape, so it reads in print and without colour. Values beyond that stand on one device pixel are one
circle.

- **Boxes stand side by side** at a position, as Amounts do ([ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)), and take the same places and widths, beside Amounts
  too. They stand on names, numbers or dates, and on a down axis ([ADR-0753](0753-a-charts-positions-run-down-its-side-and-its-bars-lie-across.md)), where long names are read.
- **Boxes narrower than three pixels are not drawn, and the Notes count them.** Two boxes cannot be merged as two candles are ([ADR-0302](0302-past-the-plots-pixels-candles-merge-into-the-markets-own-periods.md)): the median of both is not in their
  figures. Narrow the range, or draw the quartiles as a Level's Interval, a band, which is made for many positions.
- A Reference Line runs over the boxes, an Event Mark about the series frames its whole box, whiskers and values beyond, and a logarithmic value axis takes them where every figure is above zero.

### What it says

- **The tooltip** gives the median as the value and the rest beside it: `412`, and beside it `median, box -1,204 – 2,380, whiskers -6,102 – 7,015, 3 beyond (-14,200 – 9,870), of 250 values`.
- **View as table and the CSV** have a column a figure, the lowest and the highest value and how many lie beyond where any do, and the count.
- **The summary** says the highest and the lowest median, and from where to where the values run.

### The Engine offers the arithmetic

As with bins, no option makes the chart compute. `distributionOf(groups, rule)` (`Distribution.Of`) takes the values at each position and answers the `distribution`, its `whiskers` and
`quartiles` filled in with what it did:

```ts
{ id: 'pnl', name: 'Daily P&L', kind: 'distribution',
  distribution: distributionOf(desks.map((desk, x) => ({ x, values: desk.days.map(d => d.pnl) }))) }
```

- **The quartiles are Excel's `QUARTILE.INC`**, which is what NumPy, R and SQL's `PERCENTILE_CONT` compute unless told otherwise. One method, named; a Consumer who wants another hands in the
  boxes it gives.
- **The whiskers reach the last value within one and a half times the box's length** past the quartiles, Tukey's rule and every product's default; with `whiskers: 'extremes'` the lowest and the highest value; with
  `percentiles: [5, 95]` those two. They never end inside the box: where no value lies between a quartile and the rule's reach, there is no whisker.
- Every value past them is `beyond`, none is dropped. A missing one is counted, and the Notes say how many.
- A figure between two values is rounded to fifteen digits of the larger one, so that half of 0.1 and 0.2 is 0.15, and a percentile's rank is counted in whole numbers: 249 × 0.95 is a
  hair under 236.55 to a computer, and a whisker at 63.68 was first written 63.6799999999999.

### The Chart Spec

`"kind": "distribution"` with `x` and `y`, and the rows are the values: all rows at one position are one box. With `split`, a box a value of the column side by side. `"whiskers"`:
`"extremes"`, or two percentiles, `[5, 95]`; left out, the rule above. So an AI hands in the table a query gave, and the answer tells it the rule and the medians. A Chart Source cannot thin
a distribution, whose figures need every value, and refuses it by name.

### What is refused

By name: a Stack, a share, Segments, an Interval, a Forecast Part, a function, Point Labels (a box has five values, and which one a label says would be a guess), bins, a round chart and a
heat map.

## Rejected

- **A box plot as an option on a Level**: the values at a position are many, and a Level has one.
- **`whiskers` with a default**, or a Note only the helper writes: a Consumer's own boxes are the ones nobody can check.
- **The width by the count of values**, a notch for the median's confidence: two more things to explain, and the count is said in words.
- **The values themselves over the box, scattered at random**: a dot's place across would mean nothing, and would differ at each paint. *(2026-12-25: a box may hold its values since [ADR-0947](0947-a-distribution-may-show-how-its-values-lie-as-an-outline-or-one-by-one.md), drawn as dots
  that stand aside only where they would touch, the same on every paint. Scattered at random stays rejected.)*
- **Drawing one line from the lowest to the highest where a box does not fit**: it looks like an Interval, and says nothing of the middle.

## Later

Boxes from ready-made columns in a Chart Spec, names in the order of their medians, and labels for the median. *(A violin's outline was built on 2026-12-25, [ADR-0947](0947-a-distribution-may-show-how-its-values-lie-as-an-outline-or-one-by-one.md).)*
