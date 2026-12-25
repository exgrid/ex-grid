# A chord diagram draws Flows both ways, around a ring of names

*2026-12-25, item 34 of the list Akira asked for on 2026-12-24 ("support in principle everything the competitors' charts do"), its first part. Decided inside that request, for the user to change.*

## Context

"Who deals with whom, and which way": loans between banks, collateral between counterparties, orders from one currency to another, clients who moved from a desk to another. Such flows run both ways, so they have no first column and no last, and a Sankey diagram refuses them
([ADR-0951](0951-a-flow-runs-from-one-node-to-another-as-wide-as-its-value.md)). A **chord diagram** sets the names around a ring and draws each flow as a ribbon across it. Highcharts (also as a dependency wheel), ECharts, amCharts, Plotly and d3 have it.

What they commonly get quietly wrong:

- **the flow from A to B and the one from B to A are one ribbon**, as wide at each end as what leaves there, in the colour of one of the two: which end is which value nothing says;
- where they are two, nothing says which way each runs but its colour, which is the sender's in one library and the larger's in another;
- a flow from a name to itself is left out, though the ring holds it;
- the names are sorted by size, so a name stands elsewhere in every chart;
- names are turned on their side, or written over one another.

## Decisions

### A second form of Flows

`as: 'chord'` in the Chart Definition's `flows` (`As = FlowShape.Chord`), where `'sankey'` is what it is without. The series, their flows, the names of the axis, the colours, the files, the table and a selection are the same: **the same data may be drawn either way**, as long as it runs in no loop.

### The ring

**The names stand clockwise from the top in the axis' own order.** The chart sorts nothing: any order of a ring has ribbons that cross, and a name that keeps its place is found in the next chart. An arc is as long as **all that leaves its name and all that comes to it, together**, on one scale for the whole ring. It is grey, as a Node is.

**Two flows of opposite ways are two ribbons, side by side.** A ribbon is as wide at both its ends as its value, measured along the ring, and narrower between them: a width is read at the ring. It goes straight in from the ring and straight out to it, as deep as its ends are far apart, so one between neighbours stays near the ring and is not folded over itself, and one across it passes by the middle. It starts flat on the arc of the name it leaves and **ends in an arrow on the arc of the one it reaches**, so its way is seen without its colour. The arrow is no longer than about a third of the way between its two ends.

On an arc the ribbons stand in the order of the names they run to and come from, so that two of one name never cross, and those of one pair of names stand together, what leaves first.

**A flow from a name to itself** is drawn, as a loop that leaves the arc and comes back to it, between what the name exchanges with those before it and with those after it, so no other ribbon has to cross it. It is counted on both sides, as it leaves and arrives. A Sankey diagram still refuses it.

- **Hiding a series leaves its place empty.** Nothing moves and nothing grows.
- **A flow without a value, one below zero, and one of zero** are treated as ADR-0951 has it, and one too thin to see on the ring is counted in the Notes.
- **That what comes in and what goes out differ is what such a chart is about**, so no Note says it.

### Names

A name is written level beside the middle of its arc, outside the ring, over as many as three lines, and above or below it where the arc is at the top or the foot. One that would stand over another, or beyond the chart, is left out, the shorter arc's first, and the Notes count them. The ring is as large as the names leave it.

### The pointer, the keys and the click

As ADR-0951: over a ribbon its way, its value, its share of what leaves the one name and of what enters the other; over an arc what comes in and what goes out, with every ribbon that meets it outlined. Right and Left go from ribbon to ribbon as they leave their names around the ring, and Up and Down from a ribbon to the name it leaves and the one it reaches, and from name to name.
A click selects the flow, or every flow of a name.

### The summary

It says how many flows run between how many names, **what goes out of each name and what comes in**, the largest eight of them, and the largest flow.

### The Chart Spec and `draw_board`

`"flows": "chord"`, over a table with a row a flow, `from` and `to`. A row may run from a name to itself. The names stand in the order the rows first name them. `levels` is refused, since columns of names have a first and a last. A Sankey diagram's refusal of a loop says that a chord diagram draws one.

## What it refuses

What ADR-0951 refuses, but for a loop and a flow from a name to itself; and names in groups.

In C# a loop with no form said is refused when the chart is first read, where TypeScript refuses it as the definition is made: `Flows` is set by an object initializer, after the constructor has run, and may still say `FlowShape.Chord`.

## Rejected

- **One ribbon for both ways**, d3's default: two values in one shape, and one of them has the other's colour.
- **An arc for what leaves alone**, with what arrives drawn over it or short of it: a name that only receives would have no arc.
- **A colour a name, chosen by the chart**: as in ADR-0951. A `split` by the name it comes from gives every sender a colour, and a legend that says it.
- **A gap in place of the arrow**, Circos' way: it is read only by who knows it.
- **Names along the radius**: read with the head on the side.

## Later

Names in groups, as arcs around the arcs.
