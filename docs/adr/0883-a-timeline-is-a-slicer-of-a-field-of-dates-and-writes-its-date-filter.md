# A Timeline is a Slicer of a field of dates, and writes its Date Filter

*Asked for by the user, 2026-12-24: the timeline of item 50 of the enhancement list. It takes the place
[ADR-0881](./0881-a-slicer-is-a-placed-fields-filter-drawn-as-buttons.md) left for it, with the filter
[ADR-0882](./0882-a-field-of-dates-is-filtered-by-its-days-and-a-field-may-carry-several-filters.md) gave it.*

A Slicer of dates has a button for each day. Two years of sales are seven hundred of them, and "April to June" is ninety-one
presses, or two presses and a long scroll between them.

## 1. A setting of the placement, and one filter

**`slicer` on a placement is `buttons`, or the time each tile of a Timeline stands for: `years`, `quarters`, `months` or
`days`.** One setting says both that there is a Timeline and what its tiles are, so no layout can say a level without one.

- **What a press writes is the field's Date Filter**: `between` the first day and the last, or `equals` for one day. *Date
  Filters…* shows the same filter, and a period set there is marked on the tiles.
- **The level is saved with the layout and changes no figure.** It is the reader's choice of tiles, not of days, so April
  stays filtered as days when the level becomes quarters.
- **The field's Items must be dates.** A Timeline on another field, a date part, or a field in groups is refused, as its
  Date Filter would be. Grouping a field takes its Timeline away. A Slicer of buttons stays, since groups are Items.
- **The layout's JSON version does not move**, for ADR-0881's reason: the figures are the same without it. The Date Filter
  beside it needs version 5, as it always does.

*Considered: `timeline` as a kind, with the level beside it.* Two settings would allow a level with no Timeline.

## 2. What it draws

**A tile for each period from the one that holds the data's first day to the one that holds its last**, in a row that
scrolls, under its year, or for days under its month. A period with no records has its tile too. Leaving it out would put
March beside January.

- **A tile is pressed when the Date Filter passes all its days**, and half pressed, with a dashed edge, when it passes some
  or when the field carries another filter as well. A quarter of which the report shows April must not look like a whole one.
- **The words of the filter stand in the heading**: `All Periods`, `Last Month`, `between 4/1/2026 and 6/30/2026`.
- **At most 4,000 tiles**, ten years of days. With more it says so and asks for a longer level.
- **The first and last day come from the Items the pivot lists for *Filter…*.** A field with more than 10,000, as times
  to the minute have, is asked of the Pivot Source by year and day, as Group… asks (ADR-0783 section 4). A source that makes
  no groups gets a message naming *Date Filters…*.
- It opens scrolled to the first tile shown where the browser has `scroll-initial-target`. No layout is read for it.

## 3. What a press means

| Gesture | What the report shows |
|---|---|
| a press | that period only |
| a press with <kbd>Shift</kbd>, <kbd>Ctrl</kbd> or <kbd>⌘</kbd>, or while **Multi-Select** is on | the run from the period pressed last to this one |
| a drag with a mouse or a pen | the run it covers, when it is let go |
| **Clear Filter** | every day |

- **Every way of adding makes a run**, because a Date Filter is one span. Two months with one between them are *Filter…*'s.
- **A finger scrolls the row**, so it drags nothing. Multi-Select is its way to a run.
- **A press stands for days, not for what the report shows**, so presses faster than the report each mean what they say.
- **On a layout that lets a field carry one filter, a press takes the other's place**, as *Date Filters…* does.
- The tiles are one Tab stop, with the arrow keys, Home and End among them, as a Slicer's Items are.

A drag listens on the document only from the press until the mouse is let go, so that letting go outside the tiles ends it.

## Consequences

- A field's menu carries **Add as Timeline**, which starts by months as Excel's does, and **Remove Timeline**
  (`add-timeline`, `remove-timeline`).
- `draw_board`'s schema names the levels beside `buttons`.
- New term: **Timeline**. Definition of Done: PV-86 and PV-87. Excel's own readings are 73 to 75 of
  `docs/specs/expivot/excel-behaviours.md`.
- Later: the handles at the ends of Excel's selection; one Timeline over several reports.
