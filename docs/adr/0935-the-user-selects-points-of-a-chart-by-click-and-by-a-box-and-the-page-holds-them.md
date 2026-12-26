# The user selects points of a chart by click and by a box, and the page holds them

*2026-12-24, item 18 of the list Akira asked for that day ("support in principle everything the competitors' charts do"), and what item 14, a chart that filters the rest of a page, stands on.*

A chart told its page of one click at a time ([ADR-0258](0258-the-selection-bridge-follows-the-rows-it-was-made-from.md)) and showed nothing of it. "These four desks" or "that week's outliers" could not be said to a chart, and nothing on it told the reader what the rest of the page had been narrowed to.
Highcharts, ECharts and Power BI all let points be chosen, more with a modifier key held, and pale the rest.

## Decision

### Selected Points

A **Selected Point** is a point of a series the user has chosen, named in the data's terms: the series, the position, and the Row Key where the point has one. Never a pixel, a mark or an index.

The page holds them, as it holds everything the user does to a chart ([ADR-0272](0272-a-chart-holds-no-view-state-it-raises-what-the-user-changed.md)): `selected` in, `onSelectionChanged` out with the whole new selection, in the definition's order of series and points. **A chart is selectable where
`onSelectionChanged` is given**, and nowhere else: a chart that marks points nobody hears of would promise something. `onPointClick` is raised as before, first.

- **A point with no Row Key is its series at its position.** Two rows that make two points there are selected together and both drawn so: what looks selected is what is raised.
- **A mark that stands for several points selects them all**: a bar of several positions on a narrow plot, an Observation's mark of several rows. One of them alone could not be seen to be the one.
- **A function has no points**, so nothing on it is selected; nor on a gap.

### The gestures

| | Selects |
|---|---|
| A click, a tap, Enter or Space | that point alone; again on the only one selected, or where there is nothing, none |
| The same with Ctrl or Cmd held | that point as well, or no longer |
| **Shift and a drag** | every point in the box, and with Ctrl or Cmd too, those as well |
| **Select points**, a command of the toolbar and the menu, while it is on | a click adds or takes away, a drag adds a box, with no key held |
| **Clear selection**, or Escape on the plots once no tooltip stands | none |

- **A plain drag still narrows the range** ([ADR-0273](0273-the-user-narrows-the-range-by-dragging-across-the-plot.md)). It is what every chart of the family does under a drag, and a chart that hears a selection must not lose it.
- **Select points is there for whoever has no Shift key**: a finger, a switch, a hand that cannot hold and drag. While it is on, a finger's drag draws the box whichever way it goes, and the page does not scroll from the plot.
- **The two commands are drawn only on a selectable chart**, by each Chrome as it draws the others: Select points shows in the toolbar that it is on, and reads *Stop selecting points* in the menu.
- **What a click narrows, it still narrows**: a merged candle and a cell of several positions stand for a period, and a click goes into it ([ADR-0302](0302-past-the-plots-pixels-candles-merge-into-the-markets-own-periods.md), [ADR-0906](0906-a-heat-map-reads-each-series-as-a-row-of-colours-and-says-where-a-cell-has-no-value.md)). A box selects the rows under them. So does a click go into a
  position that opens ([ADR-0937](0937-a-position-opens-into-what-is-under-it-and-the-trail-above-the-plot-is-the-way-back.md)), and Ctrl, Select points and a box select it.

### What a box holds

A box is of one panel, the one it began in, and is drawn as far as that panel goes. Begun or ended within half a line of the panel's edge it reaches it: the greatest and the least values of a scatter stand on the edge, and a press cannot begin outside it. It holds a point that is drawn as a dot, or as a corner of a line, where its value stands inside; and a bar, a box, a Span, a candle or a cell where the box touches any of what is drawn. It is worked out from the data, not from
the drawing, so a line thinned to its pixels loses none of its points. Circles take no box: there is no region of a pie that means anything.

**A box refuses on a series its Chart Source thinned** ([ADR-0344](0344-a-chart-source-answers-thinned-points-and-a-board-charts-a-server-input-through-it.md)) and says so beside it while it is drawn. The chart holds only the points drawn there, and a selection that quietly left out nine rows of ten would be
acted on as if it were whole. A click still selects: that point the chart does hold.

### How it looks

**What is not selected is paler, and what is stays as it was.** One class on the drawing pales the series, and the selected marks are drawn again over them, the thin layer over an unchanged base of [ADR-0008](0008-selection-is-painted-by-an-overlay.md): selecting redraws no series. A line's selected points are dots on it, since a line has
no part that is one point's. A selection with nothing in the range shown, or only in a hidden series, leaves everything pale: something is selected, and it is not here.

**Where colour is the value nothing is paled**: a heat map's cells, and the marks of a series that takes its colour from a column ([ADR-0320](0320-an-ai-draws-a-chart-by-writing-a-chart-spec-that-names-data-it-never-holds.md)). A paler cell reads as another value. The selected ones are outlined there.

A screen reader hears "selected" after the value. A saved picture shows the chart without its selection, as without its tooltip.

### When the data changes

A position on an axis of names is the name's place in the list, and names move: a ranked chart ([ADR-0904](0904-names-may-stand-in-the-order-of-a-value-and-a-line-may-say-how-much-of-the-whole-is-reached.md)) reorders with every new value. **So a selection follows its names.** Handed a definition with other names, the chart finds each selected name's new place, lets go of one that is gone, and raises
the selection that is left. One a page hands with the new definition is taken as it is. On dates and numbers a position is the value itself, and stays.

In Blazor a selection made on data the page has since replaced is not raised with the old data's keys: the chart is asked for it again once it has drawn the new. Each selection says the whole, so one the page hands back before it has heard the last
would take away what was chosen since: the browser numbers them, and holds what it was handed to be about the last one raised only when .NET says it had answered that one (spine rule 6).

## Considered

- **A box by a plain drag, and narrowing by another gesture**: every chart of the family would answer the same drag in two ways, by whether its page happens to listen.
- **Outlines everywhere instead of paling**: a change's rising bars are hollow and a forecast's are outlined already, and one more outline says nothing there. Four bars of forty are found at a glance where the others recede.
- **A lasso**: Plotly has one. It asks a precision of the hand that a box and Ctrl do not, and is not on Akira's list.
- **Selecting a series from its legend**: the legend hides and shows ([ADR-0271](0271-the-legend-hides-a-series-and-sits-where-the-consumer-puts-it.md)). Item 20 weighs what pointing at an entry does.
- **Shift and the arrow keys to extend, as in a grid**: a chart's points have two directions that mean two things, position and series. Ctrl with Enter reaches each point.

## What this leaves

What a selection does to the rest of a page is the page's. In a Board a link ties it to the other views
([ADR-0936](0936-a-boards-link-may-start-at-a-chart-whose-selected-points-narrow-by-the-rows-they-were-read-from.md)).

*Note of 2026-12-24, [ADR-0931](./0931-the-series-the-user-points-at-stands-out-from-the-others.md):* a series picked out pales the others as well, and **while points are selected
it does not**: pale says one thing at a time. The series is bold in the tooltip meanwhile.

*Note of 2026-12-25, [ADR-0938](./0938-a-chart-takes-what-came-since-and-marks-it-until-the-next.md):* a selection made on a drawing the page has since updated is raised, without the points let go of. A Selected
Point of an Amount per period was outlined, and taken by a box, at the height of its amount; it is at that of its amount a year, where it is drawn.

*Note of 2026-12-25:* a click where nothing stands let the selection go only where the chart has an axis: a press beside the slices of a circle was never taken up. It now lets go there too, as this ADR says.

*Note of 2026-12-25, [ADR-0949](./0949-a-row-read-on-several-columns-is-a-line-across-their-scales-or-a-dot-in-every-pair-of-them.md):* a Selected Point of a Profile names its series, its Row Key and, as its position, its place in the series, since a Profile stands at no position. On a chart of Profiles there is no
range to narrow, and a plain drag narrows what is chosen: it chooses where nothing is, and leaves the rows in the box where some are. Shift, Ctrl and *Select points* are as everywhere.

*Note of 2026-12-25, [ADR-0950](./0950-a-part-stands-in-a-tree-of-names-and-is-read-by-its-area-or-its-angle.md):* a Selected Point of a Part names its series, its Row Key and, as its position, its place in the series, and a click on a branch of Parts selects every part in it.

*Note of 2026-12-25, [ADR-0951](./0951-a-flow-runs-from-one-node-to-another-as-wide-as-its-value.md):* a Selected Point of a Flow names its series, its Row Key and, as its position, its place in the series, and a click on a name of a chart of Flows selects every flow that meets it.

*Note of 2026-12-25, [ADR-0952](./0952-a-stage-is-what-got-that-far-a-bar-as-wide-as-its-value-with-its-share-of-the-one-before.md):* a Selected Point of a Stage is an Amount's: its series, its Row Key and the name of its position. A click on the pale shape between two bars selects the later of the two.

*Note of 2026-12-25, [ADR-0954](./0954-a-node-is-a-name-that-edges-join-to-others-and-the-chart-places-it-in-a-tree-or-a-network.md):* a Selected Point of a Node names its series, its Row Key and, as its position, its place in the series, and a click on an Edge of a network selects the two Nodes it joins.

*Note of 2026-12-25, [ADR-0959](./0959-a-value-may-be-read-on-a-dial-an-arc-as-long-as-its-share-of-a-scale-that-says-its-ends.md):* a Selected Point on a dial or a ring is an Amount's or a Level's, as in the bars and the line it would otherwise be. A click on a dial of a missing value lets the selection go.

*Note of 2026-12-25, [ADR-0960](./0960-the-names-of-an-axis-may-stand-around-a-middle-and-their-values-are-read-outward-on-one-scale.md):* a Selected Point of a polar chart is a Level's or an Amount's, as in the line and the bars it would otherwise be.

*Note of 2026-12-25, [ADR-0961](./0961-names-may-stand-on-a-map-as-regions-coloured-by-a-level-and-discs-as-large-as-an-amount.md):* a Selected Point of a map is a Level's or an Amount's. A click on a region chooses every series' point at its name, and `onPointClick` is told of the Level's where it has one.

*Note of 2026-12-25, [ADR-0962](./0962-a-task-runs-from-one-moment-to-another-in-a-row-of-its-own-name-and-says-where-it-has-no-end.md):* a Selected Point of a chart of tasks is a task, by its place in its series and its Row Key. A click on a heading's bracket selects every task under it. No box is drawn over them: with Shift held a drag narrows as it does without.
