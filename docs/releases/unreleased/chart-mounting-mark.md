Product: ExChart
Kind: Fixed
Docs: exchart#a-chart-drawn-in-the-browser

On Blazor, the element an `ExChart` or an `ExSurface` is drawn in is marked `aria-busy="true"` and `data-ex-mounting="chart"` until its script has attached, as a grid's, a Sheet's and a pivot's are. A chart that reads a source stays busy until the answer, as before.
