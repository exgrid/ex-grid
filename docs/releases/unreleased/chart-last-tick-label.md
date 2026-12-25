Product: ExChart
Kind: Fixed
Docs: exchart/series#axes
ADR: 0816

The label of a tick at the end of the range was cut at the chart's edge, on screen and in the SVG and PNG files: the last date of a week of days lost its half. The plot now gives it room.
