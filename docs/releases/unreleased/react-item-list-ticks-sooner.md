Product: ExPivot
Kind: Fixed
Docs: expivot/layout
ADR: 0451

Under `@ex-grid/pivot-mantine` and `@ex-grid/pivot-mui`, ticking an Item in a field's `Filter…` answers sooner when the list is long: with 10,000 Items each tick took one to two seconds and takes less than half of one. It looks and works as before.
