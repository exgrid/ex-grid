# The user draws on a chart in the data's terms, and the page holds what was drawn

*2026-12-25, item 24 of the list Akira asked for on 2026-12-24 ("support in principle everything the competitors' charts do").*

A reader who sees a floor under a price, or wants to know what a fall came to, had nowhere to put it on an ExChart. A Reference Line ([ADR-0814](0814-a-chart-draws-the-lines-its-values-are-read-against-and-says-each-ones-name-and-value.md)) and an Event Mark
([ADR-0815](0815-a-chart-names-what-happened-in-a-strip-of-its-own-and-counts-the-names-it-had-no-room-for.md)) are the page's: they are part of the Chart Definition, and the user cannot make one. AG Charts, Highcharts Stock and TradingView all let the user draw: trend lines, levels, arrows, measured
ranges, Fibonacci retracements and notes. AG Charts and Highcharts keep them in the data's terms, AG Charts saves them in its state, and Highcharts leaves the saving to the page.

## Decision

### A Sketch

A **Sketch** is a mark the user has drawn on a chart. There are eight kinds:

| `kind` | Is | Its ends | What the chart writes on it |
|---|---|---|---|
| `line` | a straight line | two | |
| `arrow` | a line that points at its second end | two | |
| `level` | a line across the plot at one value | the value alone | the value, on the axis |
| `upright` | a line through the plot at one position | the position alone | the position, on the axis |
| `area` | a box | two corners | |
| `measure` | the box between two points, and what lies between them | two | the change, the change in percent, and how far apart they are |
| `retracement` | the levels a move is taken to turn back at | the move's start and its end | each level's share of the move, and its value |
| `note` | a text beside a point | one | |

Each may have a `text`, which a note must have, and a tone, `negative` or `positive`, in the words of a Reference Line. There is no colour, width or dash to choose ([ADR-0027](0027-appearance-travels-in-css-geometry-travels-in-csharp.md)): how a Sketch looks is the stylesheet's.

**A Sketch stands in the data's terms, never in pixels.** An end is a position on the axis and a value on one of the panel's vertical axes, left or right, and a Sketch names its panel. So a line drawn from a low in March to one in May is on those two lows at every size, in every range and on a logarithmic
axis, and is drawn there on another page.

**On an axis of names an end says the name as well as its place in the list, and is found by the name**: a ranking changes places with every new value ([ADR-0904](0904-names-may-stand-in-the-order-of-a-value-and-a-line-may-say-how-much-of-the-whole-is-reached.md)), and a note on *Rates* that stayed in third place would say it of another desk.

**What cannot be shown is counted, in the Notes**: a Sketch whose name is gone, whose panel or axis draws nothing, that stands at or below zero on a logarithmic axis, or before the first or after the last of the dates an axis spaces evenly, between which and the plot nothing says how far it is. One that is merely outside the range shown is not
counted, as no point outside it is. A chart of circles and a heat map have no plot to draw on: they offer no drawing and count all they are given.

### The page holds them

`sketches` in, `onSketchesChanged` out with the whole new list, as every other thing the user does to a chart ([ADR-0272](0272-a-chart-holds-no-view-state-it-raises-what-the-user-changed.md)). **A chart is drawn on where `onSketchesChanged` is given**, and nowhere else: given `sketches` alone it shows them, and nothing takes hold of them. It is raised once a
gesture, when the gesture is over.

- **The list is plain JSON**, and the same JSON from React and from Blazor. Saving it, sharing it and telling two people's apart are the page's. The `id` of a Sketch is unique in its list, and the chart gives a new one the first number no other has.
- **Undo is the page's**: every change is a whole list, so the last one is one to hand back. The chart keeps no history: a second one beside the page's would disagree with it.
- **What was drawn stays drawn until the page hands another list than it had.** A page that has not answered yet hands the old one with every other change, and one that keeps no list still has a chart to draw on.
- **In Blazor** a list .NET hands back before it has heard the last one raised would take away what was drawn since, so the browser numbers them, as it does selections ([ADR-0935](0935-the-user-selects-points-of-a-chart-by-click-and-by-a-box-and-the-page-holds-them.md)). One drawn on a definition the page has since replaced is raised all the same: a date, a name and a
  value mean what they did. Once .NET has heard the last, the list it hands is the page's answer, the one it had before as well: that takes the change back.

### Drawing

**Draw** is a command of the toolbar. It opens the eight kinds beside it, each a button that stays pressed while it is the one being drawn, and **Clear drawings**. A level and an upright are called by the way they run, *Horizontal line* and *Vertical line*, and the other way about on a chart that lies on its side. They are commands like the others, so every Chrome draws them with no part of its own ([ADR-0281](0281-the-mudblazor-wrapper-supplies-the-panel-toolbar-menus-and-palette.md)).

- **With the pointer**: press at one end and let go at the other, or click each. A level, an upright and a note take one click. A line of text says so on the chart while a kind is chosen, and a screen reader hears it. One is drawn, and the chart is as before: a drag narrows the range again. While a kind is chosen a finger draws, and the page does not scroll from
  the plot.
- **With the keyboard**: the arrows read the chart as always ([ADR-0930](0930-a-charts-values-are-read-by-arrow-key-and-by-a-tap-as-the-pointer-reads-them.md)), and Enter puts an end at the point being read.
- **Escape** lets go of the end that was put, then of the kind.
- **A note asks for its text at once**, in a field where it stands. One left empty is no note, and is not raised.

**An end goes to what is near it.** Within half a line of a drawn value at that position it takes that value, as it is in the data, on that series' axis; a candle offers its open, high, low and close. Elsewhere the value is rounded to what a pixel tells apart, as a Crosshair writes it
([ADR-0818](0818-a-crosshair-writes-the-pointers-place-on-the-axes-as-finely-as-a-pixel-tells-it.md)), so a level drawn at about 105 is 105 and not 105.0371428. A position is always one the chart has a value at, except on an axis of numbers, where it is rounded in the same way. With Alt held no value draws it.

### Changing one

A click on a Sketch, a tap or Tab puts the keyboard on it, which shows its ends.

| | Does |
|---|---|
| Drag an end; the middle, or with a mouse anywhere on it | moves the end; the whole |
| Arrows, on it or on an end reached with Tab; with Shift | move it by a step; by five |
| Enter, or a double click | writes its text; Escape leaves it as it was |
| Delete or Backspace | removes it |
| Its context menu | Edit text, Mark as positive, Mark as negative, Remove the mark, Delete drawing |

A press on a Sketch does nothing else: it narrows no range and clicks no point behind it. The inside of a box is not on it, so what an area surrounds is still pointed at.

**Whole moves keep what the Sketch says**: the two ends go as many positions and as much in value, on a logarithmic axis as many times, and stop where one would leave the axis' names or dates.

### What it says

- **A measure** writes the second end's value less the first's, that in percent of the first where that is above zero and the axis is not in percent itself, and the days, the time or the number between them. On names it writes no distance. No other thing is computed from what the series do in between
  ([ADR-0250](0250-exchart-is-a-chart-of-the-familys-data-in-three-packages-drawn-as-its-own-svg.md)).
- **A retracement** draws 0%, 23.6%, 38.2%, 50%, 61.8%, 78.6% and 100% of the move, back from its end: 0% at the end and 100% at the start, by value on either scale. They are the levels the competitors draw. Each is written beside its line, where a line of text has the room. The chart takes no view of whether prices turn there.
- **The summary** a screen reader hears of the chart ends with how many Sketches there are, and each one that can be reached says its kind, its ends and its text.
- **A saved picture has them** ([ADR-0282](0282-a-thirteenth-javascript-entry-paints-a-chart-to-png-and-saves-its-files.md)): unlike a selection they are what the user wanted to show. A CSV and the table do not: they are the data.

## Considered

- **Annotations in the Chart Definition**, as Highcharts has them: a definition is the page's and is replaced with every new day, and what the user drew would go with it, or have to be merged into it by every page.
- **Sketches as Reference Lines and Event Marks the user makes**: those reach the axis, take room in a strip and refuse what makes no sense of the data. What a hand draws does none of these. A page that wants a level to become a limit can make a Reference Line of it: it has the value.
- **A floating toolbar with colours, widths and fonts at each drawing**, as AG Charts has: a popover beside the drawing is placed by measuring it, which this family does not do (ADR-0021's list), and three tones are what a stylesheet can keep legible in both schemes.
- **One `id` by `crypto.randomUUID`**: it exists on a secure page only, and a test could not name the drawing it made.
- **A line prolonged past its ends, a channel, a pitchfork, Elliott waves, trend-based Fibonacci levels**: not built. The first two are the likelier to be asked for, and are kinds, or an option of one, beside these.

## What this leaves

A Board does not keep Sketches yet, and a Chart Spec has none: whether an AI may draw on a chart, and read what the user drew, is a decision of its own.
*2026-12-26: both do since [ADR-0966](0966-an-ai-draws-on-a-chart-and-is-told-what-the-user-drew.md).*

*Note of 2026-12-25, [ADR-0955](./0955-bars-may-stand-back-to-back-each-side-read-by-its-length.md):* where a panel's bars stand back to back, a Sketch's heights and its measure are written as lengths, and one held on the mirrored side is held below zero, since it has to say which side it is on. A measure from one side to the other says no change.
