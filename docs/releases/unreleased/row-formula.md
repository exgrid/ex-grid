Product: Data
Kind: Added
Docs: exgrid/columns#columns-your-users-compute
ADR: 0894

`RowFormula` reads a formula such as `=([@price]-[@cost])*[@quantity]` and computes it over one row's values, in decimals. It is what a grid's computed columns are made with.
