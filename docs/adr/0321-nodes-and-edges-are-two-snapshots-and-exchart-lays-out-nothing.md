# Nodes and edges are two Snapshots, and ExChart lays out nothing

*Decided with the user, 2026-10-20, in the grilling of the Chart Spec (AI-Q6; [ADR-0320](0320-an-ai-draws-a-chart-by-writing-a-chart-spec-that-names-data-it-never-holds.md)). The binomial
lattice Showcase (PR #199) drew its tree as page code; a lattice, a trinomial tree or a network of
counterparties is data an AI should be able to chart.*

A lattice is points joined by lines that are not a series: a node at step i with j up-moves joins two
nodes at step i + 1. Neither a line series (one path through its points) nor a scatter (no lines)
says it.

## Decisions

- **Two Snapshots.** The nodes carry a key, an x and a y column, and may carry the columns a colour
  or a size is read from (ADR-0320). The edges carry only a from-key and a to-key column. A spec
  names them: `"edges": {"data": "lattice_edges", "from": "from", "to": "to"}`.
- **An edge is drawn as a line between its nodes' positions.** It has no position of its own, and
  nothing about its look is inferred from the nodes'.
- **No lattice-specific kind.** A binomial tree, a trinomial tree and a network are the same two
  tables; a kind per lattice would be a kind per Consumer.
- **ExChart computes no layout.** Where a node lies is a column. A force or tree layout is
  computation, which the family does not execute (spine rule 3); a capability computes it, and the
  AI calls that capability first.
- **Refused by name:** an edge whose endpoint is not a node, two nodes with one key, and a node
  without a position. A node no edge reaches is drawn, alone, as given.
- **The tooltip reads a node**, its key and its columns; an edge says its two keys.
  *Settled while building it, 2026-10-22 (ticket 73):* "its columns" are the ones the spec names in
  `tooltip`, besides its colour's and its size's, never every column of the table; the pointer finds
  an edge where no node is within reach.
- **"View as table" lists the nodes, then the edges** ([ADR-0275](0275-a-chart-is-read-aloud-as-a-summary-and-as-a-table.md)), and the summary says "N nodes
  and M edges".

## Consequences

- Node and edge series join the Chart Spec's schema in its first version (ADR-0320).
- Thinning ([ADR-0254](0254-past-the-plots-pixels-a-series-is-thinned-to-its-minimum-and-maximum.md)) does not apply to edges; a chart with more edges than the plot can show is a
  question for when one is measured, not answered here.

*Note of 2026-12-25, [ADR-0950](./0950-a-part-stands-in-a-tree-of-names-and-is-read-by-its-area-or-its-angle.md):* a treemap is laid out by the chart. What was decided here stands for what says something: where a node lies may be a price or a date, so it is a column. Where a rectangle lies in a treemap says nothing, as where a slice lies in a circle does not, and no table has it
to hand in.

*Note of 2026-12-25, [ADR-0951](./0951-a-flow-runs-from-one-node-to-another-as-wide-as-its-value.md):* a Sankey diagram is laid out by the chart too, for the reason a treemap is: a name stands in the column its flows bring it to, and where in the column says nothing. The nodes and edges decided here have a place that says something, and still have it handed in.

*Note of 2026-12-25, [ADR-0953](./0953-a-chord-diagram-draws-flows-both-ways-around-a-ring-of-names.md):* a chord diagram is laid out by the chart as well, since its names stand around a ring in the axis' own order, and the place on it says nothing more.

*Note of 2026-12-25, [ADR-0954](./0954-a-node-is-a-name-that-edges-join-to-others-and-the-chart-places-it-in-a-tree-or-a-network.md):* names that edges join, as in an organization chart or a network of counterparties, are laid out by the chart where their place says nothing: they are Nodes, a Series Kind of their own. An Observation's nodes and edges are what they were, a lattice among them: their places are
columns, and ExChart computes no layout for places that say something.
