Product: ExChart
Kind: Added
Docs: exchart/series#ranked-bars-and-pareto-charts
ADR: 0904

Ranked bars and Pareto charts. `Ranking.Of(names, values)` in the engine (`rankingOf` in TypeScript) stands names in the order of their values, the largest or the smallest first, and keeps the first few where you say how many; its `Note` says how many are left out and what they come to. `Cumulative.Of(points)` (`cumulativeOf`) is the line that says how much of the whole is reached, over names, months or bins alike, with a note that says what 100% is. Where a value is missing, or values lie on both sides of zero, the line has no value and the note says why.
