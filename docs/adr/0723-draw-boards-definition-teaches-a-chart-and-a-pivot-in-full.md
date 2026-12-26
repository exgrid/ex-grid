# `draw_board`'s definition teaches a chart and a pivot in full

*Decided 2026-12-22, inside the work the user asked for in
[ADR-0720](0720-an-ai-hands-a-board-its-data-by-value-or-by-name.md). The user chose `draw_board` as the one tool an
AI draws with (ADR-0720's note of 2026-12-22), and, for now, an AI that draws in the user's own application's chat
through function calling, the Board an ephemeral answer to a question. An AI there knows the family only by the tool
definitions the host hands it: it has no Docs Site, no `draw_chart`, and nothing it learnt in training. The user asked
whether the Board is built so that an AI knows how to use it. It was not, for two of its three views.*

## Context

`draw_board`'s JSON Schema described a grid in full, but a chart as one line, *"A Chart Spec, as draw_chart takes it,
each series' data naming an input"*, and a pivot's layout as one line of example,
`{"version": 1, "rows": [{"field": …}], …, "values": [{"field": …, "aggregation": "sum"}]}`. An AI given `draw_board`
alone could not know that a series has a `kind`, which five there are and what each means, that a dates axis can be
packed, that a level can carry an interval read from two columns, or that a pivot can be tabular, sort a field by a
value, or keep its top ten. It would guess, be refused, and guess again; or, worse, draw a line of an
`amountPerPeriod` as a `level`, which is accepted and looks plausible (spine rule 1).

The Chart Spec's schema (ADR-0320) exists only in C#, on `ChartSpec.Tool`; the Script Core has no `draw_chart` and no
copy of it. A pivot layout's JSON had no schema anywhere: its readers, C#'s `PivotLayoutJson` and the Script Core's
`readPivotLayoutJson`, are its definition.

The two copies of `draw_board`'s definition, `BoardSpec.Tool` and `boardSpecTool`, were kept equal by hand.

*(2026-12-24, [ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md): a chart
draws bars. The definition now names the `amount` kind and its `stack` where it said that a chart draws no bars, and
is about 600 characters longer for it. With the `change` kind, its `total` and its `sum`
([ADR-0751](0751-a-change-is-a-step-of-a-walk-from-one-total-to-the-next.md)) and the Down axis it is some 1,100 more. The
trial below is of the definition as it was.)*

## Decisions

- **`draw_board`'s schema describes a chart view and a pivot's layout in full.** A chart view is the Chart Spec of an
  axis and series: its `axis`, `series`, `interval`, `edges`, `colour` and `size` definitions are the Chart Spec's, word
  for word, under the schema's `$defs`, and the view's own description says what each series kind means, how a
  rate's and an amount's rows bound their intervals (the first row only opens one with `step` preceding, the last
  only closes one with `step` following), that a chart draws no bars, and that a Data Handle in the Chart Spec's
  words is a Board input here. A
  `surface` is left out, as a Board refuses one (ADR-0340). A pivot's layout is a schema of its own, written from its
  readers: its version, form, values axis, totals, the fields in filters, rows and columns with their sort, subtotals,
  hidden items, Label Filter and Value Filter (ADR-0641), and the values with their Aggregation, caption, Show Values
  As and number format, each enumeration in the readers' order. `toggledItems` is left out: it is what a person's
  clicks on +/− leave, never an instruction.
- **The definition's size is paid for, and was measured.** Written without spaces, as a host sends it, the schema
  grows from 3,859 to 13,774 characters, about 1,000 to 3,400 tokens on every turn that offers the tool. That is
  less than one table of 100 rows by value, the definition is the same on every turn, so a provider's prompt cache
  holds it, and it is the cost of one tool, where per-product tools (the option the user did not choose) would have
  paid for the Chart Spec and a pivot's layout as well as the Board. A smaller schema that leaves a chart's interval or
  a pivot's filters out would make what it leaves out unreachable to an AI that cannot be told it otherwise.
- **The schema refuses what a member alone shows wrong, and says the rest in words.** A kind, an Aggregation or a
  comparison that is not one of the family's, or a member of the wrong type, fails the schema, so a provider that holds
  a call to the schema refuses it before the host does. A rule between members (a version 2 for a filter, a second
  operand for `between` alone, a Value Filter never beside Hidden Items) is said in the member's description and
  refused by the reader with its path, as are what only the data can refuse (a column a Board does not declare, a
  value field counted past the last) and a number's spelling (`1.0` for an integer). The schema is narrower than the
  readers in one way: a member they pass over, and `toggledItems`, are not in it, as an AI has nothing to say with
  them. Checked when it was written, with a JSON Schema validator: every Board `tests/cases/board` accepts passes it,
  as do the layouts `tests/cases/pivot/layout-json.json` accepts but for those two, and the C# suites' Chart Specs.
- **One file holds each definition, and both packages are built from it** *(rewritten 2026-12-25, in the refactoring
  before 0.7.0)*. `packages/board/src/tools/` holds a JSON file for each of `draw_board`, `describe_data` (ADR-0720)
  and `read_sheet` (ADR-0805): its name, its description and its schema, as JSON. `@ex-grid/board` imports it and
  ExBoard embeds it as it is built, and each hands a host the schema as text, without spaces. The definitions of the
  Chart Spec that `draw_board` and `draw_chart` both say are a file of their own,
  `packages/shared/src/chart-spec-definitions.json`; the rest of `draw_chart`, which only C# hands out, is
  `dotnet/src/ExChart.Engine/Tools/draw-chart.json`. Both suites check that a tool is what its files write, and that a
  schema holds every definition it refers to and no other.
  Until then there were three copies: the TypeScript text, the C# text, and `tests/cases/board/tools.json`, which held
  the two to itself. None could move alone, but the definition had grown to some 71,000 characters, and each of the 69
  commits that had changed it was made in all three by hand, a chart's definition in `ChartSpec.cs` as well.
- *2026-12-26:* with the scales of a chart's vertical axes ([ADR-0964](0964-a-chart-definition-says-how-its-values-are-placed-and-a-chart-spec-asks-for-it.md)) and the 3D surface ([ADR-0965](0965-a-board-draws-a-surface-and-one-of-many-waits-for-the-selection-that-names-it.md)), `draw_board`'s definition is some
  91,800 characters. The surface's words are in the shared file now, and `draw_chart` reads them from there. With what an AI draws on a chart
  ([ADR-0966](0966-an-ai-draws-on-a-chart-and-is-told-what-the-user-drew.md)) it is some 94,000,
  and with what is new of a surface ([ADR-0967](0967-a-surfaces-colours-part-at-round-values-inside-its-faces-and-may-say-another-value-than-its-height.md) to 0969) some 97,800.

## How it was checked

A model that had never seen the family (Claude Haiku, in a session of its own) was given only the definitions of
`draw_board` and `describe_data`, `describe_data`'s answers for two handles, and one request: each month's total P&L
against a budget, the three desks with the biggest total P&L with months across, and the trades with losses in red.

- **With the definition as it was**, it wrote series of kinds `column` and `line`, a chart with no `version` and no
  `axis`, and a pivot filter `{"field": "desk", "top": 3, "by": {…}}` that no reader knows: refused at the first, and
  each answer would have shown it one guess at a time.
- **With the first draft of this definition**, it wrote the pivot right at once (version 2, a Value Filter for the top
  three, sorted by the value descending), but took a month's total for an `amountPerPeriod` without the row that
  closes its last interval, and was refused with the reason. That is why the chart's description says how such rows
  are read, and that there are no bars.
- **With this definition**, its call was accepted as written: the months as levels with a note that a chart draws no
  bars, the pivot tabular with the top three desks, and the P&L column toned `negative`.

*(2026-12-24)* Tried again with groups and computed columns in the definition, the same model captioned a pivot's value `Budget`,
over an input with a column `budget`. Excel has no such report and the engine throws for it (ADR-0060), so `draw_board` threw
too, and the model was told nothing it could act on. **What a pivot layout's reader leaves to the engine is now refused as the
Board is read, by its path**: a value's caption that is a column's name, another value's or empty; a field that stands in two
places; a sort or a Value Filter by a value the pivot does not have; a Label or Value Filter on a field of `filters`. The
definition says that a caption is never a column's name, and that `top` and `bottom` need their `basis`, which it had called
optional.

## Consequences

- A host that hands `draw_board` to its AI changes nothing: the definition it reads is longer.
- A change to the Chart Spec's schema is made in `chart-spec-definitions.json`, where both tools take it, with its Change
  Note (ADR-0320), and a change to a pivot layout's JSON is made in the Board's schema too.
- `draw_chart` stays as it is (ADR-0340), and still describes a surface.
- Not decided here: whether the Script Core ships `draw_chart`, and a sheet as a Board view, which would add its own
  definitions when it is decided.
