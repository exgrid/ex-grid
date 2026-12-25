Product: ExGrid
Kind: Added
Docs: exgrid/appearance
ADR: 0731

For a Consumer that leaves rows or columns out of what it hands the grid, `rowNumber` answers the number the grid's
words name a row by (a line of Find All's list, a cell a Replace could not write, the Cell Editor's name), and a paste
intent's `standsIn` says which cells a block pasted onto one cell stands in, so the Selection covers those. ExSheet
gives both over hidden rows.
