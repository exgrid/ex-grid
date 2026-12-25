# A chart holds no View State: it raises what the user changed, and keeps it in the data's terms

*Decided with the user, 2026-10-19 (M2 grilling Q4 and Q11). The user found events the natural split
("C' feels the most natural"), after asking whether keeping a view is the component's job at all.*

A risk user who hides PFE99 and narrows the range to 2027–2030 every morning wants the chart to come
back that way. Storing it, naming it and sharing it are not a chart's job (spine rule 3).

**ExChart raises an event for each thing the user changes, and takes each back as a plain
parameter**, as ApexCharts and ECharts do:

| The user changes | Raised | Taken back as |
|---|---|---|
| a series hidden or shown (ADR-0271) | the series' key and whether it is hidden | the set of hidden series keys |
| the x range (ADR-0273) | the range in the axis' values | the range |
| the axis switched, proportional or categorical (ADR-0251) | the axis' mode | the mode |
| a 3D surface turned, zoomed or panned (ADR-0274) | angles, zoom and centre | the same |

There is no View State value, unlike ExGrid's and ExPivot's (ADR-0207): the Consumer keeps what it
wants, in the shape it wants.

## Kept in the data's terms

Every parameter above is held in the data's terms — series keys, axis values, angles — never in
indices or pixels. So:

- **When the data is replaced** (tomorrow's run arrives), the hidden keys and the range are applied to
  the new data as they are; nothing resets.
- **What no longer matches is said, not ignored.** A hidden key that names no series, or a range in
  which no series has a point, is written on the chart (spine rule 1).
- **A gesture begun against the old data is refused.** A drag that started before the data changed is
  dropped when it ends rather than applied to the new data: it carries the drawing's version, as the
  pointer's reports do (ADR-0255), and the version no longer holds (spine rule 6, ADR-0240). A
  Playwright run meets this at machine speed even where a hand rarely does.
- *(2026-12-24, [ADR-0935](./0935-the-user-selects-points-of-a-chart-by-click-and-by-a-box-and-the-page-holds-them.md))* **The points selected are raised and taken back in the same way**, and go with
  their names when new data move these.
- *(2026-12-24, [ADR-0937](./0937-a-position-opens-into-what-is-under-it-and-the-trail-above-the-plot-is-the-way-back.md))* **So is what was opened**, the
  names gone into, and going in or back raises the whole range and an empty selection before it.
- *(2026-12-24, [ADR-0933](./0933-a-chart-is-zoomed-about-the-pointer-and-moved-along-its-axis.md))* **A gesture that moves the range many times raises it
  once, when it is over.** Until then the chart is ahead of its page, and the range last raised, handed back, does not undo it.
- *(2026-12-24, [ADR-0939](./0939-a-range-may-be-a-period-counted-back-from-the-end-of-the-data-and-an-axis-of-dates-offers-buttons-for-it.md))* **The range
  may be a period**, `3 months`, which the chart counts back from the end of the data it is handed: tomorrow's run moves it on, where two dates would stay.
- *(2026-12-24, [ADR-0934](./0934-a-navigator-under-the-plots-shows-the-whole-and-the-window-on-it.md))* **A Navigator's frame is the
  range and nothing more**: moved, it raises the range once, when it is let go, and a range handed in moves the frame.
- *(2026-12-24, [ADR-0931](./0931-the-series-the-user-points-at-stands-out-from-the-others.md))* **The series the user follows is raised too, and is no state**: it is over when the pointer
  leaves. The one a page hands in is shown while the user follows none, so a page may hand back what it hears or not.
- *(2026-12-25, [ADR-0938](./0938-a-chart-takes-what-came-since-and-marks-it-until-the-next.md))* **A gesture held while an *update* arrives goes on**: what came since is the same data with more in it, and says so. Any other
  definition lets go of it, as above.
- *(2026-12-25, [ADR-0942](./0942-the-user-draws-on-a-chart-in-the-datas-terms-and-the-page-holds-what-was-drawn.md))* **What the user draws is the page's too**: the whole list is raised
  once a gesture, and undoing one is handing the last list back.

## Considered

- **A View State value the chart reads and writes** (ADR-0207's shape): rejected by the user; the
  events already carry everything, and a second, serialisable shape is one more contract.
- **The Chart Definition saved with the view**: rejected; a series added to the Consumer's code next
  month would be missing from every saved view, an old chart shown quietly.
- **Reset on new data**: rejected; the user would narrow the range again every morning.

*(2026-12-25: a surface's view also holds whether it is seen flat, as a Contour Map, or absent for "as the definition says"; turning to it and back is raised and taken back with the turn, the zoom and the pan
([ADR-0948](0948-a-surface-may-be-read-flat-as-a-contour-map-between-round-values.md)).)*
