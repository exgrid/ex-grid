Product: ExBoard
Kind: Added
Docs: exboard#a-small-line-beside-each-number
ADR: 0958

A Board's grid draws a small line, or small columns, beside a column's number, by the column's `trend`: `{"by": "day", "every": "month"}` for the figure of each group and the grand total along a column of the input, or `{"of": ["jan", "feb", "mar"]}` for a row's own columns. `as` chooses `line`, `columns` or `winLoss`. Each row is on a scale of its own, and `draw_board`'s answer says so. `draw_board` offers it.
