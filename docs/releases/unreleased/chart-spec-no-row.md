Product: ExChart
Kind: Added
Docs: exchart/spec#a-line-a-desk-from-one-long-table
ADR: 0905

A Chart Spec's `"noRow": "zero"` says that a part of a stack or of a split with no row at a position is 0 there, as where a counterparty has no such trade. Left out, it is missing as before, and its stack has no total. The chart's notes and the tool's answer say how many values were read so.
