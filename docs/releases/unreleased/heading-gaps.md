Product: ExGrid
Kind: Added
Docs: exsheet/workbook#hidden-rows-and-columns
ADR: 0731

A heading can mark rows or columns the Consumer leaves out beside it, as Excel's double line marks hidden ones:
`rowHeadingGaps` answers, for a row's position, which edge of its Row Heading is marked (`before`, `after` or
`both`), and a column's `headingGap` does the same for its header. The edge is drawn in `--ex-heading-gap-color`.
It paints only; nothing else about the grid changes.
