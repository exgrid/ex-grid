# A field of dates is filtered by its days, and a field may carry several filters

*Asked for by the user, 2026-12-24: item 51 of the enhancement list, "last month" and "the top 10 items" at the same time.
This ADR takes both out of [ADR-0641](./0641-a-field-is-filtered-by-its-labels-and-by-its-values-and-the-engine-says-what-that-hides.md)
section 5's Later list.*

A report of last month's sales had to be made by unticking days, and made again a month later. And a field that took a
Label Filter could not take Top 10 as well.

## 1. A Date Filter is a setting of the Field Placement

**`dateFilter` on a placement is a comparison and the days it needs**, written `yyyy-MM-dd`. The comparisons are Excel's
Date Filters, forty of them:

| Reads | Comparisons |
|---|---|
| a day | equal to, not equal to, before, before or equal to, after, after or equal to |
| two days, both included | between, not between |
| today | tomorrow, today, yesterday; next, this and last week, month, quarter and year; year to date |
| the calendar, of any year | quarter 1 to 4, January to December |

- **An Item and an operand are compared as calendar days.** An Item of 28 February at 23:59 is in February, and equal to
  28 February. A reader who picks a day means the whole of it.
- **A week starts on Sunday**, as Excel's *This Week* does.
- **`(blank)`, and an Item that is no date, passes a negation alone**, as with a Label Filter.
- **The field's Items must be dates.** A date part and a field in groups (ADR-0783) hold numbers and groups, and a Date
  Filter on one is refused.

**A field in Filters takes a Date Filter too, where Excel's takes only a list of Items.** A report filter on the dates is
where a reader looks for "last month", and a timeline (item 50) needs a filter by dates on a field that stands in no axis.
The band says the filter in words: `Last Month`, `between 2/1/2026 and 2/28/2026`. Moving the field between Areas keeps it.

**The engine judges it as it judges a Label Filter** (ADR-0641 section 3): it asks for the field's Items, judges each, and
asks for the report with those that fail hidden. A Pivot Source needs nothing new.

## 2. Today is the reader's

**The day a period is told from is `today`**, an option of the engine, of a report's settings and of the component
(`today`, `Today`). Unless given, it is the day on the clock of the machine that judges.

- **The component always says the day itself**, read in the browser. A report computed on a server in another time zone
  means the reader's last month, not the server's.
- **A report left open is asked again at the next local midnight**, while its layout holds a period. Otherwise a screen on
  a wall shows yesterday under *Today*.
- **A Consumer that gives `today` says when it is over**, and nothing is asked at midnight. A month-end report wants a day
  that stands still, and so does a test.
- **One day is read for a whole report**, so that midnight between two questions never splits it.

## 3. A field may carry several filters, when the layout says so

**`multipleFilters` on the layout is Excel's "Allow multiple filters per field"**, off unless said, as Excel starts.

- **Off, setting one filter takes the others away**, as ADR-0641 has it. A layout that carries two is refused.
- **On, each filter is set beside the others.** Hidden Items, the Label Filter and the Date Filter are judged first, each
  by itself, and an Item that fails any is hidden. **The Value Filter is judged last, on what they leave**: the ten best
  days of last month are ten days of last month. Ranking first would leave whichever of the year's ten best fell in it.
- **It is refused turned off while a field carries several.** One of them would have to go, and the figures with it,
  unasked. The menu greys the choice.
- **Clear Filter takes away everything that filters the field**, whatever it carries.
- **A Slicer's press writes Hidden Items beside the other filters**, where the layout allows it, and keeps meaning what it
  means on any field. Where it does not, ADR-0881's rule stands: a press takes the filter's place.

It is a setting of the layout and not of the component because it changes what a saved layout means.

## 4. The layout's JSON is version 5 for either

A reader from before this ADR refuses such a layout rather than showing it unfiltered. A layout with neither is written as
it was. A document of an earlier version that says either is refused.

## 5. Where the user sets it

- **Date Filters…** in the menu of a field of dates, in Filters, Columns or Rows: a list of the comparisons, and a date
  input or two where one reads a day. OK with a day missing, or an end before its start, says so and changes nothing.
- **The Layout menu** has **Allow One Filter per Field** and **Allow Multiple Filters per Field**, marked as its other
  choices are.
- **The panel is Label Filters…' Chrome part** (`labelFilter`), whose view gained what kind its operands are, whether the
  comparison takes one, and a refusal. A Chrome written before draws a text field in which a day typed as `yyyy-MM-dd`
  works.

*Considered: a Chrome part of its own.* It would have been the same list, operands and buttons in five places more.

## Consequences

- `draw_board`'s schema names both, so an AI can ask for the ten best days of last month.
- New term: **Date Filter**. Definition of Done: PV-84 and PV-85. Excel's own readings are 69 to 72 of
  `docs/specs/expivot/excel-behaviours.md`.
- Later: Excel's *Whole Days* box, off, which compares times; a week that starts on another day.
