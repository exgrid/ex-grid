Product: ExGrid
Kind: Added
Docs: exgrid/sorting-filtering#a-filter-under-each-header
ADR: 0853

`showFilterRow` (`ShowFilterRow` in ExGrid for Blazor) puts a field under each header, so a column is filtered without opening its menu: `rat`, `=Rates`, `UST*`, `>=1000`, `2026-12-24`, or `=` for the Blanks. The field and the column menu show one condition, and a text that reads as none is marked with its reason while the rows stay as they were.
