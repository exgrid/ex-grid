Product: ExGrid
Kind: Added
Docs: exgrid/data#row-groups-and-subtotals
ADR: 0710

`GridSource.from(rows, { grouping })`, and in C# `GridSource.From(rows, new GridRowGrouping<TRow>(by, groupRow))`, gathers rows held in memory under group rows and subtotal rows you make, by one column or several; the source's `groups` holds which groups are open, and the figures follow the Filter and live data.
