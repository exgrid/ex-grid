Product: ExBoard
Kind: Added
Docs: exboard#the-draw-board-tool
ADR: 0892

`draw_board`'s answer tells the model what it cannot see of the Board: columns too narrow for what is in them (`####`, or text cut), rows and columns of a sheet reached only by scrolling, and names a chart has no room for, each with the size that shows them where there is one. Hand the answer the width you draw the Board at (`width`) to be told what depends on it. The tool's definition asks the model to correct it and send the Board again.
