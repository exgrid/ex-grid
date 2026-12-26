# An AI draws a chart by writing a Chart Spec that names data it never holds

*Decided with the user, 2026-10-20, in the grilling of a declarative entry for AIs (AI-Q1 to AI-Q5 and
AI-Q8 to AI-Q10). It began from the user's question of how an AI, given a declarative spec, could
draw ExChart: "first the data, made by calling existing capabilities, then a grid, then the chart?"*

Until now a chart is made in C#. `ChartDefinition` and `ChartSeries` are records, `SeriesSampler`
holds a `Func`, and the selection bridge (`GridChartDeclarations<TRow>`, [ADR-0258](0258-the-selection-bridge-follows-the-rows-it-was-made-from.md)) is all functions:
`RowKey`, `RowOf`, `KindOf`, `PositionOf`. None of it has a form an AI can write. The binomial lattice
Showcase (PR #199) also showed what a chart could not say for itself: a per-point colour scale, its
colour bar, a marker's size, and a legend hidden by the page's stylesheet.

## Decisions

- **The data is a Snapshot; the chart never goes through a grid.** The AI calls the host's
  capabilities, which make a Snapshot ([ADR-0064](0064-the-snapshot-is-the-familys-immutable-data-held-in-columns.md)) on the host and return only its **Data Handle**, a
  name. The **Chart Spec** names that handle and its columns. A grid showing the same Snapshot beside
  the chart is the page's choice, not a step on the way. Selecting a range and charting it stays the
  entry for people (ADR-0258).
- **A Chart Spec is JSON, read by ExChart.Engine against a published JSON Schema** into a
  `ChartDefinition`. It uses System.Text.Json only; the Engine still references no package. Not a C#
  builder for the AI to run, and not an existing grammar such as Vega-Lite, which has no Series Kind
  and no Notes: a translation would be quietly wrong where the two disagree.
- **A spec that cannot be drawn is refused with one sentence naming the path and the reason**
  (`series[1].kind is missing`, `data "lattice" is not known`). The host returns it as the tool's
  result, and the AI corrects its spec. This is spine rule 1, said to an AI.
- **A spec holds no numbers.** Values are only ever read from the Snapshot, so an AI copying a
  million values cannot drop a row or a digit, and the numbers cost no tokens. A small example still
  goes through a capability. *Narrowed on 2026-12-22 by [ADR-0720](0720-an-ai-hands-a-board-its-data-by-value-or-by-name.md):*
  a Board's call may carry a small table the AI wrote, by value; a Chart Spec still holds no data, and a handle stays
  the binding for data the AI did not write. *Clarified while implementing (2026-10-20):* "numbers" means the data.
  A setting of the drawing that is not data, such as a diverging colour's `centre` (0 for a P&L, as
  [ADR-0310](0310-a-surface-shows-its-colour-bar-and-its-colours-may-diverge-from-a-centre.md) takes it) or the spec's `version`, is written in the spec; a refusal of an unknown key
  speaks of numbers only when numbers were written in it. *Changed on 2026-12-24 by
  [ADR-0814](0814-a-chart-draws-the-lines-its-values-are-read-against-and-says-each-ones-name-and-value.md), the user choosing
  "both" over "only from the data" and "only written":* a Reference Line's value may be read from a column or written in the spec,
  and the Notes and the answer say a written one was written. [ADR-0815](0815-a-chart-names-what-happened-in-a-strip-of-its-own-and-counts-the-names-it-had-no-room-for.md)
  takes an event the same way. No series' value ever is.
- **The AI writes every series' `kind`, with no default** ([ADR-0253](0253-every-series-declares-its-series-kind-and-its-drawing-follows.md)). *The user chose this over the
  recommendation that the capability put the meaning on the Snapshot's columns:* existing
  capabilities do not know ExChart's vocabulary, and the selection bridge already has the chart's
  side declare the kind (`KindOf`), so the Snapshot takes nothing of ExChart's. The accepted cost: a
  wrong `kind` is not caught by refusal.
- **A column may give a point its colour or its size** (`"colour": {"column": "value", "scale":
  "sequential"}`, `"size": {"column": "exercise"}`): a column and the kind of scale, never a colour
  value, which stays a Visual Token ([ADR-0027](0027-appearance-travels-in-css-geometry-travels-in-csharp.md)). A colour or a size always draws its key, a Colour Bar
  as [ADR-0310](0310-a-surface-shows-its-colour-bar-and-its-colours-may-diverge-from-a-centre.md) draws one, or a size legend, and the key cannot be hidden: a colour that cannot be read
  back to a number is a picture that looks right and says nothing.
- **A spec carries a required `version`.** An unknown version is refused, never read as the nearest.
- **A Data Handle the host's lookup does not know is refused by name.** Which Snapshots an AI may
  name is the host's lookup, not ExChart's.
- **ExChart ships no LLM.** It ships the tool definition (name, description, JSON Schema) and the
  reader; the host supplies the lookup from a handle to its Snapshot and connects them to tool use or
  MCP. No MCP package now; a thin one may come later as a package of its own.
- **An accepted spec is answered with the chart said in words**: the summary of [ADR-0275](0275-a-chart-is-read-aloud-as-a-summary-and-as-a-table.md), extended
  with how many pixels were thinned and how many points are missing, so the AI can check the chart
  against its intent. It says the size it was laid out at (`Laid out at 800 by 400 pixels, where …`, 2026-12-24), since
  what is thinned, merged and left out is that size's and the page may draw the chart at another. It is made from the definition, on the server, without a browser. Not a PNG,
  which only the browser paints ([ADR-0282](0282-a-thirteenth-javascript-entry-paints-a-chart-to-png-and-saves-its-files.md)) and which costs the AI far more to read.
- **The first version covers everything ExChart draws**: 2D series with candles and scatter,
  colour and size, nodes and edges ([ADR-0321](0321-nodes-and-edges-are-two-snapshots-and-exchart-lays-out-nothing.md)), the 3D surface and Notes. Laying a grid beside the
  chart and linking the two is the page's; a declarative grid spec, if one is wanted, is ExGrid's
  own decision. *Rewritten 2026-10-20 by [ADR-0340](0340-an-ai-composes-a-board-once-and-a-workflow-reuses-it-without-ai.md):* a declarative grid and pivot came, and the chart
  is one view of a Board beside them.
  *Settled while building it, 2026-10-22 (ticket 77):* a surface is a spec holding `surface` in place
  of `axis` and `series` — a table's `x`, `y` and `z` columns on a grid its rows lie on, or a mesh's
  `key` and a `triangles` table — so `draw_chart` stays one tool; rows that form no grid are refused,
  as `SurfaceDefinition.FromPoints` refuses them. A series' interval is two columns and its meaning.
  A Board does not yet take a surface as a view, and refuses one by its path rather than drawing no
  chart in its place; drawing it there is a later step, not decided here.
  *2026-12-26: a Board draws one since [ADR-0965](0965-a-board-draws-a-surface-and-one-of-many-waits-for-the-selection-that-names-it.md).*

## Rewritten 2026-10-20: a Chart Spec is one view of a Board

The user then asked for the same of the grid, the pivot and the sheet, for workflows an AI composes
once and that then run without AI ([ADR-0340](0340-an-ai-composes-a-board-once-and-a-workflow-reuses-it-without-ai.md)). A saved workflow cannot name data by a Data
Handle, which lives for one conversation. What changed (Q4 of that grilling):

- A Chart Spec's `data` names a **Board Input** ([ADR-0341](0341-a-board-input-declares-its-columns-and-a-source-answers-its-shape-first.md)), with declared columns and types, checked
  against the source's shape when it is bound. The Data Handle is what a host binds an input to while
  an AI is still composing; it is no longer what a saved spec names.
- `draw_chart` stays, as a Board of one view. Everything else above stands.

*(2026-12-25: a series may ask for indicators by name, `"indicators": [{ "kind": "rsi" }]`, which the reader computes and names,
[ADR-0940](0940-an-indicator-is-computed-by-a-helper-the-consumer-asks-for-and-names-its-method.md). A period is a rule and no figure of the data.
In the same way it may ask for its prices as averaged candles, bricks or columns, `"form": { "kind": "renko" }`,
[ADR-0943](0943-averaged-candles-bricks-and-columns-are-made-by-a-helper-and-stand-in-whole-boxes.md), and for the orders of a book added up from the best price,
`"depth": { "of": "bids" }`, [ADR-0944](0944-a-level-may-hold-its-value-between-its-points-and-an-order-books-depth-is-two-that-do.md).)*
*(2026-12-25: a spec may ask that a vertical axis leave out the stretch nothing stands in, `"axisBreaks": [{ "axis": "left" }]`, and need not know where that is; the answer
says what was left out ([ADR-0945](0945-a-vertical-axis-may-leave-a-stretch-out-and-the-chart-says-which.md)).)*
*(2026-12-25: a spec's axis of dates takes `"grouped": true`, which says each month over its year and each day over its month ([ADR-0946](0946-a-dates-axis-may-say-each-year-once-under-its-months-and-a-bars-tick-is-its-own.md)).)*
*(2026-12-25: a series of `"kind": "distribution"` takes `"outline"` and `"dots"`, computed from its rows and drawn from them, and the answer says how the outline was estimated
([ADR-0947](0947-a-distribution-may-show-how-its-values-lie-as-an-outline-or-one-by-one.md)).)*
*(2026-12-25: a spec's surface takes `"flat": true`, which shows its Contour Map first, and `"contours"`, the values its lines are drawn at; the answer names the lines and says how the map reads between the points
([ADR-0948](0948-a-surface-may-be-read-flat-as-a-contour-map-between-round-values.md)).)*

## Consequences

- The Chart Spec is a public surface with a version of its own; a change to its schema is a Change
  Note ([ADR-0190](0190-release-notes-are-written-with-each-change-and-published-from-the-repository.md)).
- How the chart reads the Snapshot, on which host, and what it does when the Snapshot moves on is
  [ADR-0322](0322-a-chart-reads-its-data-through-a-chart-source-that-thins-where-the-data-lives.md).
- The grilling's record is `exchart/grilling-ai-spec.md` in the project's shared files.

*Note of 2026-12-25, [ADR-0949](./0949-a-row-read-on-several-columns-is-a-line-across-their-scales-or-a-dot-in-every-pair-of-them.md):* a series of the kind `profile` names `columns`, two or more of its table's, in place of `x` and `y`, and `"matrix": true` at the top of the spec draws every two of them against
one another.

*Note of 2026-12-25, [ADR-0950](./0950-a-part-stands-in-a-tree-of-names-and-is-read-by-its-area-or-its-angle.md):* a series of the kind `part` names `levels`, one column or more, in place of `x`, and `"parts": "sunburst"` at the top of the spec draws rings where a treemap is drawn without it. Its `colour` may say `"adds": true`, where rows are added up into one part.

*Note of 2026-12-25, [ADR-0951](./0951-a-flow-runs-from-one-node-to-another-as-wide-as-its-value.md):* a series of the kind `flow` names the columns it runs `from` and `to` in place of `x`, or in `levels`, two or more, those each row runs through. `"flows": "sankey"` at the top of the spec says the form, which is the only one so far.

*Note of 2026-12-25, [ADR-0952](./0952-a-stage-is-what-got-that-far-a-bar-as-wide-as-its-value-with-its-share-of-the-one-before.md):* a series of the kind `stage` names `x` and `y` as an `amount` does, and its steps run down the page unless the axis says `"down": false`. `"stages": "pyramid"` at the top of the spec puts the first at the foot, where a funnel, the form without it, has it at the top.

*Note of 2026-12-25, [ADR-0955](./0955-bars-may-stand-back-to-back-each-side-read-by-its-length.md):* an `amount` may say `"mirrored": true`, or beside `split` name in a list the values of it whose bars run the other way from zero. The table's values are never turned below zero for it.

*Note of 2026-12-25, [ADR-0953](./0953-a-chord-diagram-draws-flows-both-ways-around-a-ring-of-names.md):* `"flows"` takes a second form, `"chord"`, for a table with a row a flow whose flows may run both ways, or from a name to itself. It takes no `levels`.

*Note of 2026-12-25, [ADR-0954](./0954-a-node-is-a-name-that-edges-join-to-others-and-the-chart-places-it-in-a-tree-or-a-network.md):* a series of the kind `node` has a row a name, in `x`, with its second line in `detail`, and says what joins the names by `under`, the column with the key of the one above, or by `edges`, a table of its own; with `from` and `to` in its place a row is what joins two names, and the names are those in it. `"nodes": "tree"` or `"network"` at the top of the spec says the form.

*Note of 2026-12-25, [ADR-0959](./0959-a-value-may-be-read-on-a-dial-an-arc-as-long-as-its-share-of-a-scale-that-says-its-ends.md):* `"gauge"` at the top of a spec takes `"dials"`, `"rings"`, or an object of `as`, `from` and `to`. These are numbers of the scale and not of the data, and the chart says so where a value lies past them. `x` may be left out for a table of one row, which the series then names.

*Note of 2026-12-25, [ADR-0960](./0960-the-names-of-an-axis-may-stand-around-a-middle-and-their-values-are-read-outward-on-one-scale.md):* `"polar"` at the top of a spec takes an object of `fill`, `from` and `to`, which may be empty. The two ends are numbers of the scale and not of the data, and the chart says so where a value lies past them.

*Note of 2026-12-25, [ADR-0961](./0961-names-may-stand-on-a-map-as-regions-coloured-by-a-level-and-discs-as-large-as-an-amount.md):* `"map"` at the top of a spec names tables: the outlines, a row a region with its GeoJSON geometry as a text, and the places, from two columns of numbers. A model joins them by name and writes no coordinate but the `extent` it may ask for.

*Note of 2026-12-25, [ADR-0962](./0962-a-task-runs-from-one-moment-to-another-in-a-row-of-its-own-name-and-says-where-it-has-no-end.md):* a series of the kind `task` reads a row as one, by `task`, `from` and `to`, with `done`, `milestone`, `group` and `label` beside them, and what waits for what by `after` or `links`.

*Note of 2026-12-26, [ADR-0964](0964-a-chart-definition-says-how-its-values-are-placed-and-a-chart-spec-asks-for-it.md):* `yScale`, `panelScales` and `panelHeights` at the top of a spec say how a chart's values are placed and how high its panels stand.

*Note of 2026-12-26, [ADR-0966](0966-an-ai-draws-on-a-chart-and-is-told-what-the-user-drew.md):* `sketches` is what the AI draws on the chart, and an end of one names the series whose value it stands at, so that the AI still writes no value it was not told.
