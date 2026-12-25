Product: ExChart
Kind: Added
Docs: exchart/spec#a-line-a-desk-from-one-long-table
ADR: 0907

A Chart Spec takes `"kind": "distribution"`: every row at a position is a value of its box, a `"split"` puts a box for each of its values side by side, and `"whiskers"` is `"extremes"` or two percentiles, such as `[5, 95]`.
