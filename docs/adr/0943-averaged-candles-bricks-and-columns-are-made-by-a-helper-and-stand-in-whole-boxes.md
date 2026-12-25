# Averaged candles, bricks and columns are made by a helper, and stand in whole boxes

*2026-12-25, the first half of item 25 of the list Akira asked for on 2026-12-24 ("support in principle everything the competitors' charts do"). Decided inside that request, for the user to
change.*

A candle says what happened in a day ([ADR-0300](0300-a-price-range-is-one-bar-a-row-refused-where-its-values-disagree.md)). Three other pictures of a price leave the day out, and dealers read them beside it:

- **Heikin-Ashi**: candles averaged with the ones before, so that a trend is a row of one colour;
- **Renko**: a brick for each move of a set size, and nothing for a day that did not move so far;
- **Point and Figure**: a column of X for a rise and one of O for a fall, each a whole box, and a new column only where the price turns by several.

Highcharts Stock, TradingView and Bloomberg have all three. What they get quietly wrong: a Heikin-Ashi candle looks like any other, and its close is taken for a price that was traded; the size of a brick is a
default nobody is told, 4 in Highcharts whatever the price; several bricks of one day stand at times of day at which nothing happened, a fraction of a second apart.

## Decisions

### A Price Form is made by a helper, as an Indicator is

`priceFormOf(series, rule)` (`PriceForm.Renko(series)` and the others in .NET) hands back a Price Range drawn that way, its name and a note of its method. The chart makes none by itself
([ADR-0250](0250-exchart-is-a-chart-of-the-familys-data-in-three-packages-drawn-as-its-own-svg.md), [ADR-0940](0940-an-indicator-is-computed-by-a-helper-the-consumer-asks-for-and-names-its-method.md)): what is drawn is in the
definition, the CSV and "View as table", and the name in the legend says the form: `Index (Renko 500)`.

| `kind` | Computed | Says |
|---|---|---|
| `heikinAshi` | close = (open + high + low + close) / 4; open = the middle of the body before, and of the row's own at the first; high and low = the furthest of the row's and those two | none of its opens and closes is a price that was traded |
| `renko` | a brick for each whole `box` the closes move, from one multiple of `box` to the next; a turn needs a close a whole brick beyond the last one's far end | the box, and that the closes are read |
| `pointAndFigure` | an X at each multiple of `box` the highs reach and an O at each the lows fall to; a row that carries its column on is read no further, and a new column takes a turn of `reversal` boxes, 3 by default | the box, the turn, and what is read |

- **Bricks and columns stand on multiples of the box**, so their edges are numbers on the axis, and the same price gives the same brick wherever the data begins.
- **They are counted exactly**, in whole boxes of the decimals handed in: a close of 0.3 is three boxes of 0.1, which a double's division denies.
- **Point and Figure reads highs and lows** (`read: 'highLow'`), as it is taught, or the closes. Its first column begins once the price has moved by a turn, and where one row moved by a turn both ways, the way that row closed. A turn is two boxes at least: with one, X and O share a column, which
  is another chart.
- **A `box` left out is chosen, and the note says so**: of 1, 2 and 5 times a power of ten the nearest to the larger of a row's mean true range and a fortieth of the whole range. The first makes a brick about a day's move, the
  second keeps ten years to a chart's width. The page is told to say one where the data grows, since another choice redraws everything.
- **A row that lacks a figure** moves no brick and no column, and is counted in the note; averaged candles begin again after it.
- **More than 10,000 boxes are refused** by name: it is a box a hundred times too small, not a chart.
- **A series of one value a row** makes bricks, and columns read from closes. Averaged candles need opens, highs and lows, and are refused without them.
- **`mergeTo` is taken as an Indicator takes it**: the form is computed over the weeks, each at its last row.

### A row may be a run of boxes

A Price Range takes `inBoxes: { size: 500, as: 'bricks' }` or `as: 'columns'`. A row is then a **run**: from its open to its close in whole boxes, all one way. A day that rose by three bricks is one row, and a column of X is one row, dated
by the day it began. So a position is still a date, and the tooltip, the selection, Event Marks, the user's Sketches, the zoom and the Navigator go on as they are.

- **What a run cannot be is refused**: a wick, a volume, a length that is no whole number of boxes, no length at all. So is a second Price Range beside it, which would want places of its own.
- **The axis is packed** ([ADR-0301](0301-candles-stand-on-calendar-time-unless-the-consumer-packs-the-sessions.md)), and refused if it is not: a brick is no stretch of time. The switch to calendar time under Chart Filters is not offered.
- **A run of bricks takes a place for each brick**, so that all bricks are as wide, and each stands past the corner of the last. No time of day is made up for the second brick of a day. The Notes say that the places are bricks,
  or columns, and not days.
- **A brick is hollow where it rises and filled where it falls**, as a candle is, in the same Visual Tokens. An X and an O fill their box, centred on their price, up to twice as wide as they are high: past that, rows of them read as stripes.
- **They do not merge** ([ADR-0302](0302-past-the-plots-pixels-candles-merge-into-the-markets-own-periods.md)): a brick of two sizes is no brick. Past three device pixels a brick or a column nothing is drawn, and the Notes say how many there are and
  what to do. Where an X would be smaller than five device pixels either way, a column stands as a bar, hollow for X and filled for O, and the Notes say that. The Navigator, forty pixels high, draws bars always.

### A Chart Spec asks by name

A `priceRange` or a `level` on an axis of dates takes `"form": { "kind": "renko", "box": 500 }`, and `draw_board` with it. The model computes nothing, and the answer has the note, so it can say which box was chosen.

- **Bricks and columns pack the axis by themselves**, and a spec that says `"packed": false` beside them is refused: it asks for two things that cannot both be.
- **The series keeps the spec's own `id`**, so a Board's links go on naming it, and takes the form's name.
- **Indicators in the same spec are computed of the rows themselves.** Beside averaged candles they are what they were, and a Note says that they are of the prices and not of the candles. Beside bricks and columns, which have no
  place for each day, they are refused.
- **What the form has no place for is refused at its path**: an interval, a forecast, a named part, tooltip columns, a line's own drawing (`line`, `marker`, `step`). Volumes are left out beside boxes, and the Notes say so.

## Considered

- **Forms the chart computes while it draws**, `form: 'renko'` on a series of days: the CSV and the table would hold other rows than the picture, or the chart would compute rows into them. An Indicator was decided the other way for the same
  reason.
- **A row for each brick, on an axis of names** (`2026-10-05`, `2026-10-05 (2)`): needs no wider places, and loses everything that knows a date.
- **Times of day made up** for a day's second brick, as Highcharts does: a tooltip then says 00:00:00.001.
- **The true range alone as the default box**: ten years of days are over a thousand bricks, and nothing is drawn.
- **Bricks begun at the first close** and not on multiples: their edges then have no numbers on the axis, and the chart changes when an earlier row is loaded.
- **Wicks on bricks**, as TradingView offers: a third thing for one shape to say. Left for whoever asks.
- **Kagi and line break charts**: not in the list. A line break is a run of another rule and could be a form beside these; a Kagi is a line whose weight changes, and is a drawing of its own.
