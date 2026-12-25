Product: ExGrid
Kind: Fixed
Docs: exgrid
ADR: 0053

In a grid of several hundred thousand rows, changing the browser's zoom keeps the rows in view. Past the height a browser lays out, about 800,000 rows of 28 px at 150% and 600,000 at 200%, a zoom showed other rows: over a million rows, row 900,000 at the top became row 999,979 at 150%, and row 798,893 back at 100%. A cell selected as such a grid opens is in view at any zoom; it opened at the end of the rows. Earlier versions did the same.
