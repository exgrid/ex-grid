Product: ExBoard
Kind: Added
Docs: exboard#the-draw-board-tool
ADR: 0806

A Board's grid takes input. A Board Input lists columns the user fills in, `"key": ["breakId"], "entered": [{"name": "decision", "type": "text", "choices": ["Approve", "Reject"]}, {"name": "agreed", "type": "decimal", "startsAs": "amount"}]`, and the user types, pastes or clears them on any grid that shows them; pivots, figures, charts, sheets and computed columns follow at once. The data is never edited: each entry is kept beside it, by the key that names its row, in the Board Diff's new `Inputs` (`inputs`), so it stays when the Board is drawn again. An output with `"entered": true` hands on every row filled in once the user confirms, and `BoardOutput.Take` (`take`) gives a workflow its own rows with the columns after them. `draw_board`'s definition describes both, its answer says what has been filled in, and a call that would lose entries is refused until it names the input in `reset`. An input held on a server takes no such column.
