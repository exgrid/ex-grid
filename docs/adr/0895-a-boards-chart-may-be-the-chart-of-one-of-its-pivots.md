# A Board's chart may be the chart of one of its pivots

*Asked for by the user 2026-12-24, who asked that what an AI can draw keep growing; it is what
[ADR-0752](0752-a-pivot-chart-is-the-chart-of-a-pivot-report-made-from-the-report-itself.md) left for later. The spelling and
what follows were decided inside that request, for the user to change.*

## Context

An AI asked for "P&L by desk and quarter, with a chart" writes a pivot and, beside it, a Chart Spec. The two are written
apart, so nothing keeps them together: a Chart Spec draws a row of its input as a bar and adds nothing up, so over trades it
cannot be the pivot's figures at all; and once the user drags a field, filters an Item or collapses a Desk, the chart still
shows what the pivot showed before.

A Pivot Chart (ADR-0752) is made from the report itself, so it has none of this. A Board could not ask for one.

## Decision

### 1. A chart names a pivot instead of saying its axis and series

```json
{ "id": "byDesk", "pivot": { "data": "trades", "layout": { … } } },
{ "id": "byDeskChart", "chart": { "pivot": "byDesk", "stack": true } }
```

A view's `chart` is a Chart Spec, or, where it has the member `pivot`, the chart of that pivot view of the same Board. With
`pivot` it takes these members and no other:

| | |
|---|---|
| `pivot` | The id of a pivot view of the Board, before or after it in the list |
| `kind` | `amount`, a bar from zero, unless it says `level`, a line |
| `stack` | `true` puts the column Items of a value on top of one another |
| `down` | `true` lays the bars across, the names beside them |
| `across` | `names`, unless it says `values`: a single row field of dates or numbers, each placed at its value |

The rest is ADR-0752's: what a position and a series are, one panel for each value, the number formats, the notes.

A `chart` with `pivot` and any member of a Chart Spec beside it is refused, naming both: a series added to a report's would
draw figures that are not in it.

### 2. It follows the pivot

The chart is made from the pivot's source under the pivot's layout as they stand: the user drags a field, filters, sorts or
collapses in the pivot, or selects in a grid linked to it, and the chart is made again from the same report. Where an answer
is still on its way the last chart stands, and the newest layout wins (ADR-0752 section 9).

Where the report cannot be computed at all, the chart's place says so, `The chart cannot be made: …`, in place of the last
chart. ADR-0752 leaves that to the Consumer, who may keep the last one; on a Board nobody stands by to say that the chart is
of an earlier layout than the pivot beside it, so it is not kept.

**A link narrows the pivot, never its chart alone.** A link `to` a pivot's chart is refused and told to name the pivot: a
chart narrowed by itself would no longer be the chart of the report it names.

### 3. What does not add up is refused, not drawn otherwise

ADR-0752 draws an Average side by side where a stack is asked, with a note. That is right for a user who changes the layout
while the chart stands. An AI that writes `stack` over an Average is told so at once, and writes it again: the answer says to
leave out `stack`, or to use a sum or a count. A stack of lines, or of a pivot with no columns, is refused in the same way; so
is a pivot with no values, whose chart would be empty, and `across: "values"` over a row field of text or booleans, or over
none or several, where no single value places the row.
What the user does to the pivot afterwards is drawn with the note.

### 4. What the answer says

`draw_board`'s answer says of which pivot the view is the chart, and how it is drawn. It repeats none of the figures: they are
the pivot's, told under the pivot (ADR-0761), and said twice they would cost twice.

What is out of sight ([ADR-0892](0892-the-answer-tells-the-ai-what-is-cut-or-out-of-sight.md)) says nothing of a
pivot's chart yet: that answer works a chart's names out from the Board, and a pivot's rows are known only once its report is computed.

### 5. What the user changed

The hidden series, the range and the axis's scale are the chart's part of the Board Diff, as any chart's (ADR-0272). A range
is a stretch of positions, and a position is a place in the report, so **a new layout of the pivot returns the chart to its
whole**. A Board drawn again keeps the range only where the pivot's layout and `across` are as they were.

### 6. Where it runs

The browser draws it, on React and on Blazor alike, over a Snapshot and over a pivot source held on a server. The chart has a
report source of its own over the pivot's source, as ADR-0752 section 9 asks. The C# reader checks the same Board in the same
words, and `ExBoard` has no reference to `ExPivot.Chart`: nothing in C# makes the chart.

## Rejected

- **`data` and `layout` written in the chart**, so that a Pivot Chart needs no pivot on the Board. The layout would be written
  twice where both stand, and could differ. It can be added if a chart with no table is wanted.
- **Aggregation in the Chart Spec.** It would be a second engine of sums beside the pivot's, with its own answers for blanks,
  errors and order.
- **A chart drawn with every pivot unasked.** The AI and the user decide what is on the page.

## Not decided

A click on a bar narrowing other views, as a pivot's cell does. The pivot beside it does that today.
