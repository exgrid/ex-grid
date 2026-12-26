# A row read on several columns is a line across their scales, or a dot in every pair of them

*2026-12-25, item 30 of the list Akira asked for on 2026-12-24 ("support in principle everything the competitors' charts do"). Decided inside that request, for the user to change.*

## Context

A scatter answers one question of two columns: do large deltas come with large vegas ([ADR-0290](0290-a-scatter-is-a-series-of-observations-each-a-row.md)). A book has delta, gamma, vega, theta, a rating and a P&L, and the
question is which of them go together, and what the ten trades that lost the most have in common. Fifteen scatters answer it badly: nobody can follow one trade from the first to the last.

Two forms do it, and every scientific library has both or one. **Parallel coordinates** (Plotly's `parcoords`, ECharts' `parallel`, Highcharts' `parallelCoordinates`) stand a scale up for each column and join each row's values by a line. A **scatter plot
matrix** (Plotly's `splom`, R's `pairs`, ECharts by hand from a grid of scatters) draws a small scatter for every two columns. What makes either worth drawing is that rows chosen in one place stand out in all the others.

What they commonly get quietly wrong:

- a row with a missing value vanishes, or its line runs straight through as if the value lay between its neighbours';
- hiding a group rescales every axis, so the lines that are left move;
- a range dragged on an axis is the chart's own secret: the page has to ask for the rows it means, and cannot hand them back.

## Decisions

### A Profile is a row and its value on each column

A new Series Kind, **Profile**: one thing measured on several quantities, as an Observation is one measured on two. The chart's axis is one of names, `ChartAxis.Categories`, and **each name is a column**; a Profile holds one value for each, `null` where it has none,
beside its name and its Row Key.

A series is a group of rows, the desk or the product, with a colour, a legend entry and a click that hides it, as anywhere. All series of the chart are Profiles, in one panel.

`profiles` on the Chart Definition says how they are drawn. `as` is `lines`, by default, or `matrix`, and turning one into the other changes one word. `columns` says, one for each name of the axis:

| | |
|---|---|
| `formatCode` | the Excel format code its values and its ticks are written with |
| `names` | that the column holds no quantity but one of these, in this order, such as a rating's grades; a value is then a place in the list, from 0 |
| `reversed` | that its scale runs the other way, for a column of which less is better |

### Each column has a scale of its own, and it does not move

The scale runs from the least to the greatest value **any** row of the chart holds there, out to round numbers, whether its series is hidden or not: a line that moves as another group goes would say something about a row that has not changed. It does not reach for zero.
Two columns in one unit stand on two scales all the same, and each says its ticks, which is the one thing to know when reading either form; the summary says each column's range.

### As lines

A scale stands up at each column's place, its name over it and its ticks at its left. A row is a thin line from scale to scale. **What lies between two scales is no value**: the line is there so that the eye keeps the row.

- **A missing value breaks the line.** It stops at the scale before and goes on from the scale after; a value with none on either side is a dot. The Notes count the rows that lack each column.
- Rows whose lines fall on the same device pixels at every scale are drawn once, and the tooltip counts them, as marks of a scatter are merged.
- One path draws a series, however many rows it has, or one for each of the nine bands where the colour is read from a column.
- The legend's entry and the tooltip's row show a Profile as it is drawn: a short line as lines, its marker as a matrix.

### As a matrix

Every two columns have a plot: the row of the matrix says what is read up, the column what is read across, and the square on the diagonal holds the column's name instead of a plot of it against itself. The two halves show the same pairs turned, so that every column can be followed
along one row and down one column. The scales are written once, at the left and at the foot.

- A row is a dot in each of the plots, in its series' colour and marker, where it has both values.
- Under two and a half lines of text high or wide, no plot can be read: none is drawn, and the Notes say to show fewer columns or a larger chart.

### The colour may be a column's

`colourBy` ([ADR-0320](0320-an-ai-draws-a-chart-by-writing-a-chart-spec-that-names-data-it-never-holds.md)) colours each row by one more value, in the nine bands and with the key a scatter has, and a row without that value is grey as lines and an outline as dots. It is what tells a gradient over all the scales at once: which end the loss-making rows start from.
A size has no meaning on a line and is refused.

- **One colour is one value over the whole chart.** Every series coloured by the same column shares one scale and one key, from the least to the greatest value any of their rows holds there. Two desks each on a scale of its own would show the same red for two losses.
- **As lines a band is mixed with three tenths of the text's colour.** The bands are made to fill a cell or a dot, and the palest of them, a hairline wide, cannot be told from the background. The key's boxes and the tooltip's swatch are mixed
  alike, so a colour found on a line is the colour of its key.
- **While rows are chosen the others turn a pale grey** in a coloured chart, and those chosen are drawn half as thick again. A line only paler would be read as another band.

### Pointing at one row shows it everywhere

The line nearest the pointer, or the dot, is the row read: the tooltip names it and its series and writes its value on **every** column, and the row is drawn over the others, its line bold with a dot on each scale, or ringed in every plot it stands in. The keys go from row to row: along the lines in the order of the first scale, and
in a plot of the matrix as in a scatter, on to the next plot past its edge ([ADR-0930](0930-a-charts-values-are-read-by-arrow-key-and-by-a-tap-as-the-pointer-reads-them.md)).

### A drag narrows what is chosen

The rows chosen are Selected Points ([ADR-0935](0935-the-user-selects-points-of-a-chart-by-click-and-by-a-box-and-the-page-holds-them.md)): the page holds them, hands them back, and a Board's link narrows its other views by them. A Profile stands at no one position, so **its Selected Point names its series, its Row Key and, as its position, its place in the series**, which
alone names a row that has no key.

Everywhere else a plain drag narrows the range of the axis. Names in a row have no range to narrow, so **here a plain drag narrows the rows**:

- **Where none is chosen it chooses the rows in the box; where some are, it leaves those of them that are in it.** A drag down the delta scale and another down the vega scale leave the rows in both, which is the question the form is drawn for. In a matrix a box in one plot and a box in another do the same.
- Shift and a drag choose anew, and Ctrl or Cmd with them add, as on every chart. While *Select points* is on, a finger's drag narrows.
- **A box that holds none of the rows chosen changes nothing**: an empty selection is drawn as no selection is, and would show every row again.
- *Clear selection* and Escape let all go.
- **A finger's drag along a plot scrolls or does nothing** unless *Select points* is on: a page of charts must scroll under a finger, and a finger has no Shift to begin anew with.
- *Chart Filters* and *Reset range* are not offered, there being no range, and a range a page or a Board Diff hands in is passed over.

**Over scales, a box is about the scales in it**: a row is in the box where its value on every scale it covers is. A box reaches half a line to each side of where it is drawn from, so a drag straight down a scale is a box about that scale. One between two scales, over none, holds the lines that pass through it.

A drag begins where a reader aims it: over the ticks' text beside a scale as well as on it, the first scale's too, and half a line above and below. The browser would otherwise take a drag begun there for a selection of that text
(seen in Chrome, 2026-12-25: the tick was marked and no row chosen).

On a chart nobody hears a selection of, a drag does nothing.

### In the files, the table and the summary

*View as table* and the wide CSV hold a row of the chart a row: its series, its name, then every column, with the colour's column last. The long form holds a value a line. The summary says the form, the columns with their ranges, and each series' count of rows.

### The Chart Spec and `draw_board`

A series of the kind `profile` names its `columns` in place of `x` and `y`, each by name or with a `title`, a `format` and `reversed`; a column of text is one of names, in the order the rows first hold them. `split` and `colour` are an observation's, and `label` names the column a row's name is read from. `"matrix": true` at the top of the spec draws the matrix.

- `names` beside a column of text gives its order, `["AAA", "AA", "A"]`. A name listed that no row holds keeps its place on the scale, so that a book with no AAA shows that it has none; one the rows hold and the list leaves out stands after those listed. Both are said in the
  Notes and to the model: the order is the reader's to know. Without `names` the order is the one the rows first hold them in.
- `colour` is not said beside `split`: a split says who a row belongs to by its colour, and one colour cannot say both.
- Several series read the same columns, in the same order, for they stand on the same scales; one that reads others is refused by its path.
- The answer says each column's range and how many rows lack a value there, each series' count of rows, and how many lines or dots stand for several rows, so that a model does not take a line for one row.

## What it refuses

By name, where the chart is defined: another kind of series beside a Profile, a second panel, the right axis, a row whose values are more or fewer than the names, a value that is no place in a column's `names`, fewer than two columns, two of one name; a down axis, groups, positions that open, a Navigator and a Crosshair, there being no
positions along which anything is read; Reference Lines, Event Marks, breaks, point labels and Intervals, which stand on one scale; and a Chart Update, which brings points at positions: a chart of Profiles is handed in again.

## Rejected

- **A range kept on each scale**, dragged along and resized, as Plotly and ECharts draw them. It is a second account of what is chosen beside the Selected Points: one a page could not make from its own rows, that a Board's link does not carry, and that is wrong as soon as the selection comes from anywhere else, such as a click on another chart. What a drag chose is seen by the lines that are left.
- **A component of its own**, as the 3D surface is: the legend, the tooltip, the table, the files, the keys, the selection, the Chrome, both adapters and a Board's link are a chart's, and would each be made a second time.
- **An Observation with more than two values**: its position is a value of the axis, on which a chart zooms, synchronises and is narrowed, and a Profile's is none.
- **The row's correlation, or a density on the diagonal**: a figure worked out by a method the chart would choose ([ADR-0250](0250-exchart-is-a-chart-of-the-familys-data-in-three-packages-drawn-as-its-own-svg.md)).
- **Curves between the scales**: they part lines that cross on one value, by drawing slopes that mean nothing.
- **Lines paler the more there are**: a reader would take the ink for a count, and the same row would look different beside other rows.

## Later

Moving a scale beside another by dragging its name; a plot of the matrix enlarged by a click; half a matrix, with something of the page's in the other half.

*Note of 2026-12-25, [ADR-0960](./0960-the-names-of-an-axis-may-stand-around-a-middle-and-their-values-are-read-outward-on-one-scale.md):* Levels compared by name are drawn as shapes around a middle in a polar chart, on one scale for all the names. Columns of different units stay here, with a scale for each.
