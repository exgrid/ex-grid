Product: ExChart
Kind: Added
Docs: exchart/series#gantt-charts-and-timelines
ADR: 0962

A chart can draw tasks from one moment to another, as a Gantt chart or a timeline. `ChartSeries.Planned` (`kind: 'task'` with `tasks` in TypeScript) takes each task's row, its beginning and its end, how much of it is done, a label and a heading, and `Tasks.Links` says what waits for what. The last day of a task counts, a task without an end yet ends in a point, and a link that does not hold is red and named under the chart.
