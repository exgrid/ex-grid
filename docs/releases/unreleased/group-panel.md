Product: ExGrid
Kind: Added
Docs: exgrid/data#row-groups-and-subtotals
ADR: 0862

`showGroupPanel` (`ShowGroupPanel`) puts a band above the header with the columns the rows are grouped by. Drop a header on it to group by that column, drag its chips to change the order, and press a chip's button to stop. `groupedBy` and `onGroupedByChanged` carry the list, and the column menu has the same two commands. Set `groupable: false` (`IsGroupable`) on a column to keep the user from grouping by it.
