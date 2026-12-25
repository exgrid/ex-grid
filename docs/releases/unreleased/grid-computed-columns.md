Product: ExGrid
Kind: Added
Docs: exgrid/columns#columns-your-users-compute
ADR: 0894

A user can add a column computed from others, such as `=[@Revenue]-[@Cost]`, from a column's menu, and edit or remove it there. Hear `OnComputedColumnChanged` (`onComputedColumnChanged` in React), hold the definitions, which are plain JSON, and make the columns with `ComputedColumns.With` (`withComputedColumns`). They are computed in decimals, and sort, filter, copy and export as any column. A menu whose grid does not hear the change is as it was.
