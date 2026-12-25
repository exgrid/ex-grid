Product: ExChart
Kind: Added
Docs: exchart/spec#values-written-on-the-chart
ADR: 0817

A Chart Spec's bars take `pointLabels`, and `"stackLabels": {"at": ["all"]}` beside `series` writes what each stack comes to. A spec none of whose series names a stack is refused there, by its path. `draw_chart`'s definition describes both.
