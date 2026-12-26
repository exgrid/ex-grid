# A heat map reads each series as a row of colours, and says where a cell has no value

*Item 11 of the list the user asked for on 2026-12-24 ("in principle support what the competitors can do"). Decided inside that request, for the user to
change.*

## Context

Twenty desks over twelve months are twenty lines nobody can follow, and a table of 240 figures nobody can see a pattern in. A heat map gives each figure a
cell and its size a colour: a correlation matrix, P&L by desk and month, fills by hour and weekday. Every product compared has one.

What heat maps commonly get quietly wrong:

- a cell with no value takes the colour of the lowest, or of zero;
- the colours run from green to red, and a reader who cannot tell the two apart sees the lowest and the highest alike;
- colours meant to part gains from losses change sides at the middle of the data, and not at zero;
- hiding a row or narrowing the range gives every cell that is left another colour, for the same value;
- with more cells than pixels some are painted over by their neighbours, and nothing says which.

## Decisions

### `heatMap` on the chart reads its series by colour

`heatMap` on the Chart Definition, an option of the whole chart as `round` is ([ADR-0902](0902-a-pie-is-a-stack-of-shares-drawn-round-and-each-position-is-one.md)).
**Each series is a row**, the first at the top, and **each of its values is a cell** at the value's position. No Series Kind is added: the values are Levels
or Amounts as before, and what changes is that they are read by colour and not by height. So everything else stays what it is: the tooltip's figure, a click's
series and position, hiding by key, View as table, the CSV, the axis with its names, groups, dates, times and bins, and `split` in a Chart Spec, which makes a row of each
value of a column.

- A column is as wide as its name's slot, its bin ([ADR-0903](0903-a-numbers-axis-may-be-divided-into-bins-and-a-histogram-counts-what-each-holds.md)), or the smallest
  step between two positions. **Two columns less than two steps apart meet in the middle**, so months of 28 and 31 days leave no sliver between them, and a weekend
  between two trading days is a gap, as it is on the axis.
- **A date's tick stands at the first column of its step**, and never between two, where a tick at the calendar's own first of the month would name the next column. A number's
  tick names a column, each where a column is as wide as a line of text is high.
- Hidden rows close up. No legend is drawn, whose swatches would be colours the plot does not hold; the row's name stands beside it, and Chart Filters hides and shows
  rows as it does series.
- Row names take no more than 40% of the width and are cut past it; those that would touch are left out and counted, and the tooltip says each.

### One scale of colours, which nothing the viewer does moves

Nine bands, as a surface's ([ADR-0310](0310-a-surface-shows-its-colour-bar-and-its-colours-may-diverge-from-a-centre.md)) and a marker's
([ADR-0320](0320-an-ai-draws-a-chart-by-writing-a-chart-spec-that-names-data-it-never-holds.md)), over **every value of every series**: a hidden row and a position out of range are still on the scale, so no cell changes its
colour when another one goes. The colour bar at the plot's right says what the colours are, `heatMap.title` over it, its ticks written as the series' values are.

- **Without a centre the colours are one hue, from near the background to far from it**: the further from the page's own colour, the higher the value. They are mixed from
  the chart's first colour and its background, so they follow a dark scheme and a host's colours without a list of their own. The green to red bands of a
  surface stay a surface's, where a height says the value beside the colour. Here the colour is all there is.
- **`centre` parts the values at the figure given**, both sides alike as far as the farthest value, the middle band neutral: zero for a P&L or a correlation.
- The bands are Visual Tokens, `--ex-chart-ramp-0` to `-8` and the `--ex-chart-diverge-*` there already were, and so is the ink of a value on a diverging band, `--ex-chart-diverge-ink` and
  `--ex-chart-diverge-ink-end`.

### A cell with no value has no colour

It shows the background, crossed by one thin line where a cell is six pixels or more, and the Notes count such cells. The tooltip over it says that the value is missing. A row that
has no point at a position another row has is the same: no value is read out of that.

### Values in the cells

`pointLabels` writes a value in its cell where the whole of it fits, and those that do not fit are counted. Its ink is dark or light by its band, so it is read on both.

### Cells narrower than a pixel

Where the positions are more than the device's pixels, each column of pixels shows one of the values it holds: **the highest, or with a centre the one farthest from it**. The
Notes say so, the tooltip names the positions the cell covers, how many values it holds and which one is shown, and a click narrows to them. Rows under two pixels are not drawn at all, and the Notes say
that they do not fit: two rows in one pixel would be a row nobody has.

### The pointer

The cell under the pointer is outlined, and the tooltip says its position, its row and its value, with the band's colour beside it. Between two
columns, over a weekend, it reads nothing. A click names the row's series and the position. A drag narrows the positions, from column to column, as on any chart, and reaches over
such a gap to the nearest one.

### What is refused

By name, where the chart is defined: a series that is no Level and no Amount, a Stack or shares, a right axis, a second panel, an interval, a function, an interpolated
series or one with Segments, a series its Chart Source thinned, a down axis, a logarithmic axis, `round` beside it, and stack labels. Reference Lines, Event Marks and Forecast Parts are
refused until they are decided for a chart without heights. A Chart Spec read through a Chart Source refuses `heatMap` before any source is asked: a source leaves out the rows a line does
not need, and a cell needs its own.

### The Chart Spec

`"heatMap": {}` at the top of a spec, or `{"centre": 0, "title": "P&L"}`. A spec whose one series is `split` needs no title: the series' own name says what its values are.

## Rejected

- **A Series Kind whose rows name their cell twice**, as other products take one series of `[x, y, value]`: its rows would be hidden, keyed, clicked and tabulated by a second set of rules, and `split`
  already reads that very table.
- **Green to red, or a rainbow**: see above.
- **A smooth gradient**: two cells of nearly one value differ by a shade nobody can see, and the colour bar cannot be read back to a figure. Nine bands can.
- **The mean of the values a pixel holds**: a figure no cell has, and the one day of a year that matters is lost in it.
- **Rows sorted by likeness, with a tree beside them**: an analysis the Consumer did not make (ADR-0250).

*Note of 2026-12-25, [ADR-0961](./0961-names-may-stand-on-a-map-as-regions-coloured-by-a-level-and-discs-as-large-as-an-amount.md):* a map colours its regions on this scale of nine bands, about a `centre` where one is asked for, with the same colour bar.

## Later

Ends of the scale given by the Consumer, so that two heat maps can be compared by colour; Reference Lines, Event Marks and Forecast Parts; a down axis; a calendar of weeks and weekdays.

*Note of 2026-12-25, [ADR-0962](./0962-a-task-runs-from-one-moment-to-another-in-a-row-of-its-own-name-and-says-where-it-has-no-end.md):* a chart of tasks draws no row where a line would have no two pixels, and says so, as a heat map does.
