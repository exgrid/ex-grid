Product: ExGrid
Kind: Fixed
Docs: exgrid/data#pinned-rows-and-a-totals-line
ADR: 0600

A click in the editor of a cell in a Pinned Row, or in a frozen row of ExSheet, places the caret there. Before, it committed the
edit and closed the editor, and what was typed next replaced the value.
