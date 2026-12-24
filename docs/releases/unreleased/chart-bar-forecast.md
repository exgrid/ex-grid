Product: ExChart
Kind: Added
Docs: exchart/series#forecast-values
ADR: 0812

An amount's bars and a waterfall's steps say which of them are a forecast, with the same `Forecasts` (`forecasts` in TypeScript) a line takes: an amount's bar is paler with an outline in the pattern its line would have, a step keeps the fill that says a rise from a fall and takes the outline alone, and a sum the chart adds up is a forecast wherever a change in it is. A Chart Spec's `forecast` marks the rows of an `amount` or a `change` too.
