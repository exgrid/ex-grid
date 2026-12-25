Product: ExChart
Kind: Added
Docs: exchart/spec#a-line-a-desk-from-one-long-table
ADR: 0903

A Chart Spec takes `"bins"` on an axis of numbers: `{}`, `{ "width": 5000 }` or `{ "count": 20 }`. An `"amount"` then names `x` and no `y` and is how many of its rows lie in each bin, so an AI draws a histogram without counting anything.
