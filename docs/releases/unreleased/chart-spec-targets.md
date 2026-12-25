Product: ExChart
Kind: Added
Docs: exchart/spec#a-line-a-desk-from-one-long-table
ADR: 0909

A Chart Spec takes `"target"` on an amount: `{ "name": "Limit", "data": "limits", "column": "limit" }` finds each bar's limit in another table by its position, `{ "name": "Limit", "column": "limit" }` reads it from the series' own rows, and `"values": [{ "at": "Rates", "value": 5 }]` writes the ones the user said, which the chart and the answer then say were written. The answer says which limits are passed and by how much.
