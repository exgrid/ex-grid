Product: ExChart
Kind: Behaviour
Docs: exchart/surface#many-points
ADR: 0967

A sampled surface's axes are marked at round numbers, not at the places it was sampled, such as 0.0417, and its slice is a chart along numbers. A table that was sampled says so with `IsSampled` (`sampled` in TypeScript). An axis placed by value with more than twelve values is marked at round numbers too.
