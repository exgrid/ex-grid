# draw_board's answer tells the AI the key figures of what it drew

*Decided 2026-12-24, asked for by the user with [ADR-0760](0760-a-board-shows-one-figure-large-with-what-it-is-compared-with.md).
[ADR-0340](0340-an-ai-composes-a-board-once-and-a-workflow-reuses-it-without-ai.md) already says that "the text returned to
the AI is the aggregates themselves, so the AI does not compute numbers it then shows". It was never built. The answer to
an accepted `draw_board` said what was drawn, `rows desk; values Sum of pnl`, and no figure of it. In the four recorded turns
of the chat sample, Claude Haiku drew the three best desks correctly and then wrote that it could not say which three they
were. The user saw the answer on the screen and the AI did not know it.*

## Decisions

### 1. The answer ends with the figures of each view, as the view shows them

After the Board said in words, a part that begins `Figures, as the views show them:` has a line for each view, in the
layout's order:

- **A Figure View**: the figure, the rows it is over, each figure it is compared with and the difference, and its trend as a
  chart's series is told.
- **A pivot**: its report as a small table, one line a row, `desk | Q3 | Q4 | Grand Total`, through the engine that lays the
  drawn one out, with its sorts, its filters and its Values as the view has them.
- **A grid**: how many rows it shows, and of how many when its filter leaves some out; for each number column shown, its sum
  and its least and greatest value. A column whose format is a percent is told by its least and greatest alone, since
  percents do not add up.
- **A chart**: for each series read along the axis, how many points, the first, the last, the least and the greatest, each
  with its position. The other kinds, a Change's walk among them, are said as the chart's summary says them already
  ([ADR-0275](0275-a-chart-is-read-aloud-as-a-summary-and-as-a-table.md)), and so is what a Stack adds up to, after its series.
  *(Note of 2026-12-25: boxes, ranges and pairs, shares of a whole and heat maps are such kinds
  ([ADR-0901](0901-a-stack-may-be-read-in-shares-of-its-whole-and-hiding-a-series-changes-no-share.md), ADR-0906 to ADR-0908); a series with a target is told its points and then
  how it stands against it (ADR-0909); and a chart that shows a period is told over that period, counted as the chart counts it (ADR-0939).)*

Each figure is written through the view's own format, so the AI says the number the user is looking at, not another
rounding of it, and in the invariant culture, since `1.234` read by a model is not one number everywhere.

**What the user changed and the Board keeps is in them** ([ADR-0722](0722-an-ai-redraws-a-board-whole-and-keeps-what-the-user-changed-unless-it-changed-it-too.md)):
they are the figures on the screen, not those of the Board the AI wrote.

### 2. The answer stays bounded, whatever the data's size, and says what it leaves out

- **No row of the data is ever in it** ([ADR-0720](0720-an-ai-hands-a-board-its-data-by-value-or-by-name.md)): counts, and Aggregations.
- **A pivot's report is told whole up to 60 figures.** A larger one is told by its outermost items, each with its total, the
  first ten of them in the report's order, and by its grand total: `the first 10 of 37`. Past six value columns, the grand
  total's column stands for them. An AI that wants the greatest sorts by the value, which the definition tells it.
- A grid's first twelve number columns and a chart's first eight series, and how many more there are.
- A pivot's label and a grid's header are cut at forty characters, as `describe_data` cuts a value. Nothing out of the data
  breaks a line, whatever it holds.

### 3. What the server holds is not told, and the answer says so

A pivot, a grid or a chart over a source held on a server is computed where the data lives
([ADR-0343](0343-a-board-over-a-source-held-on-a-server-hands-it-the-query-and-the-narrowing.md)), after the answer is due. Its line says that its figures are not told,
so that the AI does not take silence for nothing. A Figure View there is told, since the Board waited for its first answer.

### 4. A host can leave the figures out

`answerBoardSpec(…, { figures: false })` and `BoardSpec.Answer(…, new BoardAnswerOptions { Figures = false })` answer as before. The figures of a Board go to
whoever runs the model, and a host may have promised that no figure of its data does. They are told unless it says so: an
AI that cannot say what it drew is what the user asked to have fixed, and a host that hands out `describe_data` already
tells each column's extremes.

`sayFigures(bound)` and `BoardSpec.SayFigures(bound)` give the same lines on their own, for a host that binds a Board
through its sources, or tells its AI what the Board shows after the user has narrowed it.

### 5. The definition says what the answer holds

`draw_board`'s description tells the AI that the figures come back, to answer from them and never from a figure it worked
out itself, and to sort by a value to be told the greatest. `tests/cases/board/tools.json` holds the words to both packages
([ADR-0723](0723-draw-boards-definition-teaches-a-chart-and-a-pivot-in-full.md)).

## Consequences

- **A host that upgrades sends figures to its model that it did not send before**: a behaviour change in the Change Notes
  ([ADR-0190](0190-release-notes-are-written-with-each-change-and-published-from-the-repository.md)), which names the option.
- Answering costs a pass over each view's rows, as `describe_data` costs one over the table's, and the drawing then makes its
  own. `BoardSpec.Say` and `sayBoard` stay without the figures: a host that only wants the words pays nothing.
- The answer grows with what the Board shows, by at most some 60 figures a pivot, and never with the rows.
