Product: ExChart
Kind: Added
Docs: exchart/candles#market-depth
ADR: 0944

`MarketDepth.Of` (`marketDepthOf` in TypeScript) draws the depth of an order book: at each price, what is bid there or higher and offered there or lower, added up exactly from the best price, with a line in the middle and a note of the spread. `within` leaves out orders too far from the market and says how many. In a Chart Spec a series asks with `"depth": { "of": "bids" }`.
