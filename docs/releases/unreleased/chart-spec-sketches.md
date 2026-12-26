Product: ExChart
Kind: Added
Docs: exchart/spec#drawn-on-the-chart
ADR: 0966

An AI draws on a chart: a Chart Spec's `sketches` are the marks a user draws by hand, such as an arrow, a level, a measure or a note, and an end names a series to stand at the value it has there, so that a model that has not seen the values makes none up. `ChartSpecReading.Sketches` hands them to the chart, the answer says where each came to stand, and `ChartSketches.Say` (`sketchesSaid` in TypeScript) says a list in words.
