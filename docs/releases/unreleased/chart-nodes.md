Product: ExChart
Kind: Added
Docs: exchart/series#organization-charts
ADR: 0954

An organization chart, a tree of who owns whom and a network of counterparties can be drawn from names and what joins them: declare a series with `SeriesKind.Node` and its `Nodes`, and hand the Edges in on the definition's `Nodes` (`kind: 'node'` and `nodes` in TypeScript). The chart finds every place itself. A tree has a box for each name, with its second line and its value, whole or not at all; a network has a dot, as large as its value where it has one, and an arrow where you say that an Edge has a direction. The same data is always the same picture, and hiding a series moves nothing.
