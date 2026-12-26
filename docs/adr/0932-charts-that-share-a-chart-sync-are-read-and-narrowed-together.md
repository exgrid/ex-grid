# Charts that share a Chart Sync are read and narrowed together

*2026-12-24, item 15 of the list Akira asked for that day ("support in principle everything the competitors' charts do"): synchronized charts, as ECharts' `connect`, Recharts' `syncId`, Syncfusion's synchronized chart and AG Charts' `sync` have them.*

"What was the volatility on the day the P&L fell" is asked of two charts at once. [Panels](0251-a-chart-is-defined-in-the-datas-terms-and-a-stale-gesture-is-refused.md) answer it inside one chart, whose axis they share. Two charts of a page, of different heights, with tables and prose between them or from two components, did not: the reader pointed at
one, remembered a date and looked for it on the other. A range narrowed on one left the others whole, unless the page wired every one to every other.

## Decision

**A page makes a Chart Sync and hands the same one to each chart that belongs together**: `const sync = new ChartSync()`, then `sync` on each (`Sync` in Blazor). It holds nothing the page can read and has no name of its own. Two components that each make one are never joined by accident, which a name both had chosen would do
([ADR-0018](0018-multiple-instances-must-be-independent.md)).

### One reading

**The charts of a Chart Sync have one reading, the latest made on any of them**, by the pointer, a key or a tap ([ADR-0930](0930-a-charts-values-are-read-by-arrow-key-and-by-a-tap-as-the-pointer-reads-them.md)). Each of the others shows its guide and its tooltip at that position, and lets go when the reading is let go.

- **The position is the data's, not the pixel's**: the date, the number, or the name on an axis of names, wherever that name stands on the other chart. Charts of other widths and other ranges agree.
- **A chart with no point just there reads its nearest, as under its own pointer**, and its tooltip says which position that is: a chart of months read beside one of days says the month. **Past its first or last position it reads nothing**: the last quarter it has is not what happened this June. A name it does not have, or has twice, reads nothing.
- **Days and moments meet by the day** ([ADR-0816](0816-a-dates-axis-holds-the-time-of-day-and-names-each-day-once-under-its-times.md)): a day read on one chart is that day's last moment on a chart of moments, as a day's figure is what it ended on, and a moment is its day on a chart of days.
- **Something that happened, read in the strip above the plot** ([ADR-0815](0815-a-chart-names-what-happened-in-a-strip-of-its-own-and-counts-the-names-it-had-no-room-for.md)), is read on the others at its date.
- **What is read elsewhere is only shown.** The chart that shows it names no current series, offers no click and says nothing to a screen reader, which hears the chart it is on. An arrow key there goes on from what is shown, as it does from a pointer's reading.
- **Escape dismisses every tooltip of them**, the guides staying as they do on one chart ([ADR-0583](0583-the-conformance-reports-open-gaps-are-closed-where-a-stylesheet-or-a-key-closes-them.md)).
- **It stays in the browser.** Nothing crosses to .NET as the pointer moves, which was half of why a grid and a chart are not linked on hover ([ADR-0258](0258-the-selection-bridge-follows-the-rows-it-was-made-from.md)). The other half, a second band beside the grid's own hover, a chart does not have.

### One range

**A range the user narrows on one narrows the others to the same positions, and one returned to the whole returns them all.** Each chart raises its own `onRangeChanged`, as though the user had narrowed it: the page holds each chart's range as before ([ADR-0272](0272-a-chart-holds-no-view-state-it-raises-what-the-user-changed.md)), and a page that shares one
between them hears the same range from each.

- *(2026-12-24, [ADR-0933](0933-a-chart-is-zoomed-about-the-pointer-and-moved-along-its-axis.md))* A range zoomed or moved is followed as it moves, and each chart raises its own once, when the gesture is over.
- *(2026-12-24, [ADR-0939](0939-a-range-may-be-a-period-counted-back-from-the-end-of-the-data-and-an-axis-of-dates-offers-buttons-for-it.md))* **A period is taken as a period**, and counted by every chart from the latest end among them.
- A chart whose data end before the range begins shows nothing in it, and says so: it is the same window.
- **A range of days is the whole of each of those days on a chart of moments**, and a range of moments the days they lie in.
- **On an axis of names the names are what is narrowed to**, and a chart that does not hold those names one after the other, in that order, keeps its range. There is no range of it that would be the same.
- A scatter gives and takes its range along, not its range up ([ADR-0290](0290-a-scatter-is-a-series-of-observations-each-a-row.md)): the others' values are not its own.
- A range the *page* hands to one chart is the page's, and goes to no other. A narrowing the host refused, because its data had been replaced first (spine rule 6), returns all of them to the whole.

### What is not shared

What is hidden in the legend, what is selected and what was opened are each chart's own: they name series and points the others do not have. In a Board a link ties a selection to other views ([ADR-0936](0936-a-boards-link-may-start-at-a-chart-whose-selected-points-narrow-by-the-rows-they-were-read-from.md)).

**Charts whose axes hold other values hear nothing of each other**: 46,000 is a date on one and a price on the other. One Chart Sync may hold both kinds, and then holds one reading for the dates and another for the prices. A scatter, a heat map and circles are read a mark, a cell or a slice at a time, and take no part in the reading; the first two share the range.

### In a Board

```json
{ "views": [ … ], "sync": [["pnl", "volatility"]] }
```

`sync` lists the charts read and narrowed together, by their views' ids. A Board refuses a list of fewer than two, a view in two of them or twice in one, one that is no chart, one drawn as circles, a surface, the chart of a pivot (ADR-0895), and charts whose axes hold other values, each by its path. The range of each is part of the Board Diff as it was, and the answer to an AI says which charts are together.

## Considered

- **A name both charts say**, as `syncId` and `groupId` are. It joins charts of two components that chose the same word, and nothing says so.
- **The page passing the position along itself**, from an event for the reading to an option. It crosses the circuit at every move on Blazor Server, and every page would write the same lines. The range alone could be shared so, and still can.
- **The guide without the tooltip on the others.** Then the reader still moves the pointer there for the value, which is what they were asked to stop doing.
- **Interpolating the other chart at that very position.** It would be a value nobody has ([ADR-0253](0253-every-series-declares-its-series-kind-and-its-drawing-follows.md)).
- **One legend for all of them**, as ECharts' `connect` does by name: a desk hidden in one chart and not in another is a legitimate question. A page that wants it has `onSeriesVisibilityChanged` and `hiddenSeries`.

## What this leaves

A heat map's columns are positions, and could show the one read elsewhere.

*Note of 2026-12-25, [ADR-0950](./0950-a-part-stands-in-a-tree-of-names-and-is-read-by-its-area-or-its-angle.md):* a Board's `sync` refuses the parts of a whole and rows read on several columns ([ADR-0949](./0949-a-row-read-on-several-columns-is-a-line-across-their-scales-or-a-dot-in-every-pair-of-them.md)) as it
refuses circles: none of the three is read along an axis.

*Note of 2026-12-25, [ADR-0951](./0951-a-flow-runs-from-one-node-to-another-as-wide-as-its-value.md):* a Board's `sync` refuses flows between names as well, which are read along no axis.

*Note of 2026-12-25, [ADR-0952](./0952-a-stage-is-what-got-that-far-a-bar-as-wide-as-its-value-with-its-share-of-the-one-before.md):* a Board's `sync` refuses a chart of Stages as well, whose steps are its own and whose values stand on no axis.

*Note of 2026-12-25, [ADR-0954](./0954-a-node-is-a-name-that-edges-join-to-others-and-the-chart-places-it-in-a-tree-or-a-network.md):* a Board's `sync` refuses Nodes as well, which stand at no position of an axis.

*Note of 2026-12-25, [ADR-0959](./0959-a-value-may-be-read-on-a-dial-an-arc-as-long-as-its-share-of-a-scale-that-says-its-ends.md):* a Board's `sync` refuses a gauge as well, whose names have a dial each and stand along no axis.

*Note of 2026-12-25, [ADR-0960](./0960-the-names-of-an-axis-may-stand-around-a-middle-and-their-values-are-read-outward-on-one-scale.md):* a Board's `sync` refuses a polar chart as well, whose names go around a middle and stand along no axis.

*Note of 2026-12-25, [ADR-0961](./0961-names-may-stand-on-a-map-as-regions-coloured-by-a-level-and-discs-as-large-as-an-amount.md):* a Board's `sync` refuses a map as well, whose names stand along no axis.

*Note of 2026-12-25, [ADR-0962](./0962-a-task-runs-from-one-moment-to-another-in-a-row-of-its-own-name-and-says-where-it-has-no-end.md):* a chart of tasks shares its range with the others of a `sync` and not the reading, which is a task and no position.
