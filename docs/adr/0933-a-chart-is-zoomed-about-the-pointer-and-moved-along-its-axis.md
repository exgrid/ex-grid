# A chart is zoomed about the pointer, and moved along its axis

*2026-12-24, item 16 of the list Akira asked for that day ("support in principle everything the competitors' charts do"): Highcharts, ECharts, AG Charts, Syncfusion, Telerik, amCharts and Plotly zoom by the wheel and by two fingers, and pan. It reaches what
[ADR-0273](0273-the-user-narrows-the-range-by-dragging-across-the-plot.md) and [ADR-0930](0930-a-charts-values-are-read-by-arrow-key-and-by-a-tap-as-the-pointer-reads-them.md) left: narrowing by key, and by a pinch.*

A drag across the plot narrows a chart to what it covered, and only ever further in. To see a little more on either side, or the next month at the same width, the user went back to the whole and drew again, or typed two dates.

## Decision

**What is zoomed and moved is the range** ([ADR-0272](0272-a-chart-holds-no-view-state-it-raises-what-the-user-changed.md)), the same one a drag narrows and Chart Filters type. There is no second state, no zoom level, and nothing new for a page to keep.

### Gestures

| | Zoom, about what is pointed at | Move along the axis, while it is narrowed |
|---|---|---|
| Wheel or trackpad | Ctrl or Cmd with the wheel; a pinch, which a browser reports as that | sideways, or with Shift held |
| Two fingers on a plot | apart and together | both the same way |
| Mouse or one finger | | a drag along the names under the plots, where the pointer is a hand |
| Keys, the plots holding them | <kbd>+</kbd> and <kbd>-</kbd>, about the position read | Shift with the arrow along the axis |

- **What is under the pointer, or between the fingers, stays there.** A scatter in one panel zooms both its axes, as its drag narrows both ([ADR-0290](0290-a-scatter-is-a-series-of-observations-each-a-row.md)); every other chart zooms the axis along.
- **The ends stand on positions**, as those of a drag do: a line is always drawn to both edges of its plot, a bar is whole, a bin and a heat map's column are whole. A scatter and a sampled curve have no positions to stand on, and their ends are rounded to a thousandth of what is shown, or to
  the axis' day or minute. How far the gesture has come is kept beside the range, so that ten small steps go as far as one large one.
- **It never shows more than there is.** Zoomed out to everything, the range is the whole one and `null` is raised. It narrows to two positions of a line, and to one name, bin or column.
- **Circles have no axis**, and take none of it.

### What the page keeps

**A plain wheel scrolls the page**, and so does one finger moved up or down. A page of charts that caught the wheel could not be scrolled past. With Ctrl held a browser would zoom the page, and over a chart the chart does it instead: that is what every map on the web does, and the page is still zoomed from its keys, its menu, or anywhere beside the chart. **While the page itself
is zoomed by a pinch, a pinch over a chart is the page's**, so that nobody is held inside one that fills their screen.

A Consumer may choose: `zoom: 'wheel'` lets the plain wheel zoom too, for a chart that is the page, and `zoom: 'none'` leaves the wheel and the pinch to the browser. The keys and the drag along the names take nothing of the browser's and are always there.

### Said once, when it is done

**The chart, and the others of its Chart Sync ([ADR-0932](0932-charts-that-share-a-chart-sync-are-read-and-narrowed-together.md)), follow the gesture as it moves, and `onRangeChanged` is raised once, at its end.** A page asks a server for what is shown, and sixty questions a second is no gesture. Fingers, a drag and a key are over when they are let go, a key held down too. **The wheel has
no end a browser tells**, so it is taken as over once it has rested for 200 ms, or as soon as a key or a press is made anywhere on the page, before that is heard by what it was made on: what is told and in what order do not depend on how fast it was done (spine rule 6). A gesture on another chart of the same Chart Sync ends it too.
*(2026-12-26: a key was taken as over after 200 ms as well, which is less than a keyboard waits before it repeats one, so a key held was told twice or more. It has no such rest now. One let go in another window is told to nobody here, so it is over as the page's window loses the keyboard. Found by the hunt of that day, [ADR-0451](0451-layer-three-reds-are-fixed-by-their-cause-and-the-cause-is-guarded.md).)*
*(2026-12-27: the 200 ms were a timer's, which a page that was busy calls before it hears that the wheel was turned on, so one turn was told twice on a slow machine. The wheel has rested once the page has also been free to hear it for the last 80 of them; on a page that is free nothing is told later than before. Found by the hunt of 2026-12-26 begun at 19:28 UTC, [ADR-0451](0451-layer-three-reds-are-fixed-by-their-cause-and-the-cause-is-guarded.md).)*

- **What the page hands back late does not undo what was done since.** The range last raised, handed back, changes nothing. In Blazor each range raised is numbered, and one .NET wrote before it had heard the last is not taken, as with a selection ([ADR-0935](0935-the-user-selects-points-of-a-chart-by-click-and-by-a-box-and-the-page-holds-them.md)).
- **A range the page hands of its own ends the gesture**, and stands. So does another definition whose names are not those the gesture began on; new values under the same dates do not, or a chart fed every second could not be zoomed.
- **A chart read through a Chart Source** ([ADR-0344](0344-a-chart-source-answers-thinned-points-and-a-board-charts-a-server-input-through-it.md)) draws what it holds while the gesture lasts, which past the range last asked for is nothing, and asks once at its end. It goes out as far as the chart was seen to reach before it was narrowed. In Blazor a range
  zoomed on to while the last was being read is asked for and not refused as one narrowed on data since replaced (ADR-0272): the data were replaced by the user's own range.

### In the browser

- The wheel is listened to on the stage of each chart, and so are the touches that two fingers would zoom the page with, neither passively: only what the chart takes is kept from the browser. While a range is owed to the page, and only then, a press, a click and a key are heard on the document first, to tell it before them.
- Nothing is measured. An event says where it is on the layer it is over, as before ([ADR-0255](0255-two-javascript-entries-the-charts-pointer-and-the-3d-surface.md)). **A plot's layer stays the element it is while the plot moves under the fingers on it**, or the browser would let go of them.

## Considered

- **The wheel zooming by default.** Every chart would stop the page under the pointer. The libraries that do it have it off until asked for.
- **A drag that pans, and a box that zooms under a key**, as trading charts do. A drag across the plot has narrowed since the first version, and the names under it are where a hand would take hold of an axis.
- **Zooming the vertical axis too.** The vertical axis fits what is shown ([ADR-0273](0273-the-user-narrows-the-range-by-dragging-across-the-plot.md)), so it follows by itself, and one narrowed by hand is how a small move is made to look large.
- **Raising at every step, and letting the page wait.** Then each page writes the wait, and those that do not ask a server sixty times a second.
- **Ends anywhere, and lines cut at the plot's edges.** Between two monthly values nothing would be drawn, or a value nobody has.

## What this leaves

- A strip under the chart that shows where the window stands is item 17.
- A finger does not move a chart whose positions run down, by one finger along its names: there it scrolls the page (ADR-0930). Two do.
- Safari on a Mac reports a trackpad's pinch in events of its own, which are not heard: there it is Cmd and the wheel.

*Note of 2026-12-25, [ADR-0938](./0938-a-chart-takes-what-came-since-and-marks-it-until-the-next.md):* a gesture goes on over an axis that has grown at its end or let go of its first positions, names
and bins among them, and an end it left open follows the data.

*Note of 2026-12-25, [ADR-0962](./0962-a-task-runs-from-one-moment-to-another-in-a-row-of-its-own-name-and-says-where-it-has-no-end.md):* a chart of tasks is zoomed and moved like any other of dates or numbers. A plain drag narrows from wherever in the plot it begins, on a bar or beside one, since no position stands there to begin from.
