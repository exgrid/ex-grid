Product: ExChart
Kind: Added
Docs: exchart/spec#a-line-a-desk-from-one-long-table
ADR: 0951

In a Chart Spec, a series of the kind `flow` draws a Sankey diagram: from a table with a row a flow by its `from` and `to` columns, or from one with a row a deal by the `levels` each row runs through. Rows between the same two names are added up. The answer to the model says what comes in at the beginning, what arrives at each end and the largest flow.
