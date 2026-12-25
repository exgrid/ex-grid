# Past the plot's pixels, candles merge into the market's own periods

*Decided with the user, 2026-10-20 (grilling of candlesticks and error bars, Q5), after looking at
Bloomberg and Highcharts Stock.*

Ten years of daily candles are about 2,450 bars; on a 600-pixel plot that is a quarter of a pixel
each, and a hollow body needs about three to be told from a filled one. ADR-0254's minimum and
maximum per pixel would keep the wicks but lose the open and the close.

- **Past three device pixels a candle, consecutive candles merge on calendar boundaries** (within the day since
  2026-12-24, last section): daily
  into weekly, then monthly, quarterly and yearly, the first that fits. A merged candle's open is its
  period's first open, its high the highest high, its low the lowest low, its close the last close,
  and its volume the sum. Those are the market's own weekly and monthly bars, so nothing is drawn
  that the data does not hold, and no spike is lost (ADR-0254's rule, kept). Highcharts Stock groups
  the same way.
- **It says so.** The axis title gives the period (`Weekly (merged from rows to fit)`), the Notes
  say it under the chart (`Index: weekly candles, merged from rows to fit.`), and the
  tooltip the period and its count (`2026-10-05 – 2026-10-09, 5 rows`). The CSV and the files carry
  every row. Narrowing the range brings the rows back as they are.
- **A packed axis merges on the same calendar boundaries.**
- **A Consumer may fix the period** (`ChartSeries.MergeTo`, Bloomberg's way: its user picks the
  period, 1 minute to 1 year). A fixed period that does not fit is never squashed into slivers: the
  plot draws nothing for the series and says `Index: 2,450 rows do not fit; narrow the range.`

*Amended 2026-12-25:* bricks and columns ([ADR-0943](0943-averaged-candles-bricks-and-columns-are-made-by-a-helper-and-stand-in-whole-boxes.md))
never merge, since a brick of two sizes is no brick. Past three device pixels each, none is drawn and the Notes say what to do.

## Rejected

- **Merging every n bars per pixel**: an "eleven-day bar" no market quotes and no reader can name.
- **A high-low line per pixel** (ADR-0254's shape): the open and the close are lost.

## Amended in implementation, 2026-10-20

What the first implementation (PR #192) found, recorded rather than left in the code:

- **"rows", not "daily".** The examples first read `merged from daily` and `daily bars`. A row may
  be an hour or a week; the chart knows only that it is a row, so it says `rows`. A period the
  Consumer fixed is not said to be merged "to fit": the title reads `Weekly (merged from rows)` and
  the Notes `Index: weekly candles, merged from rows.`
- **The Notes carry the period**, since ExChart draws no axis title yet (`ChartScene.XTitle` is
  computed for a Consumer who draws one).
- **When not even yearly candles fit**, the series is drawn as nothing, as a fixed period that does
  not fit is, and the Notes say `Index: 12 yearly candles do not fit; narrow the range or widen the
  chart.` The rule against slivers holds whoever chose the period.
- **A merged candle spans its rows, not its whole period.** Its body is drawn from its first row to
  its last, and a click narrows the range to those rows. On a packed axis a closed day has no slot,
  so a period's calendar edges have nowhere to stand; on a calendar axis the difference is a
  holiday at a period's edge, and the range then holds exactly the rows the candle holds.

## Periods within the day, 2026-12-24

A week was the finest period, so a morning of one-minute rows on a phone, or a month of five-minute rows on a wide
screen, merged into a candle or two a chart. Once a Dates axis held the time of day
([ADR-0816](0816-a-dates-axis-holds-the-time-of-day-and-names-each-day-once-under-its-times.md)) that was a chart of minutes with
no minutes in it.

- **The periods are 1, 5, 15 and 30 minutes, 1 and 4 hours, a day, a week, a month, a quarter and a year.** The rule is as it
  was: the first that leaves each candle three device pixels, and `ChartSeries.MergeTo` fixes one. The Notes and the title say
  `5-minute`, `Hourly`, `4-hour`, `Daily`. The minutes and hours are the ones trading screens offer; two, three and ten minutes
  are not among them, since an automatic choice needs steps far enough apart to be told from one another, and rows that are
  already ten minutes apart are drawn as they are.
- **A period within the day is counted from when the day opens, and the day's last candle is what is left.** The first hour of
  New York is 09:30 to 10:30, the seventh is 15:30 to 16:00, and no candle holds the end of one session and the start of the next.
  [TradingView](https://it.tradingview.com/support/solutions/43000796857/) counts its bars from the open of the session in the same way.
  Counted from midnight, New York's first hourly candle would hold half an hour and look like any other.
- **The open is read from the rows**: the earliest time of day any of them has, down to the quarter of an hour, so 09:30 in New
  York, 09:15 in Mumbai and midnight where the market never closes. It is read from the whole series, not from what the range
  shows, so narrowing or panning moves no candle's edges. The Consumer is asked for no calendar, and a day that opened late
  is counted as the others are.
- **A period within the day is taken only where it is whole rows long.** Rows ten minutes apart skip the quarter of an hour, which would be
  two rows, then one, and go on to 30 minutes.
- **A fixed period its rows do not make draws nothing, and the Notes say why**: `Index: rows 10 minutes apart make no 15-minute
  candles.` A week fixed on monthly rows used to draw the months and call them weekly candles.
- **A Chart Spec and `draw_board` take the period as `mergeTo`** on a Price Range, so an AI asked for hourly candles writes one key and
  does no arithmetic of its own.

This changes what is drawn for rows within the day where the plot is too narrow for them, from weeks to the finest period that
fits. The dates and the widths at which daily rows merge are as they were.

**What it leaves.** A row's position is taken as the start of its period, as trading data gives it; rows stamped at their close
fall one row late. A break at noon does not start the count again, so in a market that has one an hourly candle may hold
rows from both sides of it.

**Rejected**: counting from midnight, for the half candle above; and a parameter for the open, which a Consumer would have to
set for each market, and where forgetting it would draw plausible candles that no other screen shows.
