Product: ExChart
Kind: Fixed
Docs: exchart/candles#candles-within-the-day
ADR: 0302

A Price Range whose `MergeTo` is finer than its rows, such as a week on monthly rows, drew the rows and called them weekly candles. It now draws nothing, and the Notes say that the rows make no such candles.
