Product: ExGrid
Kind: Added
Docs: exgrid/appearance#a-height-set-by-the-user
ADR: 0871

`onRowHeightChanged` (`OnRowHeightChanged` in C#) lets a user set a row's height: the lower edge of its Row Heading is dragged, double-clicked for the height the row needs, or Row height… and Fit row height are chosen in the Context Menu. The grid says the height and the rows, every whole row selected among them, and the page's source names it. Without the handler nothing changes.
