# A Custom Aggregation is arithmetic over Aggregations, carried in the layout as data

*Asked for by the user, 2026-12-24: item 55 of the enhancement list, aggregations of the application's own, a weighted average
among them.*

An average price is revenue over units. No Aggregation says it: the Average of a price column weighs a small order as a large
one, and an average of averages is wrong at every total. Such a figure is made of Aggregations the pivot already computes,
combined once per cell.

## It is data, not a function

**A Value Field may carry `customAggregation`, `{ name, expression }`, in place of its Aggregation.** The expression is a number;
an Aggregation of the Value Field's own field, by its name (`"max"`); one of a named field (`{"sum": "Units"}`); or a call over
expressions: `add` and `multiply`, `largest` and `smallest` of two or more, `subtract`, `divide` and `power` of two, `abs`, `sqrt`,
`ln` and `exp` of one. C# writes it with operators, `PivotExpression.Sum("Revenue") / PivotExpression.Sum("Units")`.

*Rejected: a function of the application's, over a cell's records or its figures*, as other grids take one. Under Blazor each total
would be a call across the circuit, thousands for one report. It could not be written into a saved layout (ADR-0059), run by a
server's source (ADR-0066), be the same in both engines, or be sent by an AI (ADR-0340). Each of those would then show another
figure, or none, without saying why.

*Rejected: a formula as text.* A text needs a grammar, names with quotes, and errors with positions; that is the design of a
calculated field the user types, which is its own decision. This is what an application writes in code, and an expression as text
could be read into this one.

**The layout carries the whole of it, never a name looked up in a list.** A report saved last year shows last year's calculation,
and a list that has changed since cannot change its figures unsaid (spine rule 1). A layout with one is version 7 of the layout's
JSON; one without is written as before.

## What it computes

- **Every cell, subtotal and grand total evaluates it over its own records' Aggregations**, never over the figures below it. A source
  is asked for the parts of the fields it reads, which every source answers already: the question and the answer do not change, and
  a server needs no new code. A source that does not answer an Aggregation it reads is not asked, and the user is told which.
- **A cell in which every Aggregation read is empty is empty.** In any other, an empty one counts as 0, as a blank cell does in an
  Excel formula, except in `largest` and `smallest`, which skip it as `MAX` and `MIN` do.
- **An error is the answer**, the first from the left. Dividing by 0 is `#DIV/0!`; a result that is no finite number is `#NUM!`.
- **Sums stay exact.** `add`, `subtract`, `multiply` and `abs` of decimals are decimals while one holds the result; `divide`, `power`,
  `sqrt`, `ln` and `exp` are doubles, as the Average is (ADR-0060).
- **Its caption** is `Range of Price` where it reads its own field unnamed, and its name alone where every field is named: *Average
  price of Revenue* would name one of its two fields as though it were the only one.
- Show Values As, Value Filters, Top 10, order by value, Show Details and Change Highlights take its figure as they take any other.
  A Sibling Window (ADR-0370) is not asked for in its order, since a server orders by Aggregations it knows; the client orders.

An expression nests at most 32 deep and reads at least one Aggregation. What cannot be read is refused where it is handed in, by
name.

## What the user sees

**`customAggregations` (`CustomAggregations`) lists those Value Field Settings… offers, after Excel's own.** An entry may name the
fields it is offered on, and a number format the Value Field takes on choosing it, unless the user has typed one. The list is what
may be chosen, never what is needed to read a layout: one the layout carries and the list lacks stays listed and chosen, and beside
another of the same name it reads *(as saved)*. Two of one name are refused.

A Pivot Chrome's Value Field Settings… slot reads the choices as before; a choice's value is the Aggregation's name, `custom:` and the
name, or `held`.

`draw_board` takes `customAggregation` in a pivot's values, and the answer says its name (ADR-0880's place for Distinct Count).

## What it leaves out

- **Arithmetic on each record**, the sum of price times units: a field the application declares on the source, computed once per
  record where the records are.
- **A percentile**: it needs a cell's distinct values, which Median has (ADR-0880) and Level Aggregates do not send. It would be an
  Aggregation, not arithmetic over them.
- **A calculation the user writes on the screen**: Excel's Calculated Field, which waits for its own decision. *(2026-12-25: it is ADR-0914's, a formula read into this
  record's expression. For it the expression gained comparisons, `and`, `or`, `not`, `if`, `ifError`, `round`, `roundUp`, `roundDown` and
  `int`, which an application may write too; a layout that uses one is version 9.)*
