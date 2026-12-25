Product: ExGrid
Kind: Added
Docs: exgrid/data#row-groups-and-subtotals
ADR: 0710

A grouping of `GridSource.from` takes `orderValue` (in C#, `OrderValue` on `GridRowGrouping`): the number a group is ordered by when a Sort names a column, for a figure its group row shows in a column of another type, such as a count in a column of text. Left out, groups are ordered by what their rows show, as before.
