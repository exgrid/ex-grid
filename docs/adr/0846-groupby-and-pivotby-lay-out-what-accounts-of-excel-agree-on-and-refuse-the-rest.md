# GROUPBY and PIVOTBY lay out what accounts of Excel agree on, and refuse the rest

*(Decided on 2026-12-24 in building the newer functions, under
[ADR-0840](0840-functions-are-admitted-from-microsofts-documentation-and-refused-where-it-leaves-a-case-open.md) and
[ADR-0845](0845-a-lambda-is-a-value-a-formula-calls-and-what-microsofts-pages-leave-open-is-refused.md); not yet read by the
user.)*

*(2026-12-25, decided with the user: both are released before Excel is asked, though their layout is read from accounts of
Excel and not from Excel. The Docs Site and the Release Notes say that it may differ, and a difference found later is
corrected in the version after, which can move a cell another Formula reads.
[ADR-0208](0208-a-question-to-excel-is-asked-when-its-feature-is-built-and-a-check-by-hand-is-repeated-only-when-its-code-changes.md)'s
note of that day says how the cases are released.)*

## Context

`GROUPBY` and `PIVOTBY` answer a small report: labels, totals, and sometimes a header. Microsoft's pages give the arguments in
words and the report in pictures only, which were not at hand. Where a total stands and what is written beside it is part of
the answer: other Formulas read it.

## Decision

**The layout is taken from published accounts of Excel, where they agree and none contradicts Microsoft's page.** They are
Exceljet, Ablebits, Trump Excel, Spreadsheet Planet, XelPlus and Contextures, read on 2026-12-24.

- Groups stand in ascending order, a label on every row of its group.
- The last row is `Total`. Where each group of the first field is totalled too (`total_depth` 2), that row holds the group's
  name with the next label blank, and the last is `Grand Total`. A negative depth puts them first.
- A total is the function's answer for all the values, not a total of the totals.
- `PIVOTBY`'s first row holds the columns' labels, blank over the row labels. A crossing with no rows is blank.
- Several functions, `HSTACK(SUM,COUNT)`, stand side by side under their names, a header row that is there whatever
  `field_headers` says.

A blank here is empty text.

**A header is found as Microsoft's page says**, from the values: text first and a number second.

**A function of two arguments is given the whole beside the part.** `PERCENTOF` is one, and a `LAMBDA` of two parameters.

**Refused, until Excel is asked:**

- **Two row fields or more and no `total_depth`.** Microsoft's page says each group is then totalled where possible. Exceljet
  and the Journal of Accountancy show the grand total alone. The figures would be right in either, but not in the same cells.
- `field_headers` 2: one account names the headers Excel makes up, and only as what they usually are.
- Two row fields ordered by a total. Accounts fit both ordering the first field's groups by their totals and leaving them.
- Three row fields with their groups totalled; `field_relationship` 1 with groups totalled.
- A label that is blank, an Error Value, or the same as another but for its capitals.
- No row left by the filter: one account says `#VALUE!`, and `FILTER` gives `#CALC!`.
- Several functions over several columns of values, or with the table's header shown, or a `LAMBDA` among them.
- In `PIVOTBY`, headers shown, more than one column field or column of values, and a part of a parent's total.

**Taken without an account**, and asked in `ExcelCases/grouping.json`: groups whose totals tie stand in their labels' order,
and `field_relationship` 1 orders by the field named and then by the others.

## Considered options

- **Leaving both out until Windows has been asked.** The layouts above are reported alike by several people who show Excel's
  own output, and the cases are asked before a release candidate in any event (ADR-0208).
- **Following Microsoft's page for a depth left out.** Two accounts show Excel doing otherwise.
- **A layout of ExSheet's own for the refused cases.** It would look right and be read by the wrong cells once Excel opens
  the file.
