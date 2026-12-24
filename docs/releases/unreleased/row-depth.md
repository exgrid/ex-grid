Product: ExGrid
Kind: Added
Docs: exgrid/data#row-groups-and-subtotals
ADR: 0860

`rowDepth` (in Blazor `RowDepth`) says how deep a row stands, and the grid sets the row's toggle and text in by it and tells a screen reader the level; a grouped source answers it as `groups.depthOf` (`Groups.DepthOf`), so a group's name needs no spaces before it.
