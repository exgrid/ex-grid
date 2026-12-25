Product: ExChart
Kind: Added
Docs: exchart/series#ranges-and-dumbbells
ADR: 0908

Range bars and dumbbells. A series of `SeriesKind.Span` (`kind: 'span'` in TypeScript) holds two values at each position, `From` and `To`, and draws what lies between them: a pale bar with a heavy line at each end, such as a day's low and high, or, where `Ends` names the two, such as last year and this, an open circle, a filled one and the line between. The Notes say which circle is which, the tooltip gives the exact difference, and a position that has only one of two named values shows that one. `ChartSeries.Between` makes one. Spans stand side by side, beside Amounts, on names, dates or numbers, upright or lying.
