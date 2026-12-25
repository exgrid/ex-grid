# A layout groups a field, and the source sorts its records into the groups

*Asked for by the user, 2026-12-24: every row left in
[ADR-0059](./0059-expivot-is-a-pivot-table-drawn-by-exgrid-as-its-consumer.md)'s Later column, one pull request
each, this one fourth.*

Excel's Group… turns a field of numbers into ranges and a field of dates into years, quarters, months and smaller parts,
from the report, without a change to the data. ADR-0060 gave the common case, a field the Consumer declares as a **date
part**, and left the command Later. These are its rules. They follow Excel's PivotTable; what no run has read yet is
listed as readings 57 to 64 of `docs/specs/expivot/excel-behaviours.md`. Grouping Items picked by hand (Group
Selection) was never in ADR-0059's row, and is not here.

## 1. The layout carries the groups

`Groups` / `groups` is a list of **Field Groups**. Each names the field it groups, a name of its own, and either

- **ranges of numbers**: a width, and optionally where the first range starts and where the last one ends; or
- **a date unit**: year, quarter, month, day, hour, minute or second, with optionally a number of days (7 for weeks), and
  a start and an end.

**Its name is what the layout places.** A group named as its field stands in the field's place: placed in Rows,
Columns or Filters, *Date* then has months for Items. One with another name is one more field, *Years (Date)*, which the
Field List offers beside the source's. Everything else in a layout, the Hidden Items, a sort, a filter, a Base Field,
names it as it names any field.

- **A field in Values is always the source's own**: Sum of Age beside Age in ranges, as in Excel. A group with a name of
  its own takes no place in Values.
- **A field is grouped one way**: by one range, or by any number of date units, each once, sharing one start and end. A
  layout that says otherwise is refused by name.
- **A layout that groups is saved in version 4**, and only such a layout. A reader of an earlier version refuses it, where
  it would have shown every date.

## 2. What a group holds

**Ranges of numbers.** A range starts at a whole number of widths from the start, or from 0 where there is none, and
holds the numbers from there up to the next range.

- A number below the start is in `<start`, and one above the end in `>end`. With neither, every number is in a range.
- The last range ends at the end, and holds it: 0 to 100 by 10 ends with `90-100`.
- **The bounds are computed in decimal**, so 0.3 by 0.1 is in the range that starts at 0.3. In binary arithmetic it
  falls in the one below.
- **`0-9`, `10-19` where the field's numbers are all whole, `0-10`, `10-20` where one is not.** The source says which,
  since only it has read them all: 9.5 is in no range called `0-9`. A source that does not say is taken to hold
  fractions, the label that is true either way.
- **A bound is written with every digit it has**, `100000000000-100999999999`. General would round the bounds of two
  ranges next to each other to one label.

**Dates.** A year is `2026`, a quarter `Qtr3`, a month `Sep`, as the date parts are; a day is a day of the year, `1-Sep`;
an hour `3 PM`; a minute and a second `:05`. Each but the year puts every year's together, as Excel's do: months alone add
up every January, and years beside them keep them apart. A number of days makes ranges of dates, `1/5/2026 - 1/11/2026`,
counted from the start, or from a Monday where there is none, so weeks begin on Mondays. A date before the start is in
`<1/1/2026`, and one after the day the end names in `>12/31/2026`.

**What has no group.** A Blank stays `(blank)`, and `#NUM!` itself. A field that holds a value of another kind, text among
numbers, is refused, naming the value, as Excel's "Cannot group that selection" does.

**Order.** `<` is first, the groups follow by number or by the calendar, and `>` is last; descending turns them round. A
field's declared order and Order Key are of its own Items, and do not reach its groups.

## 3. The source sorts the records

A question carries the groups of the fields it places, and the source answers with the groups as Items, as it answers a
date part. The reader of a layout never sees the ungrouped Items: a price with a million values is a handful of
ranges, under the cap on leaves.

- **An Item is a number or a date under any culture**: a range's start, a unit's number (`2026`, `9`), a range of days'
  first day. What lies outside is the number, or the day, a step before the first group and a step after the last. It is
  one `CASE` and one `FLOOR` in SQL.
- **A source says whether it groups** (`GroupsFields` / `groupsFields`). The bundled sources do. One that does not is not
  asked, the report says so, and the menu offers Group… disabled.
- **Live data** folds in as before. Where the first fraction comes, or the last one leaves, the labels change with it,
  and the question is asked afresh.

*Considered: the engine grouping the Leaf Aggregates it is given.* No source would have changed, but every distinct number
would have been a leaf first, and the fields that most need ranges would have passed the cap.

## 4. Group… and Ungroup

- **Group…** is in a row or column field's menu in the pane and in the report's Context Menu, for a field of numbers or
  dates. It opens a panel in the menu's place, as Filter… does.
- **It starts from the data**, as Excel's does: the smallest and largest value, a width of a power of ten that makes at
  most ten or so ranges, and months for dates. **They are taken when the panel opens.** Excel goes on following the data
  while its boxes are ticked, and its ranges then move under a saved report. Here a later value outside is in `<` or `>`,
  in sight. An emptied box means no start or no end. OK pressed while the values are on their way groups once they are
  known.
- **For dates, the smallest unit chosen takes the field's place**, and each larger one is a field of its own, *Years
  (Date)*, placed before it. Applied again, a unit still chosen keeps its place and its name, and one no longer chosen
  leaves.
- **Settings that name Items go** when a field's groups change: its Hidden Items, its toggled Items, its filter by label
  or value, and a Base Item. They named Items it no longer has.
- **Ungroup** takes every group of the field away, and its fields with them.
- `draw_board` takes `groups`, so a model can ask for ages by ten or sales by month over a plain date. A Board refuses a
  group its input's column cannot take, and a link from a pivot reads the rows in the group its cell names.
- **A Pivot Chart that places its positions by value** ([ADR-0752](0752-a-pivot-chart-is-the-chart-of-a-pivot-report-made-from-the-report-itself.md)
  section 6) does so for a run of days alone, by its first day: January, or `10-19`, has no one value to stand at. The
  chart then stands by name and says so, and `draw_board` refuses `"across": "values"`. What lies before the start of
  the days or after their end has no one date either, and is counted in the note.

## Consequences

- ADR-0059's Later table says this row is built. Definition of Done: PV-70 to PV-74.
- `PivotField.DatePart` stays: a Consumer who knows the fields its users want declares them, and nobody opens a panel.
- A Pivot Source of a Consumer's own answers every question it answered, and refuses none it did not.
