Product: ExChart
Kind: Fixed
Docs: exchart/series
ADR: 0251

A series with two points at one position is refused for that: `'P&L' has two points at position 1, and a series holds one value a position.` The refusal said that the points were out of order, which they were not.
