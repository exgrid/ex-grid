Product: ExBoard
Kind: Added
Docs: exboard#the-draw-board-tool
ADR: 0720

A `draw_board` call may bind an input to its rows as well as to a Data Handle: each row an array of its values in the order the Board declares the input's columns, read by the declared types and refused by path (`data.daily[3][1]`) when a row or a value does not fit. The answer says what was read of each such input in a fixed length, its rows counted, each number column's sum and its Blanks. The tool's schema and description change; a call that binds every input by handle is answered as before.
