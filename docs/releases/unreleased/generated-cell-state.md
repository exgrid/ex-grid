Product: ExGrid
Kind: Added
Docs: exgrid/appearance#visual-tokens
ADR: 0893

`CellState.Generated` (`'generated'` in React) says that an AI wrote a cell's value: a small four-pointed star in the cell's top right corner, in the new Visual Token `--ex-state-generated-mark`, which the MudBlazor, Mantine and MUI Wrappers map onto their themes. It differs from the triangle of `Modified` by its shape as well as its colour, and works for a collapsed Header Group's Hidden Mark too.
