Product: ExGrid
Kind: Added
Docs: exgrid/sorting-filtering#when-no-row-is-left
ADR: 0859

`ShowEmptyMessage` (`showEmptyMessage`) says in the grid that there are no rows, or that no row matches the filter, with a button that clears it. Nothing is said while a source is still fetching or after a fetch that failed.
