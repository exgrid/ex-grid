Product: ExChart
Kind: Added
Docs: exchart/series#radar-charts-and-bars-around-a-middle
ADR: 0960

Names can stand around a middle. `Polar` on a chart's definition (`polar` in TypeScript) draws its Levels as the shapes of a radar chart and its Amounts as bars around a circle, beside or on top of one another. Every spoke has the same scale and every ring says its number, the middle is zero unless `From` says otherwise, and a Note then says what it is. A shape is open where a value is missing.
