# A navigator under the plots shows the whole and the window on it

*2026-12-24, the second half of item 17 of the list Akira asked for that day ("support in principle everything the competitors' charts do"): the strip under a stock chart, as Highcharts' navigator, ECharts' slider, AG Charts' mini chart and Syncfusion's range navigator have it. The first half is
[ADR-0939](0939-a-range-may-be-a-period-counted-back-from-the-end-of-the-data-and-an-axis-of-dates-offers-buttons-for-it.md).*

A chart narrowed to three months of four years says nothing of where in the four years they lie, nor that the fall the reader is after is a year back. They zoom out, look, and zoom in again.

## Decision

### A strip under the plots, asked for by the axis

**`axis.navigator`** (`Navigator`) of a definition puts the **Navigator** under the plots: the whole of the first panel, drawn small, and on it a frame round what the plots show. Without it there is none. It stands where the axis can be narrowed: dates, numbers, or names. It is refused where the positions run down the side, which has no room under it that runs their way, and over circles, which have no axis. A chart with nothing to zoom, such as two points, shows none.

- **It is drawn as the plots are with nothing narrowed**: the same lines, areas, bars and candles in the same colours, a hidden series hidden there too, on the vertical axis of the whole. It is laid out once for the data and kept while the window moves. What is read and not seen at a glance is left out: values, limits, events and marks on a line; a scatter's points are dots.
- **The dates or numbers of the whole are under it**, since the plots' own are of the window. Names are not written again.
- It stands under the chart's `height`, like the toolbar over it, two and a half lines of text high and a line more for its dates or numbers, and follows the density. A saved file holds the chart and not the strip: it is a control.

### The window

**It is the range that is moved** ([ADR-0272](0272-a-chart-holds-no-view-state-it-raises-what-the-user-changed.md)), the one a drag, a wheel and a period narrow, by the same arithmetic as [ADR-0933](0933-a-chart-is-zoomed-about-the-pointer-and-moved-along-its-axis.md): its ends stand on positions, and the frame is drawn at what is shown and not at what the hand did. Where bars are drawn it holds the bars at its ends whole, as the plots do.

- **The middle of the frame moves it** at its width, and **a handle at either side moves that end**, no nearer to the other than two positions of a line or one name.
- **A press beside the frame brings it there**, its middle under the pointer, and a drag goes on from there.
- **While everything is shown a drag across the strip draws the window**, as one across the plots does: there is nothing to move yet.
- A double click returns the whole.
- **The plots follow as it moves, and the page is told once**, when it is let go. The charts of its Chart Sync follow too.
- A finger does the same from side to side, and up or down it scrolls the page: a press beside the frame brings it only once the finger goes along the strip or is lifted. The handles are 24 pixels wide to a finger however narrow the frame is, and lie past it. *(2026-12-25: at the very edge of the chart, where there is no room past it, a narrow frame's handle is narrower than that. It lay over the whole frame there: a month of four years, which `1M` puts at the end, could be made shorter and not moved.)*

**Each handle is a slider to the keyboard and to a screen reader**, named *Start* and *End*, with the date it stands at: an arrow moves it by a position, Page Up and Page Down by a tenth of them, later and earlier as a slider's keys go, Home and End as far as it goes. Where the positions cannot be counted, as over a scatter, a step is a hundredth of the whole. The frame itself is no stop, since Shift with an arrow moves it from the plots.

### Of a chart that holds a part

A chart read through a Chart Source ([ADR-0344](0344-a-chart-source-answers-thinned-points-and-a-board-charts-a-server-input-through-it.md)) holds what lies in its range and nothing beside it, so it cannot draw the whole.

**`whole`** of a definition (`Whole`) is the definition of everything there is, where this one holds a part. The Navigator draws it, and how far the axis reaches and which period buttons can be pressed are read from it. `readChartSpecThrough` and `ChartSpec.ReadAsync` ask for the whole beside the range where the axis has a Navigator, so a chart read by `ExChart` or on a Board has it with nothing to do, and a page that asks its server itself hands both.
The two may be a version apart where data arrived between the two answers: the strip then shows the older whole until the next question, and no value is read on it.

Without `whole`, a chart whose definition holds its range alone has only that to draw: it stands where it lies on the whole axis, the rest of the strip is empty, and no dates are written under it.

### In a Chart Spec

`"axis": { "values": "dates", "navigator": true }`. It goes with `periods` and `shows`.

## Considered

- **An option of the element**, as `zoom` is. What a wheel does is the page's to say; that a series is long enough to need a strip is the data's, and an AI that writes a Chart Spec says it there with the periods.
- **On by itself for a long series.** It takes room under every chart of a page, and most charts are looked at whole.
- **The first series alone**, as Highcharts and Syncfusion draw it. Two desks whose lines cross are told apart in the strip by their colours; which one is first says nothing.
- **A second chart under the first**, made by the page with a Chart Sync. It narrows both, so it never shows the whole.
- **The frame where the hand is**, snapped when it is let go. Over monthly bars the strip would then say a stretch the plots do not show.
- **Remembering the last whole the chart was handed**, in place of `whole`. A chart that a Board opens at a stored range has never seen it, and what the strip shows would depend on what was asked first.

*(2026-12-25: where the ticks stand in two groups or more, the strip writes the groups, the years of a chart of months, and not the ticks, which say nothing without them
([ADR-0946](0946-a-dates-axis-may-say-each-year-once-under-its-months-and-a-bars-tick-is-its-own.md)).)*
