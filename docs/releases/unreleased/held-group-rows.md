Product: ExGrid
Kind: Added
Docs: exgrid/data#row-groups-and-subtotals
ADR: 0711

Over rows grouped by `GridSource.from`, an open group's row stays under the header while the group's rows scroll by; `holdGroupRows: false` on the grouping (`HoldGroupRows = false` in C#) lets it scroll away. A source of your own hands `groupSpans` in its state (in C#, `IGroupSpansSource<TRow>`) to have the same.
