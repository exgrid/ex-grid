# A Row Panel is room under its row, that the Consumer fills and the source opens

*Asked for by the user on 2026-12-24 in the project thread "行ごとに高さを変えられるようにする", as item 38 of the comparison with
other grids of that day ("master and detail"), with the instruction to design it carefully and then build it. The shape, room under the row and not a
row, was in the design shown to the user the same day. Sections 1 to 9 are Claude's.*

This rests on [ADR-0870](./0870-a-row-may-have-a-height-of-its-own-named-by-the-source-for-the-whole-result.md), which lets a row's place be a sum. It uses the toggle of
[ADR-0710](./0710-the-bundled-source-groups-its-rows-and-the-grid-still-computes-nothing.md) section 6 and the content slot of
[ADR-0020](./0020-action-and-template-columns.md), and changes neither.

## Context

A blotter's order has fills, a counterparty has contacts, a position has a chart. The reader wants them where the row is, without losing the
rows around it. Other grids call it master and detail: a row opens, and under it stands whatever the page puts there, often another grid.

A Consumer could not build it here. A row of another kind in the result (ADR-0024) can be tall now, but it has cells, a position, a place in
the Selection, in a copy, in Find and in Ctrl+↓. All of those would have to be taught to pass it by.

"Detail" already names something in this family: a **Detail** row is an ordinary row, one that is neither a Group nor a Total (ADR-0024). So the thing
is a **Row Panel**.

## Decision

### 1. It is room under a row, not a row

Between a row's cells and the row after it stands a panel as tall as the source says. **It has no position.** `totalCount`, the
Selection, a copy, a paste, Find, Ctrl+↓, a Sort and a Filter know nothing of it, and need no rule for it.

- A range selected across an open row is one rectangle; the panel is drawn over it, and is neither selected nor copied.
- A range that ends on an open row ends at the bottom of its cells. Its outline is whole there, and so is that of one that starts below a panel: the outline
  lies a line outside its cells (ADR-0008), so a panel leaves its own first and last line clear. The fill handle, the Selection Handle and the actions
  button (ADR-0700) stand inside the range where a panel would cover them.
- A drag that passes over a panel is on the panel's row.
- Revealing a row reveals its cells. PageDown counts the room its panel takes.
- A row's height, by hand (ADR-0871) or by its text (ADR-0872), is its cells' alone.
- A group row held under the header (ADR-0711) is held without its panel, which goes on scrolling with the rows. A Pinned Row (ADR-0600) has its panel in its band.

Rejected: **a row of its own that spans every column.** It is AG Grid's shape. It puts a row nobody can edit, sort or copy among those they can, and
every position after it moves as it opens, which here drops the Selection (ADR-0011).

### 2. The source names which are open, and how tall each is

`GridSourceState.rowPanelHeights` is a `RowHeights` (ADR-0870): the rows whose panel is open, each with its panel's height, by position in the whole
result. A row not named has none open. In C# the source is an `IRowPanelsSource`.

It is the source for ADR-0870's reason: where row 900,000 stands depends on every panel open above it. A server names them with a page
(`GridPage.rowPanelHeights`), held and dropped as a page's row heights are.

**A height is said, and never measured** (ADR-0021's rule). Contents taller than their room scroll in it. A page that wants a panel as
tall as its contents measures its own contents and says so; it is the page's own, and outside the grid's path to a paint.

### 3. The bundled source holds what is open, by Row Key

`GridSource.from(rows, { rowKey, rowPanels: { heightOf } })`. `heightOf(row)` answers how tall the panel is once open, or `undefined` for a row that has
none to open. The source then has `rowPanels`: `isOpen(row)`, `setOpen(row, open)`, `openAll()`, `closeAll()`, the `openKeys` for a page that
remembers them, and `heightsChanged()`.

- **A Row Key is required**, and a source given `rowPanels` without one is refused by name. What is open outlives a Sort, a Filter and live data, and without
  a key a new version of a row is another row (ADR-0140): its panel would close at each tick.
- **`isOpen` answers `undefined` for a row with no panel**, which is what `rowOpen` calls a row without a toggle. So the three options of ADR-0710 are
  `rowToggleColumn`, `rowOpen={row => source.rowPanels.isOpen(row)}` and `onRowToggled={({ row, open }) => source.rowPanels.setOpen(row, open)}`.
- **A group row, a subtotal row and a trailing row have none**, and `heightOf` is not asked of them. A page that has both groups and panels asks the groups first.
- A key open stays open while its row is filtered out, as a group does.
- **Opening one moves no Row Sequence Version.** No row changed its place in the order, so the Selection stands.

### 4. The Consumer fills it, through the same slot as a Template cell

`rowPanel` mounts the Consumer's content in the panel's element and answers how to take it away: a function of the slot and the row in the Script
Core, `(row) => ReactNode` in React, a `RenderFragment<TRow>` in Blazor.

- It is mounted once the panel is in the DOM, and kept while it stays painted. A new version of its row is handed to it, and it keeps its state. In the
  Script Core that is content answered as an object with an `update` and an `unmount`; content answered as the function that takes it away alone is mounted again, as a Template cell's is.
- **While the rows are flung past, panels come as empty room**, and are filled once scrolling rests (ADR-0004).
- **Scrolled away, it is taken away**, as a Template cell's is, so ten thousand open panels cost those on screen. **The one that holds the
  keyboard is not**: it stays mounted at its own place, out of sight, until the keyboard leaves it. A half-written form would otherwise be emptied by a turn of the wheel, and nobody told.
- **Closed while it holds the keyboard**, the grid takes the keyboard back, and it does not fall to the page.
- A source that opens a panel in a grid given no `rowPanel` is refused by name, before the reader meets an empty room.

### 5. It is as wide as the Viewport, and does not scroll sideways

A panel spans what is in view of the grid, the Row Headings and Pinned Columns included, and stays there while the columns scroll under it. Its contents have
nothing to do with the columns. One as wide as the content would put its middle off screen on a wide grid.

### 6. The keyboard goes in with F6 and comes back with Shift+F6

- **F6**, with the Focus on a row whose panel is open, puts the keyboard in the panel: on its first control, or on the panel itself where
  it has none, where the arrows then scroll it. A row scrolled out of view is brought back first. **What is typed after F6 waits in the Input Order (ADR-0240)
  until the panel has the keyboard**, for contents a framework still renders too, and lands in it; so Space, F6 and a word typed at machine speed over a
  circuit open the panel, enter it and fill it. On any other row the key is the browser's.
- **Shift+F6** in a panel brings it back to the grid whose panel it is, the Focus on that row; from a grid in a panel, a second one goes out one further.
- **Escape** from a control in a panel does the same, as from a control in a cell (ADR-0020). From a grid in a panel it is that grid's own, and leaves
  that grid as it always does (ADR-0012).
- Everything else typed in a panel is the panel's. Tab goes through its controls in the page's order.

F6 and Shift+F6 go from pane to pane in Excel. Rejected: Space on the toggle's cell, which already opens and closes; and Tab, which is the Selection's (ADR-0012).

### 7. The pointer in it is the panel's

A press, a wheel, a context menu, a copy or a paste in a panel is its contents'. Its text can be selected with the pointer, which a cell's cannot. The grid's own popovers
close at a press there, as at any press.

### 8. What a screen reader is told

The grid element owns only rows (ADR-0610), so a panel is `role="row"` holding one `gridcell` across every column, named "Details of {the toggle cell's text}". It
carries its row's own `aria-rowindex`: a panel is no row of the result and is not counted as one. The toggle carries `aria-expanded` as it did.

### 9. What it does not do

- **No panel as tall as its contents without being told.** The grid would have to measure on the path to a paint.
- **No Find, no copy and no export of what is in one.** The contents are the page's.
- **ExSheet has none.** A Sheet's rows are cells to the edge.

## Consequences

- `CONTEXT.md` gains **Row Panel**.
- `RowHeights` now also says panels' heights. The numbers a run crosses to a Blazor page in are the same three.
- The Definition of Done gains VZ-74 to VZ-79.
- Built in the Script Core and in both platforms' in-memory and fetching sources.
