Product: ExChart
Kind: Fixed
Docs: exchart/spec#hourly-candles
ADR: 0301

A Chart Spec whose dates axis is `packed` may have a level, an amount or any other series beside its price range. It was refused, saying that the chart had no price range, because each series was checked alone.
