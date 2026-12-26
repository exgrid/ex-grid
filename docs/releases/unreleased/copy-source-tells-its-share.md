Product: ExGrid
Kind: Added
Docs: exgrid/clipboard#a-copy-that-takes-time
ADR: 0980

Under React a source's `rows` is told which columns a copy takes and may say how many rows it has, through a third argument, and `copyAnswerAsync` may tell the share it has done. `copyAnswer` and `copyAnswerAsync` may now both be given, the first for copies of 20,000 cells or fewer, and `writeReadCellCap` caps what a fill reads apart from `copyCellCap`.
