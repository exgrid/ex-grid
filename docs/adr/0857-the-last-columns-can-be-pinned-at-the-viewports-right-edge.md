# The last columns can be pinned at the Viewport's right edge

*Decided on 2026-12-24, in the project thread "Strengthen ExGrid's editors and search", as item 33 of the gap analysis.*

## Context

Pinned Columns are the leading ones (ADR-0004). What a row ends in — its total, its state, its actions — is then out of sight until the grid is scrolled to its end, and a Consumer who wants it in sight has to
put it first, where a reader does not look for it. Every grid the gap analysis compared holds columns at both edges. ExGrid already holds rows at both (ADR-0600).

## Decision

### 1. A second count

`pinnedTrailingColumnCount` holds the last *n* columns, as `pinnedTrailingRowCount` holds the last rows. Which columns they are is still said by the order alone: there is no per-column side that could disagree
with it. A column is pinned at one edge, so the two counts together never exceed the columns, and the grid refuses them by name if they do.

### 2. The columns keep one coordinate

Every column's offset stays its place in the content, pinned or not, at either edge. A trailing Pinned Column stands in that place when the grid is scrolled to its end, and at any other scroll it is drawn
as far back as the scroll has still to go. So:

- `ColumnGeometry` answers which **band** a column is painted in (`leading`, `scrollable`, `trailing`) and how far from its offset it is drawn, and every layer that places something over a column asks it:
  the selection, the header's marks, Header Groups, the Cell Editor, the fill handle, the grips, the drag guides.
- A cell is `position: sticky` with a `right`, as a leading one is with a `left`. A gap stands before the trailing cells for the columns virtualised away, so each has its place in the flow to stick from.
  Nothing is measured and no scroll handler moves anything (ADR-0021's rule, kept by ADR-0350 section 6).
- Where every column fits, the trailing ones stand after the others and not at the Viewport's edge: nothing scrolls, so there is nothing to hold them against.

The layer that paints the Selection over the leading block paints it over the trailing one too, each rectangle where its band is held. A range across a boundary is drawn whole in each band and cut there, so its
outline meets with no seam, as it did at the one boundary.

**A rule stands on the block's left edge**, in the header, the Filter Row and every row, as one stands on a band of Pinned Rows. A figure is aligned to the right, so what is left of it beside the block is its *first*
digits: `1,234` cut there reads as `1,2`. The rule shows that it is cut. It is an inset shadow the block's first cell names, and takes the Theme's `--ex-pinned-trailing-rule-color`. The leading block has none and
is unchanged.

### 3. What each part of the grid does with it

- **Reveal.** A scrollable column is brought clear of both blocks. A pinned one never scrolls the grid. The browser's own scroll of a caret is told both widths (`scroll-padding`).
- **Press.** A pixel over the trailing block is the column drawn there, whatever lies beneath it. A fill handle beneath the block cannot be grabbed, as it cannot be seen.
- **Header Groups.** A group inside the block is held with it. One across its boundary is refused by name, as at the other (ADR-0032).
- **Reorder.** A drag, and *Move left* and *Move right*, stay inside the block they start in.
- **The Column Panel** (ADR-0856) lists the block under a heading of its own, and `ColumnsChosen` says how many of the columns shown are in it.

### 4. A Viewport too narrow for both suspends both

ADR-0045 suspends pinning while it leaves the scrollable columns less than 40px. The two blocks are counted together and suspended together: which one matters more to the reader is not something the grid can know.

### 5. The column menu asks for it only where it is heard

With `onPinnedTrailingCountChanged` the menu offers *Pin from this column to the right*, which asks for this column and every one after it. Without the callback the command is left out, not disabled: a grid that never
offered it, ExSheet and ExPivot among them, keeps the menu it has. *Unpin all columns* asks for none at each edge that holds one.

### 6. It is View State, and the JSON carries it

A gesture changes the count, so a saved view that dropped it would lose what the user did and say nothing (ADR-0207). A `ColumnViewState` has `pinnedTrailing`, `GridViewState` has `pinnedTrailingColumnCount` and
`withPinnedTrailing(count)`, and the JSON writes `"pinnedTrailing": true` on those columns alone. Such a document is version 2, which a release that knows only version 1 refuses by its version.

A Board's grid (ADR-0342) does not hold it: its View has no such member, and a `BoardGridChange` made from a view that pins a column there is refused.

## What was not chosen

- **A side on each column** (`pinned: 'left' | 'right'`), as AG Grid has. Two columns of one side could stand apart in the order, and the grid would have to move one or refuse. The count cannot say that.
- **A second container at the right**, scrolled in step. Two scroll containers are kept level by script on every frame, which is what one container and `sticky` were chosen to avoid (ADR-0004).
- **The block at the Viewport's edge where the columns do not fill it.** The room would open between two columns of one row.

## Consequences

- Trailing Pinned Columns are outside virtualisation and cost directly, as leading ones do. Pin a handful at each edge.
- Where a range ends just before the trailing block at the furthest scroll, the block covers the part of its outline that lies outside the range, one Device Pixel of two. *(2026-12-28: no longer. That side stays inside the range while it stands against the block, so all four are equally wide; [ADR-0008](./0008-selection-is-painted-by-an-overlay.md)'s note of that day.)*
- The C# `ColumnGeometry` keeps the leading block alone: it paints nothing, and its shared cases are unchanged. The new behaviour's cases are the Script Core's (`tests/cases/columns/trailing-geometry.json`). *(2026-12-25: that class is removed, as nothing in .NET had read it since the Script Core drew Blazor's grid; ADR-0350 section 7.)*
