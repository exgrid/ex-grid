Product: ExChart
Kind: Added
Docs: exchart/spec#a-line-a-desk-from-one-long-table
ADR: 0902

A Chart Spec takes `"round": "pie"` or `"donut"` over series with a `"stack"` and `"share": true`, so an AI draws the parts of a whole as circles. `x` may be left out there: each row is then a slice of one circle.
