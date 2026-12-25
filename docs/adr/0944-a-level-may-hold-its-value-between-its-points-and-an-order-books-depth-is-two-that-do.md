# A Level may hold its value between its points, and an order book's depth is two that do

*2026-12-25, the second half of item 25 of the list Akira asked for on 2026-12-24 ("support in principle everything the competitors' charts do"). Decided inside that request, for the user to
change.*

A Level is a line joined straight from one point to the next ([ADR-0253](0253-every-series-declares-its-series-kind-and-its-drawing-follows.md)). That is what a price looked at now and then may be drawn as. It is
wrong of a level that changes at once and stays as it is in between: a policy rate, a credit limit, an inventory, a position. A line from 4.50% in March to 4.25% in September passes 4.40% in June, a rate that never was.
The products compared have the picture that is right of them, the step line (`step: 'end'` in ECharts, `curve: 'stepAfter'` in MUI X, `interpolation: { type: 'step' }` in AG Charts), and offer it as a look.

The same picture carries another in the list, the **depth of an order book**: at each price, what is bid there or higher and what is offered there or lower. Highcharts Stock and amCharts show it as an example of an area chart. To add the orders up, from the best price outwards on one side and the other, and to put each step on
the right side of its price, is easily done the wrong way round.

## Decisions

### `held` says which value stands between two points

A Level takes `held: 'following'` where each value holds until the next point, and `'preceding'` where it holds since the one before. The two words are the ones `step` has for a Rate over an interval.

- **It is said of the data and not of the look.** The tooltip, the Stacks, the shares, the Event Marks and the click then all read the value that held at a position, where a line's look would have changed the picture alone.
- **It is drawn as stairs**: a tread at each value and an upright where it changes. A Rate over an interval stays as it is, treads with nothing between them: its value is *of* the interval and jumps to the next one's, while a
  held Level really passed from one value to the other at that moment.
- **Between two of its points the tooltip gives the value and says from where**: `4.25%, held since 2026-09-17`, or `held until`. It stands, as ever, at the positions some series has a point at, so it says this beside another series.
- **Nothing is held past the last point**, nor before the first of one that holds since the point before. That the rate still stands today is likely and nobody handed it in. A page that knows writes a point for today.
- **A missing value ends the tread before it where it stands**, and the next one begins at the next point with a value: that the value became unknown is a change too.
- **A narrowed range cuts a tread at its edge**, so that a stretch with no point of its own shows the value that held over it, and the chart's summary counts it for the highest there. A joined line shows nothing there, having no value there.
- **A forecast is dashed from where its value begins to hold.** Markers, labels, the CSV and "View as table" have the points handed in and none for a corner.

### Held Levels add up wherever they stand

Levels that name a Stack ([ADR-0900](0900-levels-that-add-up-stand-on-one-another-as-areas-and-no-area-is-drawn-where-one-has-no-value.md)) lack a total where one has no point, so two desks whose limits change on different days had a total on none. Held ones have a value at every position between
their first point and their last. Their Stack is drawn in stairs whose uprights are at every change of any of them, and its total is what they held at that moment. The rest is ADR-0900's: no area where one has no value, both signs apart, and
shares of what the Stack came to there ([ADR-0901](0901-a-stack-may-be-read-in-shares-of-its-whole-and-hiding-a-series-changes-no-share.md)). A Stack holds all its Levels one way, or none: a total of one that jumps and one that slopes is refused by name.

### What cannot hold is refused

Any kind but a Level (a Rate over an interval is told that `step` says it), an axis of names, which has nothing between two of them, a function, an interpolated curve or one with segments, whose values between the points are others, and an
interval ([ADR-0303](0303-an-interval-belongs-to-a-series-and-says-what-it-means.md)), which is known at the points alone. A heat map's cell is of one position and holds nothing beyond it.

### The depth of an order book is made by a helper

`marketDepthOf(book)` (`MarketDepth.Of` in .NET) takes the bids and the asks as rows of a price and a quantity, in any order, and hands back two held Levels, the line in the middle between the best two prices, and a note. The chart adds up
nothing by itself, as with an Indicator ([ADR-0940](0940-an-indicator-is-computed-by-a-helper-the-consumer-asks-for-and-names-its-method.md)).

- **The bids hold since the point before and the asks until the next**: between two bids, what is bid at that price or higher is what the higher one says. Drawn the other way every tread is one order out.
- **Each side is a Stack of its own**, so an area from zero, and between the best two prices there is none.
- **It is added up exactly**, in the decimals handed in: a hundred orders of 0.1 are 10.
- **Rows at one price are one point. A price with nothing at it any more**, which is how an exchange says that it is gone, is no price of the book and never its best. A row with no quantity is left out and counted in the note; a negative one is
  refused, since several feeds write the side as a sign and none of them agree which.
- **`within: 0.02` leaves out what lies further than two percent from the best price of its side**, and the note says how many prices that is. Without it, one order at a tenth of the price flattens everything beside the spread. Nothing is left out unless it is asked for.
- **The note says what the heights are**, the best bid and ask, the spread, and a crossed book as crossed.

### A Chart Spec asks for both

A level in a Chart Spec takes `"held": "following"`, and one read through a Chart Source too. On an axis of numbers it takes `"depth": { "of": "bids", "within": 0.02, "where": { "column": "side", "equals": "buy" } }`, and `draw_board` with it.

- **A book is one table with a column that says the side, or two.** `where` names the rows of a side, as the ends of a span name theirs ([ADR-0908](0908-a-span-lies-between-two-values-and-is-two-marks-where-its-ends-have-names.md)). A value no row holds is said and not refused: a chart that was saved is drawn again when nothing is offered.
- **Two sides in one panel face each other**: they have the line in the middle and one note for both, and are refused two distances, by which one side would look thinner than it is. Several books in one panel are said a side at a time, since nothing says which belong together.
- **What names one row is refused** (`key`, `label`, `colour`, `tooltip`, `interval`): a point of the depth stands for every row at its price or a better one.

## Considered

- **`step` on a Level**, as the others have it: `step` says which interval a rate is *of*, and on a Level it would have been a look, with a tooltip that says "no value" beside a line that is there.
- **A kind of its own**: the numbers are a Level's, on its axis, in its Stack. How long each is known to hold is the only thing new.
- **`step: 'center'`**, a change halfway between two points: nothing changed there.
- **The last value drawn to the edge of the chart**: what a reader sees at the right edge is then the latest known value, drawn as if it were known today.
- **The depth as a kind, computed as it is drawn**: the CSV and the table would have the orders and the picture their sums.
- **`where` on any series**, not in `depth` alone: a filter is the app's, or a Board's ([ADR-0341](0341-a-board-input-declares-its-columns-and-a-source-answers-its-shape-first.md)), and a `split` already makes a series a value. A side of a book is no filter of a table but the half of it that this series is.
- **A heat map of the book over time**: is a heat map ([ADR-0906](0906-a-heat-map-reads-each-series-as-a-row-of-colours-and-says-where-a-cell-has-no-value.md)) of the app's own bins.
