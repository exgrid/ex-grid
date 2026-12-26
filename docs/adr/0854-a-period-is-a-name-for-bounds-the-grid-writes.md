# A period is a name for bounds the grid writes

*Decided on 2026-12-24, in the project thread "Strengthen ExGrid's editors and search", as item 29 of the gap analysis.*

## Context

"This month", "yesterday" and "the last 30 days" are what a column of dates is filtered by most. ADR-0023's clauses compare with a fixed date, so the user computes both
ends, and a view saved with them shows an old month a month later.

A period depends on three things a source does not know: which day it is where the user sits, the day their week begins on, and, for a column of instants, the
offset their midnight has. A server in UTC answers "today" for Tokyo wrongly for nine hours of every day, and looks right for the other fifteen.

## Decision

### 1. The grid writes the bounds, and names them

`FilterSpec` takes an optional `period`. Its clauses are the period's bounds as they are today: the first day or later, and earlier than the day after the last.

```ts
{ period: 'thisMonth', clauses: [
    { operator: 'greaterThanOrEqual', value: 2026-12-01 },
    { operator: 'lessThan', value: 2027-01-01 } ] }
```

**A source evaluates the clauses and need not know the name.** Every source written before this, the Consumer's own server among them, answers a period
correctly unchanged. The name is for the grid: it is what the panel and the Filter Row show, what the View State keeps, and what is written again when the day turns.

### 2. The bounds follow the day

The grid compares the bounds in force with what the period is today, whenever its source's state changes and as the day turns while it is on screen, and asks for the new bounds
where they differ. A view saved in November with "this month" therefore shows December in December, whoever sets it. A grid that is not drawn asks nothing.

The day is the browser's, and so is the offset of each bound's midnight, which daylight saving can make two different ones. The week begins on the culture's day. A period on
a column of days has days as its bounds, on one of dates and times their midnights.

### 3. The periods

Twenty-two: today, yesterday, tomorrow; this, last and next week, month, quarter and year; the year to date; the last 7, 30 and 90 days; the last 6, 12 and 24 months.

- "The last 30 days" are thirty days, today the last. "The last 6 months" begin the day after today's date six months ago.
- "This month" is the whole month, days to come included. "The year to date" ends with today.
- A quarter begins in January, April, July or October. A financial year is the Consumer's to know, and its bounds can be set as clauses.

### 4. Where it is chosen

The condition form of a date column's filter opens with a choice of period, "(none)" at first. While a period is chosen the operators and values go, since the period is the condition.
In the Filter Row the period's name is typed, whatever its case: `today`, `last 30 days`, or 「今月」 in Japanese.

### 5. In JSON

`period` is a member of the column's filter in the View State's JSON, and a document that holds one is version 2 (ADR-0852's rule: a release that would drop it must refuse it). The clauses are written too,
so a server that reads the Query reads its bounds. Two views with the same period are the same view, whatever day each was saved.

## Rejected

- **An operator of its own**, `inPeriod`, evaluated by each source. Every server would need the 22 definitions, the user's day, their week and their offset, and the first one that used its own clock would be
  quietly wrong.
- **Bounds computed once and no name.** The panel would show two dates for what the user chose as "this month", and a saved view would go stale.
- **A period beside a second condition** ("this month or blank"). It can be had with the bounds as clauses only where they are three; item 30's builder is where conditions are put together.

## Consequences

`FL-31` to `FL-35` in `docs/definition-of-done.md`. C# has the same definitions (`FilterPeriods.Days`), for a Consumer that sets a period before the grid is drawn.
