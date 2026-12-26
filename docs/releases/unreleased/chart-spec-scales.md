Product: ExChart
Kind: Added
Docs: exchart/spec#prices-read-by-their-ratios
ADR: 0964

A Chart Spec takes `"yScale": "logarithmic"`, `"panelScales"` for one panel, and `"panelHeights"`, and the definition of `draw_chart` describes them, so an AI draws prices by their ratios over what was traded in a lower panel. The answer says which axes are logarithmic and names the value that kept one from being so. The definition is about 900 characters longer.
