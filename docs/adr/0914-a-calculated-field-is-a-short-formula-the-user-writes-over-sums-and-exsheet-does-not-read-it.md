# A calculated field is a short formula the user writes over sums, and ExSheet does not read it

*Decided with the user, 2026-12-25. ADR-0059 left calculated fields for later, with the reason that a formula language is
ExSheet's. Three shapes were put to the user: a small formula of ExPivot's own, ExSheet's engine inside ExPivot, and arithmetic
declared by the application only. The user chose the first.*

A margin is profit over revenue. An application can declare it (ADR-0888); a user looking at a report wants to write it. Excel has
them write `=Profit/Revenue` under a name, and the name then stands in the field list as a field that goes to Values.

## What a user writes

**The layout carries `calculatedFields`, a list of `{ name, formula }`.** The formula is text that begins with `=`:

- numbers, a trailing `%`, `+ - * / ^`, a sign, parentheses, and the comparisons `= <> < <= > >=`, in Excel's order of precedence:
  a sign before `%`, before `^`, before `* /`, before `+ -`, before a comparison, each taken from the left;
- a field by its name. A name of letters, digits, `_` and `.` that begins with no digit is written as it is; any other stands in single
  quotes, `'Unit price'`, a quote inside written twice, as Excel writes one;
- `IF`, `AND`, `OR`, `NOT`, `IFERROR`, `ROUND`, `ROUNDUP`, `ROUNDDOWN`, `INT`, `ABS`, `MIN`, `MAX`, `SUM`, `SQRT`, `POWER`, `LN` and
  `EXP`, in capitals or not.

**What cannot be read is refused by name and by place**: a function outside the list says which function, a field that is not there says
which field, and anything else says the character it stands at. A cell reference, text in double quotes and `&` are among what cannot
be read: a pivot has no cells, and a Value Field shows a number.

*Rejected: ExSheet's engine.* It has the whole language, and would be a dependency of every pivot for sixteen functions. Most of the
rest takes ranges, dates or text, which a sum does not have, and Excel refuses there what needs a reference. `ExPivot` would depend
on `ExSheet`, which ADR-0019's directions do not allow, and a server's source would carry it too.

*Rejected: the Computed Column's reader (ADR-0802).* It computes each row, and its total follows from the formula's shape. This
computes no row, only over sums, so its answer at a total is another one; and it writes `[@name]`, which is a table's row. The two are
not one language spelt twice: `[@pnl]/[@units]` and `=pnl/units` say on sight which of them is meant.

## What it computes

**A field's name is the sum of that field over the cell's own records**, whichever Aggregation the field has elsewhere in the report.
This is Excel's rule. Every cell, subtotal and grand total computes the formula over its own sums: a margin's grand total is the whole
profit over the whole revenue, and `=Price*Units` is the sum of the prices times the sum of the units, which is not the revenue. The
panel says so under the formula, since that is where the wrong figure would be written.

**The text is read into ADR-0888's expression**, as that record foresaw, and nothing else in the engine knows a formula from a Custom
Aggregation. So a source is asked for sums only and no server changes; sums stay exact; a cell in which every field read is empty is
empty, and an empty field counts as 0 beside one that is not; an error is the answer; and Show Values As, filters, sorting, Show
Details, Change Highlights, Conditional Formats and charts take the figure as they take any other.

**The expression gains what the formula needs**, and an application may write it too:

- `equal`, `notEqual`, `less`, `lessOrEqual`, `greater`, `greaterOrEqual` of two, `and` and `or` of two or more, `not` of one: each
  answers 1 or 0, and any number but 0 is true. Two decimals are compared exactly.
- `if` of three: the second where the first is true, the third otherwise. An error in the one not taken is not the answer.
- `ifError` of two: the second where the first is an error.
- `round`, `roundUp`, `roundDown` of a number and its places, from -28 to 28, and `int` of one. A half rounds away from 0, as Excel's does. A
  decimal is rounded exactly; a double is first read at the 15 digits Excel holds, so 2.675 rounds to 2.68 and not to 2.67.

A formula may read another calculated field: its formula stands in its place. Fields that read each other in a ring are refused by
name, and so is one that comes to over 1,000 parts, or nests over 32 deep.

## Where it stands

- **In Values only.** It has no Items, so Rows, Columns and Filters refuse it, by name.
- **Summarised by Sum and by nothing else**, captioned *Sum of Margin*. Excel offers the other Aggregations and computes the same
  figure under each, so a Value Field reads *Average of Margin* and shows what is none. Here a layout that says another is refused, and Value
  Field Settings… lists Sum alone.
- **Its name** is on one line, and is no field's name or caption, no group's, and no other calculated field's, whatever the case.
- **The layout holds fields' names, and the panel shows their captions.** A formula saved under one language reads the same fields
  under another.
- A layout with one is **version 9** of the layout's JSON, and so is one whose Custom Aggregation uses an operation above; any other is
  written as before.

## What the user sees

**Calculated Field…** stands in the field list, beside the fields, in every Pivot Chrome. Its panel lists the ones there are, and has a
name, a formula, and the fields to put into it with a press. The panel's changes are kept until OK, which takes what is
typed and not yet added too; Cancel drops them. Add adds one and places it in Values; Modify changes a formula; Delete
takes one away with the Value Fields that show it. One that another formula reads is not deleted, and the panel names the other.

An application that wants none says `showCalculatedFields` false (`ShowCalculatedFields`): the panel is then not offered, and a layout
that has calculated fields still shows them.

`draw_board` takes `calculatedFields` in a pivot's layout. Excel's own PivotTable has calculated fields; writing them there is ADR-0887's
next step, and until it is made the export refuses such a report by the field's name, and never writes the figures as though they were a
source's.

## What it leaves out

- **Calculated items**, a formula over the Items of one field. Excel counts them again in every total, which is a figure that looks right and
  is not (spine rule 1).
- **A formula over another Aggregation**, `MAX(price)` over the records: `MAX` here is of the sums it is given, as in Excel. An
  application declares that one (ADR-0888).
- **Renaming one.** Excel does not; the user adds another and deletes the first.
