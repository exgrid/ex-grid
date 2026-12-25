Product: ExBoard
Kind: Added
Docs: exboard#slicers-for-the-whole-board
ADR: 0884

A link from a pivot can say `"by": "filters"`: the views it reaches then show the rows the pivot is filtered to, so the
pivot's slicers and timeline filter the whole Board. It narrows by the values of the `on` columns, so name each column the
user can filter by. An AI can write one through `draw_board`.
