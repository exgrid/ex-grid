# A Board's link may start at a chart, whose selected points narrow by the rows they were read from

*2026-12-24, item 14 of the list Akira asked for that day ("support in principle everything the competitors' charts do"): click to filter, as Power BI and AG Studio have it.*

A Board's grids and pivots narrow the views beside them by what is selected in them ([ADR-0340](0340-an-ai-composes-a-board-once-and-a-workflow-reuses-it-without-ai.md), Q5). A chart was only ever narrowed: its selection said nothing, for it had none.
[ADR-0935](0935-the-user-selects-points-of-a-chart-by-click-and-by-a-box-and-the-page-holds-them.md) gave it one. "Show me the trades behind these two bars" is the question a chart raises first, and until now its reader had to look the bars' names up in a grid to ask it.

## Decision

**A link may start at a chart.** What its **Selected Points** narrow by is what every link narrows by: the tuples of the link's `on` columns, of the rows under the selection. A chart whose view starts a link is selectable, with every gesture of ADR-0935; no other chart of a Board is.

### The rows under a point

**A point stands for the rows of its series' table that were read into it.** The reader of the Chart Spec knows them, and says them: `ChartSpecReading.rowsAt` answers a Selected Point with the Data Handle, the table and the positions of its rows. A host that draws a Chart Spec with no Board can list them too.

| The point | Its rows |
|---|---|
| of a level, an amount, a change, a candle | the row at its position, and of its value of `split` |
| of an Observation | the one of its key, or where it has none every row at its position |
| a bar of a histogram ([ADR-0903](0903-a-numbers-axis-may-be-divided-into-bins-and-a-histogram-counts-what-each-holds.md)) | those whose value lies in its bin |
| a box ([ADR-0907](0907-a-distribution-is-a-box-a-position-that-says-what-its-whiskers-reach.md)), and a Span of two rows | those it was worked out from |
| the bar a walk adds after its last row | every row of the walk |
| of the line that says how much of the whole is reached | those at its own position, not those before it |
| a 0 the spec reads where there is no row ([ADR-0905](0905-a-chart-spec-may-say-that-having-no-row-means-zero.md)) | none |

*(2026-12-24: a chart whose bars open narrows by what was opened as well, [ADR-0937](0937-a-position-opens-into-what-is-under-it-and-the-trail-above-the-plot-is-the-way-back.md).)*

A selection of points with no rows lets no row through, and the views it narrows are empty: that is what is there. A selection of nothing narrows nothing.

**`on` may name any column every series' input declares**, not only the one along the axis: a histogram of prices narrows by the trade's id. A chart may read several tables, and a point of any of them may be selected, so each says every column compared, of one kind; a link where one does not is refused by its path. The tables of its Reference Lines,
targets and Event Marks are not asked: nothing of theirs is selected.

### Over a source held on a server

A chart over a server input holds the points its source kept and no rows ([ADR-0344](0344-a-chart-source-answers-thinned-points-and-a-board-charts-a-server-input-through-it.md)). Each point does say its position exactly, as the source sent it. **So a link from such a chart compares the column along its axis and no other**, and one that compares another is refused as the Board is bound,
naming the column. A box there selects nothing and says why (ADR-0935); a click selects the point it is on. A point keeps the value it was selected with when the chart is asked again for another range and that point is thinned out: what narrows the page is what was chosen, not what the last answer happened to keep.

### When it is let go

**A chart narrowed by another view's link lets go of its selection and of what it narrowed, at once**, as a grid and a pivot do ([ADR-0011](0011-selection-is-rectangles-in-index-space-and-is-dropped-on-reorder.md)). ADR-0935 lets a selection follow its names to where they now stand; in a Board that would leave a view narrowed by a bar whose rows are no longer the ones it was
selected with. A range, a hidden series or another axis changes no row and lets nothing go.

**What the user fills in drops no selection.** An Entered Column ([ADR-0806](0806-a-board-input-has-columns-the-user-fills-in-kept-beside-the-data.md)) makes the chart read its input again, and its rows stand where
they stood: the points selected stay, and narrow by what their rows now hold, as a grid's selection does. A link starts at a grid, a pivot or a chart: a Figure View, a sheet
and the chart of a pivot have nothing selected in them that names rows, and are refused as its start.

### A narrowed chart keeps its colours

**Each series of a chart a link narrows looks as it does in the whole.** A key takes its colour in the order the keys are met ([ADR-0256](0256-a-series-look-is-chosen-by-three-appearance-keys.md)), and rows narrowed to Credit alone met Credit first: it was drawn in the colour Rates had a moment before, one click away, and read as Rates.
[ADR-0811](0811-a-chart-spec-splits-a-long-table-into-a-series-a-value-and-names-a-series-look.md) left it so for every definition made again from other rows. A **Chart Definition may now put keys first**: `firstKeys` take their looks before those of its own series, and `ChartSpecReading.withLooksOf(whole)` puts first those of the chart it is a part of.
A Board does it for every chart a link narrows, whatever view the link starts at, and a page that filters rows itself can. The Note that colours repeat is said of the series drawn, not of the keys put first.

A histogram's bins, a heat map's scale and every axis are still worked out from the rows let through; the axis, the key and the Note say them.

## Considered

- **Naming the position's column and value instead of the rows**, `desk = Rates`. It needs no rows, and it is what a server chart does. It says nothing for a histogram, a box or a walk's sum, whose points no one column names, and it would narrow a chart of two columns by one of them.
- **Highlighting instead of narrowing**, each other chart keeping its whole and showing the selected part in it, as Power BI offers. The Board's links have one meaning, whatever view they start at. A second one would be a word of the link's own, and a decision of its own.
- **Asking a server for the rows under a point**, as `BoardSource.under` answers for a pivot's cells ([ADR-0345](0345-a-link-from-a-pivot-over-a-server-asks-the-source-for-the-values-under-its-cells.md)). A point of a thinned line is one row, and the value along the axis is in hand. When a server draws bars it will be asked.
- **Every chart of a Board selectable.** Selecting would do nothing on most of them.
- **An output from a chart.** An output hands on rows the user chose and saw one by one, as ADR-0340 has it; a bar is many.
