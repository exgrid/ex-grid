Product: ExSheet
Kind: Behaviour
Docs: exsheet#a-first-sheet
ADR: 0050

A paste, a fill or a Ctrl+Enter that would write more cells than one whole column holds, 1,048,576, is refused, and the notice says so: nothing is written and the Selection stays. One cell copied and pasted over Ctrl+A crashed the browser's tab, with what was in it, and a text entered over Ctrl+A was dropped without a word. Two or more whole columns of values could be written at once, in some twenty seconds or more: write them one column at a time. `Workbook.check` (`Workbook.Check`) answers the new `tooManyCells` (`TooManyCells`), and `label` words it by the id `tooManyCells`.
