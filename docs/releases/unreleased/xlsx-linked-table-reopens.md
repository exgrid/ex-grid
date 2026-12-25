Product: ExSheet
Kind: Behaviour
Docs: exsheet/xlsx#two-packages--and-no-component
ADR: 0833

A workbook saved with a Linked Table in it opens in ExSheet again: the worksheet written for it holds a Sheet Table, which
the Formulas read. It was refused before. It does not become a Linked Table again.
