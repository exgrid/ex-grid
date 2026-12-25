Product: ExChart
Kind: Added
Docs: exchart/spec#percentages-and-dates
ADR: 0810

A Chart Spec says how its numbers are written: a series and the axis across take `format`, an Excel format code such as `0.0%` or `mmm yyyy`, and a surface `xFormat`, `yFormat` and `zFormat`. A code the reader does not take, or one of the wrong kind, is refused at its path. `draw_chart`'s definition describes them.
