Product: ExPivot
Kind: Added
Docs: expivot/layout#the-field-list-elsewhere-on-the-page
ADR: 0784

The Field List can stand elsewhere on your page, in a side panel or a drawer, and still builds the same report: drags
onto the report, menus and Defer Layout Update included. In React hand the pivot the element as `fieldListPlace`; in
Blazor put an `ExPivotFieldList` where you want it and hand it and the pivot one `PivotFieldListPlace`.
`MantinePivotFieldList` and `MuiPivotFieldList` are that element in the theme's colours.
