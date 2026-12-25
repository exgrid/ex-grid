Product: ExChart
Kind: Added
Docs: exchart/series#amounts-as-bars
ADR: 0750

A chart draws bars. A series of the new Series Kind `SeriesKind.Amount` (`kind: 'amount'`), a quantity that belongs whole
to one position such as a desk's P&L or a cash flow on its date, is an upright bar from zero, beside the panel's other
Amounts or, where they name the same `Stack` (`stack`), on top of them. The tooltip gives a stack's exact total, a line
marks it where the stack holds both signs, and a stack that lacks a value has none. A Chart Spec, and so `draw_chart`,
takes the same `"kind": "amount"` and `"stack"`.
