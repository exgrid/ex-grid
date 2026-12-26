# An AI draws on a chart, and is told what the user drew

*Decided on 2026-12-26, with [ADR-0964](0964-a-chart-definition-says-how-its-values-are-placed-and-a-chart-spec-asks-for-it.md) and
[ADR-0965](0965-a-board-draws-a-surface-and-one-of-many-waits-for-the-selection-that-names-it.md), when the user asked whether an AI can use every feature of the charts. A user has drawn on a chart since
[ADR-0942](0942-the-user-draws-on-a-chart-in-the-datas-terms-and-the-page-holds-what-was-drawn.md), which left both halves of this to a decision of its own.*

## Context

"Mark where it turned" and "why did it fall where my arrow is" are both asked of a chart in a chat. An AI could do neither: a Chart Spec had no word for a Sketch, and a Board kept none, so what a user drew
was nowhere an answer could read it.

An AI that draws has a difficulty no user has: **it has not seen the values**. A user puts the end of a line on a low they are looking at. An AI that writes the low writes a number it made up.

## Decisions

### A Chart Spec's `sketches` are Sketches, and an end takes its value from the data

- `sketches` is a list, each with a `kind` of ADR-0942's eight, `from`, `to` where the kind has two ends, and `text`, `tone`, `panel` and `axis`. `ChartSpecReading.Sketches` is the list as the chart takes it.
- **An end names a series in place of a value**: `{"at": "2026-07-30", "series": "index", "price": "low"}` stands at that day's low, on the axis and in the panel that series is drawn in. A `value` may be written,
  for what the user said: "a stop at 98.5". The definition says which is which.
- A series is named so where it has one value of its own at a position: a level, a rate, an amount, a candle's four prices. One that is split has several, and one in a stack is not drawn at its value: both are
  refused, saying to write the value.
- **A name or a date nothing stands at, or a value the series does not have there, leaves the mark out and is said** in the remarks, as a Reference Line's is
  ([ADR-0814](0814-a-chart-draws-the-lines-its-values-are-read-against-and-says-each-ones-name-and-value.md)). It is never put at the nearest one.
- **No identity is written.** Each is known by its place in the list, `s1` being the first, and one left out keeps its place. The user's own are numbers, so neither takes the other's.
- What has no positions and heights takes none: circles, maps, a heat map, a matrix, flows, dials, a 3D surface, and bars that open. Each is refused as its other parts are.

A mark is not a line that belongs to the chart. A limit, a target and a mean stay `referenceLines`: they are in the definition, the legend counts them, and nobody drags them by accident. The definition says so.

### The answer says where each came to stand

"Drawn on it: a retracement from (2025-07-30, 51790.68) to (2025-12-31, 61880.19); a level at 53000 "Stop" (negative)." The AI wrote two dates and reads two prices, so it can say them. `ChartSketches.Say` (`sketchesSaid`)
says any list so, for a page that keeps one.

### A Board keeps what the user draws, in its Diff

- **A chart of a Board is drawn on where its spec holds `sketches`, an empty list among them, or where the user has drawn already.** Every other chart keeps the toolbar it had. An AI that wants a chart to be drawn on
  writes `"sketches": []`.
- What the user does is a change like a hidden series ([ADR-0272](0272-a-chart-holds-no-view-state-it-raises-what-the-user-changed.md), [ADR-0340](0340-an-ai-composes-a-board-once-and-a-workflow-reuses-it-without-ai.md) Q7): their own Sketches, the Board's as they changed them, and the identities of those they took off
  are the chart's part of the Board Diff, `sketches` and `sketchesRemoved`. The Board itself is not rewritten, and undoing a change leaves none.
- **Sent again, a Board keeps the user's own Sketches** ([ADR-0722](0722-an-ai-redraws-a-board-whole-and-keeps-what-the-user-changed-unless-it-changed-it-too.md)). One of the Board's is matched by what the spec writes of it, not by its place, so the user's change goes with it when a
  new one is written before it. Where the Board writes it otherwise, the Board's newer word holds, and the answer says that the user's change is dropped. A chart along another axis, one that takes no marks, and one that is a
  pivot's or a surface now keep none, and say so.
- **One the AI writes just as the user drew it is drawn once.** Told of the user's line, an AI often writes it into its next call.
- The figures of the answer ([ADR-0761](0761-draw-boards-answer-tells-the-ai-the-key-figures-of-what-it-drew.md)) end with all that is drawn on a chart, and "Kept of the user's changes" says how much of it is the user's, whose marks are named last. A host that keeps figures from
  the AI keeps these from it too: a Sketch holds values of the data.

### What it costs

Two definitions and one property: `draw_board`'s definition grows by about 2,300 characters, to some 94,000.

## Rejected

- **A mark for what the AI drew**, or a line in the Notes that it was written in the spec, as a Reference Line written in one has. The user moves a Sketch and takes it off, and the note would then speak of something else.
- **Refusing a value the AI writes.** "Put a line at 98.5" is the commonest thing asked.
- **Every chart of a Board drawn on.** A Draw button on each of six charts nobody asked to draw on.
- **Undo in the Board.** The page holds the Diff, and hands back the one before ([ADR-0942](0942-the-user-draws-on-a-chart-in-the-datas-terms-and-the-page-holds-what-was-drawn.md)).

## What this leaves

The chart of a pivot ([ADR-0895](0895-a-boards-chart-may-be-the-chart-of-one-of-its-pivots.md)) is not drawn on: its positions are the report's, and move with its layout. An end takes its series' value each time the spec is read, so the
Board's marks follow a narrowing; one the user has moved stands where they put it.
