# A crosshair writes the pointer's place on the axes, as finely as a pixel tells it

*2026-12-24, the second half of item 20 of the list Akira asked for that day ("support in principle everything the competitors' charts do"): the values on the axes. AG Charts, Highcharts, ECharts, amCharts and every trading screen have a crosshair; the first half, one series among many, is [ADR-0931](0931-the-series-the-user-points-at-stands-out-from-the-others.md).*

The tooltip says what the series are at a date. It does not say what a **height** is: whether June's low was under the level the price is at now, how far a spread is from 250, where a line would have to go to cross another. The reader lays a ruler from the axis across the plot.

## Decision

`crosshair: true` on the axis (`Crosshair` in .NET, `axis.crosshair` in a Chart Spec) gives the chart a **Crosshair**, `false` by default. While the plots are pointed at:

- **a level line** goes across the pointed panel at the pointer's height, beside the guide that already marks its position;
- **the value at that height is written on each vertical axis of the panel**, in a box over its ticks. A panel with two axes has it on both, which is how the reader takes one scale to the other;
- **the position is written on its axis**, in a box under the guide, as the tooltip writes it. Names have been written under their bars already, so an axis of names gets no box.

Where the positions run down the side ([ADR-0753](0753-a-charts-positions-run-down-its-side-and-its-bars-lie-across.md)) the whole of it is turned with them.

**What the pointer reads is written as finely as a pixel tells it and no finer.** The value is a multiple of the smallest round step (1, 2 or 5, by a power of ten) that is no less than a pixel, in the axis' own format with the decimals of that step. An axis from 0 to 30 over 200 pixels reads 12.4 and then 12.6, and never 12.4371, which nobody pointed at. On a logarithmic axis the step is the one at that height.

**A value that is read, and not pointed at, is written as it is.** Over a mark of a scatter the lines go through the mark, whose value and position are what is read there; so do they through the value the arrow keys or a tap are on ([ADR-0930](0930-a-charts-values-are-read-by-arrow-key-and-by-a-tap-as-the-pointer-reads-them.md)). The axis' format writes it as the tooltip has it, with a pixel's decimals where it has fewer, and with no format it has its own decimals, to a thousandth of what the axis spans. Beside the marks of a scatter there is no position to read, so the lines follow the pointer, and the position is written, to a pixel, where the axis is of numbers.

- **While a drag draws a range or a box there is no level line**: the user is at an end of the range, which the position's box says, and not at a value.
- **A chart of the same Chart Sync shows the position's box and no level**: the pointer is at no height of it ([ADR-0932](0932-charts-that-share-a-chart-sync-are-read-and-narrowed-together.md)).
- **It is refused over a heat map and circles**, which have no axis of values.
- **It is not in a saved file**, as the guide is not, and it is no view state.

It is drawn with the guide, in the part of the drawing a move of the pointer already rewrites, and measures nothing: the box is as wide as the metrics say the text is ([ADR-0021](0021-javascript-is-allowlisted-not-minimised.md)). A tick's label that a box stands on in part goes with it: "28.3" beside the 0 left of a covered 30 reads as 28.30.

## Considered

- **On by default.** On most charts it says what the tooltip says, twice, over the axis' own ticks. It is for levels, and whoever makes the chart knows whether levels are compared on it.
- **The level line at the nearest value** (AG Charts' `snap`, on by default there). The tooltip already has that value, exactly. What it lacks is the height between the values.
- **The value of the pixel's middle in full.** Its decimals are an accident of the plot's height, and a reader who copies them copies noise as if it were a price (spine rule 1).
- **An option of the component instead of the definition.** An AI that draws a chart of prices on a Board has the definition alone to say it in ([ADR-0320](0320-an-ai-draws-a-chart-by-writing-a-chart-spec-that-names-data-it-never-holds.md)).
