# A chart takes what came since it was made, and marks it until the next

*2026-12-25, item 22 of the list Akira asked for on 2026-12-24 ("support in principle everything the competitors' charts do"): Highcharts' `addPoint` and `update`, ECharts' `appendData`, AG Charts' transactions, amCharts' `addData` and TradingView's `update` all take one point of a stream, and trading
screens flash what moved. ExChart took a whole definition each time.*

A chart of a live price was drawn right before this decision, and was hard to use. Every tick was another definition, so a drag begun before it was a drag on a chart that no longer was, and was let go: on a feed of ten a second nobody could zoom. What had moved was for the reader to find. The page kept
every point itself, to hand them all back, and in Blazor all of them crossed to the browser for the sake of one.

## Decision

### An update is said, and the chart is a new one

`definition.updated(update)` answers another definition with a **Chart Update** in it (`Updated(ChartUpdate)` in .NET). A definition is still immutable (spine rule 2), and what draws it is handed the next one as ever. An update holds:

- **the points that came, by the identity of their series**, and the rows of a Price Range. A point at a position its series has a value at **stands in its place**; any other is added where its position puts it. An Observation's are all added, since its points share positions;
- **`from`, the first position held from now on**. What is before it is let go of, in every series, so that a chart that runs for a day holds the last hour. A function has no points and goes on, and a chart of names lets go of none, its positions being its names;
- **Reference Lines, Event Marks and Notes in place of those it had**, such as the line at the last price. Absent, they stand.

**An update says no more than the same points handed one after another would.** In what order they stand in it makes no difference but where two are at one position, where the later stands, and twenty updates of one point are one update of twenty. The result is checked as any definition is, and is
refused for what any definition is.

It is refused, by name, where it cannot be said what it means: for a series the chart does not have; for a Price Range sent points, and any other sent rows; for a Distribution, a Span and a function; for a series that says more of each point than its value, by an Interval, a colour, a size or details, which would be
missing; for a series a source thinned; and for a chart that holds a part of a `whole` ([ADR-0934](0934-a-navigator-under-the-plots-shows-the-whole-and-the-window-on-it.md)), which its Chart Source is asked for again.

**A forecast stays one.** A value sent at a position in a Forecast Part ([ADR-0812](0812-a-series-says-which-of-its-values-are-forecast-and-the-line-changes-there.md)) is drawn as forecast. That it has come true is for whoever knows it to say, with a definition.

### What came is marked

**What the last update brought or changed has a mark in its series' own colour**, pale and wide: a stretch of a line, a mark, the outline of a bar, a candle, a slice or a cell. **The tooltip says what a changed value was**: "was 101.20", or "was missing". A value sent again as it was is not marked.

- **The mark stands until the definition changes again.** Nothing fades and nothing flashes. A flash is over before a reader who looked away looks back, and what is on the screen would then depend on when it is looked at (spine rule 6), in a picture and in a test too.
- **It is a mark and says no value.** It lies over the drawing and hides none of it, and an axis does not move for it. It is not in a saved file, whose reader saw nothing before it.
- `marksUpdates: false` (`MarksUpdates`) leaves it and the words out, for a chart where every tick moves everything.
- **Nothing is announced.** A stream read out leaves a screen reader's user no room for anything else. The values are read by key ([ADR-0930](0930-a-charts-values-are-read-by-arrow-key-and-by-a-tap-as-the-pointer-reads-them.md)), and say what they were.

### What the user is doing goes on

**An update does not let go of what is held.** A drag that narrows, a drag along the names, a box, a pinch and a wheel are carried on to the new drawing, by the data they were begun at and not by the pixel: the end a drag began at stays on its date as the plot moves under the hand. **A press that has gone
nowhere is a click on what it was put down on**, wherever that has gone since, because that is what the user saw (spine rule 6). A press whose place was let go of is let go of too, and raises nothing.

**This is told by the update and never guessed.** A definition that is not an update of the one drawn is another chart, however alike they look, and ends a drag as it did ([ADR-0273](0273-the-user-narrows-the-range-by-dragging-across-the-plot.md)).

**A range stays where the user put it.** An end that they narrowed stays on its date, and one that is open follows the data. To follow the newest hour, the page hands a period ([ADR-0939](0939-a-range-may-be-a-period-counted-back-from-the-end-of-the-data-and-an-axis-of-dates-offers-buttons-for-it.md)) or a `from`.

### In Blazor, only what came crosses

A definition that is an update of the one the browser has is sent as its update. The browser makes the same definition of it by the same rule, held to it by shared cases, and the texts that .NET writes for its decimals ([ADR-0370](0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md)) come with
the values that came. **The whole is sent where a part would not say the same**: where a value would be held as one with another that may have been let go of, where a series first needs texts, and where more updates were made since than a definition remembers (256). Which was sent is seen nowhere.

A click, a range and a selection raised on a drawing since updated are taken, unless what they name was let go of. They were dropped as an older chart's before.

## Measured

Three series, one point more on each, in Chrome, on the machine this was written on: making the definition, and drawing it.

| Points a series | Before, ms | After, ms |
|---|---|---|
| 1,000 | 0.8 and 16.4 | 0.9 and 7.4 |
| 10,000 | 6.0 and 110.6 | 5.9 and 77.2 |
| 100,000 | 59.9 and 526 | 63.9 and 458.6 |

The drawing was the cost, and most of that the writing of its numbers, which is faster now for every chart. **An update is not a chart drawn in part**: the axes fit what is shown, so one point may move all of them. Ten thousand points twice a second are comfortable, and ten times a second are not. A feed faster than that is gathered by the page, which
alone knows how often its reader looks: an update takes any number of points.

## Considered

- **Finding what came by comparing two definitions.** It needs no new word, and is wrong where it matters: another desk's chart, alike but for its numbers, would keep a drag begun on the first, and mark every value as moved.
- **`chart.append(point)` on the component**, as most have it. Then the chart holds data the page does not (spine rule 3), and what the page hands next undoes it.
- **A flash that fades**, as trading screens have it, and an option for how long. See above. A page that wants one has the class of the mark, and CSS.
- **Points let go of by number, "the last 1,000".** Series of different pace would then begin at different dates, and a line that begins late reads as one that has no earlier data.
- **An animation from the old place to the new.** Between the two the chart shows values nobody had. Animation is item 41, off by default.
  *(2026-12-25: [ADR-0963](0963-a-chart-moves-from-what-it-said-to-what-it-says-only-where-the-page-asks-and-nothing-written-moves.md) has it where the page asks. What came is still marked, and a value that came is at its place at once.)*

## What this leaves

- A chart read through a Chart Source, a Board's among them, asks again when its data changes ([ADR-0344](0344-a-chart-source-answers-thinned-points-and-a-board-charts-a-server-input-through-it.md)), and `draw_board` hands a Board whole. Neither marks what came.
- An update of a Distribution, a Span, and a series with an Interval, a colour, a size or details waits for one who needs it: the point would have to bring the rest of what is said of it.
