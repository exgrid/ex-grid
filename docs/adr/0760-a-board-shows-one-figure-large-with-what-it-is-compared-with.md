# A Board shows one figure large, with what it is compared with

*Decided 2026-12-24. The user looked at what competing products offer and asked for five things to be built; the
second was that a Board shows a big number, and that an AI is told the key figures of what it drew
([ADR-0761](0761-draw-boards-answer-tells-the-ai-the-key-figures-of-what-it-drew.md)). A Board
([ADR-0340](0340-an-ai-composes-a-board-once-and-a-workflow-reuses-it-without-ai.md)) had three kinds of view, a grid, a
pivot and a chart, so "did we make the budget?" was answered with a table to read, never with the number.*

*Asked on a card with a drawing of each, on the same day: what the big number shows. The options were the number alone,
the number with what it is compared with, and both with a small line of its history. The user left it to us with one
criterion: "I do not want a library that is inflexible and no use." So this takes all three, as **parts that are each
left out or combined**, and none of them fixes the others: any number of comparisons, a figure divided by another, a line
of its history, and a tone that can say a rise is bad. An earlier draft of the same day allowed one comparison and left
the ratio, the history and the reversed tone for later; it was replaced before anything was built on it.*

## Decisions

### 1. A fourth kind of view, the Figure View, `figure`

- **One view shows one figure**: an Aggregation of one column over the rows of one input. A row of figures is a row of
  the layout, so widths, links and titles are the Board's own and nothing new lays anything out.

  ```json
  {"id": "q4", "title": "Q4 P&L", "figure": {
    "data": "trades", "column": "pnl", "aggregation": "sum", "format": "#,##0",
    "where": {"day": {"from": "2026-10-01", "to": "2026-12-31"}}, "tone": "sign",
    "compare": [{"label": "Budget", "column": "budget", "tone": "sign"},
                {"label": "Q3", "where": {"day": {"from": "2026-07-01", "to": "2026-09-30"}}}],
    "trend": {"by": "day", "every": "month", "where": {"day": null}}}}
  ```

- Only `data` and `column` are needed, with a `format` where the figure may have decimal places. `per`, `where`, `tone`,
  `compare` and `trend` are each left out or given.

- **It is computed by the family's one definition of an Aggregation** (DA-18,
  [ADR-0130](0130-the-selection-summary-is-asked-of-the-consumer-like-find.md)), `ExGrid.Data`'s and `@ex-grid/data`'s accumulator, so a
  Figure View, a pivot's grand total and the Selection Summary cannot disagree over the same rows, and money is summed
  exactly. `aggregation` is one of the eleven, by default `sum`. A column that is not a number takes `count` alone, and
  must say so: a sum of text is refused by its path, not shown as 0.
- **The AI writes no number.** A target the user names in the chat is an input bound by value
  ([ADR-0720](0720-an-ai-hands-a-board-its-data-by-value-or-by-name.md)), which `compare` reads as it reads any other.
- **`format` is a grid column's** ([ADR-0342](0342-a-grid-builds-its-columns-at-run-time-from-a-sources-shape.md)): an Excel
  format code, given for a decimal and a double, and for an integer's average, deviations and variances, whose places are
  the composer's to choose; `#,##0` where the figure is a whole number and the spec gives none.
- **`tone` is a grid column's** ([ADR-0721](0721-a-boards-grid-tones-a-number-column-by-its-sign.md)), `sign` or
  `negative`, in the same theme tokens.

### 2. `where` chooses the rows, in the data's own values

- Each member names a column of the input. Text, a Boolean or a number takes **the list of values kept**, `null` for a
  Blank. A number or a date takes **a range**, `{"from": …, "to": …}`, both ends included and either left out. The columns
  are joined by And.
- **A date written without a time stands for its whole day**, so `"to": "2026-12-31"` keeps 31 December at 15:00. An
  inclusive end read as midnight would drop the last day's trades and look right. For the same reason a date takes no
  list: one day is a range from it to it.
- Values are read by the column's declared kind, as data written in JSON is
  ([ADR-0341](0341-a-board-input-declares-its-columns-and-a-source-answers-its-shape-first.md)); one that is not of the kind
  is refused at its place, `views[0].figure.where.day.from`. Text is compared as a link and a value list compare it,
  without regard to case.
- *Not the View State's filter, which a Board's grid takes* ([ADR-0207](0207-the-view-state-travels-as-json-through-an-entry-point-of-exgrids-own-each-operand-with-its-type.md)).
  That one is written to be saved and read back: each operand carries its .NET type and each column its combinator. The user
  edits a grid's filter and so it must round-trip; a figure has no filter a user edits. An AI writes `where`, and the
  input has already said each column's kind.
- *Not a pivot's Filters area*, which can only name the Items it hides.

### 3. `per` divides it by another figure

- **`per` is the figure it is divided by**: a margin is `"column": "profit", "per": {"column": "revenue"}`, a win rate a
  count per a count, a share `"per": {"where": {"desk": null}}`. Each side is aggregated first and the two are divided
  once, which is what a margin is. An average of a column of margins is another number, and it is the one an AI would
  have shown if this were missing.
- A zero below is `#DIV/0!`. Where either side has no value, so has the figure.

### 4. What a part leaves out is the figure's own, and one rule says how `where` combines

- `per`, each of `compare` and `trend` say **what differs** from the figure, one thing at least, and take the rest from it.
- **Their `where` replaces the figure's column by column, and `null` lifts the figure's condition on a column.** A figure of
  the Rates desk in Q4 compared with `{"quarter": ["Q3"]}` is compared with the Rates desk in Q3, not with every desk in
  Q3; with `{"desk": null}`, with every desk in Q4. A `null` where the figure has no condition is refused, since the
  composer meant one.
- **Over another input, `data`, a part reads its own `where` alone**: the figure's names columns that input need not have.
- A comparison that names no `column` and no `data` is the same figure over other rows and keeps its `per`, narrowed as it
  is. One that names either is a figure of its own, and has a `per` only if it writes one: a margin is compared with the
  target margin in a table of targets, not with that divided by revenue.

### 5. `compare` puts other figures beside it, and says the difference

- One, or a list of them: against the budget and against last year is one question. Each has a `label`, which is shown.
- **Shown under the figure**: the label and the compared figure in the figure's `format`; then the difference with its
  sign, and the difference as a share of the compared figure, `-265,500 (-17.7%)`. The share is left out where the
  compared figure is zero or below, where it would say growth for a loss that deepened. Where the figure's format is a
  percent, the difference is in points, `-1.2 pt`, and no share is said.
- A comparison's `tone` tones the difference: `sign`, `negative`, or **`reversed`**, a rise as a loss and a fall as a gain,
  for a cost or an error rate. Left out, no tone claims that a rise is good or bad.
- Exact figures are subtracted exactly.

### 6. `trend` draws its history as a small line

- **`by` names a column of the figure's input**, and the figure is computed again for each of its values. A date is taken
  by the `day`, `month`, `quarter` or `year` that `every` names, the day by default, and stands at its place in time. A
  number stands at its value. Text is evenly spaced in the order the data first shows it, as a chart's labels are
  ([ADR-0250](0250-exchart-is-a-chart-of-the-familys-data-in-three-packages-drawn-as-its-own-svg.md)). A Blank stands nowhere.
- A line joins the positions that have rows, as a chart's does, and breaks at one whose rows hold no value. Zero is drawn
  where the line crosses it.
- **The first and last position and the least and greatest value are written under it.** A line with no scale says that
  something moved and not by how much, and a small one makes a movement of 1% look like one of 100%.
- It has no axis, no tooltip and no control: a question about a point of it is a chart's, one row down in the layout. Past
  2,000 positions it is not drawn, and says how many there are and that `every` groups them.

### 7. What there is no figure for is said, never shown as 0

- No row passes: `No rows`. Rows pass and the column is Blank in all of them: `No value`. `count` of either is `0`, which
  is a true count. `#DIV/0!` and `#NUM!` are shown as a pivot shows them. A difference with either side missing is not
  shown.

### 8. Drawn by the Board, sized by its width, never clipped, and dressed by the application

- The figure is text the Board draws itself, under the view's title; a view with no title is given the figure's own
  name, `Sum of pnl`, since a number nobody named says nothing. What `where` keeps is written small under it, so that a
  title which claims more than the rows do can be seen to.
- **Its size is a Visual Token**, `--ex-board-figure-size`, and it shrinks with the view's width in CSS alone, by
  container units and how wide its text can be: nothing is measured, on the way to a paint or otherwise (rule 2 of the
  repository). Each character is charged the widest it is drawn in any face the repository has recorded
  (`tests/GlyphWidths`), as ADR-0016 charges a cell's. Charged one width for all, `85.7%` broke before its percent sign in
  Inter and in DejaVu Sans, with room left to shrink in. Below the size it can still be read at, it wraps. It is never cut off: `1,234,5` is a plausible number.
  In an element that is as wide as what it holds, as a Wrapper's surface is, it asks for its share of the Board's `width`,
  as a chart takes it: a Board of figures over a narrow pivot was otherwise squeezed to the pivot's columns.
- A Figure View is as tall as its text. A row's `height` is for the grids, pivots and charts in it.
- **An application dresses it in its stylesheet.** Each part is an element of its own with a class that is part of the
  package's contract, `ex-board-figure-value`, `-compared`, `-difference`, `-trend`, `-scale` and `-where`; its tones and the
  line's colour are tokens. It has no Chrome slot: nothing in it is a control. An application that wants another drawing
  altogether reads the same texts from the bound view and draws them itself.

### 9. A link narrows it; it narrows nothing

- A link may name a Figure View in `to`, and it is computed again over the rows let through, within its `where`. Its input,
  and those of its parts, must declare the link's columns, as every view's must.
- No link and no output starts at one: it has no rows to select. The user changes nothing in it, so a Board Diff
  ([ADR-0722](0722-an-ai-redraws-a-board-whole-and-keeps-what-the-user-changed-unless-it-changed-it-too.md)) has no part for
  it, and a part kept from a view that has become one is dropped by name.

### 10. Over a source held on a server

- The figure is asked of the source's Pivot Source ([ADR-0343](0343-a-board-over-a-source-held-on-a-server-hands-it-the-query-and-the-narrowing.md)), as a report of one
  value and no fields, so a host that answers a pivot answers a figure with no code of its own. The lists of `where` are
  handed on as the narrowing a link makes.
- `per` and each comparison are asked as the figure is, each of the source that holds its input.
- ***Replaced the same day by [ADR-0762](0762-a-figure-over-a-server-is-merged-from-the-leaves-the-server-answers.md), after the user
  asked whether refusing was right.*** As first decided, a range was refused there by its path, because the narrowing a host
  executes is of values, and a host given a condition it does not know would leave it out and answer with a number for
  other rows; and so was a `trend`, because a month of a date is computed over the rows, which the source holds. The first
  reason stands, and ADR-0762 keeps to it: a range is never put in the narrowing. The second was wrong. The Leaf Aggregates
  every Pivot Source answers, asked by the date, merge to a range or a month exactly. Only a `trend` along text is still
  refused, whose order the source does not answer.
- The Board waits for a figure's first answer as it waits for a chart's. While it asks again under a new narrowing the old
  number is not shown as the current one. Only the newest question's answer is drawn (spine rule 6), and a source that
  fails says so in the figure's place.

## Consequences

- `draw_board`'s definition grows by the figure's schema; a Board's JSON stays version 1, and an ExBoard before this one
  refuses `figure` by its path rather than leaving it out.
- `BoardView` and `BoundView` gain a member, which a host that switches over the kinds must handle: a Change Note
  ([ADR-0190](0190-release-notes-are-written-with-each-change-and-published-from-the-repository.md)).
- **Left for later, each when someone asks**: a week in `every`, whose first
  day differs by country; and a gauge of how far a target is reached, which `per` and `compare` already say in numbers.
