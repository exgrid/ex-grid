# The user narrows the range by dragging across the plot

*Decided with the user, 2026-10-19 (M2 grilling Q10).*

**A drag across the plot selects an x range, and the chart narrows to it**; a double-click or the
reset button returns it to the whole range. The range can also be typed under Chart Filters, in the
axis' own values (dates, numbers, categories).

- The drag's band is drawn from the positions the pointer entry already reports (ADR-0255): it adds no
  listener and no measuring. Its ends snap to positions, so the range is always one the data has.
- The narrowed range is raised as an event and taken back as a parameter (ADR-0272); a drag begun
  against an older drawing is refused, unless what drew it anew is an update of what it was begun on
  *(2026-12-25, [ADR-0938](./0938-a-chart-takes-what-came-since-and-marks-it-until-the-next.md))*.
- Narrowing never changes a value: the y axis is rescaled to what is in range, under ADR-0251's and
  ADR-0253's rules for zero.
- *(2026-12-24, [ADR-0930](./0930-a-charts-values-are-read-by-arrow-key-and-by-a-tap-as-the-pointer-reads-them.md))* **A finger
  moved along the plot narrows; moved up or down it scrolls the page.** The plots had taken both, so a page of charts could
  not be scrolled past on a phone. Where the positions run down (ADR-0753) the two would be one gesture, and it scrolls: there
  a finger narrows nothing, and the range is typed.
- *(2026-12-24, [ADR-0935](./0935-the-user-selects-points-of-a-chart-by-click-and-by-a-box-and-the-page-holds-them.md))* **With Shift held, or while Select points is on, a drag
  draws a box and selects**, where the page hears a selection. A plain drag narrows on every chart, as before.
- *(2026-12-24, [ADR-0932](./0932-charts-that-share-a-chart-sync-are-read-and-narrowed-together.md))* **A range the user narrows, by any of these ways, narrows
  every chart of the same Chart Sync**, and each raises its own.
- *(2026-12-24, [ADR-0933](./0933-a-chart-is-zoomed-about-the-pointer-and-moved-along-its-axis.md))* **The range is stretched and moved too**: by the wheel
  with Ctrl held, two fingers, the keys, and a drag along the names under the plots, once it is narrowed.
- *(2026-12-24, [ADR-0939](./0939-a-range-may-be-a-period-counted-back-from-the-end-of-the-data-and-an-axis-of-dates-offers-buttons-for-it.md))* **Over dates
  a button narrows it to a period**, such as the last three months, where the definition lists any. A drag from there makes it two ends again.
- *(2026-12-24, [ADR-0934](./0934-a-navigator-under-the-plots-shows-the-whole-and-the-window-on-it.md))* **A strip under the plots narrows it too**, where the
  axis has a Navigator: it shows the whole with a frame round the range, which is moved, stretched and drawn there.

## Considered

- **Typed only**: no pointer work, but nobody narrows by reading a curve and typing dates.
- **A navigator under the chart** (Highcharts Stock): shows where the window sits, at the cost of
  drawing every series twice. Not in the first version.
