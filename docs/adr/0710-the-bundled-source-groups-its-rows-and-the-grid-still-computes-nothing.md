# The bundled source groups its rows, and the grid still computes nothing

*Asked for by the user on 2026-12-22 in the project thread "Add row grouping and subtotals to ExGrid", from the
ranking of the research of 2026-12-10 (row grouping is the most asked-for neighbour of this grid in MUI X's tracker).
How far it goes (section 1) was decided with the user the same day, from three options; sections 2 to 7 are the design it
was built to, shown to the user with its pull request.*

This amends [ADR-0024](./0024-row-kind-is-a-declared-role-not-a-hierarchy.md) (who may compute a group row, and its open
question, the expand / collapse gesture) and extends
[ADR-0600](./0600-pinned-rows-are-the-leading-and-trailing-rows-of-the-result.md) section 7 (rows a source puts beside
its result). It changes nothing in [ADR-0001](./0001-consumer-pushes-the-window-grid-does-not-fetch.md): the grid does not
group, and it does not learn that anything was grouped.

## Context

ExGrid paints a Group row and a Total row and computes neither (ADR-0024). A Consumer who wants a blotter gathered by
desk, with subtotals, today writes all of it: gathering, the order of the groups under a Sort, what is open, the figures
that follow the Filter, the Row Sequence Version, and live data on top. Each is easy to get plausibly wrong. A total
summed with `+` shows 0.30000000000000004, or rounds a cent away, beside a status bar that sums exactly.

ExPivot answers a different question: it replaces the rows by a cross-tabulation. Here the rows stay, are edited, copied
and marked, and the groups stand among them.

ADR-0024 also left the gesture open, naming an Action Column as "the likely shape". It is not: an action's label is fixed for
the column, so one action cannot say whether the row is open, and two actions, one withheld, keep two places and make
Space enter the cell rather than fire (ADR-0020's note of 2026-12-10).

## Decision

### 1. How far it goes *(decided with the user, 2026-12-22)*

- **A, chosen: the bundled source groups, and the grid draws the toggle and notifies**, as a Header Group's does
  ([ADR-0400](./0400-a-header-group-draws-a-toggle-and-notifies-and-the-consumer-holds-its-columns.md)).
- **B, not chosen: the source only.** The Consumer writes the toggle as a Template Column, as ExPivot does.
- **C, not chosen: an Example on the Docs Site only**, to copy.

### 2. A grouping is an option of `GridSource.from`

`GridSource.from(rows, { grouping: { by, groupRow, subtotalRow, openLevels } })`, and in C#
`GridSource.From(rows, new GridRowGrouping<TRow>(by, groupRow) { … })`.

- **`by` is a list of columns**, outermost first, each read by its own `value`. A column the grid does not show, or one made
  for grouping alone (a date's month), groups as well.
- **`groupRow` and `subtotalRow` are the Consumer's functions, and answer rows of the Consumer's own type**, as
  `trailingRows` does (ADR-0600). So `value`, `format`, `editable`, `cellState` and `rowKind` see one row type, an Edit Intent
  carries the Consumer's own object, and the source invents no value for a column.
- **The function is handed the group**: its level, its value, the values above it, the rows under it, whether it is
  open, and `aggregate(aggregation, value)`, any of the eleven Aggregations by the family's one definition (ADR-0130).
  A sum is therefore exact and agrees with the Selection Summary. It answers an `AggregateResult`, which says when there is no number or an
  error among the values, rather than a 0.
- **A group row always stands above its group; a subtotal row after its rows, only while it is open.** Which of the two
  carries figures is the Consumer's: a closed group shows its group row alone. A grand total is `trailingRows`, which is handed every
  row the Filter left, those of closed groups among them.
- They are not the source's rows, by ADR-0600's rules: no edit or Replace All reaches them, the value list does not offer their values,
  they carry no Row Mark, and under a Row Key each has a key of its own or is refused by name.

Rejected: **a wrapped row type** (`{ kind: 'group', … } | { kind: 'detail', row }`). Every column, rule and Edit Intent
of the grid would have to be written against the wrapper, and turning grouping on would rewrite the page. Rejected too:
**Aggregations declared per column**: shorter for a sum, but the name of the group, a count in words, a ratio of two
sums or a blank need the function anyway, so there would be two ways to fill one cell.

### 3. What is one group, and in what order the groups stand

- **Two rows are in one group when a Sort and a Filter call their values equal** (ADR-0023): text without regard to case, numbers as
  decimals, dates by their type. A Blank is a group, and stands last.
- **The Filter comes first.** A group none of whose rows is left is gone, and every figure is of the rows left.
- **Sibling groups are ordered by the Sort in force, read from their group rows, and rows within a group by the same
  Sort.** Sorting by an amount puts the desk with the largest subtotal first and its largest trade first within it, as Excel orders a
  collapsed outline. A Sort that names the column grouped by reads the group's value, whatever its row shows there.
- **Where the Sort does not decide, by their own value, ascending**, not by first appearance: a Filter or a live change would otherwise reorder
  groups nobody touched, and drop the Selection with them.

*(Note, 2026-12-24, [ADR-0801](0801-a-boards-grid-gathers-its-rows-into-groups-and-totals-them-by-the-boards-word.md): a
grouping may give `orderValue`, in C# `OrderValue`, which answers for a group and a column's name the number the group is
ordered by when a Sort names that column, in place of what its group row shows there. A count standing in a column of
text can then be sorted by, where the engine refuses it as a value of the wrong type. A group with no number stands
where a Blank does. The column grouped by is still read by the group's value, and groups equal by it by their own.)*

### 4. What is open is the source's, by the groups' values

`source.groups` says which groups are open (`isOpen`), opens and closes one (`setOpen`), opens so many levels as Excel's outline buttons
do (`openLevels`), says which group a row stands for (`groupOf`), and changes the grouping (`setBy`). It outlives a Sort, a Filter and live
data, since it is held by the groups' values and not by position. The grid holds none of it.

**A closed group's rows are not in the result.** They are outside the Window and `totalCount`, so they are not selected,
copied, found, replaced or marked by "all". That is ADR-0043's rule, "there is no path by which a hidden row is marked
without the user having marked it", kept for every gesture. The Docs Site says so, since a user may expect Find to look
inside.

### 5. The Row Sequence Version moves with the rows shown

ADR-0011 names the order of the rows the grid has. So opening or closing a group that has rows moves it, and a live change inside a closed group does not:
its group row is the row at its place with new figures. Counting a hidden move would drop the Selection of a user reading a collapsed board
at every tick. A group row is the same row while it stands for the same group. A group none of whose rows changed keeps its rows'
objects, so the grid paints nothing again for it (ADR-0003).

The Change Highlight marks no group or subtotal row, as it marks no trailing row (ADR-0600).

### 6. The toggle *(under option A)*

Three options, given together: `rowToggleColumn` names the column whose cells draw ▸ or ▾, `rowOpen` answers for each row
whether it is open (`undefined`: no toggle), and `onRowToggled` hears a press, with the row and the state asked for. In
C# they are `RowToggleColumn`, `RowOpen` and `OnRowToggled`. The grid never opens anything itself, so they work over any
source, a fetching one or the Consumer's own.

- A press on the toggle, or **Space on its cell**, notifies: Space engages with a cell's content (ADR-0020). Enter still only moves.
- The notification asks for the opposite of what was shown when the press was taken (ADR-0400 section 5), so two quick presses land where one does.
- **A press puts the Focus in the toggle's cell, and the keyboard with it, and it stays on that row**, whose position a toggle does not change: rows come and go
  below it. The rest of the Selection is dropped, as ADR-0400 section 9 has it for columns. The row is found by its Row Key, or by its
  position where the source has none, once it shows the state asked for. Rows that move for another reason first drop the
  Selection as ever, and the Focus comes back with the answer, so the result does not depend on which came first (principle 6).
- A press whose row has left the Window, or whose source was replaced, is refused as an action's is (ADR-0142), under its own kind,
  `rowToggle`.
- **Every cell of the column keeps the toggle's place**, whether its row draws one or not, so the texts line up. The place is a Header
  Group's toggle's width; an Auto width and the overflow decision count it (ADR-0016).
- **It is the Header Group's toggle in a cell**: the same icon tokens, the same words ("Expand {label}", "Collapse {label}"), so a Wrapper that draws
  one draws the other. The button carries `aria-expanded`, and so does its cell, since the cell is what a screen reader is told of
  while the Focus stands in it.
  *(Note, 2026-12-24, [ADR-0801](0801-a-boards-grid-gathers-its-rows-into-groups-and-totals-them-by-the-boards-word.md):
  `{label}` is the cell's text unless the grid is given `rowToggleLabel`, in C# `RowToggleLabel`, a function of the row
  that answers the name in its place, or nothing to keep the text, for rows whose cells there read alike. The cell's own
  name stays its value.)*
- **No level and no indent reach the grid** (ADR-0024). A Consumer that wants an indent puts it in the value. *(Changed on 2026-12-24 by
  [ADR-0860](./0860-a-row-says-how-deep-it-stands-and-the-grid-sets-it-in.md): spaces in the value travel with every copy and Find, so a row's
  depth is declared by `rowDepth`, which `groups.depthOf` answers.)*

### 7. What it does not do

- **`GridSource.fetch` does not group.** Its rows live on a server, which groups them there and answers group rows in its pages, as
  ADR-0024 always allowed.
- **The Selection Summary sums what is selected**, group and subtotal rows among it (ADR-0130), so a whole column selected over open
  groups counts an amount more than once, as Excel's status bar does over a list with subtotals. The Docs Site says so.
- **Rows that have parents in the data are not grouped but shown as a tree**, by [ADR-0861](./0861-the-bundled-source-shows-rows-as-a-tree-by-their-parents-keys.md) *(added on 2026-12-24)*.
- No figures chosen by the user: that is ExPivot's. *(Grouping by dragging a header was left out here too, until 2026-12-24, when
  [ADR-0862](./0862-the-columns-grouped-by-stand-in-a-band-above-the-header.md) added it: the grid says which columns were asked for,
  and the source still groups.)*

## Consequences

- `CONTEXT.md` gains **Row Group**.
- ADR-0024's table row "who computed it" now reads the Consumer or the bundled source; the grid still computes nothing.
- Built twice, in `@ex-grid/core` and in `ExGrid`, since each platform has its own in-memory source.
- The Definition of Done gains criteria for the order of groups, the figures under a Filter, the Row Sequence Version under
  live data, the rows a closed group keeps out, and the toggle.

*(2026-12-24, [ADR-0876](./0876-a-row-panel-is-room-under-its-row-that-the-consumer-fills-and-the-source-opens.md).)* The toggle of section 6 opens a Row Panel as well,
the source's `rowPanels` answering `rowOpen` and hearing `onRowToggled` in the groups' place. Nothing in the section changed for it.
