# A leaf carries a Tally, so Distinct Count and Median are right at every total

*Asked for by the user, 2026-12-24: the enhancement list's ExPivot items, one pull request each, this one first ("count
customers, not orders").*

ExPivot had Excel's eleven Aggregations. Each is computed from parts that combine: two groups' sums add up to their
total's. Neither a distinct count nor a median does. Two regions with 40 customers each may have 40 between them or 80,
and no arithmetic on the two medians gives the median of both.

## 1. The part that combines is the Tally

**A leaf carries its Tally: the distinct values among its records, and how many records carry each.** Two Tallies merge by
adding the counts of the values they share, so every subtotal and grand total is computed from its own records' values,
as [ADR-0060](./0060-the-pivot-engine-answers-as-excels-pivottable-and-is-the-reference.md) asks of every Aggregation, and
never from the figures below it.

There are two, because the Aggregations ask for two things:

- **`itemTally`**, of the field's Items, for **Distinct Count**. Two values are one where the report would show one Item:
  text ignoring case, numbers by value.
- **`numberTally`**, of the numbers, for **Median**. A date and a Boolean are Items and not numbers (ADR-0060).

A Question names them as it names the other parts, so a report that uses neither Aggregation carries neither.

*Considered: answering these two from the records again for each total.* A server would have to be asked once for every
combination of totals, where one answer now lays out every form (ADR-0066). *Considered: an estimate such as
HyperLogLog.* It is small, and it is wrong by a little without saying so: the spine's first rule.

The two are ExPivot's own. The eleven of `@ex-grid/data`, which ExSheet and ExGrid's summaries share, stay as they were.

## 2. What the cells say

| Aggregation | Over the values | Records, but no value | Some value, none numeric |
|---|---|---|---|
| **Distinct Count** | how many different Items, Blank not counted | blank | the count |
| **Median** | the middle number, or the average of the two in the middle | blank | `#NUM!` |

- **Blank is not counted.** Excel offers Distinct Count on a PivotTable of the Data Model alone, and there a Blank is one
  more value. ExPivot differs on purpose: Count leaves Blank out, and a customer nobody recorded is not a customer.
- **A median stays exact.** The average of two decimals is a decimal. It is a `double` when either is, or when the sum
  outgrows a decimal. With no number it is `#NUM!`, as Excel's `MEDIAN` is.
- **A non-finite number** makes a median `#NUM!`, as it does a sum. In a Distinct Count every one of them is the one Item
  `#NUM!`.

## 3. Across to a server

Leaf Aggregates carry the Tallies, each value written once for the whole answer and each leaf naming its own by place.
**A Tally whose counts are not the leaf's own count of values is refused**, by the builder and by the reader.

**Level Aggregates carry the figure in the Tally's place** (`distinctCount`, `median`). Such an answer holds each group
shown and is never added up, so the Tally would be sent for nothing, and a database can answer the figure itself
(`COUNT(DISTINCT …)`). The check against the groups below reads what must hold: a distinct count is no less than its
largest group's and no more than their sum, and a median is between the least and the greatest of theirs.

## 4. Live data

A leaf that a Change Batch touches in a local source is computed again from its records. A server's batch is folded into
the Tally held: a count goes down for a record lost, and the value goes with its last one. A value lost that the leaf did
not hold means the two disagree, and the Question is asked again.

## Consequences

- **A field in which nearly every record differs makes a large answer**: its Tally is as long as the records are many.
  Counting an order number costs what sending the order numbers costs. The Docs Site says so. A source may leave the two
  out of its features, and the user is then not offered them.
- A source whose features are "all" now claims the two.
- `draw_board`'s schema names them.
- New term: **Tally**. Definition of Done: PV-78 to PV-80. Excel's own Distinct Count is reading 65 of
  `docs/specs/expivot/excel-behaviours.md`.
