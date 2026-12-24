Product: ExChart
Kind: Added
Docs: exchart/series#limits--targets-and-averages
ADR: 0814

A chart draws the lines its values are read against, with `ReferenceLines` (`referenceLines` in TypeScript) on its definition: a limit, a target, a band between two values, or a date across every panel. The chart writes each one's name and value along it, its axis reaches it, and one outside the range drawn is said in the Notes. `ReferenceLine.Mean` and `ReferenceLine.Median` (`meanLine`, `medianLine`) make the line at an average, and the Notes say how it was made. A `Tone` colours a limit or a target by the theme. In C#, a `ChartValue` is also made from an `int`, so a limit is `At = 5` and a date its `DayNumber`.
