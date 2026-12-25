# A field is filtered by its labels and by its values, and the engine says what that hides

*Decided with the user, 2026-12-15, in the project thread "Finish ExPivot later rows and Excel output". This
takes the row "Label filters, value filters, Top 10" out of
[ADR-0059](./0059-expivot-is-a-pivot-table-drawn-by-exgrid-as-its-consumer.md)'s Later column. Section 3,
who evaluates a filter, was put to the user as a choice (the engine, each Pivot Source, or label filters
alone with the rest left Later), and the user chose **the engine**. The rest of this text is what "as
Excel" ([ADR-0060](./0060-the-pivot-engine-answers-as-excels-pivottable-and-is-the-reference.md)) asks,
written down before the build.*

[ADR-0060](./0060-the-pivot-engine-answers-as-excels-pivottable-and-is-the-reference.md) decided that a field holds its
**Hidden Items**, the ones the user unticked, and that a record carrying one is left out of every cell and
every total. Excel has two more ways to say which Items a row or column field shows: by a comparison on
the Item's label, and by a comparison on a Value Field's figure at the Item, of which Top 10 is one. Only
"Later" was decided about them.

## 1. What a field can carry

A **Field Placement** in Rows or Columns gains two settings beside its Hidden Items. A field in Filters
takes neither, as in Excel, where a report filter is a list of Items and nothing else.

- **A Label Filter**: one comparison and its operand, or two operands for *between*. The comparisons are
  Excel's fourteen: equals, does not equal, begins with, does not begin with, ends with, does not end
  with, contains, does not contain, greater than, greater than or equal to, less than, less than or equal
  to, between, not between.
- **A Value Filter**: a Value Field of the layout, by its index, and either a comparison with one or two
  numbers (equals, does not equal, greater than, greater than or equal to, less than, less than or equal
  to, between, not between) or a **Top 10**: top or bottom, a count, and whether the count is of Items,
  of a percentage of the total, or of a sum to reach.

**A field carries one of the three at a time**, as Excel's default has it ("Allow multiple filters per
field" is off): setting a Label Filter clears the field's Hidden Items and its Value Filter, and so on
round. Excel's option that lets them stand together is **Later**. *(2026-12-24: built as
[ADR-0882](./0882-a-field-of-dates-is-filtered-by-its-days-and-a-field-may-carry-several-filters.md) decides, off unless the
layout says `multipleFilters`.)* The layout's JSON writes each as a
property of the placement, absent when the field has none, so a layout saved before this ADR reads as it
did. **A layout that carries a filter is written as version 2**, and one that carries none still as
version 1: a reader from before this ADR then refuses a filtered layout by its version, rather than
reading it and showing the report unfiltered. A version 1 document that carries a filter is refused.
Moving a filtered field into Filters drops its filter, as Excel does.

A Value Filter whose Value Field leaves the layout is removed with it, by the same edit that removes the
field, as a sort by that Value Field already is.

## 2. What a filter hides

Both hide **Items**, and a hidden Item behaves as ADR-0060's Hidden Item does: its records are out of
every cell, every subtotal and every grand total. Nothing else in a report is new.

- **A Label Filter reads the label the report shows**, under the report's locale, ignoring case. `?`
  stands for one character and `*` for any run in equals, begins with, ends with and contains and their
  negations; `~` before either takes it literally. The four ordering comparisons and the two betweens
  order an Item against the operand as the field's ascending order by label would
  (ADR-0060): a number against a number by value, otherwise by the locale's text order. `(blank)` passes
  no comparison but a negation.
- **A Value Filter reads the Value Field's aggregate at the Item's total**: across the other axis's
  grand total, under the Report Filters, the Hidden Items and the Label Filters of every field, and
  before any Show Values As. For a field that is not the outermost of its axis the Item is judged once
  under each parent, so Top 3 of Country under Region shows three countries in every region. An Item
  hidden under one parent and shown under another is why what a Value Filter hides is a list of
  **Item paths**, not of Items.
- **Top 10 counts ties in**: when the last place is shared, every Item sharing it is shown. By percentage
  and by sum, Items are taken in order until the figure is reached, the one that reaches it included.
- **Filters of several fields apply outermost first**, each on what the ones before it left.
- **A filter that hides every Item is not refused.** Unlike unticking every Item, which the user sees
  happen in a list, a comparison can leave nothing by the data's own movement; the report is then empty
  and its filter still shows as set, which is what Excel does.

Each of these is a reading of Excel, added to `docs/specs/expivot/excel-behaviours.md` and settled
beside Excel on Windows as the others are (ADR-0208).

## 3. The engine evaluates, and a Pivot Source only leaves out

**The meaning of a filter stays in the engine** (the spine's fourth principle, and its first: a source of
a Consumer's own that read "contains" or a tie its own way would be quietly wrong).

- **A Label Filter is resolved to Hidden Items before the question is asked**: the engine first asks
  the source for the field alone on Rows, under the layout's Report Filters and nothing else, judges
  each Item's label in that answer, and asks the report's question with the failing Items hidden. The
  report's answer must carry the Source Version the first answer carried; when the source moved between
  the two, the engine judges again, and after three moves it refuses rather than show a report judged on
  other data. **The Pivot Source's contract does not change for it.** The report's metadata says which
  Items the filter hid (`filteredItems`), so a drill-through leaves out the same records.
  *(Built 2026-12-15. The draft read the Items with `items`; that needs a Source Version the first
  question does not yet have, and pages, so the first question asks for the field instead.)*
- **A Value Filter is resolved by a question of its own**: the engine first asks for the field's level
  alone on its axis, the other axis at its grand total, judges each Item path, and then asks the report's
  question with the failing paths left out. **The question gains `hiddenPaths`**: for a field, a list of
  Item paths whose records are left out. This is the one addition to the contract of
  [ADR-0066](./0066-expivot-asks-a-pivot-source-and-a-server-answers-with-leaf-aggregates.md): a source
  excludes records; it never compares.
- **A source that cannot leave paths out says so** in its features, and a layout with a Value Filter is
  refused against it by name. It is never answered without the filter.
- Both languages' engines do this (`packages/pivot-engine`, `dotnet/src/ExPivot.Engine`), held by shared
  cases; the Record source, Fetch and the demo's SQL source each learn `hiddenPaths`.
  *(Built 2026-12-16. The outermost field of an axis needs no path: its failing Items are its Hidden
  Items, which every source already takes, so only a Value Filter on an inner field reaches a source as
  `hiddenPaths`, and only that is refused, naming the field, by a source whose features do not say
  `excludesPaths`. The Record and Snapshot sources say it, in both languages, and the Blazor crossing
  carries it; a fetching source says what its Consumer's features say. The demo's SQL source was left
  without it, so it refuses an inner field's Value Filter, which the refusal path then shows.)*

What this costs, said plainly: a Value Filter is two round trips to a remote source, and a Label Filter
on a field of very many Items sends a long list of hidden keys. A bound on that list, and the refusal
past it, is decided when it is measured.

**The option not taken**: the question carries the filter itself and each source evaluates it. One round
trip, and a SQL source can use `HAVING` and a window function; but every source, a Consumer's included,
then holds Excel's rules for wildcards, ties and labels under a locale, and nothing but shared cases
stops one from differing.

## 4. Where the user sets it

On the menu a placed field already has, where **Filter…** stands (ADR-0061): **Label Filters…** and
**Value Filters…** each open a panel in the menu's place, and **Clear Filter** removes whichever the
field carries. A Chrome renders the panels and calls back; the Built-in Chrome, MudBlazor, Mantine and
MUI each have them. The dropdown on the report's own headers stays Later, waiting for its own ADR.

A field that carries any of the three shows the filter mark the Field List already shows for Hidden
Items.

## 5. What stays Later

- ~~Excel's Date Filters (this week, last quarter, and the rest), which need a clock.~~ Decided by ADR-0882, 2026-12-24.
- ~~"Allow multiple filters per field".~~ Decided by ADR-0882, 2026-12-24.
- The dropdown on the report's headers.

## Consequences

- A layout can now make a report whose Items change with the data without the layout changing; the
  Report Version already moves with the Source Version, so nothing new is needed for that.
- A Consumer's own Pivot Source built before this ADR answers every layout it answered, and refuses a
  Value Filter on an inner field until it learns `hiddenPaths` (a Value Filter on an outermost field
  reaches it as Hidden Items).
