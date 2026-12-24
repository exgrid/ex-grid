Product: ExChart
Kind: Added
Docs: exchart/series#box-plots
ADR: 0907

Box plots. A series of `SeriesKind.Distribution` (`kind: 'distribution'` in TypeScript) draws the many values at a position as a box from the lower to the upper quartile, with its median, its whiskers, its mean and each value beyond. `Distribution.Of(groups)` (`distributionOf`) computes the figures as Excel's `QUARTILE.INC` does, its whiskers the last value within one and a half times the box, the lowest and the highest, or two percentiles; boxes a database computed are handed in as they are. The Notes always say what the whiskers reach, and count missing values and boxes of fewer than five. Boxes stand side by side, beside Amounts, on names, dates or numbers, upright or lying.
