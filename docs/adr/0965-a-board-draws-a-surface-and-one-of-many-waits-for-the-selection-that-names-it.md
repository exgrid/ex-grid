# A Board draws a surface, and one of many waits for the selection that names it

*Decided on 2026-12-26, with [ADR-0964](0964-a-chart-definition-says-how-its-values-are-placed-and-a-chart-spec-asks-for-it.md), when the user asked whether an AI can use every feature of the charts.
`draw_chart` drew a 3D surface and a contour map; `draw_board`, which a chat host offers in its place, refused both by their path ([ADR-0320](0320-an-ai-draws-a-chart-by-writing-a-chart-spec-that-names-data-it-never-holds.md) left them
as "a later step, not decided here").*

## Context

"Show me the volatility surface of the pair I select" is a grid of pairs beside a surface, and a Board is what has both. The input holds the surfaces of every pair, a row a pair, tenor and delta.

A surface differs from every other chart of a Board in one way: **its rows must form one grid**. Twenty lines of twenty pairs are drawn over one another and a selection thins them out; twenty surfaces in one
table are twenty values at each point, which no surface is.

## Decisions

### A Chart Spec that holds `surface` is a chart view like any other

- It is written in the words `draw_chart` takes, its Data Handles the Board's inputs, and its columns are checked when the Board is read ([ADR-0340](0340-an-ai-composes-a-board-once-and-a-workflow-reuses-it-without-ai.md)). That check asks nothing of the rows, of which there are none
  yet: **`ChartSpec.Check`** (`checkChartSpec`) is the reader's own first half, so the two cannot come to refuse different things.
- It takes its share of its row's width and the row's height, and is turned, zoomed and read from above as anywhere
  ([ADR-0274](0274-a-3d-surface-takes-a-grid-and-is-turned-zoomed-and-sliced.md), [ADR-0948](0948-a-surface-may-be-read-flat-as-a-contour-map-between-round-values.md)).
- **It draws no slices.** A slice is a second chart beside the surface, in the room of the next view. A chart of one tenor is a view the Board can be given.
  *(Replaced the same day: it opens them **under** the surface, in its own view's room, and takes the Chrome of the Board's charts, [ADR-0969](0969-a-surface-is-read-with-fingers-and-keys-along-guides-and-several-slices-at-once.md).)*

### A link narrows it, and until the link has something to say, it waits

- **A surface whose rows form no grid, and which a link narrows, is not refused.** The Board stands, and in the surface's place is what to do: *Select in "Currency pairs" to draw this surface.* The first selection draws it.
- **The answer tells the AI both**: that the surface is drawn once a selection narrows its rows, and why every row together is no surface. A link that names a column too few is seen there.
- **It waits only where a selection could help.** The Board tries the rows alike to the first in the link's columns; where those form no grid either, the spec is wrong, and it is refused as it always was.
- A selection of two pairs is refused in the surface's place, in words, as any narrowed chart that cannot be drawn is, and the rest of the Board stands.
- **An input held on a server is refused** ([ADR-0344](0344-a-chart-source-answers-thinned-points-and-a-board-charts-a-server-input-through-it.md)): a surface stands on every row of its grid, and no source thins that.

### What it has none of is refused by its path

- **No link starts at it**: a point of a surface is a value at two things, and nothing in it is selected. **It is in no `sync` list**: it is read along no one axis ([ADR-0932](0932-charts-that-share-a-chart-sync-are-read-and-narrowed-together.md)).
- **How it is turned is the reader's and is not in a Board Diff.** It is kept while the Board sends the same spec, narrowed or with other data, and is the spec's again when the spec changes. What the user had hidden or
  zoomed in a chart of series is dropped, and said, where the Board draws a surface there now ([ADR-0722](0722-an-ai-redraws-a-board-whole-and-keeps-what-the-user-changed-unless-it-changed-it-too.md)).

### The answer says where it is lowest and highest

"Lowest 7.2 at tenor 1M, delta ATM; highest 8.45 at tenor 1Y, delta 25C." It is the surface's key figure ([ADR-0720](0720-an-ai-hands-a-board-its-data-by-value-or-by-name.md)), of the values the capability made and none between them, and `draw_chart` says it as well. Where several points share the lowest value the first is named and the rest are counted.

### What it costs

`draw_board`'s definition grows by about 3,800 characters, to some 91,800, on every turn that offers it: the surface's own words, which `draw_chart` had. They are one text now, in
`packages/shared/src/chart-spec-definitions.json`, for both ([ADR-0723](0723-draw-boards-definition-teaches-a-chart-and-a-pivot-in-full.md)).

## Rejected

- **Drawing the first pair until one is selected.** The surface would stand under a title that names no pair, beside a grid in which nothing is selected, and be read as the answer.
- **Averaging the pairs' values.** A figure nobody asked for.
- **Drawing a surface as a heat map in a Board**, which was already there and is a different reading: it has no shape and no lines, and rows of numbers across it are names.
