# The columns the rows are grouped by stand in a band above the header, and headers are dropped on it

*Written on 2026-12-24 for the project thread "Add a tree to ExGrid" (item 35 of the comparison with other grids, which the
user asked to have built). The sections below are the design it was built to, shown to the user with its pull request.*

This amends [ADR-0710](./0710-the-bundled-source-groups-its-rows-and-the-grid-still-computes-nothing.md) section 7, which left
grouping by dragging a header out. It changes nothing in [ADR-0001](./0001-consumer-pushes-the-window-grid-does-not-fetch.md):
the grid still groups nothing.

## Context

A grouped source can already be grouped by other columns (`groups.setBy`), and a Consumer had to build the control for it. A
person who works with a grouped grid expects the control the other grids have: a place above the header that says what the
rows are grouped by, in which order, and takes a header dropped on it.

ExPivot is not that. It makes a report with figures of its own; here the rows stay the Consumer's rows, under their columns.

## Decision

### 1. The Consumer holds the grouping, and the grid says what was asked

- `groupedBy`: the names of the columns the rows are grouped by, outermost first.
- `onGroupedByChanged(names)`: the whole new list. The Consumer groups the source by it and hands it back.
- `showGroupPanel`: shows the band. Off unless given.

In Blazor they are `GroupedBy`, `OnGroupedByChanged` and `ShowGroupPanel`. The first two are given together, and the band only with
them, because a grouping nobody hears would be a control that does nothing. The list is whole, as `onColumnOrderChanged`'s is, so a server
that groups its own rows answers it as easily as `GridSource.from`. A name the grid has no column of is shown as it is: the rows
**are** grouped by it, and a band that hid it would be quietly wrong.

A gesture is worked out against the list the grid was last handed, which is the one on screen. Over a slow circuit a second gesture made before the first is
answered therefore asks from the list the user saw, as a second reorder does.

Rejected: **the grid calls `source.groups` itself.** It would work for the bundled source alone, and make the grid the holder of something
the source holds.

### 2. The band

It stands between the Formula Bar and the header, so that a header's way to it crosses nothing. It has the header row's height and comes off
`viewportHeight`, as the Formula Bar does (ADR-0051). Each column is a chip in its header's words, with a button that takes it out; an
empty band says what it is for.

- **A header dropped on the band** goes last, or takes the place of the chip it is over, which moves in by one.
- **A chip dragged onto another** takes that one's place; onto the empty part, it goes last. Let go outside the band it stays: taking a column out is its button's, so a slip of the hand changes nothing.
- A drop on a chip that has gone meanwhile, or one that changes nothing, asks nothing.
- The band knows the chip under the pointer from the event itself. Nothing is measured, and no listener is on the document.

With the band shown, a drag from a header is a lift, as with a reorder heard (ADR-0011), and no longer selects a run of headings. One gesture serves both: over the
header it moves the column, over the band it groups by it. Without a reorder heard it shows no place along the header, since none would be
taken. `headerClickSelects` with the band is refused, as it is with a reorder.

### 3. A column says whether it may be grouped by

`groupable: false` (`IsGroupable = false`) on a column keeps the user from it: grouping by an amount gives a group per row. It is true unless set, and
a column that is not `queryable` has no values to group by. It binds the user, not the Consumer, who may group by any column.

### 4. The column menu does the same without a drag

A grid that hears a grouping has one more command in each column's menu, with the band or without it: **Group by this column**, or **Stop grouping by this column** on one
grouped by. That is the keyboard's way and a finger's: the grid is one tab stop (ADR-0020), so the chips are none, and a finger's drag on a header scrolls.
A grid that hears none has the menu it had. The command ids are `group-by` and `ungroup`.

### 5. What is not here

- No order of groups set on a chip: groups follow the Sort (ADR-0710 section 3).
- No slot for a Chrome. A Wrapper gives the chips its look through the tokens below.
- After a change of grouping the Selection is dropped, as for any change of order (ADR-0011).

## Consequences

- ADR-0029's lists gain the band's internal classes and four Visual Tokens. ADR-0710 section 7 has a dated note.
- `CONTEXT.md` gains **Group Panel**.
