Product: ExGrid
Kind: Added
Docs: exgrid/data#a-source-of-your-own--a-million-rows
ADR: 0051

A `GridSource` of your own in TypeScript may take `holdPosition`: the grid tells it the position of the selected cell's row, and the source names that row in `beyond` while its Window does not hold it. The Formula Bar then goes on showing the cell, and an edit of it is entered, however far the rows are scrolled. A source without it works as before.
