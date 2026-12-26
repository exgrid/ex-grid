Product: ExChart
Kind: Behaviour
Docs: exchart/panels#prices-on-a-logarithmic-axis
ADR: 0964

A chart of several panels asked for a logarithmic vertical axis gives it to every panel that can take it. One value at or below zero, or one amount, in any panel kept the whole chart proportional; it now keeps its own panel so, and the note names that panel. To keep the others proportional too, name them in `PanelScales`. The summary read aloud says which axes are logarithmic.
