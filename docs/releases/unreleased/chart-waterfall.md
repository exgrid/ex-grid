Product: ExChart
Kind: Added
Docs: exchart/series#waterfall
ADR: 0751

A chart draws a waterfall. A series declared `SeriesKind.Change` (`kind: 'change'` in TypeScript, `"change"` in a Chart
Spec) is drawn as bars that each start where the last one ended, rises hollow and falls half filled, between solid
totals: a P&L explain from an opening to a closing value, or the desks that make up the firm's. The legend says which is
an increase, a decrease and a total. A `Part` of `Total` is a value you hand in, and where the changes do not come to it
the chart says both figures; a `Part` of `Sum` is added up by the chart, exactly.
