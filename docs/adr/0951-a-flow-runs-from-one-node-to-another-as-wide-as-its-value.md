# A Flow runs from one Node to another, as wide as its value

*2026-12-25, item 32 of the list Akira asked for on 2026-12-24 ("support in principle everything the competitors' charts do"). Decided inside that request, for the user to change.*

## Context

"Where does it come from, and where does it go": revenue through costs to profit, collateral from one counterparty to another, notional from a region through a product to a desk. A treemap shows what a whole is made of on one path
([ADR-0950](0950-a-part-stands-in-a-tree-of-names-and-is-read-by-its-area-or-its-angle.md)); it cannot show two things joining into one. A **Sankey diagram** can: bands from place to place, each as wide as its value. Highcharts, ECharts, amCharts, Plotly, Syncfusion and DevExpress have it.

What they commonly get quietly wrong:

- where less goes out of a place than comes into it, the difference is a gap beside its bar that nothing says is one;
- a band that passes a column runs behind what stands there, and looks as if it went in and came out again;
- a negative value is drawn by its size, in the same direction, or dropped;
- a loop is drawn as a tangle, or hangs the page;
- small places have their names written over one another.

## Decisions

### A Flow is a value from one Node to another

A new Series Kind, **Flow**: a quantity that adds up and goes from one place to another. The chart's axis is one of names, `ChartAxis.Categories`, and **each name is a Node**. A series' `flows` hold a value each, with the names it runs `from` and `to`, beside its Row Key. A name the axis does not hold is
refused: a slip of the pen would otherwise be a place of its own.

**A series is what its flows are of**: costs, profits; a currency; the region they started in. It has a colour, a legend entry and a click that hides it, as everywhere. A Node has none, because several series meet in one: it is grey. The chart mixes no colour from the ones that meet, and gives a Node none by its place.

`flows` on the Chart Definition says what the values are, its `title`.

*Note of 2026-12-25, [ADR-0953](0953-a-chord-diagram-draws-flows-both-ways-around-a-ring-of-names.md):* and which of two forms they are drawn in, its `as`: `sankey`, what this ADR decides and what they are without it, or `chord`, a ring of names for flows both ways. What a Sankey diagram refuses for its loops says so.

### Columns

**A Node stands one column after the last of those that flow into it.** What nothing flows into stands in the first, and what flows nowhere stands where it is reached, not at the far end: cost of sales beside gross profit, not beside the net.

Where the names of the axis stand in groups ([ADR-0755](0755-a-position-may-stand-in-groups-whose-names-are-said-once-under-them.md)), **the groups are the columns**, in their order, and their names stand over them: `Region`, `Product`, `Desk`. A name may then be in two columns, and a flow names it as the axis does, `Region / Japan`. So does the reader's text, and only there: a name in one column alone is said alone.

**A loop has no first and no last, and is refused by name**, with the way round it: `Fund A → Fund B → Fund A`. So is a flow from a Node to itself, and one that runs against the groups' order. Flows both ways are a chord diagram's (ADR-0953).

Only here and in a treemap does the chart sort. The Nodes of a column stand in the order that keeps the bands from crossing, as far as a fixed number of passes brings it, starting from the axis' own: a place in a column has no meaning a reader could lose, and it is the same on every paint and in both engines. Each pass runs onward from the first column, which so keeps the axis' order wherever another crosses no less.

### Width is value

**One scale for the whole chart**: a band is as high as its value from its beginning to its end, measured straight up, and a Node as high as the larger of what comes in and what goes out. A band that passes a column has a place of its own there, between the Nodes, so it runs behind none.

- **Where what comes in and what goes out differ**, both are said over the Node, no one figure is written beside its name, and the Notes count such Nodes. The chart does not know whether a loss, a stock or a mistake is behind it.
- **A flow without a value, and one below zero, is not drawn**, and a Node it meets has no total. −20 from A to B is 20 from B to A, and which was meant only the Consumer can say. The Notes count both.
- **A flow of zero** has no width, and one too thin to see is not drawn; the Notes count them, and the table holds them.
- **Hiding a series leaves its place empty.** Nothing moves and nothing grows, as in a pie and a treemap.

### Names

A Node's name stands beside it: on the left of the first column, outside, and on the right of every other. It is written whole, over as many lines as its words need, with what the Node comes to under it where there is room, and left out where there is none for all of it. The names outside the first column and the last take a quarter of the width each at most. Two are never closer than a line. The Notes count the names left out. A name written over a band stands on a pale ground of its own, and over the outlines the pointer draws.

### The pointer, the keys and the click

- Over a band the tooltip says where it runs from and to, its series and value, what the values are where the chart says it, and **its share of what leaves the one and of what enters the other**. There is no share of the whole: the same money is in every column.
- Over a Node it says what comes in and what goes out, each with how many flows, and every band that meets the Node is outlined.
- Right and Left go from band to band as they leave their Nodes, column by column, beginning at the first band; Up and Down go from a band to the Node it leaves and to the one it reaches, and from Node to Node; from a Node, Right goes to the first band that leaves it and Left to the first that arrives ([ADR-0930](0930-a-charts-values-are-read-by-arrow-key-and-by-a-tap-as-the-pointer-reads-them.md)).
- A click on a band selects it, and **one on a Node selects every flow that meets it** ([ADR-0935](0935-the-user-selects-points-of-a-chart-by-click-and-by-a-box-and-the-page-holds-them.md)), so that a Board's link from a desk narrows the page to what reached it and what left it. A click where nothing stands lets the selection go.
- A drag does nothing, a Board's `sync` ([ADR-0932](0932-charts-that-share-a-chart-sync-are-read-and-narrowed-together.md)) refuses such a chart, and no Sketch is drawn on one, as with Parts.

### In the files, the table and the summary

*View as table* and the CSV hold a flow a row: from, to, series and value. The summary says how many flows run between how many Nodes, what enters at the beginning and what arrives at each end, and the largest flow.

### The Chart Spec and `draw_board`

Two tables are common, and both are read:

```json
{ "axis": { "values": "labels" },
  "flows": "sankey",
  "series": [{ "id": "pnl", "name": "P&L", "kind": "flow", "data": "statement", "from": "from", "to": "to", "y": "amount", "split": "group" }] }
```

- **A row a flow**, with its `from` and its `to`. A Node is a name in either column.
- **A row a trade, with a column for each step**: `"levels": ["region", "product", "desk"]`. Each row runs through all of them, and the levels are the columns, by name or with a `title`. The series are the first level's names, so that a colour can be followed to the end, unless `split` names another column.
- Rows of one series between the same two Nodes are added up, exactly, and a Note says how many rows went into how many flows. A row with no value leaves its flow without one.
- One series a chart: its `name` is what the values are, the `title` of the Definition's `flows`, and its `split` or its first level tells the chart's own series apart. A `key` is refused beside `levels`, where a row is of several flows.
- An empty cell stands as `(blank)`.

## What it refuses

By name, where the chart is defined: another kind of series beside a Flow, a second panel, the right axis, a colour read from a column, groups within groups; and whatever stands on an axis, in the list ADR-0949 gives for a chart of Profiles.

## Rejected

- **A colour a Node, handed on to what leaves it**, as Highcharts and ECharts have it: it changes at every Node, so nothing can be followed through two, and a legend cannot say it.
- **A band that fades from one Node's colour to the other's**: two colours for one figure, and neither is a series'.
- **What flows nowhere drawn at the far end**, d3's default: it puts a first cost beside the last profit, and bands run the whole chart to get there.
- **A band as wide across its slope as at its ends**: bands side by side would then overlap where they are steep. Its height is the value, everywhere.
- **Dragging a Node**: the place would be the viewer's and mean nothing.
- **A gap drawn as a flow of its own**, `Other` or `Loss`: a figure nobody handed in under a name nobody chose.

## Later

Bands that run down the page; how many steps are shown at once; a colour read from a column.
