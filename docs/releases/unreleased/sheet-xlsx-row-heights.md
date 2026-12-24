Product: ExSheet
Kind: Behaviour
Docs: exsheet/xlsx
ADR: 0873

An `.xlsx` opens with the row heights set in it, its text wrapped, at the top, middle or bottom of its row and indented as
the file says, and is saved with them. Before, every row opened at one height with its text on one line at the bottom,
and the Open Report listed each. `rowHeights`, `verticalAlignment` and `textLayout` now report only what a Sheet cannot
hold: a height or an indent past Excel's own limits, text justified or distributed down its row, rotation and shrinking.
