Product: ExChart
Kind: Added
Docs: exchart/series#times-of-the-day
ADR: 0816

A Dates axis holds the time of day. `ChartAxis.PositionOf(dateTime)` (`datePosition('2026-06-11 09:30')` in TypeScript) makes a position, and a chart whose points have times has ticks on a clock's steps, down to the milliseconds, with each day said once under them. The tooltip, the summary, the table, the CSV and Chart Filters say and take `2026-06-11 09:30`, and a format code may write times, as `hh:mm`. A chart whose points are days alone keeps its ticks.
