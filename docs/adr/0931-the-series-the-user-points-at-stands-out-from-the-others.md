# The series the user points at stands out from the others

*2026-12-24, the first half of item 20 of the list Akira asked for that day ("support in principle everything the competitors' charts do"): following one line where there are many. AG Charts and Highcharts pale the other series under the pointer, both by default; ECharts and MUI X do where they are asked to. The second half, the values written on the axes, is a decision of its own.*

A chart of twelve desks draws twelve lines that cross, and ten colours. The tooltip lists twelve values, and none says which is the line under the pointer. The legend names a line, and the eye loses it at the second crossing.

## Decision

### The Followed Series

The **Followed Series** is the one the user follows among the others. It stays as it is drawn, and **the other series of its panel are pale while it is followed**: their lines, areas, bars, slices, marks and the values written beside them. Nothing moves, nothing is drawn again, and no Reference Line or event is paled: they are what every series is read against. Another panel is left alone, its lines being in nobody's way.

It is followed

- **from its legend entry**, while the pointer is on it or the keyboard reached it. This is the way in from a name, and works however the lines lie.
- **from the plot, by what the pointer is on**: within half a line's height of its line or mark, or inside its bar, box, candle, area or slice, a line before what it runs over. Beside all of them nothing is paled: the tooltip there reads every series, and a chart that paled eleven lines wherever the pointer went would flicker.
- **by the keys** that read values one series at a time ([ADR-0930](0930-a-charts-values-are-read-by-arrow-key-and-by-a-tap-as-the-pointer-reads-them.md)), while they are on it.
- **by a tap on it**, until the tap's reading goes. A finger rests on no legend entry, and a tap on one hides its series as before.

While it is followed from the plot its line in the tooltip is bold and its dot larger, as the series the keys are on already was. **The tooltip always lists it**, where a position has more series than there is room for too. The others listed are those nearest to where the
pointer is now ([ADR-0270](0270-a-charts-tooltip-shows-every-series-at-the-pointers-position.md)): they were those nearest to where it came onto the position, so that a pointer brought down along one date left the line under it out.

- **A hidden series is not followed**, nor is anything while a drag draws a range or a box: the pointer crosses lines on its way to an end.
- **Quotes and the curve through them are one entry of the legend** ([ADR-0257](0257-notes-and-interpolated-series-are-the-consumers-said-as-such.md)), and are followed together.
- **While points are selected nothing is paled by following** ([ADR-0935](0935-the-user-selects-points-of-a-chart-by-click-and-by-a-box-and-the-page-holds-them.md)). Pale means "not selected" there, and one look cannot say two things. The tooltip still says which line it is.
- **A series that takes its colour from a column is never paled**, as there: a paler colour is another value. A heat map has no line to follow.

### What the page has of it

`onFollowedSeriesChanged` (`OnFollowedSeriesChanged`) hears the key of the legend entry followed, and nothing when it is let go. `followedSeries` (`FollowedSeries`) is one the page follows, shown while the user follows none: a row of a grid the pointer is on, a name in the text beside. So a page ties a chart to a table, or one chart to another, both ways. **What the user points at outranks it**, and handing back what was raised changes nothing. A key the chart has no series of, or a hidden one's, picks nothing out, and is not said on the chart: a table beside it may well have rows the chart does not draw.

It is no view state ([ADR-0272](0272-a-chart-holds-no-view-state-it-raises-what-the-user-changed.md)): it is over when the pointer leaves, a saved picture does not have it, and a Board Diff does not say it.

`followsSeries: false` (`FollowsSeries`) turns the user's part off, for a chart whose series are read together or not at all.

## Considered

- **The nearest series, wherever the pointer is.** Highcharts does so. On a crowded plot some line is always nearest, and the chart never shows all of them while it is pointed at.
- **Drawn over the others while it is followed.** AG Charts does so. The others are pale enough to be seen through, and moving a series in the drawing would make a pass of the pointer rewrite it ([ADR-0252](0252-a-chart-renders-as-svg-elements-in-components-that-skip-their-render.md)).
- **A thicker line instead.** Among twelve, one of them half as thick again is not found faster.
- **A click that keeps it.** A click already names a point, selects it or goes into it. A page that wants a series to stay sets `followedSeries` from `onPointClick`.
- **The same series in every chart of a Chart Sync.** Two charts read together rarely hold the same series, and nothing says that two of one name are one. The page knows, and has both ends.

*Note of 2026-12-25, [ADR-0960](./0960-the-names-of-an-axis-may-stand-around-a-middle-and-their-values-are-read-outward-on-one-scale.md):* in a polar chart the series the pointer is on is the one whose line or point it is beside, or whose bar holds it. The inside of a shape follows none, because the shapes lie over one another there.
