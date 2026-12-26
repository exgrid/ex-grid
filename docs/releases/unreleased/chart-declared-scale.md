Product: ExChart
Kind: Added
Docs: exchart/panels#prices-on-a-logarithmic-axis
ADR: 0964

`ChartDefinition.YScale` (`yScale`) declares a logarithmic vertical axis in the chart itself, where only the page could switch to one, and `PanelScales` (`panelScales`) says it of one panel by its name. The switch you hand over beside the definition still wins. An `Indicator` hands over the `PanelScales` of its own panel, so that an RSI keeps its even steps beneath logarithmic prices.
