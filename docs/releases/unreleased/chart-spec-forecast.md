Product: ExChart
Kind: Added
Docs: exchart/spec#which-rows-are-a-forecast
ADR: 0812

A Chart Spec names the column that says which rows are expected and the values that mark them, `"forecast": {"column": "scenario", "values": ["Forecast"]}`, and those rows are drawn as a forecast. A value no row holds is said in the Notes and in the tool's answer, with the values the column holds. `draw_chart`'s definition describes it, and `ChartSpecReading.Remarks` holds what the reading found to say.
