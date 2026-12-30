# ExGrid

A tabular UI component for Blazor. The goal is Excel-like operability, packaged so it can be
reused as a screen component inside line-of-business applications.

The name follows the `ag-grid` convention — **the prefix states the product's claim**. Where
`ag` stated "AGnostic" (framework independence), `Ex` states **Excel-like operability**. Naming
a premise instead, as `ko-grid` (Knockout) and `ng-grid` (Angular) did, ages with the premise.

## Language

### The products

**ExGrid**:
A grid whose main purpose is to **show** large numbers of rows quickly. The data is owned
elsewhere; the grid only reflects it. Virtual scrolling, pinned columns, sorting, filtering and
aggregation are its territory. **This is the one that is specified.**
_Avoid_: DataGrid (fine as a common noun, but the product is ExGrid), table, list, list view

**ExSheet**:
A grid whose main purpose is to reproduce Excel's **editing** behaviour, for general use rather
than for one screen's data. It holds a **Sheet** — cells addressed `A1`, their **Entries**, and
a formula engine that computes their **Values** — and it is drawn by ExGrid, as that grid's
**Consumer**: ExSheet holds and computes, ExGrid paints and reports. It may have a fill handle,
row/column insertion and deletion, and **Formulas**. **Being specified** ([ADR-0046](./docs/adr/0046-exsheet-is-a-general-purpose-sheet-drawn-by-exgrid-as-its-consumer.md)).
_Avoid_: spreadsheet, worksheet, and **Sheet**, which names what ExSheet holds, not the product

**ExPivot**:
Excel's PivotTable inside the application. The Consumer gives it a **Pivot Source** over the
**Source Records** and declares their **Pivot Fields**; the user places Pivot Fields into **Areas**
through the **Field List** to define the **Pivot Report**. It is drawn by ExGrid, as that grid's
**Consumer**: ExPivot holds the **Pivot Layout** and supplies the report, ExGrid paints and reports.
**Decided** with the user, 2026-09-30
([ADR-0059](./docs/adr/0059-expivot-is-a-pivot-table-drawn-by-exgrid-as-its-consumer.md)); local and
server reports follow the same meaning
([ADR-0151](./docs/adr/0151-server-pivots-send-report-windows-and-share-the-local-engine.md)).
_Avoid_: pivot grid, OLAP grid, cube (the cube is how the engine keeps what it aggregated, not the
product), and **Pivot Report**, which names what ExPivot computes, not the product

**ExChart**:
Charts of the data an application shows in ExGrid, ExSheet or ExPivot, or hands over directly, drawn
as its own SVG. It turns a grid selection into a **Chart Definition**; analytics such as a curve's
bootstrap stay the Consumer's. **Decided** with the user, 2026-10-19
([ADR-0250](./docs/adr/0250-exchart-is-a-chart-of-the-familys-data-in-three-packages-drawn-as-its-own-svg.md)).
_Avoid_: chart grid, integrated charts (another product's name), plot (the verb, not the product)

**Chart Definition**:
What a chart is of, in the data's terms: its series, each a column at a set of Row Keys or a row
across a set of columns, and its axis. Never the selection's indices, so a sort leaves its meaning
unchanged ([ADR-0251](./docs/adr/0251-a-chart-is-defined-in-the-datas-terms-and-a-stale-gesture-is-refused.md)).
_Avoid_: chart spec, chart config

**Chart Dock**:
A Wrapper's place for charts made from a grid selection (MudBlazor's, and Mantine's and MUI's under React): a panel beside or below the grid,
never over it, with several charts as tabs
([ADR-0258](./docs/adr/0258-the-selection-bridge-follows-the-rows-it-was-made-from.md)).
_Avoid_: chart panel (a chart's panels are parts of one chart), chart window, floating chart

**Series Kind**:
What a series' numbers are — a **Level** at an instant, a **Rate over an interval**, an **Amount
per period**, an **Amount**, a **Change**, a **Price Range**, a **Distribution**, a **Span**, an **Observation** (one thing measured on
two quantities, a scatter's point), a **Profile** (one thing measured on several), a **Part** (a quantity that adds up, in a tree of names), a **Flow** (one that goes from a name to another), a **Stage** (how much got as far as a position), or a **Node** (a thing by its name, which Edges join to others) — declared by the Consumer for every series, and what decides how it is
drawn: a line only for a Level, a step for a Rate or an Amount per period, a bar from zero for an Amount and
one from where the last ended for a Change, a candle for a Price Range, a box for a Distribution, a range or a pair for a Span, an unjoined marker for an Observation, a line
across the scales of its quantities or a dot in a plot of every two for a Profile, a rectangle or an arc as large as its value for a Part, a band as wide as its value for a Flow, a bar in the middle of its lane for a Stage, a box or a dot for a Node
([ADR-0253](./docs/adr/0253-every-series-declares-its-series-kind-and-its-drawing-follows.md),
[ADR-0290](./docs/adr/0290-a-scatter-is-a-series-of-observations-each-a-row.md)).
_Avoid_: chart type (a series kind is the data's, not the drawing's), series type

**Amount**:
A Series Kind whose value belongs whole to one position: a desk's P&L, a counterparty's notional, a cash
flow on its date. It claims no interval, which is what sets it apart from an Amount per period
([ADR-0750](./docs/adr/0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)).
_Avoid_: bar series, column (a grid's), histogram (what Amounts in Bins are called on the Docs Site)

**Mirrored**:
Said of an Amount whose bars run the other way from zero while its values stay as they are: puts beside calls. A panel that has one stands **back to back**: both sides
are read by how long their bars are, on one scale, and nothing is worked out between the two
([ADR-0955](./docs/adr/0955-bars-may-stand-back-to-back-each-side-read-by-its-length.md)).
_Avoid_: negative (a value below zero, which a mirrored one is not), inverted, population pyramid (a pyramid is Stages'), butterfly, tornado (one Span an input)

**Bin**:
One of the equal stretches a chart's axis of numbers may be divided into, and what a position on such an axis stands for: an Amount there
belongs to the whole stretch, most often how many values lie in it. It holds its lower edge and not its upper one. The Consumer counts, with a
helper that says the width and the rule it came from
([ADR-0903](./docs/adr/0903-a-numbers-axis-may-be-divided-into-bins-and-a-histogram-counts-what-each-holds.md)).
_Avoid_: bucket (an Amount per period's interval, which may be longer than its neighbour), class, group

**Heat Map**:
A chart whose series are read by colour and not by height: each is a row, and each of its values a cell at its position. The colours are nine
bands from the lowest value to the highest, or on both sides of a centre, on one scale the viewer never moves. No Series Kind: its values are
Levels or Amounts ([ADR-0906](./docs/adr/0906-a-heat-map-reads-each-series-as-a-row-of-colours-and-says-where-a-cell-has-no-value.md)).
_Avoid_: heat (a surface's colour tokens), matrix (one with the same names both ways), colour scale (a sheet's conditional format)

**Ranking**:
Names in the order of a value, the largest or the smallest first, and which of them are kept: made by the Consumer, with a helper that says how
many are left out and what they come to, and never by the chart. A Pareto chart is one with its Cumulative Share
([ADR-0904](./docs/adr/0904-names-may-stand-in-the-order-of-a-value-and-a-line-may-say-how-much-of-the-whole-is-reached.md)).
_Avoid_: sort (of rows, by the Consumer's source), top N as a name for the whole of it

**Indicator**:
What a method makes of the values along an axis of dates, named by the method and its numbers: an average over the last twenty closes, Bollinger
Bands, an RSI. The Consumer asks for it, by a helper or in a Chart Spec; the chart draws it as the series it comes back as, and never computes one
([ADR-0940](./docs/adr/0940-an-indicator-is-computed-by-a-helper-the-consumer-asks-for-and-names-its-method.md)).
_Avoid_: study, overlay (the grid's word), technical analysis, signal (that is a MACD's own average, and advice elsewhere)

**Cumulative Share**:
At each position, the part of the whole that it and the ones before it come to. The whole is every value, those a Ranking leaves out included; it
has none where a value is missing or values lie on both sides of zero.
_Avoid_: running total (an amount, where this is a share), share alone (a Stack's, of its own position)

**Stack**:
Amounts, or Levels, of one panel that name the same stack and are drawn on top of one another at each position, the
Amounts as bars and the Levels as areas, positive values up from zero and negative ones down from it. To name one is
to say that the values add up. Its **total** is exact, and a Stack that lacks a value has none; one of Levels is not drawn there.
One may be drawn in **shares**, each value as the part it is of what the whole Stack comes to, its hidden series included,
and those shares **round**: a circle a position, as a pie or a donut, each series a slice of it (a surface's Slice is another thing)
([ADR-0750](./docs/adr/0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md),
[ADR-0900](./docs/adr/0900-levels-that-add-up-stand-on-one-another-as-areas-and-no-area-is-drawn-where-one-has-no-value.md),
[ADR-0901](./docs/adr/0901-a-stack-may-be-read-in-shares-of-its-whole-and-hiding-a-series-changes-no-share.md),
[ADR-0902](./docs/adr/0902-a-pie-is-a-stack-of-shares-drawn-round-and-each-position-is-one.md)).
_Avoid_: stacked chart (a panel holds several stacks), group (the bars side by side at a position), area series (an area says
how a Level is drawn, not what it is)

**Change**:
A Series Kind whose value is what its position adds to the ones before it: a step of a P&L explain, or a desk on
the way to the firm's figure. An Amount is what a position holds
([ADR-0751](./docs/adr/0751-a-change-is-a-step-of-a-walk-from-one-total-to-the-next.md)).
_Avoid_: waterfall (in this trade the order in which a deal pays; the Docs Site says it for whoever looks for the
chart), delta (a sensitivity), bridge (the selection bridge)

**Walk**:
Where a series of Changes has come to, position by position. It starts at zero, and goes on from a **total**, which the
Consumer hands in and the chart draws as it is, saying so where the Changes do not come to it. A **sum** is a total the
chart adds up itself, exactly
([ADR-0751](./docs/adr/0751-a-change-is-a-step-of-a-walk-from-one-total-to-the-next.md)).
_Avoid_: running total, cumulative series

**Down axis**:
A chart's axis of positions drawn down its left side instead of across its foot, so that an Amount's bars lie
across and each name stands beside its bar; the panels then stand side by side
([ADR-0753](./docs/adr/0753-a-charts-positions-run-down-its-side-and-its-bars-lie-across.md)).
_Avoid_: horizontal chart, inverted, transposed

**Axis group**:
Neighbouring positions of a chart's labels axis that share an outer name, as the countries of one region do. The name is
said once, under a line as long as they are, or beside it on a Down axis; anywhere a position is named alone it is named with
its groups, `North America / Canada`
([ADR-0755](./docs/adr/0755-a-position-may-stand-in-groups-whose-names-are-said-once-under-them.md)).
_Avoid_: tier, multi-level category (Excel's), parent label; Row Group (a grid's)

**Fitted line**:
A Level series the Consumer computed from an Observation series by a named method, drawn over the
fitted points' range only, whose method and coefficients are a line of the Notes. ExChart fits
nothing on its own; its fit helpers are the Consumer computing
([ADR-0291](./docs/adr/0291-a-fitted-line-is-the-consumers-and-says-its-method-and-coefficients.md)).
_Avoid_: trendline (Excel's, which reaches the plot's edges), regression line (names one method)

**Price Range**:
A Series Kind whose row is one period's open, high, low and close, and optionally its volume, drawn as
a candle (or a High-Low-Close bar with no open column). A row whose values disagree is refused, never
drawn or repaired. A **rising** candle closes above its own open, and is hollow; a **falling** one is
filled ([ADR-0300](./docs/adr/0300-a-price-range-is-one-bar-a-row-refused-where-its-values-disagree.md)).
_Avoid_: OHLC chart, stock chart (a kind is the data's, not the drawing's), up/down bars

**Distribution**:
A Series Kind that holds many values at one position as five figures: the lower quartile and the upper, the median between them, and how far two
**whiskers** reach. It always says what its whiskers reach. Values past them are **beyond**, and drawn one by one
([ADR-0907](./docs/adr/0907-a-distribution-is-a-box-a-position-that-says-what-its-whiskers-reach.md)).
_Avoid_: box plot in the API (a kind is the data's, not the drawing's), outlier (a judgement; the chart says only where the value lies), error bar

**Outline** (of a box):
How densely the values of a **Distribution**'s box lie, drawn as a shape that is wider where more of them are close together. It is an estimate: it says how it was made, and
ends at the lowest and the highest value ([ADR-0947](./docs/adr/0947-a-distribution-may-show-how-its-values-lie-as-an-outline-or-one-by-one.md)).
_Avoid_: violin in the API (the drawing's name, not the data's), KDE, curve, envelope

**Dot** (of a box):
One value of a **Distribution**'s box, drawn at its own height, and aside only where it would touch another. Never placed at random
([ADR-0947](./docs/adr/0947-a-distribution-may-show-how-its-values-lie-as-an-outline-or-one-by-one.md)).
_Avoid_: jitter, swarm in the API, point (a Series' value at a position), marker (an Observation's)

**Span**:
A Series Kind that holds two values at one position and draws what lies between them. Without names it is a **range**, from the lower value to
the higher; where its two ends have names, one quantity at two moments or as planned and as it came, it is a **pair**, and either may be the larger
([ADR-0908](./docs/adr/0908-a-span-lies-between-two-values-and-is-two-marks-where-its-ends-have-names.md)).
_Avoid_: range bar or dumbbell in the API (a kind is the data's, not the drawing's), Interval (that is drawn about a value and says how sure it is), floating bar

**Profile**:
A Series Kind whose row is one thing measured on several quantities, a trade's delta, vega, days to expiry and rating, each read on a scale of
its own. The chart's axis names the quantities, its **columns**; the row is a line across their scales, or a dot in a plot of every two of them, a
**matrix**. It stands at no position: what a selection names is the row
([ADR-0949](./docs/adr/0949-a-row-read-on-several-columns-is-a-line-across-their-scales-or-a-dot-in-every-pair-of-them.md)).
_Avoid_: parallel coordinates, scatter matrix, splom in the API (a kind is the data's, not the drawing's), dimension (a column, as in a grid), exposure profile (a curve over time, whose Series Kind is a Level)

**Part**:
A Series Kind whose value is a quantity that adds up with the others to one whole, and whose place is a path of names in a tree: a market value by asset
class, desk and issuer. The chart's axis names the **levels**, outermost first; a series is a **branch** of the first level, and what a branch comes to is the
sum of its parts. Drawn as a **treemap**, rectangles within rectangles, or as a **sunburst**, a ring a level
([ADR-0950](./docs/adr/0950-a-part-stands-in-a-tree-of-names-and-is-read-by-its-area-or-its-angle.md)).
_Avoid_: leaf, node in the API (a Node is a thing Edges join to others, and adds up to nothing), segment (a stretch of a line), slice (a pie's), Stack (parts at one position of an axis)

**Flow**:
A Series Kind whose value is a quantity that adds up and goes from one place to another: revenue into costs, notional from a region to a desk. The places are the
names of the chart's axis, its **Nodes**, which stand in **columns**: one after the last that flows into it, or the axis' groups. What comes into a Node and what goes
out of it are two sums, and may differ. Drawn as a **Sankey diagram**, a band as wide as its value
([ADR-0951](./docs/adr/0951-a-flow-runs-from-one-node-to-another-as-wide-as-its-value.md)), or, where flows run both ways, as a **chord diagram**: the Nodes are arcs of a ring, in the
axis' own order, and a flow is a **ribbon** across it with an arrow where it arrives ([ADR-0953](./docs/adr/0953-a-chord-diagram-draws-flows-both-ways-around-a-ring-of-names.md)).
_Avoid_: sankey in the API as a kind (a kind is the data's, not the drawing's; it is a form of one), link (two views of a Board), edge (what joins two Nodes of an organization chart or a network, which has no value), cash flow (an Amount on its date)

**Stage**:
A Series Kind whose value is how much of something got as far as its position, in the order the steps are taken: quotes asked for, quoted, traded, settled. What was
traded is counted at every Stage up to there, so the values of Stages do not add up. Each is read by its share of the Stage before. Drawn as a **funnel**, the first at
the top, or as a **pyramid**, the first at the foot, a bar as wide as its value
([ADR-0952](./docs/adr/0952-a-stage-is-what-got-that-far-a-bar-as-wide-as-its-value-with-its-share-of-the-one-before.md)).
_Avoid_: funnel in the API but for the form (a kind is the data's, not the drawing's), step (how a Rate over an interval is drawn), phase, conversion rate (say the share of the Stage before)

**Gauge**:
A way to read one series of Amounts or a Level on **dials**, one for each name of the axis, or on **rings** of one dial. An Amount is an arc from zero as long as its
value, or as its share of its target where it has one; a Level is a needle. All its dials are on one scale, whose ends are written and which no value lies past
([ADR-0959](./docs/adr/0959-a-value-may-be-read-on-a-dial-an-arc-as-long-as-its-share-of-a-scale-that-says-its-ends.md)).
_Avoid_: speedometer, meter, a kind of series (it is how one is drawn), bullet chart for it (a bar against its target), progress ring

**Polar Chart**:
A way to draw a chart whose names stand around a middle, clockwise from the top, a **spoke** for each, with every value read outward on one scale that all the spokes share and
whose round numbers are **rings**. Its Levels are shapes, one a series, which is a radar chart; its Amounts are bars that stand on a ring of their own
([ADR-0960](./docs/adr/0960-the-names-of-an-axis-may-stand-around-a-middle-and-their-values-are-read-outward-on-one-scale.md)).
_Avoid_: spider chart, web chart, rose (its slices widen, and bars here do not), a kind of series (it is how one is drawn), an axis a name (columns of different units are Profiles)

**Task**:
Something that runs from one moment to another in a **row** of its name, or a **milestone**, which is a moment: a step of a project, a job in the night. A Series Kind whose series holds them. One that has no
end yet says so. A **link** says that one begins when another has ended, and holds, does not hold, or is not known to. The Consumer's dates are what is drawn: the chart plans nothing
([ADR-0962](./docs/adr/0962-a-task-runs-from-one-moment-to-another-in-a-row-of-its-own-name-and-says-where-it-has-no-end.md)).
_Avoid_: activity, event (that is an Event Mark, which has no length and no row), dependency in the API, lane, resource, x-range, Gantt in the API (it is what a chart of Tasks with links is called)

**Map Chart**:
A way to draw a chart whose names stand on a map: each at the **Map Outline** of exactly its name, the borders of a region, or at the **Map Place** of its name, a longitude and a latitude,
both handed in by the Consumer. Its Level colours the region on one scale, and its Amount is a disc whose area is its value. What the chart has no name for is **ground**, drawn pale and read by nothing
([ADR-0961](./docs/adr/0961-names-may-stand-on-a-map-as-regions-coloured-by-a-level-and-discs-as-large-as-an-amount.md)).
_Avoid_: choropleth and bubble map in the API (the Series Kind says which it is), geo chart, base map, topology, marker, a kind of series (it is how one is drawn), background for the ground (that is the page's)

**Node**:
A Series Kind for things that are known by their names and joined to one another: people, companies, counterparties. A Node may have a second line and a value of
its own, and stands at no position: the chart finds its place, the same one for the same data. What joins two of them is an **Edge**, of whichever series they are,
with a text at the most. Drawn as a **tree**, from the one above to those under it, each a box, or as a **network**, each a dot with its name beside it and an Edge
an arrow where the Consumer says that it has a direction
([ADR-0954](./docs/adr/0954-a-node-is-a-name-that-edges-join-to-others-and-the-chart-places-it-in-a-tree-or-a-network.md)). The names a Flow runs between are called its
Nodes too; those are the axis' own. An Observation's edges join marks whose places are columns.
_Avoid_: vertex, employee or person in the API (a kind is the data's, not one use's), parent and child (say the one above and those under), relation, link (two views of a Board), graph (a chart), force layout (nothing moves)

**Held Level**:
A Level whose value stays as it is from one point to the next, until the next one or since the one before, and changes at once: a policy rate, a
limit, an inventory. It has a value between its points and is drawn as stairs; beyond its last point nothing is known of it
([ADR-0944](./docs/adr/0944-a-level-may-hold-its-value-between-its-points-and-an-order-books-depth-is-two-that-do.md)).
_Avoid_: step line (how it is drawn, not what it is), forward fill, Rate over an interval (whose value is of the interval and not at each moment of it)

**Market Depth**:
What is bid in an order book at each price or higher, and offered at each price or lower, added up from the best price of its side. A helper makes
it, or a Chart Spec asks for a side by name, as two Held Levels
([ADR-0944](./docs/adr/0944-a-level-may-hold-its-value-between-its-points-and-an-order-books-depth-is-two-that-do.md)).
_Avoid_: order book (the orders, before they are added up), liquidity, volume (what was traded)

**Price Form**:
Another way to draw the same price that leaves out part of what each day did: averaged candles (Heikin-Ashi), bricks (Renko), or columns of X and
O (Point and Figure). A helper makes it, or a Chart Spec asks for it by name, and its name and Note say how
([ADR-0943](./docs/adr/0943-averaged-candles-bricks-and-columns-are-made-by-a-helper-and-stand-in-whole-boxes.md)).
_Avoid_: chart type, transformation, smoothed candles

**Box**:
The set size a price must move for Renko to add a brick, or Point and Figure an X or an O. A row in boxes is a **run**: one or more of them, all
one way ([ADR-0943](./docs/adr/0943-averaged-candles-bricks-and-columns-are-made-by-a-helper-and-stand-in-whole-boxes.md)).
_Avoid_: brick size, tick (the smallest move a market quotes, and an axis' own), block. A Box Plot's box is another thing

**Packed axis**:
A Dates axis the Consumer declares to give each row of a Price Range one evenly spaced slot, skipping
the days nobody traded; its title says so. The default is calendar time
([ADR-0301](./docs/adr/0301-candles-stand-on-calendar-time-unless-the-consumer-packs-the-sessions.md)).
_Avoid_: text axis (Excel's name, which says nothing about time), session axis

**Clock**:
How finely the positions of a Dates axis are said: by the day, the minute, the second or the millisecond, whichever is the
coarsest that tells every position of the chart's series whole. The chart finds it, and nobody sets it
([ADR-0816](./docs/adr/0816-a-dates-axis-holds-the-time-of-day-and-names-each-day-once-under-its-times.md)).
_Avoid_: resolution, granularity, precision, frequency; time axis (there is one Dates axis, with times or without)

**Merged candle**:
Consecutive candles drawn as one of the market's own periods (from a minute, an hour and a day to a year) —
first open, highest high, lowest low, last close, summed volume — when the plot has too few pixels for
each; the axis title and the tooltip say so
([ADR-0302](./docs/adr/0302-past-the-plots-pixels-candles-merge-into-the-markets-own-periods.md)).
_Avoid_: grouping, resampling, aggregation (none says the period is the market's own)

**Interval**:
A lower and an upper bound the Consumer hands in for the points of a Level or an Observation, with a
required **meaning** (`95% CI`, `±1σ`, `Bid–Ask`), drawn as whiskers or a band. ExChart computes no
width ([ADR-0303](./docs/adr/0303-an-interval-belongs-to-a-series-and-says-what-it-means.md)).
_Avoid_: error bar (it assumes an error; a bid–ask is not one), confidence band (one meaning among
several)

**Thinning**:
Keeping, for each device pixel across the plot, a series' first, last, minimum and maximum point,
when it has more points than pixels. Files carry every point; a tooltip on a thinned pixel says its
range ([ADR-0254](./docs/adr/0254-past-the-plots-pixels-a-series-is-thinned-to-its-minimum-and-maximum.md)).
_Avoid_: sampling, downsampling (both suggest points are dropped silently)

**Appearance Keys**:
The three keys a series' look is chosen by — a **colour key**, a **line-style key** and a **marker
key** — each mapped to a slot of Visual Tokens, so the same key looks the same in every panel and
keeps its look when another series is hidden
([ADR-0256](./docs/adr/0256-a-series-look-is-chosen-by-three-appearance-keys.md)).
_Avoid_: colour index, series colour (a colour is never a series' property, only its key's slot)

**Interpolated series**:
A series the Consumer declares to be values computed between quotes rather than quoted, drawn as a
line paired with its quotes' markers, optionally in **Segments** that name the method over each range
and whether it is extrapolated. ExChart never computes it on its own; the Consumer may compute it
with an **Interpolation Helper**
([ADR-0257](./docs/adr/0257-notes-and-interpolated-series-are-the-consumers-said-as-such.md)).
_Avoid_: smoothed series, fitted series

**Forecast Part**:
A range of a series' positions whose values the Consumer expects rather than measured, with a required
**meaning** (`Forecast`, `Estimate`, `Budget`): the line changes its pattern there, bars are paler, and the
tooltip, the Notes and the files say the meaning. ExChart forecasts nothing
([ADR-0812](./docs/adr/0812-a-series-says-which-of-its-values-are-forecast-and-the-line-changes-there.md)).
_Avoid_: projection, extrapolation (a method's reach beyond its quotes, a Segment's), scenario (a Split's)

**Point Label**:
A text a series writes on the chart beside a point it names, its first, last, highest or lowest drawn, or
all of them: the value as the tooltip writes it, after the series' name or the point's own where asked.
None lies over another or over another point's mark, and the Notes count those left out
([ADR-0813](./docs/adr/0813-a-series-writes-its-values-beside-the-points-it-names-and-says-what-it-could-not.md)).
A bar's stands past its end, or inside it on a tag; a Stack writes its total past its own
([ADR-0817](./docs/adr/0817-a-bar-carries-its-value-past-its-end-or-inside-it-and-a-stack-says-what-it-comes-to.md)).
_Avoid_: data label, annotation, callout; label alone, where an axis' or a Chart Spec's `label` column could be meant

**Reference Line**:
A line a chart's values are read against, at one value, or a band between two or on one side of one, with a
required name that says what it is (`Limit`, `Target`, `Quarter 3`). It stands on a panel's value axis or on the axis
of the positions, is no series, and is said in the Notes where the chart does not show it
([ADR-0814](./docs/adr/0814-a-chart-draws-the-lines-its-values-are-read-against-and-says-each-ones-name-and-value.md)).
_Avoid_: plot line, plot band, cross line, strip line, threshold; Reference alone, which is a formula's

**Axis Break**:
A stretch of a vertical axis that a chart leaves out, so that a value far from the others leaves those readable: asked for by the Consumer, who writes its ends
or has the chart find the widest stretch nothing stands in. One scale runs on past it, a torn band cuts all that passes through, and the Notes say it; one with a value inside
is not drawn ([ADR-0945](./docs/adr/0945-a-vertical-axis-may-leave-a-stretch-out-and-the-chart-says-which.md)).
_Avoid_: scale break, broken axis; gap (a value that is missing); packed axis, which leaves out positions with no session

**Target** (of a chart's bars):
What each bar of an Amount is read against at its own position, such as each desk's limit or each month's budget, with a required name that says
which. It is drawn as a line across the bar, is no series, and is never a judgement: the chart says above and below, not good and bad
([ADR-0909](./docs/adr/0909-an-amount-may-be-read-against-a-target-of-its-own-at-each-position.md)). One value for every bar is a **Reference Line**.
_Avoid_: goal, comparative measure, bullet in the API (that is the drawing's)

**Event Mark**:
Something that happened at a position of a chart, a date, a number or a category: a required short name (`Rate cut`)
and a text that says more, read under the pointer. Its name stands in a strip above the plots, its line runs down
through them, or ends at the point or the bar of the one series it names. It is no series, and the Notes count the names the strip
had no room for
([ADR-0815](./docs/adr/0815-a-chart-names-what-happened-in-a-strip-of-its-own-and-counts-the-names-it-had-no-room-for.md)).
_Avoid_: flag, annotation, callout, marker (a point's shape), note (a line under the chart); event alone, where a browser's or a component's could be meant

**Interpolation Helper**:
A general interpolation method in `ExChart.Engine.Interpolation` — linear, bilinear, natural cubic
spline, linear on triangles — that a Consumer calls explicitly; its result names its method, which the
chart shows, and has no value outside its points. The chart never calls one
([ADR-0257](./docs/adr/0257-notes-and-interpolated-series-are-the-consumers-said-as-such.md)).
_Avoid_: smoothing, fitting, extrapolation

**Surface**:
A 3D chart of x values × y values × a table of z, drawn with a hole wherever a value is missing; it may
arrive as a function z(x, y) or with interpolated values marked, naming the method, or as the
Consumer's own **Triangle Mesh**, drawn as its triangles. A click on a grid line, or on a node of a mesh,
draws its **Slice** — a smile or a term structure — as a 2D chart beside it. Its **Colour Bar** says
which colour is which value; with a **Centre** its colours diverge from that value alike on both sides
([ADR-0274](./docs/adr/0274-a-3d-surface-takes-a-grid-and-is-turned-zoomed-and-sliced.md),
[ADR-0310](./docs/adr/0310-a-surface-shows-its-colour-bar-and-its-colours-may-diverge-from-a-centre.md),
[ADR-0311](./docs/adr/0311-a-consumers-triangle-mesh-is-drawn-as-its-own-triangles.md)).
_Avoid_: mesh for a grid (a mesh is the Consumer's triangles), heatmap, legend for the Colour Bar

**Contour Map**:
A Surface seen flat, from straight above: its two axes across and up, a **Contour** (a line through every
place that has one value, which is written on it) at each round value, and one colour between two of them.
The viewer turns to it and back; it is not another chart
([ADR-0948](./docs/adr/0948-a-surface-may-be-read-flat-as-a-contour-map-between-round-values.md)).
_Avoid_: Heat Map (a grid of cells, nothing between them), isoline, level (a Series Kind) for a Contour's value

**Chart Filters**:
What the user narrows a chart to without changing its Chart Definition: the series shown, the x range,
and a declared axis' mode. Each change is raised to the Consumer and taken back as a parameter, held
in the data's terms; the chart keeps no View State
([ADR-0272](./docs/adr/0272-a-chart-holds-no-view-state-it-raises-what-the-user-changed.md)).
_Avoid_: chart settings, zoom state

**Selected Point**:
A point of a chart the user chose, by a click, a key or a box drawn over the plot: its series, its
position and, where it has one, its Row Key, never a pixel or a mark. The Consumer holds them and
hands them back, and what is not selected is drawn paler
([ADR-0935](./docs/adr/0935-the-user-selects-points-of-a-chart-by-click-and-by-a-box-and-the-page-holds-them.md)).
_Avoid_: Selection (a grid's cells), highlighted point (what the pointer is on), brush

**Trail**:
The names gone into on a chart whose positions open into what is under them, outermost first, written
above the plot as the way back: `All › Americas › Rates`. The Consumer holds them, as what was *opened*,
and answers with the bars that are there
([ADR-0937](./docs/adr/0937-a-position-opens-into-what-is-under-it-and-the-trail-above-the-plot-is-the-way-back.md)).
_Avoid_: breadcrumb, drill-down (a pivot's Show Details)

**Chart Sync**:
What a page makes once and hands to each chart that belongs together: a position read on one is read on
the others, and a range narrowed on one narrows them all, each found by its date, number or name. It is a
thing handed over, never a name two charts happen to share
([ADR-0932](./docs/adr/0932-charts-that-share-a-chart-sync-are-read-and-narrowed-together.md)).
_Avoid_: chart group, syncId, linked charts (a Board's link narrows by values)

**Chart Period**:
A stretch of time counted back from the end of a chart's data, such as `3 months` or `year to date`. As a
range it moves on with the data, where two dates stay; over dates a chart may offer a button for each
([ADR-0939](./docs/adr/0939-a-range-may-be-a-period-counted-back-from-the-end-of-the-data-and-an-axis-of-dates-offers-buttons-for-it.md)).
_Avoid_: date preset, range selector, time window

**Followed Series**:
The series a user follows among the others of its panel, by its legend entry, by what the pointer is on or by the
keys: the others are pale while it is followed
([ADR-0931](./docs/adr/0931-the-series-the-user-points-at-stands-out-from-the-others.md)).
_Avoid_: highlighted series, active series, Selected Point (what is chosen, and stays)

**Sketch**:
What is drawn on a chart by hand: a line, an arrow, a level, an area, a measure, a note. It stands at positions and
values of the data, never at pixels, and on an axis of names at a name; the Consumer holds the list and hands it back
([ADR-0942](./docs/adr/0942-the-user-draws-on-a-chart-in-the-datas-terms-and-the-page-holds-what-was-drawn.md)). The user draws one, or an AI
in a Chart Spec, whose Sketches the user may change and take off
([ADR-0966](./docs/adr/0966-an-ai-draws-on-a-chart-and-is-told-what-the-user-drew.md)). A line the page declares is a Reference Line.
_Avoid_: annotation, drawing object, overlay (the grid's word), shape

**Crosshair**:
The lines through the place the pointer or the keys read in a chart, with what that place is worth written in a box on
each axis: a height to the pixel, a value or a position read as it is
([ADR-0818](./docs/adr/0818-a-crosshair-writes-the-pointers-place-on-the-axes-as-finely-as-a-pixel-tells-it.md)).
_Avoid_: guide (the line at the position alone, which every chart has), Reference Line (which the data or the page sets), cursor

**Chart Update**:
What came for a chart since it was made: points by series, and the first position still held. It makes another
chart of the one it is put into, which goes on where that one was, with the drag the user holds
([ADR-0938](./docs/adr/0938-a-chart-takes-what-came-since-and-marks-it-until-the-next.md)).
_Avoid_: append, transaction, patch, refresh

**Update Mark**:
The pale outline over what the last Chart Update brought or changed, in its series' own colour. It stands until the
chart changes again
([ADR-0938](./docs/adr/0938-a-chart-takes-what-came-since-and-marks-it-until-the-next.md)).
_Avoid_: flash, blink, highlight

**Motion** (of a chart):
The marks of a chart on their way from the values they had to those they have, where the page asks for it. Each frame
is a chart of values between the two on the axes the chart now has, and everything written is already what it now says
([ADR-0963](./docs/adr/0963-a-chart-moves-from-what-it-said-to-what-it-says-only-where-the-page-asks-and-nothing-written-moves.md)).
_Avoid_: transition, tween, animation effect

**Navigator**:
The strip under a chart's plots that shows the whole of it drawn small, with a frame round the range the plots
show. The frame is moved and stretched to change that range
([ADR-0934](./docs/adr/0934-a-navigator-under-the-plots-shows-the-whole-and-the-window-on-it.md)).
_Avoid_: mini chart, data zoom, brush, overview, scrollbar

**Chart Spec**:
A chart said in JSON, as an AI writes it: the Data Handles and columns it reads, each series' Series
Kind, and its Notes, against a published schema with a version. It holds no data; a Reference Line's value
or an Event Mark may be written in it, which the chart then says. One that cannot be drawn is refused with a sentence naming where and why
([ADR-0320](./docs/adr/0320-an-ai-draws-a-chart-by-writing-a-chart-spec-that-names-data-it-never-holds.md)).
_Avoid_: chart config, chart JSON

**Split**:
A Chart Spec's naming of the column whose values each make a series of their own, so a long table, a row
a date and desk, draws a line a desk. Each value's series keeps the value as its colour key
([ADR-0811](./docs/adr/0811-a-chart-spec-splits-a-long-table-into-a-series-a-value-and-names-a-series-look.md)).
_Avoid_: legend column, group by (nothing is aggregated), breakdown

**Data Handle**:
The name a host's capability gives a Snapshot it made, which a Chart Spec names instead of its values
([ADR-0320](./docs/adr/0320-an-ai-draws-a-chart-by-writing-a-chart-spec-that-names-data-it-never-holds.md)).
_Avoid_: dataset id, reference

**Board**:
JSON an AI writes once and a workflow runs without AI: views of the family (grids, pivots, charts,
Figure Views, sheets) laid out in rows and columns, the links that narrow one by another's selection, and the outputs it
hands on when the user confirms. Drawn by ExBoard, which never rewrites it
([ADR-0340](./docs/adr/0340-an-ai-composes-a-board-once-and-a-workflow-reuses-it-without-ai.md)).
_Avoid_: dashboard, layout, page

**Figure View**:
A Board's view of one figure, large: an Aggregation of one column over the rows it keeps, or one
divided by another, with the figures it is compared with, their differences and a small line of its history
([ADR-0760](./docs/adr/0760-a-board-shows-one-figure-large-with-what-it-is-compared-with.md)).
_Avoid_: KPI, card, tile, metric, scorecard

**Board Input**:
A name a Board gives its data, with each column's name and type, bound by the workflow at run time to
a source whose shape is checked against it
([ADR-0341](./docs/adr/0341-a-board-input-declares-its-columns-and-a-source-answers-its-shape-first.md)).
_Avoid_: parameter, dataset

**Computed Column**:
A column a Board Input, or a user of a grid, computes from the others by a formula over the row, with a name and a type
like a declared column's, though no source ever holds it. A grid's are the Consumer's to hold: the grid asks for one, and
the Consumer declares it. The text is Excel's structured reference, `=[@pnl]/[@notional]`,
narrower than a sheet's **Formula**; a value it needs that is missing, or a divisor of zero, makes it Blank
([ADR-0802](./docs/adr/0802-a-board-input-computes-columns-from-its-own-by-a-formula-over-the-row.md),
[ADR-0894](./docs/adr/0894-a-user-adds-a-computed-column-to-a-grid-and-the-consumer-holds-it.md)).
_Avoid_: calculated column, derived column, calculated field (a pivot's, over sums)

**Entered Column**:
A column of a Board Input that no source holds and the user fills in on a grid, each value kept by the key that
names its row and beside the data, which is never edited. It may start as another column's value, and may
take only the choices its declaration lists
([ADR-0806](./docs/adr/0806-a-board-input-has-columns-the-user-fills-in-kept-beside-the-data.md)).
_Avoid_: input column (a Board Input is another thing), editable column (a grid's own), annotation

**AI Column**:
An Entered Column whose cells an AI answers, row by row, from the columns it is shown, to one question the declaration asks. An answer
is kept with what the user filled in until the question or the row's values move, wears a mark, and gives way to what the user writes
([ADR-0893](./docs/adr/0893-a-column-an-ai-answers-row-by-row-is-asked-once-and-kept.md)).
_Avoid_: AI function (no Formula asks a model), generated column (a database's computed one), prompt column

**Link**:
A Board's statement that a selection in one view, or the filters of a pivot, narrow others to the rows whose
values in named columns are those of the rows selected or shown, compared as tuples, never as a list per column
([ADR-0340](./docs/adr/0340-an-ai-composes-a-board-once-and-a-workflow-reuses-it-without-ai.md),
[ADR-0884](./docs/adr/0884-a-link-may-narrow-by-a-pivots-filters-so-its-slicers-filter-the-board.md)).
The rows selected in a chart are those its Selected Points were read from
([ADR-0936](./docs/adr/0936-a-boards-link-may-start-at-a-chart-whose-selected-points-narrow-by-the-rows-they-were-read-from.md)),
or where none is, those under what was opened in it.
_Avoid_: filter link, cross-filter, master-detail

**Board Diff**:
What the user changed while a Board ran (sorts, widths, the groups opened or closed in a grid, a pivot's
layout, a chart's range and Trail, a sheet's cells, the Entered Columns' values), raised as one diff the host may lay over the Board next time
([ADR-0340](./docs/adr/0340-an-ai-composes-a-board-once-and-a-workflow-reuses-it-without-ai.md)).
_Avoid_: board state, user settings

**Cell Revision**:
A cell of a sheet on a Board that a call sent again changes, with what it held and what it holds. The answer lists them
for the application, and the user may go through them, keeping each or putting it back
([ADR-0890](./docs/adr/0890-what-an-ai-changes-of-a-sheet-is-told-marked-and-kept-or-put-back.md)).
_Avoid_: proposal, suggestion (it is drawn and counted already), audit entry

**Chart Source**:
What a chart reads a column through, from one position to another at a number of pixels, answered
already thinned, on whichever side holds the data
([ADR-0322](./docs/adr/0322-a-chart-reads-its-data-through-a-chart-source-that-thins-where-the-data-lives.md)).
_Avoid_: data provider, loader

> **How far do formulas go?** What people call "a formula" splits three ways, and **two of them
> are already possible in ExGrid**.
>
> | | ExGrid | How |
> |---|---|---|
> | Computed column (PV × FX rate converted to a reporting currency) | **Yes** | A `Column` holds a **function** that extracts the value from a row. Compute and return |
> | Total / subtotal rows | **Yes** | **Row Kind** has "total". The Consumer computes the value |
> | A user typing `=A1+B2` | **No** | Requires owning a mutable cell model and a dependency graph. **ExSheet's territory** |
>
> The third one is absent by design, not because the name overreaches — ExGrid does not own the
> data ([ADR-0001](./docs/adr/0001-consumer-pushes-the-window-grid-does-not-fetch.md)). And with
> the real Excel sitting next to it, there is no reason to reimplement a worse formula engine
> (copy round-trips with the raw value preserved,
> [ADR-0005](./docs/adr/0005-copy-refuses-rather-than-truncates.md)). ExSheet answers that sentence
> for itself — it lives inside the application, and its Formulas read the application's data
> ([ADR-0046](./docs/adr/0046-exsheet-is-a-general-purpose-sheet-drawn-by-exgrid-as-its-consumer.md)).

> The **only** grounds separating ExGrid from ExSheet are **data ownership** (reflecting
> something external versus holding it) and **whether there is a formula engine**. Virtual
> scrolling, selection, keyboard behaviour and the clipboard can be common to both. The
> rendering technique (DOM / Canvas) is not grounds for the split.
> **Neither is cell editing** — if the grid only reports the intent to edit and does not own the
> data, an editable DataGrid is not a contradiction
> ([ADR-0007](./docs/adr/0007-edits-are-an-overlay-owned-by-the-consumer.md)).
> Undo/redo likewise follows from editing, and has nothing to do with data ownership.

### Display structure

**Viewport**:
The rectangle of rows × columns the grid is actually painting. Render cost is decided by what
fits in here, not by the size of the data.
_Avoid_: visible area, visible range, window

**Stretch**:
A Viewport axis, or a chart's width, taken from the parent's box instead of declared as a number. The browser reports
the size, and the parent must have a definite size on that axis
([ADR-0028](./docs/adr/0028-geometry-is-resolved-once-density-is-only-a-preset.md),
[ADR-1022](./docs/adr/1022-a-chart-may-be-as-wide-as-its-parent-and-is-told-that-width.md)). Named
**Fill** until 2026-09-26, when that word went to Excel's gesture.
_Avoid_: Fill (that is the editing gesture), auto (that is a column width), 100%, responsive
(that is ADR-0045's "following the box")

**Layout Ceiling**:
The tallest element the browser will lay out, in CSS pixels. It is 2²⁵ px divided by the display
scale and the page zoom, so it shrinks at 150%. Above it the grid compresses its scroll height
([ADR-0053](./docs/adr/0053-the-scroll-height-is-compressed-above-the-browsers-layout-ceiling.md)).
It is reported by the browser, like the Scrollbar Gutter.
_Avoid_: max height, scroll limit (VZ-8's refusal is a different, fixed ceiling)

**Device Pixel**:
One point of the screen. How many of them a CSS pixel covers depends on the display scale and the
page zoom: one and a half at 150%, two and a quarter at 150% zoomed to 150%. Excel's lines are
counted in them, so a thin line is one Device Pixel at every scale. Each browser window has its own.
The browser reports the one of the window the grid is in when it changes, and the grid puts its column
edges on it
([ADR-0090](./docs/adr/0090-the-grid-is-told-its-device-pixel-and-puts-column-edges-on-it.md)).
_Avoid_: screen pixel, physical pixel, pixel on its own (a pixel with no qualifier is a CSS pixel)

**Scrollbar Gutter**:
How much of the declared Viewport its own scrollbars occupy. A classic scrollbar is drawn
**inside** the box the element declares and takes about 15px off that axis; an overlay scrollbar
(macOS) takes nothing. It is neither assumed nor measured — **the browser reports it when it
changes**, and the grid subtracts it before any geometry is computed
([ADR-0013](./docs/adr/0013-fixed-row-height.md),
[ADR-0021](./docs/adr/0021-javascript-is-allowlisted-not-minimised.md)). `ViewportWidth` and
`ViewportHeight` keep meaning the **outer** size.
_Avoid_: scrollbar width, padding, inset (the width is per platform and per user setting, and the
strip is not padding — it belongs to the browser)

**View State**:
The non-data settings a user has applied to a screen — column widths, column order, pinned
columns, sort order, filter conditions. **Being serialisable for external persistence is a
requirement** (the Consumer stores it as a personal setting). **Anything decided automatically
is excluded** — an Auto width is not persisted; only the intent "this column is Auto" is
([ADR-0016](./docs/adr/0016-column-width-and-overflow.md)). It is written and read as JSON through ExGrid's own entry point, each filter operand with its type
([ADR-0207](./docs/adr/0207-the-view-state-travels-as-json-through-an-entry-point-of-exgrids-own-each-operand-with-its-type.md)).
_Avoid_: layout, settings, preferences

**Saved View**:
A named View State. A user keeps several and switches between them.
_Avoid_: preset, template

### The consumer side

**Consumer**:
The application that embeds this component in a screen. The specification is driven from here.
_Avoid_: host, client (a "user" is the human beyond the Consumer)

**Row Model**:
The shape of the data the Consumer hands over as one row.
_Avoid_: record, entity, item

**Row Identity**:
The basis on which a row counts as "the same row". The grid decides whether to repaint from a
**change of identity**, not from a rewrite of contents, so when data changes the Consumer must
**return a different instance** or bump the row's version. An in-place rewrite does not reach the
screen ([ADR-0003](./docs/adr/0003-cells-are-plain-markup-by-default-not-components.md)).
_Avoid_: key, id (Row Identity is the test for sameness, not the value itself; the value that names a
row across versions is its **Row Key**)

**Row Key**:
The value the Consumer declares that tells one row from every other and stays the same when the
row's data changes. A source finds a changed or removed row by it, the grid pairs a row's next
version with the one it painted by it, and a Row Mark follows a row across versions by it. It never
says whether a row changed; Row Identity does
([ADR-0140](./docs/adr/0140-a-row-key-names-a-row-across-versions-and-the-grid-repaints-a-changed-row-in-place.md)).
_Avoid_: Row Identity (the test for sameness), id, primary key (the database's), Record Key (a
Snapshot's declared column, from which a Snapshot's rows take their Row Key)

**Vouch**:
A source's or a Consumer's promise that a Window holds no Row Key twice. A bundled source vouches
because it refuses a repeated key as each change comes; a Consumer that pushes its Window vouches
by declaring it. The grid then does not walk the whole Window for a repeat, and still checks the
rows it paints ([ADR-0141](./docs/adr/0141-exgrids-bundled-sources-take-live-data-by-row-key-on-expivots-rules.md)).
_Avoid_: guarantee, trust, validate (that is an Edit Verdict's)

**Placeholder**:
A row not yet painted with real data. Two reasons, one mechanism — waiting for data from the
Consumer, and deliberate skipping during fast scrolling
([ADR-0004](./docs/adr/0004-cap-the-cells-touched-per-frame.md)).
_Avoid_: skeleton, loading row, dummy row

**Range Request**:
The notification the grid raises to say "I need rows in this range". The grid does not wait, and
does not fetch anything itself. Data arrives when the Consumer hands over a new Window
([ADR-0001](./docs/adr/0001-consumer-pushes-the-window-grid-does-not-fetch.md)).
_Avoid_: fetch, request, load

**Range Request Margin**:
How many rows short of the Window's edge the grid raises its Range Request, while the rows on screen
are still held. It is 0 by default, which waits until they are not. The request still names the rows
on screen ([ADR-0183](./docs/adr/0183-the-grid-may-ask-for-rows-before-the-viewport-runs-out-of-them.md)).
_Avoid_: row buffer, prefetch distance, lookahead

**Window**:
The contiguous block of rows the Consumer pushes in. Taken wider than the Viewport
(read-ahead). With a pager, one page is the Window — **paging only changes what drives Range
Requests** ([ADR-0015](./docs/adr/0015-paging-is-another-driver-for-range-requests.md)).
_Avoid_: page, chunk, batch

**Row Sequence Version**:
A version identifying the **order** of rows — not their values. The Consumer pushes it, and
**selection is cleared when it changes**. It is not bumped when only values change within the
same set of rows, so selection survives the frequent kind of update
([ADR-0011](./docs/adr/0011-selection-is-rectangles-in-index-space-and-is-dropped-on-reorder.md)).
_Avoid_: data version, generation (this names the order only)

**Paint**:
What the grid's rows show between two renders that change it — another Source, another order, other
row instances or other columns make a new paint — named on the Viewport, so that a gesture (a key, a
paste, a press on an Action or a mark) says which paint it was taken against. The grid judges the
gesture against that paint, never against what it holds when the gesture arrives, which on a circuit
is a round trip later
([ADR-0142](./docs/adr/0142-a-write-lands-as-the-user-entered-it-and-a-change-under-the-editor-is-told.md),
[ADR-0011](./docs/adr/0011-selection-is-rectangles-in-index-space-and-is-dropped-on-reorder.md)).
_Avoid_: frame (the browser's), render (a render that paints the same is the same paint), snapshot

**Grid Source**:
The bundled convenience layer that sits on top of the push interface. It wraps an in-memory
array (`GridSource.From`) or a server query (`GridSource.Fetch`) and takes over holding the
Window and answering Range Requests.
**`GridSource.From` is also the reference implementation of Filter and Sort semantics** — it
defines whether `contains` is case-sensitive and whether nulls sort first or last, and
server-side implementations match it.
_Avoid_: data provider, repository, feed, data source (which suggests the grid pulls)

**Export Table**:
What a file is written from: columns, each with a header and a value, and every row of a result in its order. It is plain
data that knows neither the grid it was made from nor the format it leaves in: a CSV and an `.xlsx` are written from one
([ADR-1004](./docs/adr/1004-a-table-leaves-the-grid-as-csv-or-xlsx-by-functions-the-application-calls-over-its-own-source.md)).
_Avoid_: table (alone, where a Linked Table or an Excel Table could be meant), report (ExPivot's), dump, print view

**Snapshot**:
An immutable copy of the Consumer's tabular data at one version, which the Ex family's bundled
sources read. A change to the data is a new Snapshot, never a rewrite of this one. ExPivot's bundled
Pivot Source aggregates one; ExGrid's and ExSheet's bundled sources may read one, each adopting it
by an ADR of its own.
_Avoid_: DataTable, DataSet (.NET's own types), data frame, table (a Linked Table is ExSheet's),
pivot cache (Excel's word, for a pivot's alone)

**Schema**:
How a delimited text file or an `.xlsx` worksheet is read into a Snapshot: each column's header, kind
and format and the strings that count as a Blank, and the file's encoding and separator, or the cells
that hold the records. It is declared, never guessed; one suggested from a file's first rows is used
only once the user has confirmed it
([ADR-0064](./docs/adr/0064-the-snapshot-is-the-familys-immutable-data-held-in-columns.md),
[ADR-1002](./docs/adr/1002-an-xlsx-worksheet-is-read-into-a-snapshot-under-a-schema-as-a-csv-is.md)).
_Avoid_: import settings, mapping, dialect, type inference (there is none)

**Culture Table**:
The number and date conventions of each Held Culture, as .NET gave them on one named version of ICU,
generated once and read by the C# engines and the Script Cores alike. It is written again only on
purpose, and its diff is a change in what the family shows
([ADR-0510](./docs/adr/0510-a-held-cultures-conventions-are-read-from-the-familys-culture-table-not-from-the-machine.md)).
_Avoid_: locale data, CLDR data (the table is one reading of it), culture cache

**Held Culture**:
A culture the Culture Table has an entry for. It is read by its name: what a number, a currency amount,
a percentage, a date and a time are written with comes from the table, whatever the machine's ICU, the
browser's `Intl` or the culture object given holds, and from the Culture Conventions its name carries
where it carries some. Any other culture's conventions are the machine's.
_Avoid_: supported culture (a culture that is not held still works under C#, as the machine has it),
pinned culture, built-in culture

**Culture Conventions**:
A Consumer's own number and date conventions for a Held Culture: data in the Culture Table's shape that
holds only the members to change. They travel in the culture's name, a BCP 47 tag whose private-use
part holds them, so every reader of the culture reads them or refuses the name
([ADR-0511](./docs/adr/0511-a-held-culture-takes-a-consumers-own-conventions-and-carries-them-in-its-name.md)).
_Avoid_: culture override, custom culture (.NET's word for one registered with the system), locale
settings, format options

**Change Batch**:
The records added, the records changed and the keys removed since one version of the data, applied
as one to make the next: a Snapshot's next Snapshot, by Record Key, or a bundled Grid Source's next
rows, by Row Key. A server's Pivot Source, which holds no records, is told the records its data lost
and gained between two Source Versions instead, each with its values. A component shows the version
before it or the one after it, never a batch half applied
([ADR-0141](./docs/adr/0141-exgrids-bundled-sources-take-live-data-by-row-key-on-expivots-rules.md),
[ADR-0370](./docs/adr/0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md)).
_Avoid_: delta (a risk measure here — rate delta, credit delta), diff, patch, transaction

**Record Key**:
The declared column whose value tells one record of a Snapshot from every other. A
Change Batch changes and removes records by it, and two records under one key are refused.
_Avoid_: Row Identity (the grid's test for sameness), Row Key (the Consumer's value over its rows),
id, primary key (the database's)

**Query**:
The whole of what the grid asks for — which range, under which Filter, under which Sort. Being
serialisable is a requirement
([ADR-0002](./docs/adr/0002-filters-are-a-serializable-model-not-linq-expressions.md)).
_Avoid_: request, criteria, conditions

### Filtering

**Filter**:
A structured model of `{column, operator, value}` combined with AND/OR. The condition is that
the grid understands it well enough to render UI for it. Anything the model cannot express goes
alongside as an **Opaque Filter**.
_Avoid_: predicate, narrowing

**Search**:
The part of the Filter that looks across columns: a text whose every word must be in the displayed text of one of the
columns it names. It hides rows, as the rest of the Filter does, and is combined with the columns' own conditions
([ADR-0852](./docs/adr/0852-a-search-is-a-part-of-the-filter-that-looks-across-the-columns-shown.md)).
_Avoid_: quick filter, global filter, Find (that hides nothing)

**Search Box**:
The band above the header with one field, whose text is the Filter's Search.
_Avoid_: search bar, toolbar

**Filter Row**:
The row of fields under the header, one for each column that can be filtered, each holding that column's condition as a line of text
([ADR-0853](./docs/adr/0853-the-filter-row-holds-each-columns-condition-as-a-line-of-text.md)).
_Avoid_: floating filter, header filter, quick filter

**Period**:
A run of days named by where today stands in it, "this month" or "the last 30 days", as a condition on a column of dates
([ADR-0854](./docs/adr/0854-a-period-is-a-name-for-bounds-the-grid-writes.md)). The condition is its first and last days; the name is what
keeps them today's.
_Avoid_: relative date, dynamic filter, date range

**Group of Conditions**:
Conditions on any columns joined by And or by Or, which may hold groups of its own: the part of the Filter that says "A, and either B or C"
([ADR-0855](./docs/adr/0855-conditions-across-columns-are-one-tree-in-the-filter.md)).
_Avoid_: advanced filter, expression, query, row group (that gathers rows)

**Filter Builder**:
The band above the header that says the Group of Conditions in force, and the panel its button opens to put one together.
_Avoid_: query builder, advanced filter panel

**Column Choice**:
A column the user can show or hide, shown now or not, as the Consumer names it to the grid ([ADR-0856](./docs/adr/0856-the-column-panel-shows-hides-and-orders-every-column-in-one-place.md)).
_Avoid_: available column, column definition (that is the column itself)

**Column Panel**:
The panel that lists every Column Choice, to show, hide and order the columns, and answers once.
_Avoid_: column chooser, tool panel, sidebar

**Opaque Filter**:
A condition only the Consumer understands. The grid renders no UI for it and passes it straight
through.
_Avoid_: custom filter (confusable with grid-rendered custom UI)

**Filter UI Mode**:
Whether a column's filter can offer a list of values, only conditions, or both. **Declared by
the Consumer in the column definition** — only the Consumer knows the cardinality
([ADR-0009](./docs/adr/0009-filter-panel-contract.md)).
_Avoid_: filter kind, filter type

**Blank**:
The absence of a value as Filter and Sort see it — the Column's value accessor returned null.
Excel's word. A Blank matches only `IsBlank` (and an `In` list that explicitly contains it),
and sorts last in both directions
([ADR-0023](./docs/adr/0023-filter-and-sort-semantics-of-the-reference-implementation.md)).
An empty string is a value, not a Blank.
_Avoid_: null (implementation word, not user-facing), empty (an empty string is a value)

### Rendering and interaction

**Chrome**:
The parts of the grid's own UI that can be substituted — the filter panel, the column menu, the
Context Menu, the cell editor, the cell's message, the loading indicator. **It renders and calls
back; it does not decide meaning**
(which operators exist, and what a filter means, are the core's). Substituting it does not change
behaviour. Each of those places is a **Chrome seam**: the core owns its frame — where it appears,
how it opens and closes — and hands the Chrome the contents to draw. One seam, ExSheet's **Format
Cells**, leaves its frame to the Chrome ([ADR-0071](./docs/adr/0071-a-sheets-cell-format-is-document-data-painted-on-white-paper.md)).
_Avoid_: skin (appearance only is a **Theme**, a term of its own below), template

**Inner Popup**:
A popup that a Chrome seam's contents open for themselves and that their design system draws
outside the grid — a select's list of options, a date picker's calendar. It closes before the
popover that holds it, and with it
([ADR-0039](./docs/adr/0039-a-popover-takes-the-keyboard-and-may-hold-popups-of-its-own.md)).
The grid's own popovers are never one.
_Avoid_: nested popover, portal (a mechanism, not the thing)

**Theme**:
The appearance of one instance — the values of its Visual Tokens. It travels entirely in CSS,
set on any element wrapping the instance root, and never through C#: a palette edit or a
dark/light switch costs no render
([ADR-0027](./docs/adr/0027-appearance-travels-in-css-geometry-travels-in-csharp.md)).
Distinct from Chrome — Chrome renders behavioural UI and calls back; a Theme only colours what
is already painted.
_Avoid_: skin, style, look and feel

**Wrapper**:
A package that adapts one design system to the presentation contract: it maps the system's
palette to a Theme, its density words onto Density, supplies Cell Metrics for its font, and adds
the system's outer chrome around the instance root. It owns no geometry, no DOM and no state
([ADR-0030](./docs/adr/0030-what-a-design-system-wrapper-owns-and-what-it-may-not-touch.md)).
A Consumer's own CSS file doing the same is a minimal Wrapper.
_Avoid_: theme package, skin, integration (ExGrid.Fluxor integrates a store and wraps nothing)

**Starter**:
A package that writes a Consumer's first application with a grid on its first page, set up as Installation says:
`ExGrid.Templates` for Blazor (`dotnet new exgrid`) and `@ex-grid/create` for React (`npm create @ex-grid`). It is not a
library: no application depends on it. It ships at the family's version and writes the family at exactly that version
([ADR-0550](./docs/adr/0550-a-starter-writes-a-first-application-and-ships-on-the-train.md)).
_Avoid_: template (for the whole package; `dotnet new` calls each application it writes a template), scaffold, boilerplate, sample (the repository's samples are its own hosts)

**Script Core**:
A product's core written in TypeScript, running in the browser: it holds the instance's state, decides
what each input means, and creates the elements inside the instance root itself, under the same DOM
contract and stylesheet as the C# code it replaces. It depends on no UI framework. ExSheet's and
ExPivot's draw through ExGrid's, as that grid's Consumer. From 0.2.0 each product's is
its only core, under React and Blazor alike
([ADR-0350](./docs/adr/0350-exgrids-core-moves-to-typescript-and-react-and-blazor-both-take-it.md),
[ADR-0370](./docs/adr/0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md)).
_Avoid_: JS grid, client grid, headless core (it owns its DOM)

**Script Function**:
A function exported from a JavaScript module the Consumer's application serves, which a .NET definition
names by its module and export so that a chart drawn by its Script Core calls it in the browser: what a
format code cannot say, or a curve to sample. It is the Consumer's code, never the product's, and is never
evaluated from a string
([ADR-0420](./docs/adr/0420-a-chart-drawn-in-the-browser-takes-format-codes-and-the-consumers-own-script-in-place-of-a-dotnet-function.md)).
_Avoid_: JS callback, formatter string, eval

**Framework Adapter**:
A package that puts a Script Core into one UI framework's component model: `@ex-grid/react` and each
product's React package, and from 0.2.0 Blazor's ExGrid, ExSheet, ExPivot, ExChart and ExBoard
themselves. It mounts
the core, hands it props, hands its events to the framework's callbacks, and fills the core's Chrome and
Template slots with the framework's components. It holds no state of the grid's, draws nothing inside
the instance root, and decides nothing
([ADR-0350](./docs/adr/0350-exgrids-core-moves-to-typescript-and-react-and-blazor-both-take-it.md)).
Distinct from a Wrapper, which adapts a design system, not a framework.
_Avoid_: binding, wrapper, port

**Shared Script**:
What the ExGrid package ships of ExGrid's Script Core and the data it reads for every Blazor Framework
Adapter on a page: each product's Blazor module imports them from it, so a page loads them once and runs
one core. It is two files, the first of which is all that a product drawing no grid loads
([ADR-1023](./docs/adr/1023-the-shared-script-is-two-files-and-offers-only-what-a-product-takes.md)). A module refuses a Shared Script it was not built
against ([ADR-0411](./docs/adr/0411-every-products-blazor-script-imports-the-core-from-one-shared-script-exgrid-ships.md)).
_Avoid_: vendor bundle, common chunk, runtime

**Late Part**:
A part of ExChart's Script Core that a page loads when a chart first asks for it: what draws a map, a Gauge or another kind whose plot is its own, what
the user draws with, what saves a file, and in Blazor a 3D surface. A Consumer names none of them. A chart that waits for one holds its room and draws
nothing, and one that does not come is said by the chart
([ADR-1024](./docs/adr/1024-a-chart-loads-what-draws-a-kind-when-one-is-first-drawn.md)).
_Avoid_: plugin, module to register (nothing is registered), lazy chart

**Engine Host**:
Where a Script Core's engine runs, asked by asynchronous messages whose answers are data: the page's
own thread or a Web Worker. The engine and the messages are the same in both, and an answer names the
version it was asked against. A server is not one: it answers an engine's questions about server data
and lays out nothing
([ADR-0370](./docs/adr/0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md)).
_Avoid_: backend, engine service, bridge

**Density**:
A named preset — Comfortable / Standard / Compact / Excel — resolving into a complete Grid
Metrics, so its numbers are consistent with each other. An explicitly passed value beats the
preset, per value; the default is Compact, which is today's numbers
([ADR-0028](./docs/adr/0028-geometry-is-resolved-once-density-is-only-a-preset.md)). No design
system's density word is the grid's: a Wrapper maps its own onto these.
_Avoid_: spacing, size, compact mode (Compact is one preset, not the concept)

**Grid Metrics**:
The single resolved geometry of an instance — row and header heights, font size, digit width,
paddings. The virtualisation arithmetic, the overlays, the editor box, Auto width and `####`
all read it, and the Geometry Tokens the DOM lays out with are emitted from it, so arithmetic
and paint cannot disagree
([ADR-0028](./docs/adr/0028-geometry-is-resolved-once-density-is-only-a-preset.md)).
_Avoid_: layout, dimensions, theme (metrics are geometry, not appearance)

**Geometry Token / Visual Token**:
The two kinds of `--ex-*` custom property. A **Geometry Token** is written inline on the
instance root from the Grid Metrics and is read-only — an inline declaration outranks any
stylesheet, and overriding one is unsupported. A **Visual Token** is only ever read by the
stylesheet, with a default, and is the whole surface a Theme sets. The metrics-bearing Visual
Tokens — font family and weight — oblige whoever sets them to supply new Cell Metrics
([ADR-0027](./docs/adr/0027-appearance-travels-in-css-geometry-travels-in-csharp.md),
[ADR-0029](./docs/adr/0029-the-presentation-surface-is-a-short-list-of-classes-and-tokens.md)).
_Avoid_: CSS variable (the mechanism, not the contract), design token (suggests a
design-system-wide vocabulary; these are one component's)

**Font Key / Measured Font**:
A **Font Key** is a font as a grid given a `font` resolves it: a size and a family. A **Measured
Font** is that font's glyph widths as the browser lays them out, measured once per Font Key and
document and shared by every grid of that document that resolves to it; a grid has one of its own, and one more for each
font its cells name ([ADR-0875](./docs/adr/0875-a-cell-may-have-a-font-of-its-own-measured-as-the-grids-is-and-its-row-grows-to-hold-it.md)). The grid's own gives it its
Cell Metrics, and is measured again only when the browser reports that a face of the family
loaded ([ADR-0630](./docs/adr/0630-the-browser-measures-each-font-once-per-document-so-a-grid-takes-any-size-and-family.md)).
With a `font`, the font family stops being a Visual Token whose setter owes the widths: the grid
writes it as a Geometry Token and measures it.
_Avoid_: font metrics (the font file's own numbers, which nothing here reads), font cache (says
where, not what)

**Primary Modifier**:
The modifier key that means "add to what is selected" — Ctrl+click adding a range, Ctrl+A
selecting everything. **Control everywhere, and Command as well on an Apple platform**; the
Meta key is the OS's own elsewhere (Win+Arrow snaps a window), so the grid does not answer to
it there. Which platform it is can only be answered by the browser, so it is asked once and
the keyboard and the mouse read the same answer
([ADR-0012](./docs/adr/0012-anchor-focus-and-keyboard-navigation.md)).
_Avoid_: Ctrl (that names one platform's key), Cmd, accel key

**Cell Editor**:
The single input floated over the cell being edited. **Never placed inside the row** — that
breaks row memoisation
([ADR-0010](./docs/adr/0010-chrome-seams-column-menu-editor-loading.md)). This is where
uncommitted text lives. Over a Wrapped Column's cell, or a text with line breaks, it holds them and is as tall
as its lines ([ADR-0879](./docs/adr/0879-the-cell-editor-holds-the-lines-of-its-text-and-alt-enter-breaks-one.md)).
_Avoid_: input, editing cell

**Column Editor**:
What a column declares about how its cells are written: a **choice** from a list, a **number**, a **date**
from a calendar ([ADR-0851](./docs/adr/0851-a-dates-editor-has-a-calendar-under-it-and-the-text-is-the-one-copy-of-the-day.md)), or a **checkbox**. It says what stands beside the Cell Editor and how its text is read, and never replaces it; a
checkbox opens no Cell Editor, since its press is the write
([ADR-0850](./docs/adr/0850-a-column-declares-the-editor-its-cells-are-written-with.md)).
_Avoid_: cell type, input type, widget, picker

**Keyboard Field**:
The unseen text field of a grid's own that holds the keyboard while a cell is selected and no edit
is open, on a grid with an editable column, so that an IME can start there. It stands over the
Focus cell; a composition in it is drawn there, and its end opens the **Cell Editor** holding the
composed text. It is the grid's one tab stop. A display-only grid has none
([ADR-0080](./docs/adr/0080-a-keyboard-field-holds-the-keyboard-so-an-ime-can-start-on-a-selected-cell.md)).
_Avoid_: hidden input, hidden textarea, proxy input

**Grid Element**:
The element of a grid that carries `role="grid"`, its totals and, on a display-only grid, the tab stop
and the Focus as `aria-activedescendant`. It has no size, and owns the header and the boxes of painted
rows by reference, so a reader of the accessibility tree meets rows and nothing else inside it. The
grid's root is the frame around it, with every listener and no role
([ADR-0610](./docs/adr/0610-the-grid-is-an-element-of-its-own-that-owns-the-rows-and-the-root-is-its-frame.md)).
_Avoid_: table element, ARIA root, grid root (the root is the frame)

**Settled Mark**:
The attribute `data-ex-settled` on a grid's root, present while every input the grid's key gate has
taken (including text in its Cell Editor, Formula Bar and Name Box) has been handled and its effect
is in the DOM: nothing held, no hand-off of the keyboard under way, no render owed, a reveal and its
repaint over. It changes at most once as a burst of input starts and once as it ends. A test, or a
Consumer's own automation, reads the grid only once it is there. It is not `aria-busy`, which a
screen reader reads
([ADR-0220](./docs/adr/0220-a-test-reads-once-the-grid-says-it-has-settled-and-a-red-is-never-settled-by-a-re-run.md)).
_Avoid_: idle flag, busy attribute, ready state

**Input Order**:
The one order in which a product instance takes its input, one input at a time: keys, presses, text
typed into a field, clicks on headings, menus and toolbars, a popover's opening and the input that
commits it. Each input gets its number as it happens, and the core takes inputs by number, never by
arrival, so an input sent at machine speed means what it means sent slowly, on either host. A draft
inside a popover is outside it until the input that commits it. Every surface that takes input, a
Consumer's Chrome included, puts its input in the order through its Chrome context
([ADR-0240](./docs/adr/0240-input-to-one-product-instance-is-taken-in-one-order.md)).
_Avoid_: event queue, input pipeline, serialised input

**Input Root**:
The outermost element of a product instance, where its Input Order is heard: a grid's root for an
ExGrid on its own, the Sheet's for an ExSheet, the pivot's for an ExPivot. A surface rendered outside
it (a Wrapper's dialog, a Field List at its Field List Place) is heard with it only while it joins it
([ADR-0240](./docs/adr/0240-input-to-one-product-instance-is-taken-in-one-order.md)).
_Avoid_: host element, container

**Input Journal**:
An instance's own record of its Input Order: each input numbered, held, released, answered or made
void, in order. It is internal, for reading a failed run, and no Consumer reads it
([ADR-0240](./docs/adr/0240-input-to-one-product-instance-is-taken-in-one-order.md) section 10).
_Avoid_: input log, trace

**Overwrite / Caret**:
The two states of cell **editing** (four modes in total, with **Interactive** and **Point**). **Overwrite** is
entered by typing straight onto a selected cell: the original value is replaced, and **the arrow
keys commit and move to the neighbouring cell**. **Caret** is entered with F2 or a double click:
the original value stays and **the arrow keys move the caret within the text**. The distinction
is Excel's, and without it "type, arrow to the next cell" does not work as continuous entry.
_Avoid_: input mode / edit mode (both read as "editing" and the distinction disappears)

**Point**:
The editing state in which the arrow keys and the mouse **point at cells for a Formula** instead
of committing: a **Reference Outline** moves over the grid and its Reference is written at the
caret. It holds only while the Consumer says the caret stands where a Reference can go; F2 switches
between it and Caret. The Selection and the Focus do not move ([ADR-0051](./docs/adr/0051-formula-entry-completion-point-mode-and-the-formula-bar.md)).
Through a **Pointing Scope**, a press on another grid that shows a Linked Table points too
([ADR-0058](./docs/adr/0058-a-formula-points-across-grids-through-a-pointing-scope.md)).
_Avoid_: reference mode, pick mode

**Reference Outline**:
The coloured outline drawn over the cells a **Reference** names, for each Reference in the Formula
being edited, while the text of that Reference wears the same colour in the Cell Editor and the
Formula Bar. It shows in every editing state while a Formula is open, not only in **Point**; the
outline Point moves is the Reference Outline of the Reference it is writing. It is gone when the
edit commits or is cancelled. A structured reference's outline is drawn over the **Linked Table**'s
column by whichever grid the Consumer shows that table in, told the colour by ExSheet
([ADR-0057](./docs/adr/0057-references-are-outlined-in-colour-while-a-formula-is-edited.md)).
Its edges and the square at each corner are its **grips**: dragged by an edge it moves its Reference, by a square it
resizes it, and the Formula's text is rewritten as it goes
([ADR-0480](./docs/adr/0480-a-reference-outline-is-dragged-by-its-edge-to-move-its-reference-and-by-a-corner-square-to-resize-it.md)).
_Avoid_: range finder (Excel's name for it; nothing is found), highlight (the word is kept out of
Selection's vocabulary), pointing outline

**Formula Bar**:
A band inside the grid's root, above the header, showing the **Name Box** and the Focus cell's
full text — the Entry on a Sheet, the full value on a display grid. It is the Cell Editor's second
surface: one uncommitted text, shown in two places ([ADR-0051](./docs/adr/0051-formula-entry-completion-point-mode-and-the-formula-bar.md)).
_Avoid_: edit bar, input bar, toolbar

**Name Box**:
The Formula Bar's field that says where the Focus is, in the Consumer's words (`D200` on a Sheet);
while a Formula is pointing, it names the pointed cell instead, as Excel does. Typing an address into
it moves the Selection there ([ADR-0051](./docs/adr/0051-formula-entry-completion-point-mode-and-the-formula-bar.md)).
_Avoid_: address bar, cell reference box

**Interactive**:
The state of being **inside** a cell. Entered with Space and left with Esc, on an Action Column
with several actions or on a Template Column. **The third mode alongside Overwrite / Caret**, and
it matches the ARIA grid pattern. **Two mechanisms, one contract**: over the grid's own actions it
is a mode the core holds — the keyboard stays on the grid, the arrows choose an action and Space
fires it; in a Template cell it is the Consumer's control holding DOM focus, taken when the core
asks and never by the core reaching in. Either way Enter never fires, and Esc leaves
([ADR-0037](./docs/adr/0037-entering-a-cell-never-reaches-into-content-the-core-did-not-render.md)).
_Avoid_: focus mode, edit mode (confusable with Caret)

**Cell State**:
The generic vocabulary the grid understands for "this cell is in an unusual state" — normal /
stale / missing / error / modified / generated. The appearance belongs to the theme; any accompanying data
(tooltip text, for instance) stays opaque and is rendered by the Consumer. **The Consumer's own
vocabulary does not enter the grid**
([ADR-0006](./docs/adr/0006-grid-owns-a-generic-cell-state-vocabulary.md)).
_Avoid_: cell status, flag, decoration

**Tone**:
What a Column's rule says a value means — positive / negative — for the theme to paint. The
value-derived half of "why a cell looks different": decided by looking at the value and declared
by the Consumer on the Column, where a Cell State cannot be derived from the value and is asked
for from outside. A tone names a meaning, never a colour; the grid paints none of its own
([ADR-0006](./docs/adr/0006-grid-owns-a-generic-cell-state-vocabulary.md)).
_Avoid_: colour, conditional formatting (that is a Sheet's **Conditional Format**, below), style

**Cell Metadata**:
Information a cell carries that is not the value itself. It affects display and decoration but is
never sorted or aggregated on. Example: an as-of stamp, where two metrics in the *same row* can
come from different batch runs, so it cannot be expressed per row.
**It is not stored on the cell; it is asked for by (row, column)** — an as-of stamp is a function
of (book × metric) and the Consumer can answer it.
_Avoid_: attribute, tag, annotation

**Change Highlight**:
A cell's mark, held for a short time, that its displayed value has just changed with the data —
never with a change of layout, sort or collapse. The Consumer says when a cell changed, as it
answers Cell Metadata; the grid paints the mark and takes it away, without animating either.
_Avoid_: flash, blink, tick (it does not animate), Mark (that is a Row Mark), Cell State (a state
lasts; this passes)

**Overflow**:
The state of a value not fitting the column width. **Text is cut with an ellipsis; numbers and
dates become `####`** — truncated text is visibly truncated, whereas a truncated number **looks
like a different, perfectly valid number**
([ADR-0016](./docs/adr/0016-column-width-and-overflow.md)).
_Avoid_: truncation, ellipsis (that names the permitted behaviour, not the state)

**Overhang**:
The part of a cell's text that stands over the empty cells beside it, as a report's title does in Excel. Only text on one
line has one, up to the next cell that holds something, and only in a grid whose Consumer says which cells hold
something, as ExSheet does. The cells under it stay empty: it is a picture, not their text
([ADR-0874](./docs/adr/0874-text-runs-over-the-empty-cells-beside-it-in-a-sheet-and-is-centred-across-a-selection.md)).
_Avoid_: overflow (that is not fitting, whatever is then shown), spill (that is a Formula's array), merged cell

**Merged Cell**:
A rectangle of two or more of a Sheet's cells that is one cell: to select, to edit, to paint. Its **first cell**, at the top left,
holds its Entry, its Cell Format and its Annotation; the others are **covered**, and hold none. A range of cells holds it whole or
not at all. To the grid it is a rectangle the Grid Source hands with its rows
([ADR-0877](./docs/adr/0877-a-sheets-merged-cells-are-one-cell-to-select-edit-and-paint-and-hold-one-entry.md)).
_Avoid_: merged range, span (what a cell of an HTML table has), master cell, slave cell, hidden cell (a covered one: hidden is what a row or
a column is)

**Prerendered**:
A grid painted before it can hear what it will hear — its rows are on screen, but a key pressed
into it would be lost: a server's prerender, and the moment after it before the grid is listening. It shows it is not ready rather than looking live
([ADR-0029](./docs/adr/0029-the-presentation-surface-is-a-short-list-of-classes-and-tokens.md),
[ADR-0033](./docs/adr/0033-the-accessibility-surface-is-owned-by-the-root-not-by-cells.md)).
_Avoid_: not interactive, static (both collide — see Flagged ambiguities)

### Editing

**Overlay**:
A sparse diff laid over an immutable base. It holds only the overridden columns and never copies
rows. Reset is **deleting the override** (the original is still in the base, so nothing needs
saving).
_Avoid_: diff, patch, change set, draft

**Editable**:
A column's declaration that a write may land in it. It gates both the Cell Editor opening and the
writes that arrive without one — a paste, or a Ctrl+Enter fill. A target covering a column that is
not Editable is refused whole, never applied in part
([ADR-0035](./docs/adr/0035-paste-and-fill-respect-the-editable-declaration.md)).
The declaration may ask the row. A cell is then Editable where its column is and its row answers
yes, and a target covering a cell that is not is refused whole in the same way
([ADR-0520](./docs/adr/0520-a-columns-editable-may-be-asked-of-the-row-and-a-write-is-judged-on-every-cell-it-covers.md)).
_Avoid_: read-only, locked, protected, disabled (**Locked** and **Protected Sheet** are a Sheet's, and
name nothing about a column)

**Edit Intent**:
The notification the grid raises when a user commits an edit — (row identity, column, new value).
The grid changes nothing itself. The screen changes when the Consumer returns new row instances.
_Avoid_: change event, commit, update

**Fill**:
Excel's gesture of writing one value, or one row or column of values, over the rest of a
selection. The keys: Ctrl+Enter writes the editor's text into every selected cell, Ctrl+D copies a
range's top row down it and Ctrl+R its left column across it; the grid assembles the values and
raises them as one paste intent, judged by the paste gate
([ADR-0035](./docs/adr/0035-paste-and-fill-respect-the-editable-declaration.md)). The fill
*handle* — the drag from the Selection's corner — raises a Fill Intent instead
([ADR-0050](./docs/adr/0050-what-exsheet-asks-of-exgrids-core.md)).
_Avoid_: copy down, autofill, stretch (that is a Viewport axis)

**Fill Intent**:
The notification the grid raises when a user drags the fill handle — the source range, the target
range, and the direction. The grid writes nothing; what a fill means is the Consumer's, and on a
Sheet a pattern ExSheet does not implement is refused rather than filled with copies
([ADR-0050](./docs/adr/0050-what-exsheet-asks-of-exgrids-core.md)).
_Avoid_: autofill, drag-fill, fill-down (Ctrl+D's fill is a paste-shaped write, not this)

**Clear Intent**:
The notification Delete raises over the Selection: these positions should hold **no value**. It
carries no value at all, which is what separates it from a paste of empty text — on an amount
column the two mean different things
([ADR-0054](./docs/adr/0054-delete-raises-a-clear-intent-not-a-paste-of-nothing.md)).
_Avoid_: delete (that is the key, and suggests removing rows), erase, empty paste

**Full Text**:
The whole of a text the grid painted cut or as `####`, shown under the cell or the header the pointer rests on. A cell's
message, the Consumer's own sentence, stands in its place
([ADR-0859](./docs/adr/0859-what-is-cut-is-read-whole-under-the-pointer-and-a-grid-with-no-rows-says-so.md)).
_Avoid_: tooltip (that names the box, which a cell's message uses too), overflow text

**Empty Message**:
What a grid with no rows says in their place where the Consumer asks for it: that there are none, or that the Filter leaves none,
with a button that clears it
([ADR-0859](./docs/adr/0859-what-is-cut-is-read-whole-under-the-pointer-and-a-grid-with-no-rows-says-so.md)).
_Avoid_: no-data overlay (an Overlay is the thin diff over the rows), placeholder (that is a row not read yet)

**Insert Rows Intent** / **Delete Rows Intent**:
The notifications that the user asked for new rows beside the Selection, or for the rows it touches to go. The grid adds and
deletes nothing: the Consumer writes its data and says what it did, and the grid moves the Focus to it
([ADR-0858](./docs/adr/0858-rows-are-added-and-deleted-by-the-consumer-and-the-grid-goes-to-them.md)).
_Avoid_: insert or delete of cells (nothing shifts), Clear Intent (that empties cells and keeps the rows)

**Unsaved Changes**:
What the user has changed in a Consumer's rows and the server has not been told yet: per row, the version the server is known
to hold beside the user's own. The source keeps them, never the grid, and live data is not among them
([ADR-0858](./docs/adr/0858-rows-are-added-and-deleted-by-the-consumer-and-the-grid-goes-to-them.md)).
_Avoid_: dirty rows, draft, batch edit (nothing is held back from the source), history (that is the order of the edits, and Undo's)

**Edit Verdict**:
The Consumer's judgement on one commit, asked by the grid at the moment of committing —
**Accept** / **Flag** (applied, painted as Error with a message) / **Reject** (the editor stays
open; Escape remains the only exit without applying) / **Discard** (the edit ends as Escape ends it, for a
Consumer that asked its user, who gave it up). A Reject judges **the value**, which is why
the place to correct it stays open and every gesture that would commit that value stops — as
against a **Refusal**, which judges the operation
([ADR-0034](./docs/adr/0034-validation-is-a-consumer-verdict-enforced-only-at-the-editor.md),
[ADR-0774](./docs/adr/0774-a-cell-button-may-stand-beside-the-focus-alone-and-a-verdict-may-end-the-edit.md)).
_Avoid_: validation result, error (that is a Cell State), refusal (that judges the operation),
Data Validation (that is a Sheet's rule, below)

**History**:
What a grid asks on Ctrl+Z and Ctrl+Y: whether there is a step to undo or redo, and to take it. The Consumer hands it over
and owns it; it is the bundled **Undo Stack** or its own store's
([ADR-0790](./docs/adr/0790-undo-is-any-history-the-consumer-hands-the-grid-and-the-grid-shows-what-a-step-put-back.md)).
_Avoid_: undo manager, command history

**Undo Stack**:
The History the library bundles: the steps taken, in the order they were done, and those undone. A step is one gesture's
writes, however many rows they reach, or one thing the Consumer did elsewhere and recorded. An ExSheet keeps one of its own
([ADR-0048](./docs/adr/0048-a-sheet-document-holds-entries-and-exsheet-holds-the-one-undo-stack.md)).
_Avoid_: undo log, transaction (nothing is held open)

**Restored**:
What the last undo or redo put back, said by the Grid Source beside the rows. The grid selects those cells, brings the
first into view and says how many there are; where the step only took rows out, it goes to where they stood. A live change
is never Restored
([ADR-0790](./docs/adr/0790-undo-is-any-history-the-consumer-hands-the-grid-and-the-grid-shows-what-a-step-put-back.md)).
_Avoid_: reverted, rolled back

**Pending Commit**:
A commit whose Edit Verdict, or whose Edit Intent's refusal, the Consumer has not answered yet. The
Cell Editor stands with the text, nothing is applied, and every input made meanwhile waits to be taken
after the answer, against what the answer left; Escape alone acts ahead of its turn and cancels it
([ADR-0380](./docs/adr/0380-a-verdict-or-a-refusal-may-be-answered-later-and-the-next-input-waits-for-it.md)).
_Avoid_: loading, validating, async edit

**Breach**:
One rule's complaint over the whole collection, not one row: its message and the cells it involves,
named by Row Key and column, wherever those rows stand. It is judged after apply, painted as Error on
every cell it names, and refused at the Consumer's own save, never at the Cell Editor, because the way
to a valid collection often passes through invalid ones
([ADR-0381](./docs/adr/0381-a-rule-over-the-whole-collection-is-judged-after-apply-and-refused-at-the-consumers-save.md)).
_Avoid_: violation (that is one row's), constraint error, conflict

**Error Count**:
How many cells wear Error, and how many of those the step to the next error cannot reach because a
Filter hides their row or their column is hidden. The grid asks whoever holds the errors, as it asks
for the step, and shows only the answer to the current question in the status line
([ADR-0381](./docs/adr/0381-a-rule-over-the-whole-collection-is-judged-after-apply-and-refused-at-the-consumers-save.md)).
_Avoid_: breach count (a Breach can span many cells), problems, issue count

**Context Menu**:
The menu a secondary click opens over the grid. Its items are Commands the core decides and the
Consumer extends, and Chrome only lays them out — the same ownership the column menu has. A
secondary click outside the Selection moves the Focus onto the cell it lands on first, so that
what a Command will act on is what the user can see
([ADR-0036](./docs/adr/0036-the-context-menu-is-the-column-menu-shape-over-a-selection.md)).
_Avoid_: right-click menu, popup menu, shortcut menu

**Edit Discard**:
Text a user typed into the Cell Editor and never committed, thrown away because the grid can no
longer place it — the order changed beneath the editor, or the row left the Window. The grid
raises the reason rather than losing it quietly, and the loss is not the user's own doing
([ADR-0011](./docs/adr/0011-selection-is-rectangles-in-index-space-and-is-dropped-on-reorder.md)).
Distinct from a **Refusal**, which stops an operation before anything is lost, and from an
**Edit Verdict**'s Reject, which keeps the text where the user can correct it.
_Avoid_: cancel (that is Escape), rollback, revert

**Refusal**:
The grid's own "no", raised on **the operation** — its target, its shape, its size — and never on
the value being written: a copy cap, a misaligned selection, a paste shape, a target covering a
column that is not Editable, a paste past its size ceiling, a clipboard the browser would not let
it write, a write whose row left the Window, whose order moved, or whose Source was replaced before it
landed
([ADR-0142](./docs/adr/0142-a-write-lands-as-the-user-entered-it-and-a-change-under-the-editor-is-told.md)). A value that changed under a write is not one: the write lands. Because a Refusal never looked at what the user typed, it stops only
the operation it named: a fill refused for covering a non-editable column leaves the editor open
and the single-cell Enter still available. Contrast an **Edit Verdict**'s Reject, which judges the
value ([ADR-0005](./docs/adr/0005-copy-refuses-rather-than-truncates.md),
[ADR-0014](./docs/adr/0014-paste-shape-rules-and-selection-count.md),
[ADR-0035](./docs/adr/0035-paste-and-fill-respect-the-editable-declaration.md)).
Not a **Refused Formula**, which is a Formula ExSheet does not answer and never an operation.
_Avoid_: rejection, validation failure, error (that is a Cell State), denial

**Overwrite Notice**:
The grid's notice that a Cell Editor commit replaced text that changed while the editor was open —
the one change a user cannot see, because the editor covers the cell. The commit lands. The notice
names the cell, the text the user saw when the editor opened and the text the commit replaced, and
Chrome words it ([ADR-0142](./docs/adr/0142-a-write-lands-as-the-user-entered-it-and-a-change-under-the-editor-is-told.md)).
_Avoid_: conflict, warning, Refusal (nothing was refused), Change Highlight (that marks a change
on screen)

**Find**:
Moving the Focus to the next cell whose displayed text matches what the user typed, searching
every row — not only the painted ones. The grid asks and the Consumer answers with a position,
as it answers for sort and filter; the grid only moves the Focus
([ADR-0055](./docs/adr/0055-find-is-asked-of-the-consumer-like-sort-and-filter.md)).
_Avoid_: search (that is the filter panel's box over the value list, or the Filter's **Search**, which hides rows), filter (that hides rows;
Find hides nothing), lookup

**Find All**:
The list of every cell a Find would stop on, with the exact count, under the find panel; a line chosen
moves the Focus there. The Consumer answers it a page at a time, never capped, and the core draws the
list; the list goes when the order moves or the search changes
([ADR-0470](./docs/adr/0470-find-all-lists-every-match-in-pages-the-consumer-answers.md)).
_Avoid_: search results (the filter panel's), find list, select all matches (Excel's Ctrl+A in the list, which is not offered)

**Replace**:
Writing a replacement over cells whose entry matches what the user typed: the current match alone, or
every match at once, all or nothing, as one undo step. In ExGrid the grid raises a request and the
Consumer performs it, as it answers Find; ExSheet answers over its cells. ExPivot has none
([ADR-0332](./docs/adr/0332-find-reaches-every-product-replace-is-a-write-asked-of-the-consumer-and-the-matches-in-view-are-marked.md)).
_Avoid_: substitute, find-and-replace (two gestures in one panel), bulk edit

**Match Mark**:
The paint on every painted cell that matches the search the find panel holds, the current match apart.
Only the cells in view are marked and nothing is counted; the grid judges them with a match function,
and a Consumer that answers Find by a rule of its own gets marks only by passing one
([ADR-0332](./docs/adr/0332-find-reaches-every-product-replace-is-a-write-asked-of-the-consumer-and-the-matches-in-view-are-marked.md)).
_Avoid_: highlight (that word is the Change Highlight's), search results

### Selection

**Selection**:
The set of cells a user has selected. Held as a **list of rectangles** whose coordinates are
**positions in the current order**, not row identities (the grid does not know identities outside
the Window). Disjoint multi-range selection is supported. **Cleared when the Row Sequence Version
changes** — a sort or filter change that leaves the visible sequence identical keeps it — **and
when the visible-column set changes** (the holder's own trigger; the version names row order only)
([ADR-0011](./docs/adr/0011-selection-is-rectangles-in-index-space-and-is-dropped-on-reorder.md)).
**Rows know nothing about it** — painting is done by an overlay, and it is never mixed into Row
Identity ([ADR-0008](./docs/adr/0008-selection-is-painted-by-an-overlay.md)).
_Avoid_: highlight, active cell (the single point inside a Selection is **Focus**)

**Focus**:
The one cell a user is on — Excel's **active cell**. Typing enters it, the Cell Editor opens on it,
the Name Box names it and the Formula Bar edits it; Enter / Tab cycling moves it within the
Selection, and **the range stays selected**. While a range is extended, the Focus is the end that
stays fixed; the end that moves is the **Extent**. It must always be visible; if it leaves the
Viewport the grid scrolls to it
([ADR-0052](./docs/adr/0052-the-focus-is-excels-active-cell-and-the-extent-is-the-moving-end.md),
which redefines ADR-0012's Focus; the implementation follows once Excel's remaining answers are in).
_Avoid_: cursor, current cell, selected cell, active cell (Excel's name for it — say Focus)

**Extent**:
The end of a range that moves while it is extended — by Shift+arrow, Shift+click, Ctrl+Shift+arrow
or a drag. The grid keeps it in view while extending, as Excel does. The fixed end is the Focus
([ADR-0052](./docs/adr/0052-the-focus-is-excels-active-cell-and-the-extent-is-the-moving-end.md)).
_Avoid_: anchor (retired), moving end, cursor

**Selection Handle**:
The control a user drags to move the Extent of a selected range while its Focus stays fixed.
It changes Selection only, never cell data. Distinct from the fill handle, which asks for Fill
([ADR-0045](./docs/adr/0045-exgrid-is-a-desktop-grid.md)).
_Avoid_: fill handle, resize handle (this changes a range, not a column's width)

**Held Selection**:
A Selection paired with the Row Sequence Version it was made under. Reconciling it
against the current version is what drops the selection on reorder — the rule lives in
this pairing, not in each holder's discipline
([ADR-0011](./docs/adr/0011-selection-is-rectangles-in-index-space-and-is-dropped-on-reorder.md)).
_Avoid_: selection snapshot, selection cache (nothing is restored from it)

**Selection Summary**:
Excel's status-bar figures over the Selection — Average, Count, Numerical Count, Min, Max and Sum —
meaning what the **Aggregations** of the same names mean. The grid asks and whoever holds the data
answers, as for **Find**; a figure is shown only as the answer to the current Selection, never a
previous one's and never a partial one
([ADR-0130](./docs/adr/0130-the-selection-summary-is-asked-of-the-consumer-like-find.md)). Distinct
from the selected-cell count, which the grid makes itself from the rectangles' areas.
_Avoid_: aggregate (ExPivot's word), status bar sum, footer, total row (a Row Kind)

**Copied Range**:
What the grid last copied, outlined with dashes for as long as the clipboard still holds it —
Excel's moving border, standing still. It goes when the clipboard changes by anything but the
grid's own copy, on Escape, when an edit opens, when the Selection would be dropped, and when a
copied cell comes to read other text than it was copied with. A browser that cannot say the
clipboard changed shows none
([ADR-0170](./docs/adr/0170-a-copy-outlines-its-range-with-dashes-while-the-clipboard-still-holds-it.md)).
_Avoid_: marquee, marching ants (they move; this does not), copy mode, cut-copy mode (Excel's
names for a state the grid does not have: its paste never reads from the outline)

**Large Copy**:
A copy of more cells than one task of the browser writes, 20,000. It is made a part at a time, so the page goes on
answering, and written without the browser's own copy event
([ADR-0980](./docs/adr/0980-a-large-copy-is-made-a-part-at-a-time-and-the-grid-says-how-far-it-has-come.md)).
_Avoid_: big copy, background copy (nothing goes on once the tab is closed), export (a file, and the Consumer's)

**Copy Notice**:
What the grid shows of a copy that is not over at once: a bar across its top edge as long as the part done, and a line
under the header that says how far the copy has come, holds the button that cancels it, and then says how many cells were
copied or why none were. It goes at the user's next input. A copy that is over at once shows none; a refused one always
does ([ADR-0980](./docs/adr/0980-a-large-copy-is-made-a-part-at-a-time-and-the-grid-says-how-far-it-has-come.md)).
_Avoid_: toast, snackbar, progress dialog

**Anchor** *(retired by ADR-0052)*:
ADR-0012's name for the fixed end of range extension. Under ADR-0052 the fixed end is the
**Focus** and the moving end is the **Extent**. It has left the code and the criteria; older ADRs
that say it mean the fixed end.
_Avoid_: using it for anything new

**Row Mark**:
A row the user has singled out for an action that follows — the checkbox beside a row.
**Distinct from Selection**: a Selection is positions in the current order and is dropped on
reorder; a Row Mark belongs to the row's identity, is **held by the Consumer**, and survives
sorting and scrolling. The grid reports the intent to mark and **asks, row by row, whether a row
is marked**; it does not hold the marks. Marking "all" from the header means every row of the
current result — after filtering — whether or not it is on screen; under a pager it marks the page
first and offers the whole result explicitly, as Ctrl+A does
([ADR-0015](./docs/adr/0015-paging-is-another-driver-for-range-requests.md)).
"All" is **the result as it stood when the header was pressed**: a row that arrives later is not
marked, and the header shows "some". Changing the filter keeps the marks, and **marks outside the
current result are always counted aloud**, never acted on silently
([ADR-0043](./docs/adr/0043-row-marks-belong-to-identity-and-are-held-by-the-consumer.md)).
_Avoid_: checked row, selected row, tick (a "selected" row is Selection's word)

**Mark Column**:
The one column per grid whose cells show and toggle **Row Marks**, and whose header marks all.
Its meaning belongs to the core, like an **Action Column**'s, and it is painted as plain markup.
Space on it applies to every selected row at once. Only Detail rows carry a mark. Not a boolean
field shown as a checkbox — that is the row's data, not a Row Mark
([ADR-0043](./docs/adr/0043-row-marks-belong-to-identity-and-are-held-by-the-consumer.md)).
_Avoid_: checkbox column, selection column

### Columns

**Column**:
A runtime object. Beyond the header's appearance it holds **how to extract the value from a
row**, the type (which decides the filter UI and the default format; a date column also says
which kind of date it holds), an optional display
format that replaces the default, and the width (`Auto | Fixed` plus `MinWidth` /
`MaxWidth`). A statically listed column and a column generated
from data (each tenor of a tenor ladder) are the same Column, not distinguished.
_Avoid_: field, column definition

**Shaped Grid**:
A grid whose Columns are built at run time from a source's shape and a grid view's spec, with no row
type of the Consumer's: a row is a position in a Snapshot, and a decimal or double column carries the
Excel format code the spec writes
([ADR-0342](./docs/adr/0342-a-grid-builds-its-columns-at-run-time-from-a-sources-shape.md)).
_Avoid_: dynamic grid, schema-less grid

**Size to fit**:
Fixing a column's width at what its header and the fetched values need at that moment, bounded by
its `MinWidth` / `MaxWidth`. It is asked for by the user, through a double-click on the column's
edge or the column menu, and **it leaves a Fixed width**, unlike Auto, which is the grid's own and
is not persisted ([ADR-0016](./docs/adr/0016-column-width-and-overflow.md)).
_Avoid_: autofit, auto-size (Excel's word, easily confused with an **Auto** width)

**Header Display**:
How every header of a grid lays out what stands beside its label: **Standard**, the menu button's band
and the sort mark's box side by side, which is the default, or **Compact**, one **Header Box** for both.
It is one choice for the grid, chosen apart from **Density**, and it changes what a header's width is
charged and nothing a header means: a click still sorts, and the same button opens the column menu. A
width somebody set is never changed by it; an Auto width takes its header's new need and keeps what its
values taught it
([ADR-0500](./docs/adr/0500-a-header-may-be-drawn-compact-with-one-box-for-the-menu-and-the-columns-state.md)).
Under either, the menu button of a column the **Filter** holds a spec for is painted as a funnel
([ADR-0501](./docs/adr/0501-a-filtered-columns-menu-button-is-a-funnel-in-the-standard-header-too.md)).
A header that has no box for it takes one while its column is filtered, and is charged for it only then
([ADR-0502](./docs/adr/0502-a-filtered-columns-header-takes-a-box-for-its-funnel-where-it-has-none.md)).
_Avoid_: compact mode, header mode, header density (Density is heights, type and padding)

**Header Box**:
In a Compact Header Display, the one box at a header's right edge, inside the cell's padding, that is
both the column menu's button and the mark of what the column holds: a ▾ for nothing, an arrow for a
Sort, a funnel for a Filter, both for both. It is always there and always the same size, so nothing
moves when the column's state or the pointer does; a press on it opens the column menu, and where there
is no menu, on the whole grid or on that column
([ADR-1030](./docs/adr/1030-a-column-may-leave-its-own-menu-out-and-a-headers-label-never-lies-over-its-box.md)), it is a mark alone
([ADR-0500](./docs/adr/0500-a-header-may-be-drawn-compact-with-one-box-for-the-menu-and-the-columns-state.md)).
The one header without it is that of a column with neither a menu nor a Sort, which takes it only while
the Filter names the column
([ADR-0502](./docs/adr/0502-a-filtered-columns-header-takes-a-box-for-its-funnel-where-it-has-none.md)).
_Avoid_: slot (a Chrome's), badge, indicator, sort button (it does not sort)

**Pinned Column**:
A column held against the Viewport's edge while the others pan under it — Excel's frozen panes.
It stands **outside virtualisation and is always painted**, so it is the landmark that survives
panning sideways, and it **costs directly**: pin enough columns and the resident cell count is
back where virtualisation found it
([ADR-0004](./docs/adr/0004-cap-the-cells-touched-per-frame.md)). Which columns are pinned is
**View State**, not a property of the Column — combined with the column order the Consumer owns,
"the leading N" expresses it, and "the trailing N" the ones held at the other edge
([ADR-0857](./docs/adr/0857-the-last-columns-can-be-pinned-at-the-viewports-right-edge.md)).
_Avoid_: frozen, sticky, locked (those name the mechanism or Excel's wording, not the state)

**Row Height**:
How tall a row stands, in CSS pixels. Every row stands at the grid's, one number the Consumer sets or the
**Density** gives, but for those the source names a height of their own for. It is declared and never
measured from what a row holds. A Sheet's is **automatic**, the Sheet's own or as tall as the wrapped text of the row, counted
and recorded nowhere, or **set by hand**, recorded in points as Excel's is
([ADR-0013](./docs/adr/0013-fixed-row-height.md),
[ADR-0870](./docs/adr/0870-a-row-may-have-a-height-of-its-own-named-by-the-source-for-the-whole-result.md)).
_Avoid_: line height (a line of text's), auto height, dynamic height

**Row Heights**:
What a Grid Source names of the rows that are not at the grid's **Row Height**: the whole result's, by
position, the rows outside the Window among them, because where a row stands is the sum of every height
above it. Immutable: the same object says that none changed
([ADR-0870](./docs/adr/0870-a-row-may-have-a-height-of-its-own-named-by-the-source-for-the-whole-result.md)).
_Avoid_: height map, size cache, offsets (the sums the grid makes of them)

**Row Panel**:
Room between a row's cells and the next row, open or closed, that the Consumer fills with what belongs to
that row: a form, a chart, a grid of its own. The Grid Source says which are open and how tall each is. It is
**not a row**: it has no position, and the count, the Selection, a copy, a paste, Find, a Sort and a Filter know
nothing of it
([ADR-0876](./docs/adr/0876-a-row-panel-is-room-under-its-row-that-the-consumer-fills-and-the-source-opens.md)).
_Avoid_: detail row (a **Detail** is an ordinary row), master and detail, expanded row, nested row

**Wrapped Column**:
A Column whose text stands on as many lines as it takes in the column's width, broken by the grid and
never by the browser, instead of on one line cut with an ellipsis. Only text wraps: a number or a date is
shown whole or as `####`
([ADR-0872](./docs/adr/0872-text-wraps-in-its-column-and-its-row-is-as-tall-as-the-lines-counted-from-the-fonts-widths.md)).
_Avoid_: multiline column, word wrap (it also breaks between words, and inside one)

**Row Fit**:
How tall a row stands to show the text of its **Wrapped Columns** whole, counted from the text and the
font's widths. The grid tells its source what to count by, and the source answers with its **Row
Heights**; a height of the row's own, one the user gave it, say, comes first
([ADR-0872](./docs/adr/0872-text-wraps-in-its-column-and-its-row-is-as-tall-as-the-lines-counted-from-the-fonts-widths.md)).
_Avoid_: auto height (it is not measured), auto-fit (Excel's command)

**Pinned Row**:
One of the result's first rows held under the header, or one of its last rows held against the Viewport's
bottom edge, while the rows between them scroll. It is **a row of the result at its position**, in index
space like any other, so the Selection, copy, paste, Find and the Cell Editor reach it as they reach the
rest; which rows are pinned is the Consumer's order and two counts, "the leading N" and "the trailing M".
Like a Pinned Column it stands outside virtualisation and costs directly. The source hands the Pinned Rows
wherever its Window stands. A totals row is pinned by being last: `GridSource.from` can put one after the
result (`trailingRows`)
([ADR-0600](./docs/adr/0600-pinned-rows-are-the-leading-and-trailing-rows-of-the-result.md)).
_Avoid_: frozen, sticky, floating, footer, summary row (the mechanism, Excel's wording, or one use of it)

**Frozen Panes**:
The first rows and first columns of a **Sheet** that stay in view while the rest scrolls, as Excel's
Freeze Panes keeps them: two counts that are **state of the Sheet**, recorded in its Sheet Document and
its `.xlsx`, set by the user's Freeze Panes and by the Consumer's handle. ExSheet shows them as the grid's
leading Pinned Rows and its Pinned Columns, unless the Consumer's own counts fix the panes
([ADR-0730](./docs/adr/0730-a-sheets-frozen-panes-are-document-data-shown-as-its-pinned-rows-and-columns.md)).
A plain grid has Pinned Rows and Pinned Columns, never Frozen Panes.
_Avoid_: frozen rows (for a plain grid's Pinned Rows), split (Excel's other, unfrozen panes, which ExSheet does not keep)

**Hidden Rows and Columns**:
The rows and columns of a **Sheet** that the user or code hid, as Excel's Hide hides them: runs of positions
that are **state of the Sheet**, recorded in its Sheet Document and its `.xlsx`. ExSheet's grid is shown the
rest, its headings keeping the Sheet's numbers and letters; a hidden cell keeps its Entry, Formulas read it,
copy and paste cross it, and SUBTOTAL 101 to 111 pass over a hidden row
([ADR-0731](./docs/adr/0731-a-sheets-hidden-rows-and-columns-are-document-data-and-the-grid-is-shown-the-rest.md)).
A row AutoFilter leaves out is filtered, not hidden.
_Avoid_: collapsed, folded (a group's, which a file marks beside its **Outline Level**), zero-height

**Outline Level**:
How many of Excel's groups (its Data tab's Group) hold a row or a column of a **Sheet**, 1 to 7. The levels, the marks
that a group is collapsed and the side a group's summary stands on are **state of the Sheet**, recorded in its Sheet
Document and its `.xlsx`, and move with their rows and columns. ExSheet carries them and draws no outline: a collapsed
group's rows are **Hidden Rows** like any other
([ADR-0820](./docs/adr/0820-an-xlsx-files-groups-of-rows-and-columns-are-carried-and-exsheet-draws-no-outline.md)).
_Avoid_: row group (a plain grid's grouped rows, which its Consumer makes), nesting depth

**Sort Level**:
One key of a **Sheet**'s sort, as a line of Excel's Sort dialog: a column of the range and an order, A to Z
or Z to A. A sort takes one or more, each ordering the rows the ones before it found equal, and rewrites
the range's rows as one step; the rows stay places, so it is ExSheet's command and never the grid's sort
([ADR-0732](./docs/adr/0732-a-sheet-sorts-as-excels-sort-command-does-rewriting-the-rows-of-a-range-as-one-step.md)).
_Avoid_: sort key (a value read from a cell), sort column (a plain grid's sorted column, the Consumer's)

**AutoFilter**:
A **Sheet**'s one filter, as Excel's: a range whose first row is its header, a **Cell Button** in each header
cell, and per column a criterion, a value list of shown texts or one or two conditions, that the engine
judges. The rows it leaves out are **filtered**, a set apart from the **Hidden Rows and Columns**; both are
**state of the Sheet**, recorded in its Sheet Document and its `.xlsx`. Rows are filtered when a criterion is
set, cleared or reapplied, never on an edit, and it is never the grid's filter
([ADR-0733](./docs/adr/0733-a-sheets-autofilter-is-document-data-and-filters-rows-the-grid-is-not-shown.md)).
_Avoid_: filter (alone, which is a plain grid's Consumer-side filter), hidden (for a row it leaves out)

**Header Group**:
A labelled rectangle over adjacent leaf columns in the tiers above the header row, declared by
**member column names** — `colspan`/`rowspan` expressiveness without a column tree. It paints, and
it is the **drag unit** for reordering (a leaf drag clamps at its group's edge); it carries no
data behaviour — no group sort, no aggregate, and the grid collapses nothing — the line Row Kind
draws for rows, on the other axis. A group the Consumer declares `expanded` draws a toggle whose press
the grid notifies; the Consumer pushes the columns that open or close
([ADR-0400](./docs/adr/0400-a-header-group-draws-a-toggle-and-notifies-and-the-consumer-holds-its-columns.md)). A column no tier covers has its leaf header stretch the full band; members no
longer adjacent, an unknown member, or a rectangle straddling the pinned boundary are refused by
name ([ADR-0032](./docs/adr/0032-tiered-headers-are-declared-rectangles-not-a-column-tree.md)).
_Avoid_: column group (no data behaviour is grouped), banded header, merged cells

**Hidden Mark**:
The mark a collapsed Header Group wears when a column it hides holds a Cell State, such as a value the
user set: painted as a cell in that state is, with the Consumer's reason as its description. It covers
the group, not a row, and the Consumer decides it; the grid does not look into a column it was not
given ([ADR-0400](./docs/adr/0400-a-header-group-draws-a-toggle-and-notifies-and-the-consumer-holds-its-columns.md)).
_Avoid_: badge, indicator, dirty flag

**Row Kind**:
What a row represents — detail / group / total. **Distinct from Cell State**: that names the
state of a value per cell, this names the role of a row. Needed to paint group rows differently
from detail rows and to decide what expands and collapses in pivot-like views
([ADR-0013](./docs/adr/0013-fixed-row-height.md)).
_Avoid_: row type, level, hierarchy (Row Kind is the role, not the depth)

**Row Group**:
The rows of a result that share a value in the column they are grouped by, gathered under a **group row**
the Consumer makes, with a subtotal row after them where it makes one. It is the **source's**, not the
grid's: `GridSource.from` makes Row Groups, orders them and holds which are open, and the grid is handed a
Window in which some rows play the Group or the Total role (**Row Kind**), draws a row's toggle where it is
told whether the row is open, and notifies a press. A closed Row Group's rows are not in the result
([ADR-0710](./docs/adr/0710-the-bundled-source-groups-its-rows-and-the-grid-still-computes-nothing.md)).
_Avoid_: outline, tree, parent and child (a group row is made, not one of the data), Header Group (columns), pivot group

**Row Tree**:
The rows of a result shown each under its **parent row**, which it names by Row Key. A parent is one of the data's own rows,
unlike a **Row Group**'s group row, and may show figures of the rows under it in place of its own. Like Row Groups it is the
**source's**: `GridSource.from` arranges the rows and holds which are open, and the grid is told of no parent and no child
([ADR-0861](./docs/adr/0861-the-bundled-source-shows-rows-as-a-tree-by-their-parents-keys.md)).
_Avoid_: tree data, nested rows, master-detail (a panel under a row), Row Group (rows that share a value)

**Group Panel**:
The band above the header that holds the columns the rows are grouped by, outermost first, each as a chip. A header dropped on it asks
to group by that column. The **Consumer** holds the list and groups the source by it; the grid only says what was asked
([ADR-0862](./docs/adr/0862-the-columns-grouped-by-stand-in-a-band-above-the-header.md)).
_Avoid_: group bar, drop zone, pivot area (**ExPivot**'s Areas make a report)

**Row Depth**:
How many rows a row stands under, 0 for the outermost, as the Consumer or the source declares it (`rowDepth`). The grid sets the
row's toggle and text in by it and tells assistive technology the level; it learns no parent and no children, and computes
nothing from it ([ADR-0860](./docs/adr/0860-a-row-says-how-deep-it-stands-and-the-grid-sets-it-in.md)).
_Avoid_: level (a group's place among the columns grouped by), indent (what is painted), hierarchy

**Held Group Row**:
The group row of an open **Row Group** kept under the header while the group's rows scroll by. It is the row itself at its
position in the result, painted there instead of where it scrolled to, so a press, the Focus and its toggle are the row's.
The source says how far each group reaches and the grid holds the row; unlike a **Pinned Row**, which rows are held changes
with the scroll offset ([ADR-0711](./docs/adr/0711-an-open-groups-row-is-held-under-the-header-while-its-rows-scroll-by.md)).
_Avoid_: sticky group, sticky row, floating group, pinned group

**Row Stripe**:
The alternate background on every second row, counted by the row's position in the whole
result — not on the screen — so a stripe stays with its row however far the Viewport scrolls.
Off unless the Consumer asks for it. Appearance only: it marks no role (that is **Row Kind**)
and no state.
_Avoid_: banded rows (a band here is an overlay rectangle — the Focus band, the hover band),
zebra, striped (MudBlazor's word, which its Wrapper maps onto this)

**Value Run**:
Rows one after another on screen that hold the same value in a column that shows repeated values once. The value stands in the
first of them in sight, and no rule is drawn between them. Appearance only: every row still holds its value, and is selected,
copied and edited by itself ([ADR-0878](./docs/adr/0878-repeated-values-in-a-column-are-shown-once-and-every-row-still-holds-its-own.md)).
_Avoid_: merged cell (a Sheet's, which is one cell), span, group (a group has a row of its own)

**Action Column**:
A column whose cells carry **declared actions**. The Consumer supplies the icon or label, but the
meaning — "pressing this fires something" — belongs to the core. **Painted as plain markup and
adds no component boundary**
([ADR-0020](./docs/adr/0020-action-and-template-columns.md)).
_Avoid_: button column, command column

**Cell Button**:
A button the Consumer declares for one value cell, which the grid draws at the cell's right edge and whose
press it notifies; the cell's text keeps out from under it. What it opens is the Consumer's, under the cell.
ExSheet's AutoFilter puts one in each cell of a table's header row. One declared for the Focus alone stands beside the
cell while the Focus is on it, over the next cell, and takes nothing from the text
([ADR-0774](./docs/adr/0774-a-cell-button-may-stand-beside-the-focus-alone-and-a-verdict-may-end-the-edit.md)): a **Data Validation**'s list opens from one
([ADR-0734](./docs/adr/0734-a-consumer-declares-a-cell-button-the-grid-draws-it-and-notifies-its-press.md)).
_Avoid_: dropdown cell, filter button (for the grid's seam)

**Cell Bar**:
A band the Consumer declares behind one cell's text, from one share of the cell's width to another, with an axis where
it wants one. The grid draws it and does not know what its length means
([ADR-0771](./docs/adr/0771-a-consumer-declares-a-bar-and-an-icon-in-a-cells-appearance-and-the-grid-draws-them.md)).
_Avoid_: data bar (that is a Sheet's **Data Bar**, below), progress bar, sparkline (that is a **Cell Sparkline**)

**Cell Icon**:
A small drawing the Consumer declares at the left of one cell's text, with the words a reader is told. The text keeps
out from under it. It is no button: a press on it is a press on the cell
([ADR-0771](./docs/adr/0771-a-consumer-declares-a-bar-and-an-icon-in-a-cells-appearance-and-the-grid-draws-them.md)).
_Avoid_: icon set (that is a Sheet's **Icon Set**, below), badge, glyph

**Cell Sparkline**:
A small chart the Consumer declares in one cell, behind its text or beside it: a line, columns, or wins and losses, of a
row's own numbers, with the words a reader is told. The grid draws it and does not know what it is of; a
function the Consumer calls makes it from numbers. A Board asks for one beside a grid's number by a column's **trend** ([ADR-0958](./docs/adr/0958-a-boards-grid-draws-a-columns-trend-beside-its-number.md))
([ADR-0956](./docs/adr/0956-a-consumer-declares-a-small-chart-in-a-cell-and-the-grid-draws-it.md)).
_Avoid_: mini chart, trend column, chart (that is ExChart's)

**Cell Colour Scale**:
What turns a Consumer's number into a cell's Fill and the text's colour that reads on it: two numbers or more, each with its
colour, and a colour between theirs for a number between them. A function the Consumer calls, not a setting of the grid's; a
Sheet's **Conditional Format** of colours is the Sheet's own
([ADR-0957](./docs/adr/0957-a-colour-scale-turns-a-consumers-number-into-a-cells-fill-and-a-text-that-reads-on-it.md)).
_Avoid_: heat map (that is a chart), gradient, colour rule

**Cell Mark**:
A small triangle the Consumer declares in one cell's top-right corner, with the words a reader is told, for a cell that has
something said about it. It takes no room from the text and is no button
([ADR-0775](./docs/adr/0775-a-consumer-declares-a-mark-in-a-cells-corner-and-the-grid-draws-it.md)).
_Avoid_: indicator, flag (that is an Edit Verdict), comment mark (a Sheet's **Annotation** is what one of them is for)

**Header Button**:
A button the Consumer declares for a column's header or a **Header Group**, which the grid draws at the header's right, in
the column menu's place, and whose press it notifies with where the header stands. What it opens is the Consumer's
([ADR-0911](./docs/adr/0911-a-consumer-declares-a-header-button-the-grid-draws-it-and-notifies-its-press.md)).
_Avoid_: column menu (that is the grid's own), filter button

**Template Column**:
A column whose cell contents the Consumer paints with arbitrary markup. It costs whatever that
markup costs — the fragment rides inside the row's own boundary rather than adding one per cell
([ADR-0020](./docs/adr/0020-action-and-template-columns.md), which predicted otherwise and records
the correction) — so it is opt-in per column. A value accessor is **still required** (sorting and
filtering need it). A control inside it that should be reachable by keyboard **focuses itself**
when the core asks
([ADR-0037](./docs/adr/0037-entering-a-cell-never-reaches-into-content-the-core-did-not-render.md)).
_Avoid_: custom column, render column

### Sheets

**Sheet**:
The grid of cells ExSheet holds, addressed by column letter and row number (`A1`) over Excel's
extent. The product is **ExSheet**; a Sheet is what it holds. Its rows and columns are places:
inserting a row changes what the rows below hold, and moves none of them ([ADR-0046](./docs/adr/0046-exsheet-is-a-general-purpose-sheet-drawn-by-exgrid-as-its-consumer.md)).
_Avoid_: worksheet, tab, spreadsheet

**Sheet Size**:
How many rows and columns the Sheets of an ExSheet hold: Excel's 1,048,576 × 16,384 unless the
Consumer gives fewer. It bounds where a cell may hold an Entry and what the user reaches, not the
address space: a Reference past it reads the empty cell it names. Nothing is held past it, and what
would put something there is refused by name ([ADR-0460](./docs/adr/0460-a-sheet-may-be-given-a-smaller-size-and-nothing-is-held-past-it.md)).
_Avoid_: extent (that is the Selection's moving end), dimensions, used range, scroll area

**Workbook**:
The ordered Sheets one ExSheet shows, with one engine and one undo stack. A Reference may reach
any Sheet of it (`Sheet2!A1`), and inserting a row on one Sheet rewrites the References to it on
every other ([ADR-0331](./docs/adr/0331-exsheet-holds-a-workbook-of-sheets-behind-sheet-tabs.md)).
_Avoid_: book, file, document (that is the Workbook Document)

**Sheet Tab**:
The tab at an ExSheet's foot that names one Sheet of its Workbook and shows it when selected. It is
where a Sheet is added, renamed, moved, copied and deleted ([ADR-0331](./docs/adr/0331-exsheet-holds-a-workbook-of-sheets-behind-sheet-tabs.md)).
_Avoid_: page, worksheet tab, a details tab (that is ExPivot's Show Details)

**Tab Colour**:
The colour a **Sheet Tab** is drawn in, as Excel's Tab Color gives it: `#RRGGBB` or none, **state of the Sheet**,
recorded in its Sheet Document and its `.xlsx`
([ADR-0735](./docs/adr/0735-a-sheets-tab-colour-and-whether-it-is-hidden-are-document-data.md)).
_Avoid_: tab color (in prose), sheet colour (a cell's Fill is a colour on a Sheet)

**Hidden Sheet**:
A **Sheet** of a **Workbook** whose **Sheet Tab** is not drawn, as Excel's Hide hides one: **state of the Sheet**,
recorded in its Sheet Document and its `.xlsx`. Its cells are as they were and Formulas read them; Ctrl+PageUp and
Ctrl+PageDown, the Name Box and Find pass over it. A Workbook always shows one Sheet that is not hidden
([ADR-0735](./docs/adr/0735-a-sheets-tab-colour-and-whether-it-is-hidden-are-document-data.md)).
_Avoid_: very hidden (the file's state for a sheet only code can show, which ExSheet opens as hidden), closed

**3D Reference**:
A Reference that reads one range on every Sheet from one to another in tab order
(`Sheet1:Sheet3!B2`): the Sheets between its two end Sheets, whatever moves between them. Only the functions Excel reads one in take it ([ADR-0331](./docs/adr/0331-exsheet-holds-a-workbook-of-sheets-behind-sheet-tabs.md)).
_Avoid_: cross-sheet range, multi-sheet reference

**Entry**:
What a user put into a cell — a constant (`42`, `Tokyo`, `TRUE`) or a **Formula**. It is what a
**Sheet Document** records, and what the user sees again when they edit the cell. Distinct from
the **Value** the cell shows ([ADR-0048](./docs/adr/0048-a-sheet-document-holds-entries-and-exsheet-holds-the-one-undo-stack.md)).
_Avoid_: input (that is the Cell Editor's element), content, raw value (that is a copy's
unformatted value)

**Value**:
What a cell evaluates to: a number, text, a boolean, or an **Error Value**. A constant Entry is
its own Value; a Formula's Value is its result. A date is a number shown with a date format, as
in Excel. It is never recorded — it is computed again wherever a Sheet Document is opened
([ADR-0047](./docs/adr/0047-the-formula-engine-is-exsheets-own-and-answers-as-excel-or-not-at-all.md)).
_Avoid_: result, cached value, computed value

**Sheet Day**:
The calendar day `TODAY()` answers in a Sheet. It is a fixed day the Consumer gives, or else the day
it is now in a time zone: the Consumer's, or else the browser's. Until one is known, `TODAY()` is
`#GETTING_DATA`. The engine never reads a clock. ExSheet keeps the day and moves it at midnight
([ADR-0121](./docs/adr/0121-today-is-the-sheet-day-and-exsheet-keeps-it.md)).
_Avoid_: system date, server date, current date

**Sheet Seed**:
The number `RAND`, `RANDBETWEEN` and `RANDARRAY` draw from, held by the Workbook for every one of its Sheets. With
the Sheet's name, the cell, the call and the count of changes since the Workbook was opened, it decides
each draw, so the same seed and the same changes give the same draws, and a change on any Sheet draws
again on all of them. It is the Consumer's `Seed` when one is given, or else one ExSheet chooses when it
opens a Sheet Document, which never records it
([ADR-0180](./docs/adr/0180-rand-and-randbetween-draw-from-the-sheet-seed-and-draw-again-at-each-change.md)).
_Avoid_: random state, RNG state

**Volatile Function**:
A function whose answer can change while no cell its Formula names changes — `OFFSET`, which reads
a Reference it computes, `INDIRECT`, which reads one written as text, `NOW`, and `RAND`,
`RANDBETWEEN` and `RANDARRAY`, which draw again at each change. A Formula that calls one is recalculated in every
recalculation
([ADR-0124](./docs/adr/0124-volatile-functions-are-recalculated-after-every-change.md)).
_Avoid_: dynamic function, live function

**Spill**:
What a Formula whose result is an array does: its first Value shows in the Formula's own cell, the
**Anchor**, and the rest in the cells below and to the right, the **Spill Range**, which hold no
Entry. A cell of the Spill Range that holds an Entry stops it, and the Anchor shows `#SPILL!`
([ADR-0125](./docs/adr/0125-a-formula-whose-result-is-an-array-spills-as-excel-365s-does.md)).
_Avoid_: array formula (Excel's older, entered-with-Ctrl+Shift+Enter kind), overflow

**Implicit Intersection**:
Taking one Value of a range by where the Formula stands: the range's cell on the Formula's own row, or in its own column. `@`
before the range asks for it; a Formula without `@` spills
([ADR-0834](./docs/adr/0834-a-formula-reads-excels-array-constants-reference-operators-and-at-and-a-files-older-formula-is-given-its-at.md)).
_Avoid_: single-value mode, legacy evaluation

**Lifting**:
Applying a function to each Value of an array given where it wants one Value; its answers are an array
([ADR-0836](./docs/adr/0836-a-function-given-an-array-where-it-wants-one-value-is-applied-to-each.md)).
_Avoid_: vectorizing, broadcasting (which names only how arrays of two sizes are paired), mapping

**Anchor**:
The cell whose Formula **Spill**s. `A1#` names its Spill Range.
_Avoid_: origin, parent cell

**Spill Range**:
The cells an **Anchor**'s array covers, itself included.
_Avoid_: spill area, array range

**Formula**:
An Entry beginning with `=`, written in Excel's syntax, that computes a Value from other cells'
Values. A function ExSheet does not know yields `#NAME?`; it is never guessed at
([ADR-0047](./docs/adr/0047-the-formula-engine-is-exsheets-own-and-answers-as-excel-or-not-at-all.md)).
_Avoid_: expression, calculation, computed column (that is ExGrid's, a Column whose accessor
computes, or a Board Input's or a grid's, its **Computed Column**)

**Reference**:
The part of a Formula that names cells — `A1`, `$A$1`, `A1:B2`, and with the Sheet named,
`Sheet2!A1`. A relative Reference shifts when its Formula is copied or filled. Inserting or
deleting rows and columns rewrites every Reference so that it keeps naming the same cells; one
whose cells are deleted becomes `#REF!` ([ADR-0047](./docs/adr/0047-the-formula-engine-is-exsheets-own-and-answers-as-excel-or-not-at-all.md)).
_Avoid_: link, pointer, address (an address is where a cell is; a Reference is how a Formula
names it)

**Error Value**:
A Value that is an error — `#DIV/0!`, `#NAME?`, `#REF!`, `#VALUE!`, `#N/A` and the rest of
Excel's set, plus `#CIRC!` for a Formula that depends on itself, where Excel would show 0 —
produced by a Formula and carried into every Formula that uses it. It is data, like a number. The `#VALUE!` or
`#NAME?` of a **Refused Formula** looks like one and is not Excel's: no Formula catches it. **Not the Cell State Error**, which is the Consumer's verdict on a value, painted and
never computed ([ADR-0047](./docs/adr/0047-the-formula-engine-is-exsheets-own-and-answers-as-excel-or-not-at-all.md)).
_Avoid_: error (that is a Cell State), exception

**Refused Formula**:
A Formula ExSheet does not answer because it cannot answer it as Excel would. Its cell shows `#VALUE!`, or
`#NAME?` where it calls a function Excel has that ExSheet does not declare, or names a declared Linked Table
bare, and every Formula that reads it is refused too; no Formula catches it, in its own cell or in any cell that reads it. A
Consumer tells it from Excel's own Error Value by `Value.IsRefused`
([ADR-0047](./docs/adr/0047-the-formula-engine-is-exsheets-own-and-answers-as-excel-or-not-at-all.md)). **Not a
Refusal**, which is the grid's "no" to an operation and never computes a Value. *(2026-10-13, decided with the user.)*
_Avoid_: refusal (for the Formula; that is the grid's), refused value

**Defined Name**:
A name that stands for a Formula, a place, a constant or a calculation, in every Formula that reads it: `TaxRate` in
`=E7*(1+TaxRate)`. It is the Workbook's, or one Sheet's own, which that Sheet's Formulas read first. Every Reference in what
it stands for is absolute and names its Sheet
([ADR-0832](./docs/adr/0832-a-defined-name-stands-for-an-absolute-formula-and-is-the-workbooks-or-one-sheets-own.md)).
_Avoid_: named range (it may stand for no range), variable, alias

**Sheet Table**:
A named rectangle of a Sheet's own cells, with a header row or none, rows of data and a totals row or none, whose columns
Formulas read by name: `SUM(Sales[Revenue])`, and `Sales[@Cost]` for the row the Formula stands in. It is Excel's Table, and
grows as rows are typed below it. Unlike a **Linked Table**, its rows are the Sheet's, not the Consumer's
([ADR-0833](./docs/adr/0833-a-sheet-table-names-a-range-of-a-sheet-and-its-columns.md)).
_Avoid_: table (alone, where a Linked Table could be meant), list object, Excel Table (that is the one in a file)

**Linked Table**:
A named table of rows the Consumer supplies to ExSheet, which Formulas read with Excel's
structured references — `SUM(Positions[PV])`. Its rows are reached by key through functions
(`XLOOKUP`), never by position: another grid's order is its user's to change, and a positional
Reference into it would change value without anyone editing it. ExSheet never reads another
component instance; what a Linked Table holds comes from the Consumer, pushed as one whole
snapshot. Until it has arrived, a Formula that reads it shows `#GETTING_DATA` — never 0, never an
older value — and `IFERROR` does not catch the wait. The Consumer may declare one of its columns, or
several together, as its key; a snapshot in which a key repeats is refused, and the table waits again ([ADR-0049](./docs/adr/0049-linked-tables-are-the-consumers-data-read-by-key.md), [ADR-0058](./docs/adr/0058-a-formula-points-across-grids-through-a-pointing-scope.md)).
_Avoid_: external reference (Excel's name for a reference into another workbook), data
connection, link

**Custom Function**:
A function an application declares to a Workbook, beside Excel's, which its Formulas call by name — `DESK.FEE(A2,B2)`. It
says what each argument takes, and its answer is a Value, an array of them, or a refusal of the Formula when its code
throws. A name of Excel's is never one. It is the application's code, never part of a document
([ADR-0843](./docs/adr/0843-an-application-declares-functions-of-its-own-which-a-formula-calls-as-it-calls-excels.md)).
_Avoid_: user-defined function, UDF (Excel's, which a workbook carries), macro, add-in

**Pointing Scope**:
The Sheets and grids a Consumer groups so that a Formula can **Point** across instances. For each
grid in it, the Consumer says which **Linked Table** the grid shows and which of the grid's columns
are which of the table's; the key column is the table's own, declared with it. While a Sheet in the
scope is pointing, a press on one of its grids moves neither DOM focus nor that grid's Selection. It
writes what reads the pressed cell by key (`XLOOKUP("R-4471", Positions[Id], Positions[PV])`, or
`XLOOKUP(1, (Cds[Entity]="ACME")*(Cds[Tenor]="5Y"), Cds[Spread])` for a key of several columns) or the pressed
column's name (`Positions[PV]`). Only the Sheet that holds the keyboard points. Nothing on a page
is joined unless the Consumer put it in the same scope, and a grid in no scope behaves as it
always does ([ADR-0058](./docs/adr/0058-a-formula-points-across-grids-through-a-pointing-scope.md)).
_Avoid_: link (it sounds like one pair), workbook (ADR-0049 keeps that for Sheets that read each
other)

**Headings**:
The column letters and row numbers framing a Sheet — Column Headings and Row Headings. Clicking
one selects its whole column or row, as in Excel. The Consumer may hide either; a Sheet shown
without them still addresses its cells `A1`. The Row Headings are a band beside the rows, never a
column ([ADR-0050](./docs/adr/0050-what-exsheet-asks-of-exgrids-core.md)).
_Avoid_: header (that is ExGrid's column header, whose click sorts), labels, row numbers

**Heading Mark**:
The indication that a Heading's column or row holds part of the **Selection**: its shade and
letters, with a line on the edge toward the cells — along the bottom of a column's Heading, down
the right edge of a row's. A whole column or row has a different shade, and selecting every cell
colours the corner's triangle. Every Selection has one, a single cell's included. ExGrid draws it
wherever a header or Row Headings stand, so a plain grid's column header and a Pivot Report's carry
it as a Sheet's Headings do ([ADR-0008](./docs/adr/0008-selection-is-painted-by-an-overlay.md)).
_Avoid_: header highlight, active heading, selected heading (the Selection is cells, never a Heading)

**Size Tip**:
The label at the Headings that says how many rows and columns a drag across them covers
(`1048576R x 3C`), shown at the Heading the Extent is on while the drag covers more than one. The
Name Box is empty while it shows, as in Excel. A drag over cells shows its size in the Name Box
instead ([ADR-0052](./docs/adr/0052-the-focus-is-excels-active-cell-and-the-extent-is-the-moving-end.md)).
_Avoid_: tooltip, ScreenTip (Excel's name for any hover label), badge

**Sheet Document**:
The serialisable form of a Sheet that ExSheet hands to its Consumer and takes back. It holds
Entries, never Values, with constants already parsed — so opening it under another culture
cannot change a number. The Consumer persists it; ExSheet does not ([ADR-0048](./docs/adr/0048-a-sheet-document-holds-entries-and-exsheet-holds-the-one-undo-stack.md)).
_Avoid_: file, workbook, Snapshot (that is the Consumer's tabular data), save data

**Open Report**:
What reading an `.xlsx` file returns beside the Workbook Document: what the file held that ExSheet did
not carry (merged cells, hyperlinks, a theme link, …), and the cells whose functions
ExSheet does not support, each with its Sheet and place. The application tells the user
([ADR-0330](./docs/adr/0330-exsheet-opens-and-saves-xlsx-with-a-reader-and-writer-of-its-own.md)).
_Avoid_: warnings, import log, lossy report

**Unread Cell**:
A cell opened from a file whose Formula ExSheet does not compute, because it reads another workbook, say. It keeps
the Formula as the file spells it and shows the Value the file saved, which follows no change. It is marked, and so is
every cell computed from it ([ADR-0835](./docs/adr/0835-a-cell-of-a-file-that-cannot-be-read-is-marked-and-shows-what-the-file-saved.md)).
**Not a Refused Formula**, which ExSheet read and will not answer, and which shows no Value; an Unread Cell its file
saved no Value for shows a refusal all the same.
_Avoid_: broken cell, stale cell (Stale is the Cell State it wears), external cell

**Workbook Document**:
The serialisable form of a Workbook: its Sheets in order, the Sheet shown, its culture and its
Linked Tables, holding Entries and never Values, as a Sheet Document does. A Sheet Document opens as
a Workbook of one Sheet ([ADR-0331](./docs/adr/0331-exsheet-holds-a-workbook-of-sheets-behind-sheet-tabs.md)).
_Avoid_: file, `.xlsx` (that is Excel's format, read and written by ADR-0330), save data

### Pivots

**Source Record**:
One record of the data a pivot aggregates. The bundled Pivot Source holds it in a Snapshot and
never writes to it, and a new Snapshot or a Change Batch is a refresh, as in Excel; behind a
server's Pivot Source it stays on the server
([ADR-0059](./docs/adr/0059-expivot-is-a-pivot-table-drawn-by-exgrid-as-its-consumer.md)).
_Avoid_: row (a row is the report's), item (that is a field's distinct value), fact, entity

**Pivot Source**:
What supplies ExPivot with a report or the aggregates from which it is computed, a field's Items,
and the Source Records behind a cell. The bundled one is the reference implementation, as
`GridSource.From` is ExGrid's; a Consumer's server may answer instead, under the same rules
([ADR-0151](./docs/adr/0151-server-pivots-send-report-windows-and-share-the-local-engine.md)).
_Avoid_: data source, provider, backend, pivot cache (Excel's word; here that is the Snapshot)

**Source Version**:
Which state of the data a Pivot Source's answer came from. The records behind a cell and a field's
Items are asked for under the version the report was computed from, and a source that can no
longer answer under it refuses rather than answer from newer data.
_Avoid_: data version (it names nothing here), Row Sequence Version (that is the grid's order),
timestamp, revision

**Report Version**:
Which settled state of a Pivot Report an answer or an operation refers to: its Source Version,
Pivot Layout and display settings. Reports made from the same data can have different Report
Versions. The Row Sequence Version names only the row keys and their order, not the report's
values or settings
([ADR-0152](./docs/adr/0152-report-apis-may-change-and-remote-reports-recover-their-baseline.md)).
_Avoid_: Source Version (that names the data alone), Row Sequence Version (that names row order),
timestamp

**Window Digest**:
A digest of a Pivot Report's Window as it stands after Window Changes — every row of the Window, its
key, labels and shown texts, with the Window's extent and Report Version — that the changes carry, and
that the component computes again before it shows the result. Window Changes whose digest is missing or
differs are never painted: the complete Window is asked for instead
([ADR-0152](./docs/adr/0152-report-apis-may-change-and-remote-reports-recover-their-baseline.md)).
_Avoid_: checksum, hash (the mechanism, not the term), signature (it proves no sender)

**Window Changes**:
The rows of a Pivot Report's Window that changed since a Baseline Window — each row whole, subtotals
and grand totals included — sent with the Report Version and the Window Digest of the Window they make,
in place of the whole Window. The component applies them to the Baseline Window it holds and shows the
result only once the digest matches
([ADR-0152](./docs/adr/0152-report-apis-may-change-and-remote-reports-recover-their-baseline.md)).
_Avoid_: delta (a risk measure here), diff, patch

**Baseline Window**:
The Window, under a Report Version, that Window Changes are applied to: the one the component holds
and names when it asks. A source that no longer holds it answers with the complete Window instead
([ADR-0152](./docs/adr/0152-report-apis-may-change-and-remote-reports-recover-their-baseline.md)).
_Avoid_: base, previous Window (the baseline is named, never assumed)

**Leaf Aggregate**:
For each combination of the row and column fields' Items that has records, the parts each Value
Field's Aggregation is computed from — counts, sums, extremes. Every cell, subtotal and grand
total is computed from these parts, whether the report is computed locally or on a server
([ADR-0066](./docs/adr/0066-expivot-asks-a-pivot-source-and-a-server-answers-with-leaf-aggregates.md),
[ADR-0151](./docs/adr/0151-server-pivots-send-report-windows-and-share-the-local-engine.md)).
_Avoid_: cube (the engine's own word for what it holds), summary, pre-aggregate, rollup

**Tally**:
The distinct values among a cell's records, with how many of the records carry each: the part of a Leaf
Aggregate from which a Distinct Count or a Median is computed, because neither can be had from two groups'
figures ([ADR-0880](./docs/adr/0880-a-leaf-carries-a-tally-so-distinct-count-and-median-are-right-at-every-total.md)).
_Avoid_: histogram, frequency table, value list (the filter panel's)

**Level Aggregate**:
The same parts as a Leaf Aggregate, for one group the report shows rather than one combination at the
leaves: the grand total, a collapsed group, or the children of an expanded one. What a server pivot
answers in place of Leaf Aggregates when its leaves pass the cap
([ADR-0370](./docs/adr/0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md)).
_Avoid_: subtotal (the engine's figure, laid out from parts), server total, rollup

**Sibling Window**:
How a set of sibling row groups sorted by a value, too many to answer whole, is answered as Level
Aggregates: the siblings from the place the Question asks under their parent, with every sibling tied
with the first or the last, one more each side as its margin, and a Rest Cell beyond each margin. A set
sorted by its labels has none
([ADR-0370](./docs/adr/0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md)).
_Avoid_: Window (the rows the Consumer pushes in), page, top N

**Rest Cell**:
The siblings beyond a Sibling Window's margin on one side, merged into one Level Aggregate for each
column group shown: what lets the parts of every sibling not answered still compose to their parent
([ADR-0370](./docs/adr/0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md)).
_Avoid_: others, remainder, "the rest" row (it is not a row of the report)

**Pending Row**:
The row a Sibling Window's set keeps for a sibling outside its window: no label and no value, so the
report's row count is the whole set's. It is never painted: a report Window that reaches one asks the
Question again with the window moved there
([ADR-0370](./docs/adr/0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md)).
_Avoid_: placeholder, skeleton row, loading row

**Question**:
What a Pivot Source is asked to aggregate for a Pivot Report: the part of its Pivot Layout that
decides the Leaf Aggregates — the row and column fields in order, the Hidden Items of each placed
field, and for each field in Values the parts its Aggregations are computed from. A change to any of
them asks a new Question, which supersedes one still unanswered; any other change — collapse, order,
form, totals, Show Values As, a caption or a format — lays the held answer out again, and newer data
is folded into that answer or answers the same Question again. A Question for Level Aggregates also
carries the groups shown, the value each Sibling Window's set is sorted by and where each starts, so
a change to those asks again
([ADR-0066](./docs/adr/0066-expivot-asks-a-pivot-source-and-a-server-answers-with-leaf-aggregates.md),
[ADR-0067](./docs/adr/0067-live-data-a-change-batch-makes-the-next-snapshot-and-expivot-folds-it-in.md),
[ADR-0370](./docs/adr/0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md))
_Avoid_: query (the grid's **Query** asks for rows), request, and Pivot Layout (a layout asks a
Question, and holds more)

**Pivot Field**:
A named attribute of the Source Records the user can place in an Area: its caption, how it is read
from a record, and its declared type, which decides where a ticked field goes and which
Aggregation it takes by default. The same Pivot Field may stand in Rows and, as a Value Field, in
Values ([ADR-0061](./docs/adr/0061-the-field-list-is-excels-pane-and-the-core-decides-what-a-move-means.md)).
_Avoid_: field alone (ExGrid avoids it for a Column), column (that is the grid's), dimension and
measure (a Pivot Field is either, by the Area it stands in)

**Area**:
One of the four places a Pivot Field stands — **Filters**, **Columns**, **Rows**, **Values** —
Excel's names. A field stands at most once across Filters, Rows and Columns
([ADR-0061](./docs/adr/0061-the-field-list-is-excels-pane-and-the-core-decides-what-a-move-means.md)).
_Avoid_: zone, well, shelf, drop box

**Pivot Layout**:
Which Pivot Fields stand in which Areas and in what order, with each one's settings — Hidden Items,
order, subtotals, collapsed Items, a Value Field's Aggregation — and the report's form and totals.
It is ExPivot's **View State**: serialisable, persisted by the Consumer, a **Saved View** when
named. Nothing in it is a value
([ADR-0059](./docs/adr/0059-expivot-is-a-pivot-table-drawn-by-exgrid-as-its-consumer.md)).
_Avoid_: configuration, definition, pivot settings, and layout alone (that is also the browser's)

**Item**:
One distinct value of a Pivot Field in Rows, Columns or Filters — a row label, a column label, a
choice in a filter. Text Items are told apart ignoring case; a Blank is the Item `(blank)`. A
**collapsed** Item hides the Items under it and shows their totals
([ADR-0060](./docs/adr/0060-the-pivot-engine-answers-as-excels-pivottable-and-is-the-reference.md)).
_Avoid_: member (OLAP's), label (the text an Item is painted with), category

**Hidden Item**:
An Item the user unticked in its field's filter. Every record carrying it is left out of the
report, totals included. The layout holds what is hidden, not what is shown, so an Item that first
appears later is shown
([ADR-0060](./docs/adr/0060-the-pivot-engine-answers-as-excels-pivottable-and-is-the-reference.md)).
_Avoid_: filtered item, excluded value, and Filter (that is ExGrid's model of conditions)

**Saved Report**:
A Pivot Layout under a name, in a list the Consumer keeps and the Pivot Toolbar opens
([ADR-0887](./docs/adr/0887-saved-reports-are-the-applications-and-the-pivot-toolbar-opens-saves-and-deletes-them-by-name.md)).
_Avoid_: view, saved view, bookmark, preset

**Item with No Data**:
An Item of a field that no record under its parent carries, laid out all the same, its cells empty, because the field was
told to show them. A month without a sale is one
([ADR-0885](./docs/adr/0885-a-field-shows-its-items-with-no-data-and-an-empty-cell-shows-the-text-the-layout-gives.md)).
_Avoid_: empty item, missing item, and Blank (a record with no value, whose Item is `(blank)`)

**Date Filter**:
A filter that shows a field's Items by their calendar day: against a day or two, in a period told from today such as last
month, or in one quarter or month of any year
([ADR-0882](./docs/adr/0882-a-field-of-dates-is-filtered-by-its-days-and-a-field-may-carry-several-filters.md)).
_Avoid_: period filter, date range, relative date

**Slicer**:
A placed field's Hidden Items drawn as buttons above the report, one for each Item, pressed while the report
shows it. It is another way to set the one filter the field has, never a second filter
([ADR-0881](./docs/adr/0881-a-slicer-is-a-placed-fields-filter-drawn-as-buttons.md)).
_Avoid_: filter bar, chips, quick filter; and slice for it (work done in slices between frames is something else)

**Timeline**:
The Slicer of a field of dates: a tile for each year, quarter, month or day the data runs over, pressed while the
report shows its days. It sets the field's Date Filter
([ADR-0883](./docs/adr/0883-a-timeline-is-a-slicer-of-a-field-of-dates-and-writes-its-date-filter.md)).
_Avoid_: date slicer, date range picker

**Order Key**:
A Pivot Field's function from a value to what its Items are ordered by, ascending — a tenor to its
length. An Item it gives no key comes after the keyed ones. It orders Items and never makes two
values one Item: `18M` and `1Y6M` stay two Items, side by side.
_Avoid_: comparer, custom sort, custom list (that is a field's declared Item order, Excel's word)

**Value Field**:
A Pivot Field placed in Values, with its **Aggregation**, its caption (`Sum of Amount`), its number
format and how its values are shown (**Show Values As**: % of Grand Total and the rest). One Pivot
Field may be several Value Fields
([ADR-0060](./docs/adr/0060-the-pivot-engine-answers-as-excels-pivottable-and-is-the-reference.md)).
_Avoid_: data field (Excel's older name), measure, metric

**Base Field**:
The Pivot Field a Value Field's Show Values As is calculated in: the running total *in Month*, the difference
between *Regions*. Only a calculation that compares or adds up a field's Items has one
([ADR-0780](./docs/adr/0780-a-comparison-names-its-base-field-and-base-item-and-show-values-as-is-excels-whole-list.md)).
_Avoid_: along, by, axis field, dimension

**Base Item**:
What a value is compared with, among the Items of the Base Field: the one before it (*previous*), the one after it
(*next*), or one named Item
([ADR-0780](./docs/adr/0780-a-comparison-names-its-base-field-and-base-item-and-show-values-as-is-excels-whole-list.md)).
_Avoid_: reference value, baseline, comparison Item

**Field Group**:
A Pivot Field's values sorted into fewer Items, held in the layout: a field of numbers in ranges (`0-9`, `10-19`), or a
field of dates by a unit of the calendar (its months, its weeks). Placed as a field is, under the field's own name or
one of its own, *Years (Date)*; the Pivot Source answers with the groups as Items
([ADR-0783](./docs/adr/0783-a-layout-groups-a-field-and-the-source-sorts-its-records-into-the-groups.md)).
_Avoid_: bin, bucket, date part (that is a field the Consumer declares), Group (alone; that is ExGrid's rows)

**Aggregation**:
How a Value Field summarises the records at a cell — Sum, Count, Average, Max, Min, Product, Count
Numbers, StdDev, StdDevp, Var, Varp; Excel's "Summarize Values By". A total is aggregated from its
records, never from the totals below it
([ADR-0060](./docs/adr/0060-the-pivot-engine-answers-as-excels-pivottable-and-is-the-reference.md)).
_Avoid_: function (that is a Formula's), rollup, reduce

**Field Folder**:
A name the Consumer arranges Pivot Fields under in the Field List, in folders within folders where wanted. It says where a
field is looked for and nothing of what it is: no Pivot Layout, source or report knows of one
([ADR-0910](./docs/adr/0910-the-field-list-stands-in-the-consumers-folders-which-no-layout-knows.md)).
_Avoid_: group (that is Group…'s), category, display folder

**Custom Aggregation**:
A name and arithmetic over Aggregations of one field or several, which a Value Field carries in place of an
Aggregation, such as Sum of Revenue divided by Sum of Units; evaluated at every cell and total over its own records'
([ADR-0888](./docs/adr/0888-a-custom-aggregation-is-arithmetic-over-aggregations-carried-in-the-layout.md)).
_Avoid_: calculated field (the one a user writes), measure, aggregate function

**Calculated Field**:
A name and a formula a user writes in ExPivot, over the sums of Pivot Fields, such as `=(Revenue-Cost)/Revenue`. It stands in Values,
is evaluated at every cell and total over its own records' sums, and is carried by the Pivot Layout
([ADR-0914](./docs/adr/0914-a-calculated-field-is-a-short-formula-the-user-writes-over-sums-and-exsheet-does-not-read-it.md)).
_Avoid_: calculated column, measure; Formula (that is a sheet's), Custom Aggregation (the one an application declares)

**Σ Values**:
The pseudo-field that says where the Value Fields' captions stand when there are two or more — in
Columns, where Excel puts it, or in Rows, innermost or at any place among the fields there. Above others, it
divides the report into one block for each Value Field, and the fields below it are laid out in each
([ADR-0060](./docs/adr/0060-the-pivot-engine-answers-as-excels-pivottable-and-is-the-reference.md),
[ADR-0782](./docs/adr/0782-the-values-pseudo-field-stands-at-any-position-of-its-area.md)).
_Avoid_: data field, measures dimension

**Pivot Report**:
What ExPivot computes and ExGrid paints: rows for Items, **group rows**, **subtotals** and the
**grand total**, label columns, and value columns under the column Items' Header Groups. It is
computed and read-only
([ADR-0059](./docs/adr/0059-expivot-is-a-pivot-table-drawn-by-exgrid-as-its-consumer.md)).
_Avoid_: pivot table (the whole product on screen), result (ExGrid's word for rows after a
filter), view

**Pivot Chart**:
The chart of a Pivot Report, made from the report itself: a position for each row with no row under it, a
series for each column Item and Value Field, totals left out and filters as the table has them. It is a
Chart Definition, drawn by the chart the Consumer already has; no component is called one
([ADR-0752](./docs/adr/0752-a-pivot-chart-is-the-chart-of-a-pivot-report-made-from-the-report-itself.md)).
_Avoid_: PivotChart component, chart view, report chart

**Stale Report**:
A Pivot Report left on the last version of the data it could be computed from, because the newest
cannot be shown — the layout would break a cap, or the source failed — and saying so: what
happened, and as of when
([ADR-0067](./docs/adr/0067-live-data-a-change-batch-makes-the-next-snapshot-and-expivot-folds-it-in.md)).
_Avoid_: cached report, outdated, frozen (it is not stopped; it is waiting for an answer)

**Defer Layout Update**:
Excel's switch at the foot of the Field List: while it is on, the pane's changes build a pending
Pivot Layout that the report does not follow until Update
([ADR-0061](./docs/adr/0061-the-field-list-is-excels-pane-and-the-core-decides-what-a-move-means.md)).
_Avoid_: manual mode, batch edit, draft layout (a draft is a panel's, until OK)

**Report Form**:
How a Pivot Report sets out its row labels — **Compact** (one indented label column, Excel's
default), **Outline** or **Tabular** (a label column per row field). Excel's "Report Layout"
([ADR-0060](./docs/adr/0060-the-pivot-engine-answers-as-excels-pivottable-and-is-the-reference.md)).
_Avoid_: layout (that is the Pivot Layout), view, mode

**Field List**:
The pane where the user builds the report: every Pivot Field with a checkbox and a search, and the
four Areas, with drag and drop and each placed field's menu — Excel's "PivotTable Fields". ExPivot
decides what each gesture means; its Chrome draws it
([ADR-0061](./docs/adr/0061-the-field-list-is-excels-pane-and-the-core-decides-what-a-move-means.md)).
It stands beside the report, or at its **Field List Place**
_Avoid_: field chooser, designer, pivot panel

**Field List Place**:
The element of the Consumer's page, outside the pivot, that a pivot's Field List stands in instead of
beside the report: a side panel's, a drawer's. It may leave the page and come back; the Field List
stays the pivot's ([ADR-0784](./docs/adr/0784-the-field-list-stands-at-a-place-the-consumer-gives-and-stays-the-pivots.md)).
_Avoid_: host, container, docked or floating Field List

**Pivot Toolbar**:
The band above a Pivot Report: the report filter band on its left, and on its right Layout ▾
(Excel's Design tab: Subtotals, Grand Totals, Report Layout), Refresh when the source can be asked
again, and the Field List's toggle. A Stale Report's notice stands beneath it. ExPivot decides
what each of them means; its Chrome draws it
([ADR-0061](./docs/adr/0061-the-field-list-is-excels-pane-and-the-core-decides-what-a-move-means.md)).
_Avoid_: toolbar on its own (a Sheet's is the Sheet Toolbar), ribbon, Design tab (Excel's, which
the Layout menu stands in for)

**Show Details**:
The Source Records behind one cell of the report — Excel's drill-down, from a double click on a
value or the Context Menu — which ExPivot shows in a tab beside the report or in a dialog, or hands
to the Consumer to show, as the Consumer chooses
([ADR-0063](./docs/adr/0063-what-expivot-asks-of-exgrids-core.md)).
_Avoid_: drill-through, drill-down (Excel's older name), underlying data

**Cell Format**:
How a Sheet's cell is shown, recorded apart from its Entry: its **Number Format**, **Alignment**,
**Font**, **Fill**, **Border**, **Locked** and **Text Placement**. It is recorded at three levels, cell over row over column, so
formatting a whole column records one thing, and a cell may hold a Cell Format and no Entry. It is
document data, recorded in the Sheet Document: a colour in it is the user's choice and is painted
as recorded. Not ExGrid's Column `Format`, which turns a value into the text shown for it
([ADR-0071](./docs/adr/0071-a-sheets-cell-format-is-document-data-painted-on-white-paper.md)).
_Avoid_: style (Excel's named Cell Styles, and the CSS attribute), formatting (the act of setting
one), format on its own

**Conditional Format**:
One rule of a Sheet: the ranges it applies to, a condition the engine judges for each of their cells, the
**Conditional Look** it shows where the condition holds, and Excel's Stop If True. The Sheet holds them in their
order, the first deciding first; they are document data, recorded in the Sheet Document and carried by `.xlsx`. A
colour scale is one, whose Fill lies between the colours of its points
([ADR-0770](./docs/adr/0770-a-sheets-conditional-formats-are-document-data-judged-by-the-engine-and-painted-over-its-cell-formats.md)). In a pivot it is one rule of a Value Field, over that
field's figures and carried by the Pivot Layout; the report says the numbers it turns on, and a total takes part only where the rule
says all cells ([ADR-0913](./docs/adr/0913-a-value-fields-conditional-formats-are-in-the-layout-and-the-report-says-the-numbers-they-turn-on.md)).
_Avoid_: rule on its own outside the Rules Manager's words, Tone (a Column's, declared by a Consumer), highlight

**Data Bar**:
A **Conditional Format** that shows each number of its ranges as a bar in its cell, its length the number's place between
two ends. The engine places it and the grid draws it as a **Cell Bar**
([ADR-0772](./docs/adr/0772-a-data-bar-and-an-icon-set-are-conditional-formats-the-engine-places-and-the-grid-draws.md)).
_Avoid_: bar on its own, in-cell chart

**Icon Set**:
A **Conditional Format** that shows beside each number of its ranges one of three to five icons, by the step the number
has reached. The grid draws the icon as a **Cell Icon**
([ADR-0772](./docs/adr/0772-a-data-bar-and-an-icon-set-are-conditional-formats-the-engine-places-and-the-grid-draws.md)).
_Avoid_: indicator, traffic light (one of the sets)

**Conditional Look**:
The parts of a Cell Format a **Conditional Format** sets on a cell its condition holds for, each other part left the
cell's own. It is painted over the Cell Format and never recorded in it, so what Format Cells and a copy read does
not change ([ADR-0770](./docs/adr/0770-a-sheets-conditional-formats-are-document-data-judged-by-the-engine-and-painted-over-its-cell-formats.md)).
_Avoid_: style, differential format (the file's name for it), Cell Format (that is what is recorded)

**Data Validation**:
One rule of a Sheet about what may be typed into the cells of its ranges, with its **Input Message** and its
**Error Alert**. A cell has at most one. The engine judges an entry as the Sheet would stand with it in, and only what is
typed is judged: a paste, a fill and a Consumer's edit are not. It is document data, recorded in the Sheet Document
and carried by `.xlsx`
([ADR-0773](./docs/adr/0773-a-sheets-data-validations-are-document-data-the-engine-judges-an-entry-with-it-in-and-the-sheet-asks-as-excel-does.md)).
_Avoid_: validation on its own, validator, Edit Verdict (that is the grid's question to its Consumer, which this answers)

**Input Message**:
What a **Data Validation** says under a cell while the Focus is on it: a title and a text
([ADR-0773](./docs/adr/0773-a-sheets-data-validations-are-document-data-the-engine-judges-an-entry-with-it-in-and-the-sheet-asks-as-excel-does.md)).
_Avoid_: tooltip, prompt (the file's name for it), hint

**Error Alert**:
What a **Data Validation** does about an entry that breaks it: **Stop** holds the editor, **Warning** asks whether to go
on, **Information** tells of it. Its title and text are the rule's own, or Excel's words
([ADR-0773](./docs/adr/0773-a-sheets-data-validations-are-document-data-the-engine-judges-an-entry-with-it-in-and-the-sheet-asks-as-excel-does.md)).
_Avoid_: error (that is a Cell State, and an Error Value), refusal (that judges the operation)

**Annotation**:
What is said about a cell and is not in it: a **Note** or a **Comment Thread**, one a cell at most. It goes where the cell's
content goes, and it is document data, recorded in the Sheet Document and carried by `.xlsx`
([ADR-0776](./docs/adr/0776-a-cell-carries-a-note-or-a-comment-thread-and-the-file-keeps-both-as-excel-does.md)).
_Avoid_: remark, comment for both (a **Comment** is one post of a thread), message (that is what the grid shows)

**Note**:
An **Annotation** of one voice: a text and the name of who wrote it, Excel's yellow box
([ADR-0776](./docs/adr/0776-a-cell-carries-a-note-or-a-comment-thread-and-the-file-keeps-both-as-excel-does.md)).
_Avoid_: comment (Excel's own name for it before 2019), memo, sticky

**Comment Thread**:
An **Annotation** others may answer: a first **Comment**, its replies, and whether it is resolved
([ADR-0776](./docs/adr/0776-a-cell-carries-a-note-or-a-comment-thread-and-the-file-keeps-both-as-excel-does.md)).
_Avoid_: conversation, discussion, comment on its own

**Comment**:
One post of a **Comment Thread**: its author, the moment it was posted, and its text
([ADR-0776](./docs/adr/0776-a-cell-carries-a-note-or-a-comment-thread-and-the-file-keeps-both-as-excel-does.md)).
_Avoid_: reply for the first one, message, Note

**Locked**:
The part of a Sheet's Cell Format that says a cell takes no change while its Sheet is a Protected
Sheet. Every cell is Locked unless a cell, its row or its column records otherwise, as in Excel. It
does nothing on a Sheet that is not protected, and it is painted nowhere
([ADR-0650](./docs/adr/0650-a-sheet-is-protected-as-excels-is-cells-are-locked-and-a-protected-sheet-refuses-what-would-change-them.md)).
_Avoid_: read-only, protected cell, frozen; and never for a column that is not Editable

**Protected Sheet**:
A Sheet whose protection is on. It refuses, whole, any write that covers a Locked cell, and every
change to a Cell Format, a column's width and its rows and columns. The state is recorded in the
Sheet Document and carried by `.xlsx`; there is no password, and the application decides whether
its user is offered the switch
([ADR-0650](./docs/adr/0650-a-sheet-is-protected-as-excels-is-cells-are-locked-and-a-protected-sheet-refuses-what-would-change-them.md)).
_Avoid_: locked sheet, read-only sheet, secured

**Number Format**:
Excel's format code that turns a Value into the text a cell shows — `#,##0.00`, `yyyy-mm-dd`,
`0%`, and General, which fits its column. A date is a number with a date Number Format. A code
ExSheet does not read is refused, never shown as General
([ADR-0047](./docs/adr/0047-the-formula-engine-is-exsheets-own-and-answers-as-excel-or-not-at-all.md)).
_Avoid_: format string, display format (that is ExGrid's Column `Format`)

**Filled Text**:
A cell's text in two parts, one at each edge of the cell, with one character repeated between them as
many whole times as fit: what a Number Format's `*` makes, such as an accounting format's symbol and
amount. The repeated characters are no part of the text.
_Avoid_: Padding, leader, justified text

**Alignment**:
Where a cell's text sits across its width: General (Excel's: numbers right, text left, booleans
and Error Values centred), left, centre, right, or centred across a selection, over itself and the empty cells after it
aligned the same. Horizontal only: where text sits down its row is its **Text Placement**.
_Avoid_: justification, text-align

**Text Placement**:
How a Sheet's cell places its text in the height and the width it has: at the top, the centre or the bottom,
on one line or wrapped onto as many as it takes, and indented by a number of steps from the side it is aligned
to. One part of a **Cell Format**, Excel's bottom, unwrapped and unindented unless recorded otherwise. Only text wraps
([ADR-0873](./docs/adr/0873-a-sheets-rows-have-their-own-height-and-a-cells-text-is-placed-in-it.md)).
_Avoid_: layout, vertical Alignment (Alignment is horizontal here), word wrap

**Font**:
The colour and emphasis of a cell's text, its typeface and its size: its colour, bold, italic, underline and strikethrough,
a name and a size in points. A Font that names no typeface or no size has the **Normal Font**'s. An
**Automatic** colour is the **Ink**, not a recorded colour ([ADR-0071](./docs/adr/0071-a-sheets-cell-format-is-document-data-painted-on-white-paper.md),
[ADR-0875](./docs/adr/0875-a-cell-may-have-a-font-of-its-own-measured-as-the-grids-is-and-its-row-grows-to-hold-it.md)).
_Avoid_: text style, typeface (one part of it)

**Normal Font**:
The typeface and the size a Workbook's text is in where a cell's Font names neither: Calibri 11 unless its document or its
`.xlsx` says otherwise, where it is the font of the file's Normal style. **It is painted in the Sheet's own font**, and every other
size in proportion to it, so a Sheet looks like the application it stands in
([ADR-0875](./docs/adr/0875-a-cell-may-have-a-font-of-its-own-measured-as-the-grids-is-and-its-row-grows-to-hold-it.md)).
_Avoid_: default font (which says neither whose nor painted in what), body font

**Fill**:
The one solid colour behind a cell's text. No patterns and no gradients ([ADR-0071](./docs/adr/0071-a-sheets-cell-format-is-document-data-painted-on-white-paper.md)).
On an ExGrid, though not on a Sheet, a Fill may be a **Split Fill** ([ADR-0490](./docs/adr/0490-a-cells-fill-may-be-split-diagonally-between-two-colours.md)).
_Avoid_: background, shading, highlight

**Split Fill**:
A Fill of two colours, divided by the diagonal from the cell's top-right corner to its bottom-left corner: one colour
above and left of it, the other below and right. A Consumer gives it; a Sheet never records one
([ADR-0490](./docs/adr/0490-a-cells-fill-may-be-split-diagonally-between-two-colours.md)).
_Avoid_: gradient, two-tone, diagonal border (a Border has no diagonals)

**Border**:
A line on one side of a cell — top, bottom, left or right — in one of Excel's line styles and a
colour. Each cell records its own four sides, as Excel's files do, but the line between two cells is
one line: setting it from either cell replaces it for both, and the later setting wins. Where both
cells still record a line, after a copy or a deletion, the upper or left cell's is the one shown.
No diagonals ([ADR-0071](./docs/adr/0071-a-sheets-cell-format-is-document-data-painted-on-white-paper.md)).
_Avoid_: gridline (the Sheet's own faint lines, which are not recorded), outline (that is a
**Reference Outline**), frame

**Paper / Ink**:
The ground a Sheet's cells lie on, and the colour of text whose Font colour is Automatic: Excel's
white and black, in every colour scheme. A dark page does not darken them, as Excel's cells stay
white under its Black theme, so a colour a user recorded reads as it did when it was chosen. What
lies on the Paper — the Focus, the Selection, Reference Outlines, the editor in the cell — takes
its light-scheme appearance; what frames it — the Headings, the Name Box, the Formula Bar,
popovers — follows the colour scheme. Both are Visual Tokens: a Consumer may change them, and
takes on what that does to recorded colours ([ADR-0071](./docs/adr/0071-a-sheets-cell-format-is-document-data-painted-on-white-paper.md)).
_Avoid_: background, canvas

**Format Cells**:
Excel's dialog for setting a Cell Format, opened by Ctrl+1 or from the Context Menu: Number,
Alignment, Font, Border and Fill. ExSheet decides what it offers and what OK means, and OK sets only
what the user touched. It is the one Chrome seam whose frame is the Chrome's: a popover inside the
Sheet's box under the built-in Chrome, a page-level dialog under MudBlazor's ([ADR-0071](./docs/adr/0071-a-sheets-cell-format-is-document-data-painted-on-white-paper.md)).
_Avoid_: format dialog, properties, style editor

**Sheet Toolbar**:
The bands of buttons a Sheet shows above its Formula Bar when asked to, and only then. It belongs
to one Sheet and acts on that Sheet's Selection. What it holds, and in which order, is the
Consumer's to declare; while an edit is open, every Toolbar Item in it is unavailable ([ADR-0100](./docs/adr/0100-the-sheet-toolbar-ships-as-an-opt-in-part-of-exsheet.md)).
_Avoid_: ribbon, ToolBarContent (the slot of ExGrid's MudBlazor paper, outside the grid), toolbar on
its own

**Toolbar Row**:
One band of a Sheet Toolbar. Every Toolbar Row of a Sheet is the same height, so the Sheet Toolbar's
height is a count of rows. A Toolbar Row is what a ribbon tab is to a KeyTip ([ADR-0100](./docs/adr/0100-the-sheet-toolbar-ships-as-an-opt-in-part-of-exsheet.md)).
_Avoid_: toolbar line, section

**Toolbar Item**:
One element of a Toolbar Row: a formatting command ExSheet offers, or a Consumer's own action. It
declares what it means; the Chrome decides how it looks, so swapping the Chrome keeps every item's
meaning ([ADR-0100](./docs/adr/0100-the-sheet-toolbar-ships-as-an-opt-in-part-of-exsheet.md)).
_Avoid_: tool, toolbar button (a Toolbar Item need not be a button)

**KeyTip**:
Excel's letter over a Toolbar Row or a Toolbar Item, shown when Alt is released alone or F10 is
pressed; typing the letters runs the item, as Alt, H, 1 sets bold. A letter is Excel's where Excel
has one, and otherwise ExSheet's own or the Consumer's declared one, never assigned by position
([ADR-0100](./docs/adr/0100-the-sheet-toolbar-ships-as-an-opt-in-part-of-exsheet.md)).
_Avoid_: access key, accelerator, mnemonic, shortcut (a shortcut is a chord, a KeyTip is a sequence)

### Documentation

**Docs Site**:
The family's documentation, published to GitHub Pages: one site for ExGrid, ExSheet, ExPivot and
the data packages, where each component has a page of description, **Examples** and its API. It
runs the real components in the reader's browser, and it is a Consumer like any other
([ADR-0110](./docs/adr/0110-the-docs-site-is-a-webassembly-app-on-github-pages-and-its-examples-show-the-code-they-run.md)).
_Avoid_: demo, demo pages (those are layer 3's fixture), playground

**Example**:
A live component on a Docs Site page, with beneath it the code it runs, read from its own source.
It shows one thing, and where a Wrapper exists it switches between the built-in Chrome and a
Wrapper's: MudBlazor's under Blazor, Mantine's or MUI's under React
([ADR-0390](./docs/adr/0390-react-takes-two-design-system-wrappers-mantine-first-and-mui-over-the-same-chrome-slots.md),
[ADR-0110](./docs/adr/0110-the-docs-site-is-a-webassembly-app-on-github-pages-and-its-examples-show-the-code-they-run.md)).
_Avoid_: sample, snippet (a snippet is code that does not run)

**Framework switch**:
The Docs Site's choice of Blazor or React, made once for the whole site and remembered. Every Example
and every page follows it; where the site has nothing for the framework chosen, it says so where that
would be
([ADR-0350](./docs/adr/0350-exgrids-core-moves-to-typescript-and-react-and-blazor-both-take-it.md)).
_Avoid_: framework selector, language switch

**Showcase**:
A Docs Site page for one use case — a trade blotter, a budget sheet, a sales analysis — that fills
the window and carries no prose. The README's recordings are made from it
([ADR-0110](./docs/adr/0110-the-docs-site-is-a-webassembly-app-on-github-pages-and-its-examples-show-the-code-they-run.md)).
_Avoid_: demo, hero

**Release Notes**:
What a published version says it holds, one file per version under `docs/releases/`: its highlights,
its breaking and behaviour changes, and what each product gained. The same text is the GitHub
release and the Docs Site's Release notes page. A prerelease's notes say what the Definition of Done
still owes; a stable version's also say what it does not do (its Known limitations), name its sign-off,
every SHOULD accepted failing and what was left out of its scope, and say what it supports. A Release
Candidate's carry the same blocks, to rehearse them, but say that its sign-off is being made, and open
with a note of their own
([ADR-0190](./docs/adr/0190-release-notes-are-written-with-each-change-and-published-from-the-repository.md),
[ADR-0202](./docs/adr/0202-what-0-1-0-holds-of-exsheet-and-expivot-and-where-it-says-what-it-does-not-do.md),
[ADR-0205](./docs/adr/0205-0-1-0-is-grown-on-a-release-branch-rehearsed-by-release-candidates-and-signed-off-before-its-tag.md)).
_Avoid_: changelog; "release" for a prerelease (a release is a version without a suffix)

**Change Note**:
One change's entry in the next Release Notes: a file under `docs/releases/unreleased/`, written in the
branch that makes the change, naming its product and whether it adds, fixes, changes behaviour or
breaks. The cut before a tag gathers them into the version's Release Notes
([ADR-0190](./docs/adr/0190-release-notes-are-written-with-each-change-and-published-from-the-repository.md)).
_Avoid_: changeset, fragment

**Release Candidate**:
A prerelease, `-rc.N`, tagged to rehearse the version without a suffix that follows it: it publishes
through the same workflow and runs that version's checks but the two that read a sign-off, and its
Release Notes carry the blocks that version's will. The Definition of Done is signed off against a
Release Candidate, and the version that follows is its commit with only the sign-off's records and its
notes added
([ADR-0205](./docs/adr/0205-0-1-0-is-grown-on-a-release-branch-rehearsed-by-release-candidates-and-signed-off-before-its-tag.md)).
_Avoid_: beta (a beta runs none of the stable path's checks); "release" alone for it

**Upstream Watch**:
The weekly run that tries the repository against versions it does not pin: each declared range at its
floor and at its newest, and each upstream's next major while it is a prerelease, a .NET above the
one the hosts run among them. It gates nothing; a red is news about an upstream, read by a person
([ADR-0530](./docs/adr/0530-a-bot-moves-the-pins-a-weekly-watch-tries-what-is-not-pinned-and-a-range-moves-only-by-decision.md)).
Distinct from a pin, the one version the repository builds and tests with, which a bot moves, and from
a declared range, what a package asks of its Consumer's application, which only a decision moves.
_Avoid_: canary, nightly, compatibility matrix

**Roadmap**:
The Docs Site's page of what is decided next, what is left for later and what the family will not do,
by the state of each decision and never by date, read at build time from the tickets and the ADRs,
and stamped with the version or commit it is as of
([ADR-0191](./docs/adr/0191-the-roadmap-is-read-from-the-tickets-and-the-adrs-and-carries-no-dates.md)).
_Avoid_: plan, pipeline, timeline; backlog (the tickets are the backlog)

## Flagged ambiguities

- **"Grid" on its own does not say whether ExGrid, ExSheet or ExPivot is meant.** When it is
  ambiguous, always commit to one. To mean all of them, write "the Ex family". Do not invent a
  single umbrella noun (`ag-grid` has none either).
- **"User" gets used two ways** — the developer embedding this component, and the end user
  touching the screen. The former is the **Consumer**; the latter is the **user**.
- **"Consumer" has two levels once ExSheet or ExPivot is involved.** ExSheet and ExPivot are
  each ExGrid's Consumer, and the application embedding one is that one's. Unqualified,
  **Consumer** is always the application; write "ExSheet, as ExGrid's Consumer" (or ExPivot) when
  that relationship is meant.
- **"Row" means two things in a pivot.** A **Source Record** is what the Consumer pushes; a row is
  the Pivot Report's, one per Item, subtotal or grand total. Never call a Source Record a row.
- **"Filter" means two things in a pivot.** ExGrid's **Filter** is a model of conditions the grid
  hands its Consumer; a pivot's filter is its **Hidden Items**, held in the Pivot Layout, and
  **Filters** is the Area. The report's grid is handed no Filter at all.
- **"Question" is the pivot's; the grid asks a Query.** A **Question** is what a Pivot Source is
  asked to aggregate. What ExGrid asks of its source is its **Query** — range, Filter and Sort —
  and where its pages say "question" for the Query, a Find or the Selection Summary, it is the
  everyday word. Write **Question** only for the pivot's.
- **"Seam" means two things.** A **Chrome seam** is one of the places Chrome is substituted
  into. In talk about tests, a seam is the public boundary a test observes behaviour through —
  write **test seam** for that, and never "seam" alone where either could be meant.
- **"Focus" names a cell; "DOM focus" names an element.** The **Focus** is the cell keyboard
  operations start from, and it is described, never held: the grid root holds the browser's
  focus and `aria-activedescendant` points at the Focus cell
  ([ADR-0033](./docs/adr/0033-the-accessibility-surface-is-owned-by-the-root-not-by-cells.md)).
  **DOM focus** is the browser's — which element receives the keys. The two meet only when a
  Template's control takes DOM focus inside the Focus cell (**Interactive**). Write "DOM focus"
  whenever the browser's is meant; `FocusRequest` in the Chrome and template contexts asks for
  DOM focus, not for a Focus move.
- **"Caret" names an editing state here, and the text cursor in everyday speech.** **Caret**
  (with Overwrite) is the state F2 enters, in which the arrow keys move within the text. The
  blinking insertion point itself is the **caret position** — write that, never "the Caret", when
  the position is meant: completion and Point both act at the caret position, in any state.
- **"Paper" is a Sheet's ground here, and a Material surface in MudBlazor.** The Wrapper's
  outer element, `MudExGridPaper`, is named after `MudPaper`: a surface around one or more
  grids that follows the colour scheme. A Sheet's **Paper** does not. Write the component's name
  for the surface, and **Paper** only for the Sheet's ground.
- **"Interactive" names a cell mode here, and a render mode in Blazor.** Blazor calls a
  component that has connected and can handle events "interactive", and its render modes are
  `InteractiveServer` / `InteractiveWebAssembly`. In this project **Interactive** is only the
  in-cell mode. A grid that is painted but not yet connected is **Prerendered**; write the
  render mode's full name (`InteractiveServer`) when the render mode is meant.

## Example: a conversation between a Consumer developer and the component designer

> **Consumer developer**: I want this on our position screen. What do I hand over as rows?
>
> **Designer**: The **Window** you want on screen right now. The grid does not fetch anything. If
> it needs more it raises a **Range Request** saying which range, and you hand over the next
> Window.
>
> **Consumer developer**: Isn't that a nuisance? Let me just pass an array.
>
> **Designer**: Then pass `GridSource.From(rows)`. The bundled **Grid Source** manages the Window
> for you. For server paging, `GridSource.Fetch(...)`. Use the bare interface only when you are
> on a state-management library and want to hold everything yourself.
>
> **Consumer developer**: If I click the sort in a column header, does it sort?
>
> **Designer**: **The grid does not sort.** It tells you the header was clicked, and you hand
> back the sorted result as a Window. When there are overridden values, you are the only one who
> can order them correctly — you know both the base and the diff.
>
> **Consumer developer**: When the batch runs and values update, does rewriting the row objects
> update the screen?
>
> **Designer**: **No.** The grid judges by **Row Identity** and does not look at rewritten
> contents. Return different instances, or bump the row version. Snapshots that are immutable per
> feed version fit this directly.
>
> **Consumer developer**: And when a user edits a cell?
>
> **Designer**: The grid raises an **Edit Intent** and changes nothing. You record it in the
> **Overlay** and hand back a new Window with it applied. Use the bundled helper to apply it —
> hand-writing it and rewriting in place produces the failure where **the cell is coloured as
> "modified" while the value is still the old one**.
>
> **Consumer developer**: Within one row, one metric can be intraday while another is
> close-of-business. Do I put that on the row?
>
> **Designer**: Not on the row. **Cell Metadata** is **asked for** by (row, column), and the grid
> asks when it needs it. What you return is a **Cell State** — normal / stale / missing / error /
> modified. The timestamp itself goes in the accompanying data, on the tooltip.
>
> **Consumer developer**: Will it handle a million rows?
>
> **Designer**: The row count itself does not reach the grid — render cost is decided by what
> fits in the **Viewport**, and the grid neither sorts nor filters. What does reach it is the
> **column** count. Twenty visible columns is comfortable; fifty without horizontal
> virtualisation drops below 60fps.
