Product: ExGrid
Kind: Added
Docs: exgrid/editing#dates
ADR: 0851

A Date column's `editor` can be a date's (`ColumnEditor<TRow>.Date(min, max)` in ExGrid for Blazor): a calendar stands under the cell as its edit opens, in the culture's own words and week, and a day is pressed, chosen by Alt+↓ and the arrows, or typed as before. The Edit Intent carries the date that was read.
