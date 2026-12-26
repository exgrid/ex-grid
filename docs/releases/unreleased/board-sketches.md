Product: ExBoard
Kind: Added
Docs: exboard#the-draw-board-tool
ADR: 0966

The user and an AI draw on one chart of a Board. Where a chart view's Chart Spec holds `sketches`, an empty list among them, the user may draw on it, change what the AI drew and take it off; that is part of the Board Diff, is kept when the Board is sent again, and is named in the answer the AI reads next. The definition of `draw_board` is about 2,300 characters longer on each turn that offers it.
