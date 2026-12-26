# A panel may stand lower than the others, and a low one takes fewer steps

*Found on 2026-12-25 while building item 23 of the list the user asked for the day before: the first picture of a price chart with an RSI and a MACD under it. Decided inside
that request, for the user to change.*

## Context

Every panel stood as high as every other, a Price Range's volumes apart, which stand at 0.35 of one. With two oscillators below them the prices had less than a third of a chart
they are the subject of. Highcharts and Syncfusion let each pane say its height.

The same picture showed a defect that was there before. An axis was divided into about five steps whatever its height, so the volumes' low axis wrote its
numbers over one another. A chart that is read for its numbers had some that could not be.

## Decisions

### A panel's height is said against the others'

`panelHeights: { 'RSI 14': 0.5 }` (`ChartDefinition.PanelHeights`): a panel that is not named stands at 1, and the plots share what the axis, the legends and the gaps leave in
those proportions. It is a proportion and no pixel count, so the chart keeps the height the Consumer gave it on every screen.

- **It is the definition's, and by the panel's name**, as a series says which panel it stands in. The panel of the series that name none is `''`.
- **A Price Range's volumes go with its prices**, at 0.35 of their panel, unless `<its name> volume` says otherwise: the name the panel already carries.
- **A name no series is drawn in is refused**, and so is a height that is not above zero. A name written wrong would otherwise leave the chart as it was, with nothing to
  say why.
- **A panel whose series are all hidden keeps its height**, as it keeps its legend: a chart does not jump under a finger that is hiding series one by one.
- **On an axis that runs down** ([ADR-0753](0753-a-charts-positions-run-down-its-side-and-its-bars-lie-across.md)) the panels lie side by side and share the names; they are all as wide, and a height says nothing there.
- An indicator ([ADR-0940](0940-an-indicator-is-computed-by-a-helper-the-consumer-asks-for-and-names-its-method.md)) hands one of 0.5 for a panel of its own. A Chart Spec has no word for it: its reader takes the indicators' heights, and how high the rest stands is
  how the chart looks, which is the host's.

### An axis has as many steps as its labels have room for

An upright axis takes the usual number of round steps, and fewer while two labels would stand closer than a line of text is high. They are round steps of the same scale ([ADR-0810](0810-a-scales-ticks-tell-their-step-apart-and-a-vertical-axis-takes-its-series-format-code.md)): 0, 1,000, 2,000
in place of 0, 500, 1,000, 1,500, 2,000, never a label left out between two others. Where only one step fits above zero, or
below it, a round one would run far past the values, from 0 to 500 for a highest of 290, and the bars would shrink in a panel that is low already: the axis keeps the scale it
would have had, 0 to 300, and writes its two ends. One that crosses zero keeps its zero between two round steps. Both axes of a panel step together, so that their lines stay one.

## Rejected

- **Pixels**: right on the screen they were chosen on.
- **A price panel that is higher by itself** where there are others below it. Every chart with panels would be redrawn, and a chart of five desks' exposures in five panels has no
  first among them.
- **Dragging the line between two panels**, as Highcharts has. It is a View request with a state to keep; it can come later on the same proportions.
- **Leaving out the labels that overlap**: an axis that reads 0, 1,000, 2,000 with a line at 500 leaves the reader to work out what the line is.

*Note of 2026-12-26, [ADR-0964](0964-a-chart-definition-says-how-its-values-are-placed-and-a-chart-spec-asks-for-it.md):* a Chart Spec says `panelHeights` too, which this decision had left to the host.
