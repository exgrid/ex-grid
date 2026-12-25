Product: ExGrid
Kind: Added
Docs: exgrid/data#rows-as-a-tree
ADR: 0861

`GridSource.from(rows, { rowKey, tree: { parentKey } })`, and in C# `GridSource.From(rows, new GridRowTree<TRow>(parentKey), rowKey)`, shows rows held in memory as a tree, each under the row it names. The source's `tree` holds which rows are open, a Filter keeps the parents of what matches, and `parentRow` makes a parent's figures from the rows under it.
