Product: ExGrid
Kind: Added
Docs: exgrid/columns#pinned-at-both-edges
ADR: 0857

`PinnedTrailingColumnCount` (`pinnedTrailingColumnCount`) holds the last columns at the right edge while the rest scroll, beside those `PinnedColumnCount` holds at the left. With `OnPinnedTrailingCountChanged` the column menu offers it to the user, and a `GridViewState` keeps it.
