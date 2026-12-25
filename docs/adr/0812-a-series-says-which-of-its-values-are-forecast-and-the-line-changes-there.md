# A series says which of its values are forecast, and the line changes there

*Decided 2026-12-24, inside the work the user asked for that day: in principle ExChart supports every chart feature its
competitors have, and an AI can use every one of them.*

## Context

A plan's table holds what was measured up to last month and what is expected after it, in one column, with another that says
which is which. ExChart drew one solid line through both, and a reader took an expected figure for a measured one. Excel
dashes a segment by hand, point by point; Highcharts has zones, Power BI a forecast of its own making, and ECharts draws two
series, whose lines do not meet. A [split](0811-a-chart-spec-splits-a-long-table-into-a-series-a-value-and-names-a-series-look.md)
by the column that says which is which draws the same two lines with a gap between them and two entries in the legend, for one
quantity.

[ADR-0257](0257-notes-and-interpolated-series-are-the-consumers-said-as-such.md)'s Segments say how a curve was interpolated
between quotes, over ranges, and tint where it was extrapolated. A forecast is not a method's reach beyond its quotes: its
values are handed in like any other, one a row, and the line through them is one line.

## Decisions

### 1. A series carries Forecast Parts, each with what it means

- **A Forecast Part is a range of positions, from the first to the last it covers, and its meaning**: `Forecast`,
  `Estimate`, `Budget`. The meaning is required, as an Interval's is ([ADR-0303](0303-an-interval-belongs-to-a-series-and-says-what-it-means.md)).
  A part with no end runs to the series' last point, so a Consumer says "from today" once.
- **ExChart forecasts nothing.** The values are the Consumer's, as every value is (ADR-0250).
- **A Level, a rate over an interval and an amount per period take them.** An Observation's points are joined by nothing and a
  Price Range is what was traded, so both are refused; an Interpolated series says the same through its Segments. Parts that
  overlap are refused, since a value is one thing.

### 2. The line changes its pattern where a value is forecast

- **A join that touches a forecast value is drawn in another pattern**: from the last measured point to the first forecast
  one, and through the part. A step's level is drawn so when its own value is forecast.
- **The pattern is the first of dashed, dotted and dash-dotted that neither the series itself nor another series of its
  colour in its panel is drawn in.** A plan is often dashed in its actual's colour (ADR-0811), and an actual's forecast drawn
  dashed beside it would be read as the plan.
- **A Level's markers there are outlines**, where the series draws markers. A step's keep their own meaning, which end the
  value is taken at (ADR-0253).
- Nothing is tinted: a chart of ten desks would lay ten tints over one another.

### 3. It is said wherever the value is

A dashed line alone says nothing of why. The Notes say it once for the series that share it, `Forecast from Jul 2026, drawn
dashed.`, with the series' names where not all of them do. The tooltip says it beside the value, the summary beside a maximum
that is a forecast, the key figures an AI is told ([ADR-0761](0761-draw-boards-answer-tells-the-ai-the-key-figures-of-what-it-drew.md))
beside each value that is one, the long file as the row's Kind with the meaning as its Method, and the table as a column of its
own, as for an extrapolated value.

### 4. A Chart Spec names the column and the values that mark such rows

`"forecast": {"column": "scenario", "values": ["Forecast"]}` marks the rows whose `scenario` is `Forecast`; the rows
after one another that say one thing are one part. What they say is the value itself where the column holds text, `Forecast`
where it holds true and false or numbers, and `meaning` where the spec gives one.

- **A value no row holds is said in the Notes**, with the values the column does hold, and nothing is refused. A saved Board
  is drawn again next month over rows that may hold no forecast any more, and a misspelt value must still not pass unseen: the
  Notes stand under the chart and in the answer the AI reads.
- **Over a Chart Source it is refused**, as a split is: which rows are marked is known only from every row.

## Considered and rejected

- **Segments, widened to series that are not Interpolated.** A Segment names a method and its line stops at the boundary,
  where a forward may jump; a forecast's line goes on.
- **A flag on each point.** A range is what a reader is told ("from July"), and what a Consumer knows.
- **Refusing a value no row holds.** It would take a saved Board off the screen when a year closes.

## What this leaves

- **Bars.** An amount's bar that is a forecast is drawn paler with an outline by convention. It belongs to
  [ADR-0250](0250-exchart-is-a-chart-of-the-familys-data-in-three-packages-drawn-as-its-own-svg.md)'s bars, being built at the
  same time, and is added where the two meet; until then a bar kind refuses a Forecast Part.
