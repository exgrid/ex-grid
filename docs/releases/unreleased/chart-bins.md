Product: ExChart
Kind: Added
Docs: exchart/series#histograms
ADR: 0903

Histograms. `BinWidth` on an axis of numbers (`binWidth` in TypeScript) divides it into bins: an Amount's bars cover their bins and touch, a position is said by its bin's edges, and a drag narrows to whole bins. `Bins.Of(values)` (`binsOf`) in the engine counts your values, by a width or a number of bins you give or by the one the values ask for, and its `Note` says the width and the rule. A value on an edge is counted in the bin above it, zero is always an edge, and a value no bin holds is refused, never left out.
