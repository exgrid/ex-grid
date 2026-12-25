Product: ExChart
Kind: Added
Docs: exchart/spec#a-line-a-desk-from-one-long-table
ADR: 0952

In a Chart Spec, a series of the kind `stage` draws a funnel from a table with a row a step, and `"stages": "pyramid"` turns it over. The answer to the model says for each series how much got to the last step, its share of the first, and the step that lets the least through.
