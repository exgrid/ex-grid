# A row says how deep it stands, and the grid sets it in

*Written on 2026-12-24 for the project thread "Add a tree to ExGrid" (item 36 of the comparison with other grids, which the
user asked to have built). The user asked for the tree; that the depth is an answer the grid asks for, and sections 1 to 4,
are the design it was built to, shown to the user with its pull request.*

This rewrites one line of [ADR-0024](./0024-row-kind-is-a-declared-role-not-a-hierarchy.md) ("Not depth. … nothing is
indented") and of [ADR-0710](./0710-the-bundled-source-groups-its-rows-and-the-grid-still-computes-nothing.md) section 6
("No level and no indent reach the grid"), and extends
[ADR-0610](./0610-the-grid-is-an-element-of-its-own-that-owns-the-rows-and-the-root-is-its-frame.md) (the Grid Element's role).

## Context

ADR-0024 told a Consumer that wants an indent to put it in the value, and ADR-0710's own Example did so, with em spaces before
a group's name. What that costs was read from the Example:

- **The value is no longer the name.** A copy, an export, a Find for the whole cell and a Sort all carry the spaces.
- **The toggle does not move with it.** Every ▸ stands in one line at the left, whatever the depth, so an inner group is not seen to
  belong to the one above it.
- **A detail row's own value would need spaces too**, and it is the Consumer's data, written back by an edit.
- **A screen reader is told no level.** The spaces are nothing to it.

For groups by two columns that was tolerable. A tree whose rows are the data ([ADR-0861](./0861-the-bundled-source-shows-rows-as-a-tree-by-their-parents-keys.md))
has any depth, and its names are edited and looked up.

## Decision

### 1. `rowDepth` answers for a row, as `rowOpen` does

`rowDepth: (row) => number | undefined`, and in C# `RowDepth`, a fourth option beside the three of the toggle, given only with
them. 0 is the outermost, and an answer that is not a whole number of at least 0 is refused by name.

It is a fact about one row, declared by who knows it. **The grid still learns no parent and no children, and computes nothing
from it**: not which rows a toggle hides, not what a copy takes, not a total. Row Kind stays the role alone: how deep a row
stands and whether it is a group are two questions, and in a tree a parent is an ordinary row.

Rejected: **a depth in Row Kind**, which is what ADR-0024 ruled out, for the same reason. Rejected: **an indent in pixels
per row**, which would put a figure of the grid's geometry in the Consumer's hands (ADR-0028).

### 2. One toggle's width for each level, in the toggle's column

The toggle and the text of a row at depth *n* start *n* toggle widths further in, so a child's ▸ stands under its parent's
text. The width is the Header Group's toggle's (Grid Metrics), so no new measure is added and Density moves it with the rest.

The room is charged where the toggle's own is (ADR-0710 section 6): an Auto width counts it, and a number that does not fit beside it becomes
`####` (ADR-0016). There is no greatest depth: in a column too narrow for a deep row its text is cut as any text is, and
the column can be widened.

**The value is untouched**, so nothing that reads values knows of it.

### 3. To assistive technology it is a tree grid

Where `rowDepth` is given the Grid Element's role is `treegrid` and each row carries `aria-level`, counted from 1: `row` supports
`aria-level` only within a `treegrid` (WAI-ARIA 1.2). The cell keeps saying whether its row is open, since it is what the Focus
stands in (ADR-0710). `aria-setsize` and `aria-posinset` are left out: the grid does not know how many siblings a row has,
and a wrong count is worse than none.

A grid without `rowDepth` is a `grid`, as it was.

### 4. The bundled source answers it for its groups

`groups.depthOf` (C# `Groups.DepthOf`): a group row and a subtotal row at their group's level, a row of the data one level inside the
innermost group, a trailing row at 0. The Docs Site's Example of row groups uses it and no longer writes spaces.

A grid of row groups that does not give `rowDepth` looks as it did.

## Consequences

- ADR-0024's "nothing is indented, because the grid is told neither how deep a group sits nor what it contains" now holds of a
  Consumer that declares no depth; the second half always holds.
- The Definition of Done gains VZ-37 and VZ-38.
