# A Chart Definition says how its values are placed, and a Chart Spec asks for it

*Decided on 2026-12-26, when the user asked whether an AI can use every feature of the charts. Held against the definition of `draw_chart` and `draw_board`, two settings of a
chart had no word there although they are of what a chart says and not of the page it stands on: the vertical axes' logarithmic scale, and how high its panels stand.*

## Context

A chart's vertical axes could be switched to a logarithmic scale by the page alone: `yScale` on the chart, beside its definition ([ADR-0290](0290-a-scatter-is-a-series-of-observations-each-a-row.md)).
A price that went from 10 to 1,000 is read by its ratios, and an AI that draws it could say so of a 3D surface's axes and of a chart's horizontal axis, and not of the one the
prices stand on. It drew a line that lies flat for ten years and then rises.

[ADR-0941](0941-a-panel-may-stand-lower-than-the-others-and-a-low-one-takes-fewer-steps.md) left the heights of a chart's panels out of a Chart Spec, as how the chart looks and so
the host's. The host never sees the chart it is asked to draw, and does not know which of three panels is the subject. The AI does.

## Decisions

### The definition has a vertical scale

`ChartDefinition.YScale` (`yScale` in TypeScript) is `logarithmic` or `proportional`, which leaving it out is. The page's own `YScale` on the chart is a reader's switch and wins where it is
given, so a page that offers both scales works as before over a chart that declares one.

- **What such an axis cannot place keeps it proportional, and a Note says whose value it was**, as where the reader asked for it. A definition is not refused for it: the values are the
  data's, tomorrow's may hold a zero, and a chart that stops being drawn on that day says less than one that says why its axis changed.
- `categories` is refused: values are no names.

### Each panel has its own answer

Until now one value at zero anywhere kept every axis of the chart proportional, so prices over an MACD, or over what was traded, could not be read by their ratios at all: the most
common chart there is on such an axis. The question is now asked of each panel. Prices take the scale, and the panel beneath, which cannot, stays proportional with a Note that names
it.

- **`PanelScales`** (`panelScales`) says a panel's scale by its name where it is not the chart's: `{ "Spread": "proportional" }` beneath logarithmic prices, or the other way round. What is
  declared is not noted. A panel no series is drawn in is refused, as a height of one is (ADR-0941), and so is a logarithmic one that holds a Price Range's volumes.
- **An indicator hands over the scale of its own panel, proportional**, as it hands over its height ([ADR-0940](0940-an-indicator-is-computed-by-a-helper-the-consumer-asks-for-and-names-its-method.md)). An RSI
  is read against 30 and 70 on even steps whatever the prices stand on, and no reader asked for its logarithm.
- **The reader's switch goes over the chart's word and under a panel's**: switched to logarithmic, a panel declared proportional stays so; switched to proportional, every panel is.

### A Chart Spec asks for all three, in the definition's words

- **`"yScale": "logarithmic"`** at the top of a spec, as a surface's `yScale` is written.
- **A chart none of whose panels could take it is refused**, by the series that is always drawn from zero: an amount, an amount per period, a change, and what stands in a stack. No data would
  make it possible, so the AI is told before anything is drawn, with the kind that would do. `"panelScales": {"Volume": "logarithmic"}` over such a series is refused the same way.
- **`"panelHeights": {"Volume": 0.5}`**, by the name the series give their panel; `""` is the panel of those that name none. An indicator's own height of 0.5 stands unless its panel is named here. A
  panel no series is drawn in, and a height that is not above zero, are refused by their path.
- **None is said beside what has no heights**: a pie, a heat map, a treemap, a map and the others that stand on no vertical axis refuse all three by name.
- **The summary says which axes are logarithmic** ([ADR-0275](0275-a-chart-is-read-aloud-as-a-summary-and-as-a-table.md)), across and up: "Left axis, logarithmic, 10 to 1000." An AI
  reads it in the answer and a screen reader in the chart's description, and neither sees the ticks.

## Rejected

- **A scale a side.** A line of prices on the left of the panel in which amounts stand on the right would have two zeros, one of which is nowhere. Amounts that belong with logarithmic prices have a
  panel of their own.
- **Choosing the scale by the data**, as some libraries offer to: two charts of one kind side by side would be read by different rules, and nothing the reader did would say why.
- **One key whose value is a word or an object of panels.** `yScale` is a word everywhere else in a spec, and a model that has read it there would write it so here.
