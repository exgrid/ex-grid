Product: ExSheet
Kind: Fixed
Docs: exsheet/workbook#find-and-replace
ADR: 0332

A Replace All over the Workbook widens the columns of each Sheet by that Sheet's own widths. It judged them by the Sheet shown, so a number it wrote on another Sheet could stand as `####` or in E-notation, where typing it would have widened the column, and a column widened there before could be made narrower.
