Product: ExChart
Kind: Added
Docs: exchart/spec#the-period-a-chart-opens-at
ADR: 0939

A Chart Spec's `axis.periods` lists the buttons for periods and `axis.shows` the one the chart opens at, such as `"3 months"`. The answer says the dates it comes to and which buttons the data are too short for. `ChartSpec.ReadAsync` takes a `ChartPeriod` in place of two ends (`readChartSpecThrough`'s `period`), and `ExChart` given a `Spec` opens at the one it says.
