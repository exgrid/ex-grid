Product: ExChart
Kind: Added
Docs: exchart/tooltip#following-one-series
ADR: 0931

A page can tie a chart's series to what stands beside it. `OnFollowedSeriesChanged` (`onFollowedSeriesChanged`) says the key of the series the user points at, in the plot or in the legend, and nothing when they leave it; `FollowedSeries` (`followedSeries`) names one the chart picks out while the user points at none, such as the row a grid's Focus is on.
