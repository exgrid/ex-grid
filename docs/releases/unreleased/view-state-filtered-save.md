Product: ExGrid
Kind: Fixed
Docs: exgrid/columns#keeping-a-view
ADR: 0207

In React, a view whose filter was set in the grid can be written as a View State: the new `taggedFilterOf` from `@ex-grid/core` gives each of the source's operands the type its column's JSON writes, the inverse of `engineFilterOf`. Before, `GridViewStateJson.write` threw on such a filter, as the Docs Site's "Save and restore a view" Example did once P&L was filtered.
