Product: ExSheet
Kind: Behaviour
Docs: exsheet/xlsx
ADR: 0877

An `.xlsx` opens with its merged cells merged, and is saved with them. Before, each opened as the cells it covers, with its
text in the first, and the Open Report listed `mergedCells`. It now lists only merged cells over values Excel hides, which open
unmerged with every value shown, and a list of merged cells Excel itself would repair.
