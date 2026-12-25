Product: ExChart
Kind: Added
Docs: exchart/candles#indicators
ADR: 0940

`Indicator` (`indicatorOf` in TypeScript) computes what is read beside a price: simple, exponential, weighted and triangular averages, Bollinger Bands, RSI, MACD, stochastic, momentum, rate of change, average true range, VWAP, on-balance volume and accumulation/distribution. Each comes back as ordinary series with its lines, its panel's height and a note that says how it was computed; it has no value before there are as many rows as it is over. In a Chart Spec, and so in a Board, a series asks with `"indicators": [{ "kind": "rsi" }]`.
