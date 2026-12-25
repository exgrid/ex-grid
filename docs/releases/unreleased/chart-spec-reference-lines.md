Product: ExChart
Kind: Added
Docs: exchart/spec#a-limit-from-the-data--or-from-the-conversation
ADR: 0814

A Chart Spec draws limits, targets and averages with `referenceLines`. A value is read from a table's one row, `{"data": "limits", "column": "limit", "where": {"column": "desk", "equals": "Rates"}}`, taken as a series' `mean` or `median`, or written as a number, which the Notes and the answer then say was written and not read. A value the data does not hold leaves the line out and is said, and the chart is drawn.
