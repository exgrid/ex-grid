Product: ExGrid
Kind: Fixed
Docs: exgrid/clipboard#paste
ADR: 0005

Pasting a table that holds merged cells, copied from Excel or a web page, puts each value under its own column and row.
Before, the cells a merge covers were left out, so every value after one in its row landed a column too far left.
