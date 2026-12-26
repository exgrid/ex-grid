# ExChart is a chart of the family's data, in three packages, drawn as its own SVG

*Decided with the user, 2026-10-19, in the ExChart project thread, from the research note
`docs/research/excharts-charting-from-the-grid.md` (on the branch `research/excharts`) and its proof of
concept `spikes/exposure-chart`.*

**ExChart draws charts of the data an application already shows in ExGrid, ExSheet or ExPivot, and
of data it is handed directly.** It is a product of the family, beside ExSheet and ExPivot, in the
same repository and released as separate packages (ADR-0019).

## The packages

```
ExChart.Engine      pure logic, depends on nothing in or outside the family
                    the series model, Series Kind, scales, ticks and their labels, steps, gaps,
                    decimation, panel layout, the CSV writer, and the chart as a scene of shapes
ExChart             the Razor components; depends on ExChart.Engine and ExGrid
                    <ExChart>, its legend, tooltip and Chart Filters, and the bridge that turns a
                    grid selection into a Chart Definition
ExChart.MudBlazor   the Wrapper; depends on ExChart and ExGrid.MudBlazor
```

- **The Engine knows no grid.** A Consumer who wants a chart and no grid takes `ExChart`, whose
  `<ExChart>` takes a Chart Definition built by hand; the grid arrives as a dependency but is never
  rendered. The Engine's tests need no renderer (layer 1).
- **The direction is enforced by project references**, as for every product (ADR-0017).

*(2026-10-28, [ADR-0420](./0420-a-chart-drawn-in-the-browser-takes-format-codes-and-the-consumers-own-script-in-place-of-a-dotnet-function.md):
the Engine takes one reference, `ExGrid.Data`, the family's data package, which holds the Excel format-code
reader both cores write an axis' and a series' code with. It is neither a grid nor UI and has no dependency of
its own, so the Engine still knows no grid and pulls in nothing outside the family.)*
- **Analytics belong to the Consumer** (the user, 2026-10-13): a bootstrap, an interpolation of a
  curve, a hazard rate are computed outside every ExChart package and handed in as data. ExChart
  draws what it is given and the convention the Consumer declares for it.
  *(2026-12-25: what is generic and has a published method may be had from a helper that names it, and the Consumer still hands the result in:
  fits ([ADR-0291](0291-a-fitted-line-is-the-consumers-and-says-its-method-and-coefficients.md)), bins, rankings, and a market's indicators
  ([ADR-0940](0940-an-indicator-is-computed-by-a-helper-the-consumer-asks-for-and-names-its-method.md)) and other forms
  ([ADR-0943](0943-averaged-candles-bricks-and-columns-are-made-by-a-helper-and-stand-in-whole-boxes.md)), and the depth of an order book
  ([ADR-0944](0944-a-level-may-hold-its-value-between-its-points-and-an-order-books-depth-is-two-that-do.md)). The chart computes none of them.)*

## Drawn as its own SVG

*The user, 2026-10-19: "keep external dependencies as few as possible".*

ExChart writes SVG from C#. It wraps no charting library, and it takes no NuGet or npm dependency
beyond what ExGrid already takes (`Microsoft.AspNetCore.Components.Web`).

- **ADR-0021 gives a library no reason to exist here.** Drawing SVG is something Blazor does. What
  a browser alone can do — hear the pointer, turn a 3D view at the frame rate — is allowlisted
  entry by entry (ADR-0255), not imported wholesale.
- **Numbers and dates are formatted by the code that formats the cells**, so a tooltip and a cell
  show the same digits.
- **Appearance is Visual Tokens** (ADR-0027/0028): no colour is a C# parameter. A Consumer declares
  a series' slot, never its colour.
- **The output is deterministic**, so the scene is pinned by layer-1 tests rather than screenshots.

Rejected: wrapping ApexCharts or a similar library. It would add a dependency the user does not
want, put colours and formats in a second system, and move most of the chart into JavaScript the
allowlist exists to keep out.

## The proof of concept is rebuilt, not ported

*The user, 2026-10-19.* `spikes/exposure-chart` stays on `research/excharts` as the reference for
what was found; no file of it is moved into `src/`. It has no tests, renders its drawing as one
`MarkupString` (ADR-0252), has three unrelated input shapes (ADR-0251), and passes colours from C#.

## The first version

- Line, points and step charts, on dates, numbers and categories: the exposure profile, the CDS
  curves and the rate curve pages of the proof of concept.
- The 3D surface (ADR-0255) and the FX volatility pages it is drawn for — the vol table, the 3D
  surface, the term structure and the smile on category axes, and the deposits and forwards (the
  user, 2026-10-19: 3D alone would have nothing to show).
- The MudBlazor Wrapper (user, 2026-10-19).
- Scatter and fitted lines (the user, 2026-10-19, after this ADR: ADR-0290, ADR-0291).
- Later: bars, waterfall, a heat map in the grid's own cells (an ExGrid decision), ExPivot's
  pivot chart, chart state in a Saved View. *(2026-12-24: bars are
  [ADR-0750](./0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md), which places the
  waterfall and the pivot chart after them; bars lying across are
  [ADR-0753](./0753-a-charts-positions-run-down-its-side-and-its-bars-lie-across.md), and the waterfall is
  [ADR-0751](./0751-a-change-is-a-step-of-a-walk-from-one-total-to-the-next.md). ExPivot's pivot chart is
  [ADR-0752](./0752-a-pivot-chart-is-the-chart-of-a-pivot-report-made-from-the-report-itself.md).)*

*Note of 2026-12-25, [ADR-0949](./0949-a-row-read-on-several-columns-is-a-line-across-their-scales-or-a-dot-in-every-pair-of-them.md):* rows read on several columns, as lines across their scales or as a matrix of scatters, joined the first version's kinds. No correlation is worked out: that is a figure by a method, which a
Consumer computes and may draw as a Heat Map.

*Note of 2026-12-25, [ADR-0950](./0950-a-part-stands-in-a-tree-of-names-and-is-read-by-its-area-or-its-angle.md):* parts of a whole in a tree of names, as a treemap or as a sunburst, joined the first version's kinds. The chart adds a branch's parts up, exactly, as it does a Stack's; it takes no mean of their colours, which is a figure by a method.

*Note of 2026-12-25, [ADR-0951](./0951-a-flow-runs-from-one-node-to-another-as-wide-as-its-value.md):* flows from one name to another, as a Sankey diagram, joined the first version's kinds. The chart adds up what comes into a name and what goes out of it, exactly, and says where the two differ; it draws no difference as a flow of its own.

*Note of 2026-12-25, [ADR-0952](./0952-a-stage-is-what-got-that-far-a-bar-as-wide-as-its-value-with-its-share-of-the-one-before.md):* how much got as far as each of several steps, as a funnel or as a pyramid, joined the first version's kinds. The chart divides one value by the one before it and by the first; it adds none of them up, since what got to the last step is counted at every one.

*Note of 2026-12-25, [ADR-0953](./0953-a-chord-diagram-draws-flows-both-ways-around-a-ring-of-names.md):* flows both ways, around a ring of names, as a chord diagram, joined them as a second form of the same series. The chart adds up what goes out of a name and what comes in as it does for a Sankey diagram, and nets nothing: two flows of opposite ways stay two.

*Note of 2026-12-25, [ADR-0954](./0954-a-node-is-a-name-that-edges-join-to-others-and-the-chart-places-it-in-a-tree-or-a-network.md):* names and what joins them, as an organization chart or as a network, joined the first version's kinds. The chart counts who is under a name and whom it is joined to. It says of no name how central it is, which is a figure by a method.

*Note of 2026-12-25, [ADR-0959](./0959-a-value-may-be-read-on-a-dial-an-arc-as-long-as-its-share-of-a-scale-that-says-its-ends.md):* a series of Amounts or a Level may be read on dials, a dial a name or a ring of one. It is a second way to draw those kinds and no kind of its own.

*Note of 2026-12-25, [ADR-0960](./0960-the-names-of-an-axis-may-stand-around-a-middle-and-their-values-are-read-outward-on-one-scale.md):* Levels and Amounts by name may stand around a middle: the shapes of a radar chart, or bars. It is a second way to draw those kinds and no kind of its own.

*Note of 2026-12-25, [ADR-0961](./0961-names-may-stand-on-a-map-as-regions-coloured-by-a-level-and-discs-as-large-as-an-amount.md):* Levels and Amounts by name may stand on a map: a Level is the colour of its region, an Amount a disc whose area is its value. It is a third way to draw those kinds and no kind of its own. The outlines are the Consumer's; the packages ship none.

*Note of 2026-12-25, [ADR-0962](./0962-a-task-runs-from-one-moment-to-another-in-a-row-of-its-own-name-and-says-where-it-has-no-end.md):* a chart may draw tasks from one moment to another, with what waits for what. It draws the dates it is handed. Working out when a task could begin, or which tasks set the end of a plan, is the Consumer's.
