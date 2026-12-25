Product: ExChart
Kind: Added
Docs: exchart/spec#a-line-a-desk-from-one-long-table
ADR: 0904

A Chart Spec takes `"order"` on an axis of labels, which stands the names in the order of a series' value and keeps the first `"most"` of them, and `"cumulative"` on an `"amount"`, which draws the share of the whole reached on the other vertical axis. Together they are a Pareto chart, and an AI writes it without sorting or adding up anything.
