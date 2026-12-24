# A date's editor has a calendar under it, and the editor's text is the one copy of the day

*Decided on 2026-12-24, in the project thread "Strengthen ExGrid's editors and search", as the second half of item 27 of
the gap analysis. It adds a fourth kind to ADR-0850's Column Editor.*

## Context

A Date column is typed into in ISO's form or in its culture's numeric order (ADR-0023), read by the reading a filter's
operand has. That is quick for a user who knows the date, and slow for one who knows that it is next Thursday. The browser's own
`<input type="date">` has a calendar, but writes the date in the browser's locale and not the grid's, takes the arrows and typing for
its own fields, and its popup differs by browser and is out of a Consumer's reach.

## Decision

### 1. The calendar stands where the list of choices does

`{ kind: 'date', min?, max? }` (`ColumnEditor<TRow>.Date`). As the edit opens, a month stands under the Cell Editor in the
completion list's place, and in the touch editor's frame with days 44px across. The Cell Editor stays the one text field and
keeps the keyboard. The core draws the calendar in every Chrome, with the popover's and the Row Mark's Visual Tokens: a
Wrapper's own calendar would bring its keys and its focus with it, and the grid would have two answers to an arrow.

A column of instants (`dateTimeOffset`) is refused as it is declared: which day an instant falls on depends on the zone it is read
in, and a calendar would guess one.

### 2. The text is the one copy of the day

What the calendar marks is what the text reads as, and choosing a day writes the text. There is no second value to disagree with
it, the edit's history has each step, and a commit is judged as a typed one is. The editor opens on ISO's form, whatever the cell's format
shows, without a time at midnight. A time the text holds is kept as another day is chosen.

A press on a day writes and commits it, the Focus staying, as a press on a choice does. The two buttons turn the month shown, and
nothing of the edit. `min` and `max` are days: outside them a day takes no press, no key reaches it, and one typed is
refused with the reason.

### 3. Choosing by key is begun

In Enter mode an arrow commits and moves, in Edit mode it moves the caret, and neither may come to mean something else because the column holds
dates. Alt+↓, the key that opens a drop-down in Excel, begins choosing. From then on the arrows move by a day and a week, Home
and End to the week's ends, PageUp and PageDown by a month and with Shift by a year. Enter and Tab commit as ever. Typing ends the
choosing. Escape ends it too, gives back the text it began on and closes the calendar; a second one leaves the edit.

A Blank's choosing begins today, by the browser's clock read once as the edit opens. This is the one place the grid
reads a date of its own accord. It is where the user begins, and it is written only if they commit it.

### 4. The words and the week are the culture's

The names of the days and the month come from the Culture Table (ADR-0510), and from the browser's `Intl` for a culture the table
does not hold. The day the week starts on is CLDR's, by the locale's region, held in the calendar's module: the table holds what
`DateTimeFormatInfo` writes a date with, and `Intl.Locale`'s week is not in every browser. Only the layout depends on it. The
calendar is the Gregorian one in every culture, as the dates typed are.

### 5. What is read

The Edit Intent's `read` is a `Temporal.PlainDate` or a `Temporal.PlainDateTime`, by the column's `dateType`. To .NET it crosses by its
ticks, as a filter's operand does, and is a `DateOnly` or a `DateTime` of no kind; no text of a date is parsed there (ADR-0560).

## Later

A time chosen beside the day; a range over two cells; week numbers.

## Consequences

`ED-71` to `ED-75` in `docs/definition-of-done.md`.
