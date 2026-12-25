Product: ExGrid
Kind: Fixed
Docs: exgrid/columns#reading-what-is-cut
ADR: 0051

Under Blazor, the Formula Bar goes on showing the selected cell, and an edit of it is entered, after the rows were scrolled far from it. Over more than 256 rows in memory the bar went blank a few hundred rows away, and without a Row Key what was typed was thrown away. Under React only a source of your own that hands the grid a part of its rows was affected.
