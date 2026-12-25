# The View State travels as JSON through an entry point of ExGrid's own, each operand with its type

*(Decided with the user on 2026-10-11, when the tests written for the Definition of Done's FN-13 and
ST-4 found that the View State does not round-trip. It amends
[ADR-0002](./0002-filters-are-a-serializable-model-not-linq-expressions.md) and
[ADR-0016](./0016-column-width-and-overflow.md)'s "Auto widths are not persisted".)*

FN-13 asks that sort and filter travel as a serialisable structured model, and that a `GridQuery`
round-trips through `System.Text.Json` equal. ST-4 asks the same of the whole View State — widths,
order, pinned count, sort, filter — with an Auto width kept as the intent, never as the pixels it
resolved to. Their purpose is ordinary: a user narrows a blotter to "amount over 1,000,000, this
month", widens two columns and sorts by date, and the application keeps that view for the next
visit, or sends the query to its own server.

Written as tests, neither holds:

- **A filter operand loses its type.** An operand is typed `object`. Written by `System.Text.Json` it
  becomes a JSON number or string, and read back it is a `JsonElement`, not the `decimal`, date or
  `bool` it was. It compares equal to nothing, and a filter restored that way cannot be applied.
- **`ColumnWidth` has no JSON form.** A converter written for it was internal, so a Consumer's
  source-generated `JsonSerializerContext` could not reach it (SYSLIB1220).
- **`RowRange`** read back as no rows at 0; it gained a `[JsonConstructor]` and now reads back through
  its own checks.

A saved view is a format users' data is kept in. Once it ships, changing it breaks what they saved.

## The decision

- **ExGrid has an entry point of its own for the View State's JSON**, as ExPivot's `PivotReportJson`
  is for a report: public static methods that write a View State, or a `GridQuery` alone, to JSON and
  read it back. Inside, an internal source-generated `JsonSerializerContext` does the work, so a
  Consumer needs no options, no converters and no context of their own, and the form is the same
  under reflection and trimming.
- **The View State is one value**, so that one call saves a view and one restores it: the sort, the
  filters, and per column — named by its key — its width, its order and whether it is pinned. Its
  names are chosen in the change that builds it, reviewed with it, and public by
  [ADR-0201](./0201-the-public-surface-is-what-consumers-chromes-and-the-sibling-products-use.md)'s
  rule (a Consumer uses it).
- **Each operand carries its type**: a tag naming one of the operand types the filter model admits
  ([ADR-0023](./0023-filter-and-sort-semantics-of-the-reference-implementation.md)), and its value
  written in the invariant culture. A `decimal` is written as its exact digits in a string, never as a
  JSON number, so that money survives a reader that would parse a number as a `double`. A date keeps
  its kind; a `DateTimeOffset` keeps its offset.
- **A width is `"Auto"` or a number of pixels.** An Auto column is stored as the intent, as ADR-0016
  decided, never as the width it resolved to.
- **Anything else is refused by name**: an unknown tag, a value that does not parse as its tag's type,
  a width that is neither form, a column key the grid does not have. Reading never guesses a type and
  never drops a part it does not understand (principle 1). What a refusal names is stated in the
  entry point's documentation.
- **The form is versioned from its first release.** The JSON carries a version, and a later version
  that changes the form reads the earlier ones or refuses them by name.

## Considered options

- **Public converters, for a Consumer to put into their own options or context.** It lets a Consumer
  mix the View State into a document of their own, but every Consumer must wire it, and one that
  forgets gets `JsonElement`s back — the quiet failure the tests found.
- **Leave operands untyped, and let the Consumer convert them by the column's type.** It would relax
  FN-13 and ST-4 ("round-trips equal"), and every Consumer would write the same conversion, some of
  them wrongly.

## Consequences

- ADR-0002 and ADR-0016 carry dated notes pointing here.
- FN-13 and ST-4 are verified through the entry point; the held tests on `claude/criteria-tests-held`
  land with it, together with the Docs Site's paragraph on keeping a view, which now names the entry
  point.
- The entry point and the View State's type are added to the public surface and its baseline
  (ADR-0201).
- `CONTEXT.md`'s **View State** gains a line naming the entry point.

## As built *(2026-10-11)*

- **"Round-trips equal" is held as a Consumer reads it, by `==`.** `GridViewState` and `GridQuery`
  compare by what they hold — the same columns and sort levels in order, and the same filter, each
  operand of the same type and value — not by which lists hold it. A record's own equality compared
  the lists by reference, so a value read back was never equal to the one written, and a view the user
  had not changed always looked changed.
- **Handing a `GridViewState`, `ColumnViewState` or `ColumnWidth` to `System.Text.Json` directly is
  refused by name.** Each carries an internal converter that throws `NotSupportedException` naming
  this entry point. In a Consumer's own source-generated context, SYSLIB1220 now warns of that
  converter at build time, which is the intended outcome: the warning that showed a public type could
  not be serialised that way is now the one that says it must not be.
- **Writing refuses what reading would refuse.** A sort level or filter key with no column name, a
  null part, or a value outside its enum is refused on the way out with the part named, so nothing is
  written that cannot be read back.

## Note *(2026-12-22)*: what a part means, read against the columns, and the view on screen written in TypeScript

*Found while preparing a View State that an AI may write (the project thread "Add a View State schema for AI
agents"); additive, so no behaviour a Consumer relies on changes.*

- **The reader may be told the columns themselves.** Told only names, it checks names: it took `Contains` on a
  number column, a `String` operand on a date column, `GreaterThan` with no operand, a sort on an Action Column.
  The source then refused the query, or the condition matched nothing, after the view had been restored: a view
  that looks restored and is not (principle 1). Told the grid's columns (`GridViewStateJson.Read<TRow>(json,
  IEnumerable<GridColumn<TRow>>)`; in TypeScript the same `read`, given `GridColumn`s), it also refuses, by the
  part and in one sentence: a sort or a filter on a column that carries no value
  ([ADR-0020](./0020-action-and-template-columns.md)), a column sorted twice, an operator the column's type does
  not offer ([ADR-0023](./0023-filter-and-sort-semantics-of-the-reference-implementation.md)'s table), a
  comparison or a text match without its `value`, `In` without its `values`, `IsBlank` and `IsNotBlank` with
  either, and an operand not of the column's type (a number column takes any number type; a date column only its
  own date type). The form does not change; told names alone, the reader reads as before.
  `tests/cases/view-state/read-declared.json` holds both platforms to it.
- **A filter set in a grid could not be written in TypeScript.** A source holds a condition's operands as the
  values its engine compares (a `number`, a Temporal date), and the writer takes only typed operands, so
  `GridViewStateJson.write` threw on any filter the user had set; the Docs Site's "Save and restore a view" Example
  in React threw on Save after the filter its text asks for. `@ex-grid/core` had `engineFilterOf` one way and nothing
  the other (`@ex-grid/board` kept a private one). It gains `taggedFilterOf`, the inverse: a text operand a
  `String`, a boolean a `Boolean`, a number the `Decimal` its shortest text names (a `Double` where that text has
  more significant digits than a grid compares a Decimal at), a `bigint` an `Int64`, and a date its column's date
  type, an instant at its own offset or at +00:00. The C# core needs none: its source holds typed values already.

*(2026-12-24, [ADR-0852](0852-a-search-is-a-part-of-the-filter-that-looks-across-the-columns-shown.md): a document whose Filter holds a
Search is written as version 2, and any other as version 1 as before. Both are read.)*
