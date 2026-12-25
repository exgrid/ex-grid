Product: ExGrid
Kind: Added
Docs: exgrid/sorting-filtering#conditions-across-columns
ADR: 0855

Conditions on several columns are joined by And, Or and groups, in a panel that `ShowFilterBuilder` (`showFilterBuilder`) opens from a band above the header, which also says the conditions in force. They are the Filter's new `where`: a source that answers queries by hand reads it beside `columns` and `search` before it shows the builder.
