Product: ExGrid
Kind: Fixed
Docs: exgrid/data#pinned-rows-and-a-totals-line
ADR: 0600

With Pinned Rows at the top and Pinned Columns beside them, the Focus and a Selection in a pinned column were painted
one band of pinned rows low, over the cell under the one selected, and a pinned cell inside both drew two outlines.
They now lie on their cells. ExSheet's Frozen Panes showed it first.
