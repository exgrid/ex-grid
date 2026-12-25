Product: ExChart
Kind: Fixed
Docs: exchart/export#csv--svg-and-png
ADR: 0257

A saved SVG or PNG left out the notes under the chart, so a picture sent in a mail did not say that a limit stands outside the range, that a stack lacks a value or which labels were left out. It now carries every note the page shows, on a chart and on a 3D surface, and is taller by them. A surface's `SvgTextAsync` (`svgText` in React) carries them too: where you place that SVG at the surface's height, read its own.
