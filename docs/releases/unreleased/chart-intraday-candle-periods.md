Product: ExChart
Kind: Behaviour
Docs: exchart/candles#candles-within-the-day
ADR: 0302

Candles of minutes merge into 1, 5, 15 and 30 minutes, 1 and 4 hours and a day, counted from when the session opens, before they merge into weeks. `CandlePeriod` has a value for each, and `MergeTo` takes them. A chart of rows within the day that was too narrow for them used to show one candle a week and now shows the finest period that fits: set `MergeTo = CandlePeriod.Week` to keep the weeks. Code that switches over every `CandlePeriod` has seven more cases.
