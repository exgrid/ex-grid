Product: ExChart
Kind: Added
Docs: exchart/spec#bars-that-open-into-what-is-under-them
ADR: 0937

A Chart Spec's `"drill": ["desk", "trader"]` on an axis of labels names the columns its bars open into. One table with a row a trader is enough: each bar is the exact sum of the rows under it, and the answer says how many were added up. `ChartSpec.Read(json, tables, opened)` (`readChartSpec(json, tables, { opened })`) reads the chart that stands under the names gone into.
