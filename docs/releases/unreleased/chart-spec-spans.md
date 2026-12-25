Product: ExChart
Kind: Added
Docs: exchart/spec#a-line-a-desk-from-one-long-table
ADR: 0908

A Chart Spec takes `"kind": "span"`. Its two values are two columns, `"from"` and `"to"`, named by `"ends": ["2025", "2026"]` where they are one quantity twice, or one column whose rows `"ends": { "column": "year", "values": ["2025", "2026"] }` tells apart. The answer says at how many positions the second value is above the first, and the largest move each way.
