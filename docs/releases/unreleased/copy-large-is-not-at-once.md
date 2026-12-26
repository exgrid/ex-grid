Product: ExGrid
Kind: Behaviour
Docs: exgrid/clipboard#a-copy-that-takes-time
ADR: 0980

A copy of more than 20,000 cells is no longer on the clipboard as Ctrl+C returns, even where the grid holds every row. A script or a test that reads the clipboard straight after such a copy waits for `data-ex-settled` on the grid's root first.
