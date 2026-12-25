Product: Data
Kind: Behaviour
Docs: exsheet/xlsx
ADR: 0877

The `.xlsx` file layer reads and writes merged cells: a worksheet's reader gives them as `mergedCells` (`MergedCells`), and
its writer takes them with `mergeCells` (`MergeCells`). A `mergeCells` element is no longer among `otherElements`
(`OtherElements`): a program that looked for it there reads `mergedCells`.
