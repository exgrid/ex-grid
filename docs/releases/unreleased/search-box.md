Product: ExGrid
Kind: Added
Docs: exgrid/sorting-filtering#search-every-column
ADR: 0852

`showSearchBox` (`ShowSearchBox` in ExGrid for Blazor) puts one field above the header: the rows are narrowed to those that hold every word typed, in any column shown, as it is displayed. The search is part of the filter, `GridFilter.search`, so a fetching source sends it to the server and a saved view keeps it; `search(text)` on the grid's handle (`SearchAsync`) is for a box of your own.
