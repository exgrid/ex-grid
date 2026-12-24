Product: ExBoard
Kind: Added
Docs: exboard#the-draw-board-tool
ADR: 0807

A Board's grid takes `where`, written as a figure's is: `"where": {"day": {"from": "2026-12-01", "to": "2026-12-31"}, "desk": ["Rates", "FX"]}`. The grid opens filtered on those columns, and the user sees the filter on the header and lifts it from the column menu. `draw_board`'s definition describes it in place of the View State's `filter`, which a model could not write from what it was told; `filter` is still read. The tool's answer now names the columns a grid opens filtered on.
