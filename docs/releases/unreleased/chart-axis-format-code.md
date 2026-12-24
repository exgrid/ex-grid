Product: ExChart
Kind: Behaviour
Docs: exchart/series#numbers-on-a-vertical-axis
ADR: 0810

A vertical axis is written by the format code (`FormatCode`, `formatCode`) the series on it share: a series declared `0.0%` reads against an axis of 0.0%, 20.0%, 40.0%, where it read 0, 0.2, 0.4, and the chart's summary says the axis' range the same way. A chart whose series declare codes looks different without a change of yours; one whose series declare none, a `Format`, or different codes on one axis keeps plain numbers. The room beside the plot grows where a label such as `12,500,000` does not fit, which narrows that chart's plot. `VerticalAxis.FormatCode` (`formatCode`) says the code an axis was written by.
