Product: ExChart
Kind: Added
Docs: exchart/tooltip#reading-a-level-off-the-axes
ADR: 0818

A chart whose axis sets `Crosshair` (`crosshair: true`) writes the pointer's height on each vertical axis and the date or number under it, with a line across at that height. The height is written as finely as a pixel tells it; a scatter's mark, and the value the arrow keys or a tap are on, are written as they are.
