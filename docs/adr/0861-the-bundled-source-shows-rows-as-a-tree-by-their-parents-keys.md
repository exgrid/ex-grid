# The bundled source shows rows as a tree, by their parents' keys

*Written on 2026-12-24 for the project thread "Add a tree to ExGrid" (item 36 of the comparison with other grids, which the
user asked to have built). The user asked for rows with parents and children, opened and closed; sections 1 to 8 are the
design it was built to, shown to the user with its pull request.*

This extends [ADR-0710](./0710-the-bundled-source-groups-its-rows-and-the-grid-still-computes-nothing.md) (what a source may
put under what) and [ADR-0711](./0711-an-open-groups-row-is-held-under-the-header-while-its-rows-scroll-by.md) (the rows held under
the header), and uses the depth of [ADR-0860](./0860-a-row-says-how-deep-it-stands-and-the-grid-sets-it-in.md). It changes
nothing in [ADR-0001](./0001-consumer-pushes-the-window-grid-does-not-fetch.md): the grid learns of no parent and no child.

## Context

Row Groups gather rows that share a value, under rows the Consumer makes. Much data has its hierarchy already: accounts in
accounts, people under managers, books in books, parts in parts. There the parent **is** a row: it has a Row Key, columns of
its own, and may be edited and marked. A grouping cannot show it, since its depth differs from branch to branch and no
column names the levels.

A Consumer could write it over a source of their own with the toggle and the depth. What is easy to get plausibly wrong is the same as for
groups, and more: a child whose parent the Filter removed, a sum that counts an account in the middle twice, a row whose parent is missing and
that is therefore nowhere, a figure written back into the data as if it had been entered.

## Decision

### 1. A row names its parent by Row Key

`GridSource.from(rows, { rowKey, tree: { parentKey } })`, and in C# `GridSource.From(rows, new GridRowTree<TRow>(parentKey), rowKey)`.
`parentKey` answers the Row Key of the row this one stands under, and nothing for an outermost row. A Row Key is therefore
needed ([ADR-0140](./0140-a-row-key-names-a-row-across-versions-and-the-grid-repaints-a-changed-row-in-place.md)).

- **A parent no row has, and rows that stand under one another in a ring, are refused by name**, at the start and in every
  change. Shown at the top instead, a lost row would look like an outermost one and be counted in no total.
- `tree` and `grouping` are not given together. Which would stand inside which has no one answer, and none was asked for.

Rejected: **a path per row** (`['Costs', 'People', 'Salaries']`, as AG Grid's `getDataPath`). A path may name a parent that no
row is, and the grid would have to invent one with no values; and moving a branch rewrites every row in it. Rejected:
**children nested in the rows**. An edit deep in the tree would need a new object for every row above it, and a Change Batch
([ADR-0141](./0141-exgrids-bundled-sources-take-live-data-by-row-key-on-expivots-rules.md)) names rows by key, not by place. A Consumer with either has
one function to write, which derives the parent's key.

### 2. Parents are rows of the data

A parent plays the Row Kind the Consumer declares, Detail unless they say otherwise, and it is edited, marked, found and copied as any row. Marking a
parent does not mark the rows under it: a mark is what the user marked (ADR-0043).

Siblings stand in the source's order, or by the Sort in force, read from the rows **as they are shown**, so a Sort by a sum orders the
parents by it. A child never leaves its parent. Those the Sort calls equal keep the source's order: unlike a group's, a row's
own place in the data is an order.

### 3. `parentRow` makes a parent's figures, and never touches the row held

`parentRow(node)` answers the row to show for one that has children: a new object, under the same Row Key. It is
handed the row held, its depth, whether it is open, the rows under it and `aggregate`, the family's one definition (ADR-0130).

- **`aggregate` is over the rows with no children** unless it is asked for `'rows'` (C# `GridTreeRows.All`), which takes the
  parent and everything under it. An amount is usually entered on the leaves; summing every row would then count one twice as soon
  as an account in the middle carried a figure of its own.
- **An edit is built on the row held**, which `nodeOf(row).row` names. One built on the row shown would carry its sums into the
  data as if they had been entered, and nothing on screen would say so; `replaceRow` refuses it by name. A Replace All plans on the rows held, and passes over a
  cell that shows another value than its row's own.
- Another key, or an object answered before, is refused by name. A row nothing changed under keeps its object, so the grid
  paints nothing again for it (ADR-0003).

### 4. A Filter shows every match under all its parents

A parent the Filter does not match is shown for the place of what is under it, and counts nothing of its own in any figure or in
`trailingRows`. What is open is not changed by a Filter: a match inside a closed row is found when the row is opened, and
`openTo` opens the parents over one.

`filterKeeps: 'branches'` keeps every row under a match too, and then those count. The default is the narrower, because then every row
shown is one the user asked for or the way to it.

### 5. What is open is the source's, by Row Key

`source.tree`: `isOpen` and `depthOf` for the grid's options, `setOpen`, `openLevels`, `openTo` and `nodeOf`. What is open outlives a Sort, a Filter
and live data. A closed row's rows are not in the result, and the Row Sequence Version moves with the rows shown and nothing
else, both as ADR-0710 sections 4 and 5 have it for groups.

Open parents are held under the header as open groups are (ADR-0711), up to the depth of the deepest parent; `holdParentRows: false`
turns that off.

### 6. Live data

A Change Batch may add, change, move (by another parent key) and remove rows. **One that would leave no tree is refused whole**, a parent
removed without its children among them: dropping the children with it would remove rows nobody named. Only a batch that adds, removes or moves rows is
checked, so a tick of figures is not.

A closed row whose last child goes is the same object without its toggle. The source compares what the grid paints of a row beside
its object, and says so.

Opening a row publishes nothing that is still being gathered.

### 7. Children not in hand yet

`hasChildren` says that a row none of whose children are in hand has some. Its toggle is drawn, closed. The Consumer opens it
and adds the rows with a Change Batch when they arrive. The source fetches nothing and shows no row in their place;
a waiting mark is the Consumer's, in a cell.

### 8. What it does not do

- **`GridSource.fetch` has no tree.** Its server answers the rows as they are shown, and the Consumer's `rowOpen` and `rowDepth` answer for them.
- **No drag to another parent.** It would be an edit of the Consumer's data by a gesture the grid does not have.
- **A parent's mark does not reach its children**, and there is no mark that says some of them are marked.

## Consequences

- Measured on 2026-12-24 in Node, 100,000 rows with ten children to a parent: made in 440 to 750 ms, and one live change shown in about 115 ms, 200 ms
  with `parentRow`. Row Groups over the same rows take about 100 ms, and rows with neither about 8 ms. The whole arrangement
  is made again each time; what is kept is each untouched branch's rows and figures. Nothing gates on it.
- A tree as deep as the data has rows is a tree too: nothing recurses.
- Built twice, in `@ex-grid/core` and in `ExGrid`, as Row Groups are, with the same tests by name.
- `CONTEXT.md` gains **Row Tree**, and the Definition of Done VZ-39 to VZ-43.
- No layer-3 test is added: what a browser shows of a tree is the toggle and the indent, which VZ-30 and VZ-37 hold on the same path.
