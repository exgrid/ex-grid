# A Node is a name that Edges join to others, and the chart places it, in a tree or a network

*2026-12-25, item 34 of the list Akira asked for on 2026-12-24 ("support in principle everything the competitors' charts do"), its second part. Decided inside that request, for the user to change.*

## Context

"Who reports to whom", "who owns whom", "who deals with whom": a table of names and of what joins them. [ADR-0321](0321-nodes-and-edges-are-two-snapshots-and-exchart-lays-out-nothing.md) draws such a table where a place says something, as a lattice's does: its x is a step and its y a price, so both are columns.
Here the place says nothing. No table has it, and an AI asked for an organization chart would have to compute it, which it does badly and nobody can check. Highcharts (organization, tree graph, network graph), ECharts (tree, graph), amCharts (hierarchies, force-directed), AG Charts, Syncfusion and d3 lay it out.

What they commonly get quietly wrong:

- a name under two others is drawn under one of them, or twice, or the page stops in a loop;
- a network starts from random places or stops when its time is up, so **the same data is another picture on every load**, and two readers do not see the same one;
- it moves while it is read;
- text is written over text, or made too small to read, and nothing says what is missing;
- a tie that has a direction is drawn without one, or one that has none gets an arrow.

## Decisions

### A Series Kind: Node

A **Node** is one thing by its name: a person, a company, a counterparty. It may have a second line (a role, a country), a value of its own, and a Row Key. A series is some of the chart's Nodes, all drawn in its colour. **Edges** join them, across series too, so they are the chart's and not a series':

    nodes: { as: 'tree', title: 'Staff', edges: [{ from: 'p1', to: 'p2', text: '60%' }] }

An Edge names each of its ends by the Node's Row Key, or by its name where it has none. Two people may have one name, and two Nodes may not have one key. An Edge may have a **text**, such as the share owned; it is written and has no length, so it is not a number the chart draws.

A Node's place is the chart's to choose. Its axis names nothing, and what is read against an axis is refused.

### A tree

**From the one above to those under it.** Each Node has one Edge that comes to it at the most, and none has a way back to itself; both are refused, with the names, and the refusal says that a network draws them. Several may stand at the top. Those under one stand in the order their Edges are handed in.

A Node is a box with its name, its second line and its value. All boxes have one width, and those of a level one height. The lines run square, as they do on paper.

**The form is the first of these in which every word is whole and no two boxes touch**, unless the Consumer says which way the tree runs (`across`):

1. down the page;
2. down the page, where those who have nobody under them stand in a list under the one above, which takes a fraction of the width;
3. across the page, from left to right.

If none has room for all of it, the boxes say the names alone, by the same three. If that has no room either, a Node is a dot with its name beside it where there is room, and the Notes count the names that are not written. **Nothing is made smaller than the text of the page**, and the pointer reads every Node.

### A network

**The same data is the same picture**, on every load, in both engines and in a saved file. The places are those at which the distance between any two Nodes comes nearest to the number of Edges on the shortest way between them (stress majorization, Gansner, Koren and North, 2004), found from a start that is computed too: the places that the distances to a few dozen Nodes, spread over the network, give the others (pivot MDS, Brandes and Pich, 2007). It uses addition, multiplication,
division and square roots alone, which every processor rounds alike; a sine or a cosine it does not. *(A start along a spiral, from the Node with the most Edges outward, was tried first and dropped: a network that is a grid stayed folded over itself however many rounds followed.)*
Nothing is animated, and nothing moves by itself.

What no Edge joins to the rest is laid out by itself and stands beside it. The whole is turned so that its longer way lies along the chart's, and is scaled alike in both directions, so that **a distance is read the same way everywhere**.

A Node is a dot. Without values all are of one size, smaller where the Nodes stand close, so that they do not run into one another. Where the Nodes have values, its area is its value, on one scale for the chart, with a key that is written as the values are; one without a value is a ring. Its name is written beside it where there is room, on the side the fewest Edges run through, those with the most Edges first, and the Notes count the rest.

**The Consumer says whether an Edge has a direction** (`directed`). It then ends in an arrow, and is read as `A → B`; otherwise it is a line, read as `A – B`. The chart cannot know it, and either picture of the other would be wrong.

**A thousand Nodes are the most a network is laid out for.** Its work grows with the square of them: 300 took about 0.11 s, 500 about 0.12 s and 1,000 about 0.16 s of one core in the measurement of 2026-12-25, a larger one being given fewer rounds. One with more is not drawn, and the Notes and the answer to an AI say so. A tree has no such bound.

### Reading

- **Hiding a series leaves its place empty.** Nothing moves, not the side a name stands on either; a name that had no room is written where what is hidden leaves it some. An Edge that meets a hidden Node is not drawn. What is joined to it stays joined: the reading and the summary count the hidden Nodes too, and the summary says how many names are hidden.
- **The pointer** over a Node reads its name, its second line and its value; in a tree also who is above it, with the Edge's text, and how many are under it, directly and in all; in a network whom it is joined to. Over an Edge of a network it reads its two ends and its text. What is read is outlined, with a network's Edges that meet it.
- **The keys** in a tree go where the eye does: to the one above, to the first of those under, and to the next at its level. In a network Right and Left go from Edge to Edge, and from a Node to the first and the last that meet it; Up and Down from Node to Node, and from an Edge to either end.
- **A click** selects a Node; on an Edge of a network, the two it joins.
- **The table and the CSV** of a tree have a row a Node, with who is above it. Those of a network have the Nodes and then the Edges.
- **The summary** of a tree says how many Nodes stand in how many levels, who is at the top, and who has the most directly under them. That of a network says how many Nodes and Edges there are, in how many separate pieces, and which have the most Edges.

### The Chart Spec and `draw_board`

`"kind": "node"`, a row a Node, its name in `x`, its second line in `detail`, its value in `y`, and:

- `"under": "manager"`: the column with the key of the one above, blank at the top. It is a tree.
- `"edges": {"data", "from", "to", "text"}`: a table of Edges, as an Observation's.
- or neither, with `from` and `to` in the series' own rows: **a row is then an Edge, and the names in it are the Nodes**, which is how a table of deals or guarantees comes.

`"nodes": "tree"` or `"network"` says the form; without it a tree where `under` is said, and a network otherwise. `"directed": true` and `"across"` as above. Rows that join the same two names are one Edge, and the notes say how many there were.

## What it refuses

By name: another Series Kind beside Nodes; an Edge to a name there is none of, from a Node to itself, or handed in twice; two Nodes with one key; a Node without a name; in a tree a second one above, and a loop; Reference Lines, Event Marks, axis breaks, the Navigator, the Crosshair, a Stack, Intervals and the other forms.

## What this changes in ADR-0321

An Observation with `edges` is what it was: its places are columns. "ExChart computes no layout" now holds for places that say something. A note there says so.

## Rejected

- **`layout` on an Observation, its x and y left out**: a kind says what the data is, and an Observation is one thing measured on two quantities. With neither, every rule of its axes would have an exception.
- **Forces and a clock**, as most libraries have: another picture on every load, and one that depends on how fast the machine is.
- **Random starts with a fixed seed**: the same picture, but of a number nobody chose, and adding one row would change all of it.
- **A line as wide as its Edge's value**: a quantity from one name to another is a Flow ([ADR-0951](0951-a-flow-runs-from-one-node-to-another-as-wide-as-its-value.md), [ADR-0953](0953-a-chord-diagram-draws-flows-both-ways-around-a-ring-of-names.md)).
- **Portraits in the boxes**: a chart loads nothing from outside.
- **Shrinking the text until it fits**, and scrolling inside the chart.
- **A tree around a point**: its names stand at every angle.

## Later

Opening and closing a branch; names with several above them in levels, as a jointly owned company has; a tree's levels with names of their own.
