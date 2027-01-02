# A chart's values are read by arrow key and by a tap, as the pointer reads them

*2026-12-24, item 21 of the list Akira asked for that day ("support in principle everything the competitors' charts do").*

A chart said its values to a mouse and to nobody else.

- **From the keyboard** only the legend could be reached. [ADR-0275](0275-a-chart-is-read-aloud-as-a-summary-and-as-a-table.md) left point-by-point movement out "of the first version": View as table reaches every value. It does, away from the picture: a reader who
  sees the peak and wants its date has to find it again among a thousand rows. AG Charts and MUI X both move through a chart by arrow key, on by default.
- **On a phone** a tap showed nothing and raised no click. The tooltip and `onPointClick` read what a *move* of the pointer had read before, and a finger that taps does not move. No chart said a value on a phone, though 0.6.0 ships touch.
- **A finger on a plot could not scroll the page.** The plots took every gesture for the drag that narrows the range (`touch-action: none`), so a page of charts on a phone could be left only by its margins.

## Decision

### One reading

What an arrow key or a tap reads is what the pointer reads there: the same tooltip, the same guide, the same `onPointClick`. There is one reading at a time, and whichever of the three moved last holds it.

### The keyboard

**A chart is one tab stop more**, between its legend and what follows it, drawn as an outline around the plots while it has the keyboard. It is a **slider** to a screen reader (`role="slider"`), whose value is the position: its `aria-valuetext` says the reading, so a
screen reader speaks each step with no live region, and one that has no arrow keys, as on an iPhone, moves it by its own gesture.

| Key | On an axis of positions | On a scatter | On a heat map | On circles |
|---|---|---|---|---|
| Along: Left, Right | the position before or after | the mark before or after, by x | the column | the slice |
| Across: Up, Down | the series above or below there, then the next panel's | the mark above or below, by y | the row | the same series in the next circle |
| Home, End | the first and the last position | the first and the last mark of the panel | the first and the last column | the circle's first and last slice |
| Page Up, Page Down | a tenth of the positions back or on | a tenth of the marks | a tenth of the columns | a tenth of the slices |
| Enter, Space | a click on that series there | a click on the mark | a click on the cell | a click on the slice |
| Escape | dismisses the tooltip ([ADR-0583](0583-the-conformance-reports-open-gaps-are-closed-where-a-stylesheet-or-a-key-closes-them.md)); the next arrow brings it back | | | |

- **Where the positions run down** ([ADR-0753](0753-a-charts-positions-run-down-its-side-and-its-bars-lie-across.md)) along and across change places, so a key always moves the way it points.
- **One series is the current one.** It is named first by what a screen reader says and in bold in the tooltip, which still lists the others; its dot is larger. It is kept from position to position, a gap in it included, which is said as a gap.
- **The strip of Event Marks** ([ADR-0815](0815-a-chart-names-what-happened-in-a-strip-of-its-own-and-counts-the-names-it-had-no-room-for.md)) is above the first panel, and Up goes there.
- **At the end a key stays where it is**: it does not wrap, which would read as a step on.
- **A key goes on from what is shown**, the pointer's reading too, so a reader points at the peak and steps from there.

### The finger

- **A tap reads, and the reading stays** when the finger leaves, until the next tap: elsewhere on the chart it reads there, anywhere else it goes. It raises `onPointClick` as a click does. *(2026-12-24: where its position opens, a second tap on it goes in, [ADR-0937](0937-a-position-opens-into-what-is-under-it-and-the-trail-above-the-plot-is-the-way-back.md).)*
- **A drag along narrows the range**, as before ([ADR-0273](0273-the-user-narrows-the-range-by-dragging-across-the-plot.md)); **a drag up or down scrolls the page**, on every chart (`touch-action: pan-y pinch-zoom`). So where the positions run down, a finger narrows
  nothing: the range is typed under Chart Filters there. Between a way to narrow and a way out of the chart the reader needs the second more, and has another for the first.

### When the chart is drawn again

A reading held by a key or a tap is held in the data's terms, as everything the user does to a chart is ([ADR-0272](0272-a-chart-holds-no-view-state-it-raises-what-the-user-changed.md)): the position and the series, not the pixel. New data, another width or a hidden series
leave it at that position, or at the nearest where that one is gone, and the next key goes on from there. On a scatter it stays on its mark, known by its Row Key, or by its values where it has none, and goes where the mark has gone.

The menu the keyboard opened (Shift+F10) hands it back to where it was when it closes, as a menu of the grid does.

*(2026-12-24, [ADR-0932](0932-charts-that-share-a-chart-sync-are-read-and-narrowed-together.md).)* **What is read on one chart of a Chart Sync shows on the others**, and an arrow key on one of those goes on from there.

## Considered

- **A focusable element a point** (Highcharts): nodes that grow with the data, which [ADR-0252](0252-a-chart-renders-as-svg-elements-in-components-that-skip-their-render.md) keeps from growing.
- **`role="application"` with a live region**: every key reaches the page and none of the reader's own do, and what is said depends on when the region is read. A slider is known to every screen reader and says its text itself.
- **A tab stop only where the Consumer asks**: the reader who needs it is the one the Consumer does not think of. Both competitors have it on.
- **Reading every series at each step aloud**, as the tooltip shows them: ten figures for one key. Up and Down reach each.
- **A finger that slides along the plot reading values**, and a long press to do so: the drag already narrows. It is weighed again with the pinch (item 16).

## What this leaves

Narrowing the range by key (typed under Chart Filters today) comes with the wheel and the pinch: *(2026-12-24)* it came, with [ADR-0933](0933-a-chart-is-zoomed-about-the-pointer-and-moved-along-its-axis.md). A 3D surface is turned by its arrow keys ([ADR-0274](0274-a-3d-surface-takes-a-grid-and-is-turned-zoomed-and-sliced.md)) and read as its table. What a screen reader speaks has not been heard: the
attributes are tested, not the voice.
