# A chart moves from what it said to what it says only where the page asks, and nothing written moves

*2026-12-25, item 41 of the list Akira asked for on 2026-12-24 ("support in principle everything the competitors' charts do"), whose last stage names it "animation, off by default". Highcharts, ECharts, ApexCharts and
MUI X Charts all animate a chart as it is first drawn and as its values change, and all do it without being asked. AG Charts does it where its animation module is there.*

A chart that is handed new values shows them at once. Where ten bars change together, a reader who looked at one of them has to find what became of the others. Heer and Robertson measured it (*Animated Transitions in Statistical Data Graphics*, 2007): marks that move from the old place to the new are followed with
less error than ones that jump, in each kind of chart they tried, and best where the change is simple, slow at both ends and no longer than about a second.

[ADR-0938](0938-a-chart-takes-what-came-since-and-marks-it-until-the-next.md) rejected motion for what a stream brings, for a reason that holds: **between the two the chart shows values nobody had**. This decision does not take that back. It says what is shown meanwhile and who asked for it.

## Decision

### Still, unless the page asks

`motion: {}` on the chart (`Motion="new ChartMotion()"` in .NET) has its marks move when its values change. **Without it nothing moves**, as before. It is the page's, as a chart's height is: a Chart Spec does not ask for it, and a Board draws its charts still.

- `duration` is how long a change takes, 400 ms where it is not said, above 0 and at most 5,000 (a `TimeSpan` in .NET). Longer is refused: what starts by itself and goes on for more than five seconds owes its reader a way to stop it (WCAG 2.2.2).
- **A reader who asked their system for less motion sees none** (`prefers-reduced-motion`), and no option overrules them.
- A page that is hidden, or being printed, gets the chart as it is. So does a chart that would move more than **2,000 points**, where a frame would come late.

### What is shown meanwhile

**Every frame is a chart of values between the two, on the axis the chart now has.** The axes, their ticks, the Reference Lines, the legend, the labels, the Notes, the summary, the table, the tooltip and what a key reads are those of the new values from the first frame. Only the marks are on their way. So:

- **No number is ever written that was not handed in.** A label stands at the end of its bar before the bar gets there.
- **A mark can be read against the axis in every frame**, and what it says there is between what it was and what it is. An axis never slides: bars whose axis was rescaled begin where their old values stand on the new one, and one that stands beyond it begins at the plot's edge.
- Shares, stacks, slices and needles are worked out from the values between, and so always add up.

**A value moves where the chart had one at the same place before**: in a series of the same identity, kind, name and number format, at the same date or number, or at the same **name**, wherever that name now stands. A value that came, one that was missing, and one whose series says another thing now are at their place
at once, and what has gone is gone at once. A bar that rises from nothing would say it had been zero.

What moves is a length, a height or an angle that says a value: Levels, Amounts, rates, Changes and their walk, candles and their volumes, Spans, Intervals and targets, and the slices, stages, dials and shapes they are drawn as. **The rest stands at once**: an Observation, whose points have no identity; a Distribution; a
function; boxes and columns of a price; a series a source thinned; a colour; and what the chart lays out itself, trees, bands, networks, maps, tasks and lines across scales, where a changed value may put another name in a place and the marks would cross.

**A change that comes while one is under way starts from what is shown**, so a stream does not jump. A definition that says the same values again changes nothing of what is under way.

### The first drawing is uncovered, not grown

`opening: true` has the chart's first drawing uncovered along its axis in the time `duration` says: from the start to the end, down it where the names stand at the side, and clockwise around a circle. **Each mark is in its place, at its value, from the moment it can be seen.** Growing bars from zero and drawing pies open from
nothing, which is the usual thing, shows a chart that is not so in every frame before the one that is. A chart that has nothing to draw yet is uncovered when it first has.

### Nothing waits for it

**The chart is what it will be, but for its paint.** A click, a drag, a key, a selection, a saved file and a script that reads the table find the new values from the first moment (spine rule 6). The marks are drawn in the browser's animation frames, reading no layout (P4), and when the last is through the drawing is the
same, to the character, as that of a chart that never moved. While they move, the chart's root has the class `ex-chart-moving`, which a test may wait to see gone.

P8 ([ADR-0027](0027-appearance-travels-in-css-geometry-travels-in-csharp.md)) stands: a small chart in a cell never moves, because its row is drawn again as another's.

## Measured

In headless Chrome 159 on a four-core container without a graphics processor, a chart of 900 by 400 pixels, three changes of a second each. The first figures are the script's own time in a frame, the
last is how far apart the frames came.

| Chart | Median | 95th percentile | A frame every |
|---|---|---|---|
| 5 series of 12 bars | 1.0 ms | 1.6 ms | 16.7 ms |
| 1 line of 500 points | 1.3 ms | 1.8 ms | 16.7 ms |
| 4 lines of 500 points | 3.0 ms | 4.5 ms | 16.7 ms |
| 1 line of 2,000 points | 3.5 ms | 4.9 ms | 16.7 ms |
| 500 bars | 2.6 ms | 3.7 ms | 16.7 ms |
| 1,000 bars | 6.3 ms | 8.0 ms | 33 ms |
| 2,000 bars | 12 ms | 15 ms | 67 ms |

So a line keeps sixty frames a second up to the most that move. Two thousand bars, of which each is less than half a pixel wide in a chart of that width, do not, and what is late there is the browser's painting. **A late frame is
a frame less and no other outcome**: the clock says how far the change is, so it takes its time and no longer. One points' limit for every kind is kept, rather than a lower one for bars.

## Considered

- **On by default**, as the competitors have it. The first thing a chart of money shows would be values that are not so, on every page that took a new version.
- **Moving the axis as well.** The authors above found that a rescaled axis is where readers go wrong, moving or not. With both in motion nothing in the picture can be read, and with the axis at its end every frame can.
- **Moving the drawn shapes from one to the other**, by CSS or by the numbers in their paths. It is less work a frame, and is not a chart in between: a slice's edge leaves its circle, a line drawn from fewer of its points has nothing to pair with, and a stack comes apart.
- **Moving names to their new places** when an order changes. It is the "bar chart race". Bars that pass through one another are the case the authors warn of, and the reader follows names, which are written.
- **A time for each part, delays, a choice of easing.** One time and one easing, slow at both ends, is what the measurements support. A page that wants a show has other libraries.
- **Fading**, for the first drawing. A pale mark is what a chart draws where others are chosen ([ADR-0935](0935-the-user-selects-points-of-a-chart-by-click-and-by-a-box-and-the-page-holds-them.md)).

## What this leaves

- A change of the range, of what is hidden, of the size and of the theme is at once: the values are the same, and the axis does not move.
- A 3D surface ([ADR-0274](0274-a-3d-surface-takes-a-grid-and-is-turned-zoomed-and-sliced.md)) is still.
