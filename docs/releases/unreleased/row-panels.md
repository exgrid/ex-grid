Product: ExGrid
Kind: Added
Docs: exgrid/data#a-panel-under-a-row
ADR: 0876

A row may open a panel under it for what belongs to that row: a grid of its fills, a chart, a form. Give `GridSource.from` a `rowKey` and `rowPanels: { heightOf }` (`RowPanelHeightOf` on what `GridSource.From` returns in C#), put what a panel shows in the grid's `rowPanel` (`RowPanel`), and hand the source's `rowPanels.isOpen` and `rowPanels.setOpen` to the row toggle. It is no row: the count, the Selection, a copy, a paste and Find pass it by. F6 goes into it and Shift+F6 comes back. A fetched page names the open ones in its `rowPanelHeights`, and a source of your own in its state (`IRowPanelsSource` in C#).
