Product: ExChart
Kind: Added
Docs: exboard#click-a-chart-to-narrow-the-rest
ADR: 0936

A Chart Spec's reading says which rows a selected point was read from: `rowsAt` (`RowsAt` in .NET) answers its Data Handle, its table and the rows' positions, for a histogram's bar and a box as for a single bar, so that a page can list or narrow by them.
