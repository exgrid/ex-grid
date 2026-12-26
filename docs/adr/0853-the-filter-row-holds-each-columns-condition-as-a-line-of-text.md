# The Filter Row holds each column's condition as a line of text

*Decided on 2026-12-24, in the project thread "Strengthen ExGrid's editors and search", as the second half of item 28 of
the gap analysis. The condition is ADR-0009's and ADR-0023's; what is added is a second place to write it.*

## Context

Filtering a column takes four actions: open the menu, choose an operator, type, press OK. For "Notional over a million" typed twenty times a day that
is slow, and a filtered column says that it is filtered and not by what.

## Decision

### 1. One condition, two places

`showFilterRow` stands a row of fields under the header. Each holds its column's condition, the very `FilterSpec` the column menu makes, and
neither place keeps one of its own. A condition set in the menu, by the Consumer or by a view brought back is shown in the field.

### 2. The text

| Typed | Condition |
|---|---|
| `rat` | contains, on a text column; equals, on any other |
| `=x`, `<>x` | equals, does not equal |
| `x*`, `*x`, `<>*x*` | begins with, ends with, does not contain |
| `>x`, `>=x`, `<x`, `<=x` | the comparisons, on numbers and dates |
| `=`, `<>` alone | is blank, is not blank |

The signs and the star are Excel's. On a text column `>` is a character like any other, since the grid has no order of texts to filter by. The value is read by
the reading the menu's fields have (ADR-0023): the culture's numbers, ISO's dates or the culture's order, and a text that reads two ways is refused.

**A day on a column of dates and times is the whole day.** `2026-12-24` would otherwise equal midnight alone and answer almost nothing,
and `<=2026-12-24` would leave the day itself out. It is written as two bounds, of clauses the model already has. A column of instants asks for the
offset as it does in the menu, since which day an instant falls on depends on it.

A boolean's field is a choice of its two values, as the column displays them.

### 3. A text is shown only where it reads back

The field shows a condition as the text that, read again, gives that same condition; each candidate is tried against the reading. Where none does (a list of
values, two conditions, a text that begins with a sign), the field **says** the condition and is read-only: a press or Enter opens the column's menu, and
Delete clears it. Showing the nearest text was rejected: a user who then pressed Enter would have changed the filter.

What the user typed stands as they typed it while it reads as the condition in force: `>=100,000` is not rewritten.

### 4. When it asks

As the Search Box does (ADR-0852): when typing has rested, and at once on Enter, on Tab, on ↓ and as the field is left. A text that reads as no condition is
marked `aria-invalid` with the reason as its title, and Enter says the reason in the live region. The condition in force stays in force, and as the field is
left it is shown again: a text that filters nothing must not stand over rows as if it did.

### 5. Its place

It is as high as the header row, off the declared height, and held under the header by `position: sticky`. It is an element beside the header and not a
tier of it, so nothing of a header's press, drag or click is asked about it. In the accessibility tree it is a row of the grid after the header's.

Its fields are not tab stops, as nothing else in the header is (ADR-0080): `Alt+↓` on a cell reaches the same condition in the menu. Once in the row,
Tab goes to the next column's field, brought into view first, and past the last to the grid. The field that holds the keyboard is kept in the document
while its column is scrolled out of the painted ones, because the next key typed would otherwise be the grid's and open an edit.

## Rejected

- **An operator button in each field**, as AG Grid's and MUI X's rows have. It takes a third of a narrow column, and the signs say the same in one key. The menu
  names every operator for a user who does not know the signs.
- **Two conditions in a line** (`>5 and <10`). "and" is a word of one language, and a text column may hold it.

## Consequences

`FL-23` to `FL-30` in `docs/definition-of-done.md`. Rows painted before the header gained or lost a row are now given their new `aria-rowindex`; before this they kept the
old one when `hideHeader` or the Header Groups changed under them.
