# An indicator is computed by a helper the Consumer asks for, and names its method

*Item 23 of the list the user asked for on 2026-12-24 ("in principle support what the competitors can do"): the averages, bands and oscillators of a price
chart. Decided inside that request, for the user to change.*

## Context

A chart of prices is read with a moving average over it and an RSI below it. Highcharts has dozens of indicators, Syncfusion ten; both are switched on by a name
and computed inside the chart. ExChart draws all of them already, for each is a Level with or without an interval, an Amount, a panel and two Reference Lines, and
computes none: analytics belong to the Consumer ([ADR-0250](0250-exchart-is-a-chart-of-the-familys-data-in-three-packages-drawn-as-its-own-svg.md)), and
[ADR-0303](0303-an-interval-belongs-to-a-series-and-says-what-it-means.md) computes no width. So a Consumer writes Wilder's smoothing by hand, and an AI that
writes a Chart Spec, which holds no numbers ([ADR-0320](0320-an-ai-draws-a-chart-by-writing-a-chart-spec-that-names-data-it-never-holds.md)), cannot ask for one at all.

Indicators are easy to get wrong in a way that looks right, because one name covers several computations:

- an **RSI** averaged simply and one averaged as Wilder did differ by as much as eleven points on the thirty-three closes of a published example, and 70 is read off either;
- an **exponential average** may be begun at the first value or at the mean of the first N, which moves everything near the start;
- a **Bollinger Band** may divide by N or by N less one;
- **the first values**: libraries draw an average of twenty over the three values there are, a line that is no average of twenty;
- **a missing close** taken as nothing, or stepped over, so that "the last twenty" are twenty-one sessions of one chart and twenty of another;
- **candles merged** to weeks to fit the plot, under an average of days that is named as if it were theirs.

## Decisions

### A helper computes it, and the chart does not

As fits ([ADR-0291](0291-a-fitted-line-is-the-consumers-and-says-its-method-and-coefficients.md)), bins and rankings
([ADR-0904](0904-names-may-stand-in-the-order-of-a-value-and-a-line-may-say-how-much-of-the-whole-is-reached.md)): `indicatorOf(series, rule)` (`Indicator.Rsi(series)` and its
thirteen siblings in .NET) answers what a definition takes, and the Consumer hands it in. No option of a chart computes an indicator, and none is ever drawn that was
not asked for.

```ts
const rsi = indicatorOf(prices, { kind: 'rsi' });
new ChartDefinition({
    axis: { values: 'dates' },
    series: [prices, ...rsi.series],
    referenceLines: rsi.referenceLines,
    panelHeights: rsi.panelHeights,
    notes: [rsi.note],
});
```

What comes back are ordinary series: their colours, names and panels are the Consumer's to change, a value beside them is read as any other, and they stand in the
CSV and in "View as table" with the rest.

| Kind | Name | Drawn |
|---|---|---|
| simple, weighted, triangular, exponential average | `SMA 20`, `WMA 20`, `TMA 20`, `EMA 20` | over the series, on its axis |
| Bollinger Bands | `Bollinger 20, 2` | over it, the mean with an interval that says `±2σ` |
| price weighed by volume | `VWAP`, `Anchored VWAP` | over it |
| RSI | `RSI 14` | a panel of its own, with lines at 70 and 30 |
| MACD | `MACD 12, 26, 9` | a panel: two lines, and what lies between them as bars |
| stochastic | `Stochastic 14, 3, 3` | a panel, with lines at 80 and 20 |
| momentum, rate of change, average true range | `Momentum 10`, `ROC 10`, `ATR 14` | a panel |
| on-balance volume, accumulation and distribution | `OBV`, `A/D` | a panel |

### It names its method, and the numbers it was given

Its name is the one a dealer writes, with every number it was computed with. Its Note says the rest in one line: `RSI 14 is the part of the moves between closes that
are rises, from 0 to 100, each side averaged over 14 as Wilder did.` Defaults are those the indicator was published with, and are in the name like any other.

- **RSI and ATR are averaged as Wilder did**, begun at the mean of the first N.
- **An exponential average is begun at the mean of the first N values**, and MACD's signal at the mean of its first MACD values.
- **A Bollinger Band's deviation is divided by N**, as Bollinger's own is. The band is an interval in ADR-0303's sense, and its meaning is there: the helper computes
  the width because it was asked for one by name, and the chart still computes none.
- **An RSI or a stochastic where nothing moved has no value**: it would be nothing divided by nothing. 50 is a convention, and reads as a market in balance.
- **A rate of change measured from zero or below has none**, for the reason ADR-0904's shares have none there.

### No value before there are as many as its name says

- **An average of twenty begins at the twentieth value**, and so do its points: the nineteen before it are no gap, and no answer to an AI counts them as missing.
  What it needs is in its Note when it never gets there: a panel left empty says why.
- **After a missing value it begins again**, twenty values on. It neither steps over the gap nor takes it as zero.
- **What adds up along the axis** (OBV, A/D, a VWAP that never restarts) **has no value from the first row that lacks a figure on**: every later one would be short of
  it. A daily VWAP begins again the next day.

### Of what it is computed

- **Along a Level, an Amount or a Price Range's closes**, in the order of the axis. A Rate over an interval, a scatter and the rest have no "last twenty" and are
  refused, as are a part of a Stack, two values at one position, and a series that was thinned before it was handed in: an average over kept points is of a sample.
- **What reads highs, lows or volumes is refused where the series has none**, by name, before anything is drawn. So is a VWAP of a day over rows that are whole days.
- **Where the Consumer merges the candles** (`mergeTo`), it is computed over the merged candles and says so: `SMA 20 is the mean of the last 20 weekly closes.` Each
  value stands at its candle's last row. **Where the chart merges them only to fit** ([ADR-0302](0302-past-the-plots-pixels-candles-merge-into-the-markets-own-periods.md)), the indicator stays the
  rows', for a narrower window must not change a figure.
- **What is computed from a forecast is a forecast too**, and is drawn as one.
- **It is written as the series is**: by its format code, or with as many decimals as its values show, two at least.

After a Chart Update ([ADR-0938](0938-a-chart-takes-what-came-since-and-marks-it-until-the-next.md)) the Consumer computes it again, as everything else it hands in. Only the end differs, and that is what is handed on.

### The Chart Spec

`"indicators": [{ "kind": "simpleAverage", "periods": 20 }, { "kind": "rsi" }]` on a level, an amount or a price range. The reader calls the same helpers, so a chart
an AI asked for names its methods as any other. The spec holds no figure of the data: a period is a rule, as `most` of a ranking is.

- Each series of a split has its own, named `AAPL · SMA 20` where two would share a name. They share the panel and its lines.
- **One asked for twice is refused**, a default written out included.
- Refused with what has no order of time to compute along or is another chart: `axis.order`, bars that open into others, `round`, a heat map, and data read through a
  Chart Source, which answers what fits the plot and not every row.

## Rejected

- **`chart.indicators`**, the competitors' form: the chart computing its own series. What is drawn could not be read from the definition, the CSV would hold columns
  nobody handed in, and the two platforms' charts would each need the whole series where they draw a part.
- **Values from the first row on, over as many as there are.** It is what most libraries do.
- **The rest of Highcharts' list.** Each is a few lines for a Consumer and is drawn the same way; those here are Syncfusion's ten, and four that a price chart is
  often read with (WMA, ROC, VWAP, OBV).
- **Signals**: arrows where averages cross, or "buy". That is advice, and a Consumer's.

## Later

An indicator of an indicator (an average of an RSI) by the helper: today a Consumer hands its points to a Level and asks for that. Indicators through a Chart Source,
computed where the data lives.

*Note of 2026-12-26, [ADR-0964](0964-a-chart-definition-says-how-its-values-are-placed-and-a-chart-spec-asks-for-it.md):* an indicator also hands over the scale of its own panel, which is proportional whatever the price stands on.
