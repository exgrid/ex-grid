# A Link may narrow by a pivot's filters, so its Slicers filter the Board

*Asked for by the user, 2026-12-24: the last part of item 50 of the enhancement list, a slicer that filters a dashboard's
other grids and charts. It adds a second kind of Link to
[ADR-0340](./0340-an-ai-composes-a-board-once-and-a-workflow-reuses-it-without-ai.md) Q5, and uses the Slicers of
[ADR-0881](./0881-a-slicer-is-a-placed-fields-filter-drawn-as-buttons.md) and the Timelines of
[ADR-0883](./0883-a-timeline-is-a-slicer-of-a-field-of-dates-and-writes-its-date-filter.md).*

In Excel one slicer can be connected to several PivotTables. On a Board a pivot's Slicer filtered that pivot alone, and a
selection of its cells was the only way it narrowed the views beside it.

## 1. A Link says what it narrows by

**A Link from a pivot may say `"by": "filters"`.** It then narrows each view it reaches to the rows whose values in its `on`
columns are those of a row the pivot shows. A Link that says nothing, or `"by": "selection"`, is the one there was.

- **Every filter of the pivot counts**, however it was set: Hidden Items, Label, Date and Value Filters. A Slicer and a
  Timeline write those filters and are not a thing of their own here either.
- **A pivot that leaves no row out narrows nothing.** The Link has no condition then, rather than one naming every value,
  so a row of another input with a value the pivot's data lacks stays.
- **`on` may name any column the pivot's input declares**, placed or not. A cell names only the Items of placed fields. The
  rows a pivot shows have every column.
- **It compares values, as every Link does**, and so reaches views of other inputs. It follows that `on` has to name each
  column the user can filter by. Linked on `desk` alone, a filter to April lets through every row of the desks that
  traded in April. The Docs Site and `draw_board`'s description say so.
- **Only a pivot may start one**, and Links still run one way.

*Considered: a Slicer as a view of its own on the Board.* It would be a second place that holds a filter, a second drawing
of the buttons, and a new state for the Board Diff to carry. The pivot has all three.

*Considered: carrying the pivot's conditions to the other views*, "day between these", rather than values. A Value Filter
has no such form for a grid, and a view of another input may lack the column.

*Considered: every Slicer reaching every view of the same input without a Link.* What narrows what is then said nowhere,
and a Board already drawn would change its figures.

## 2. When it is applied

- **As the Board is bound**, before anything is drawn, by the filters the layout is written with or the Diff lays over it. A
  chart over a server is asked for once, already narrowed.
- **As the pivot's layout changes.** The same values narrow nothing again.
- **As another Link narrows the pivot**: its Value Filters are judged over the rows left. What the pivot's cells narrowed is
  let go then, as before. What its filters narrow is judged again.
- **Over a source held on a server**, `Under` is asked for the values under the grand total, whose rows are all the pivot
  shows (ADR-0345). Only the newest answer narrows (spine rule 6).
- **Filters that cannot be judged narrow nothing, and the Board says why** under the pivot (spine rule 1): a layout the pivot
  itself refuses, or a server that did not answer.

A question for the values under a pivot's cells now carries the culture and the reader's day (`BoardCellsQuery`), because a
Label Filter compares text as shown and a Date Filter may say `lastMonth`.

## 3. A defect this found

**A cell stood for rows its pivot's filters leave out.** `valuesUnder` (`BoardSource.ValuesUnder`) was written before Label,
Value and Date Filters and honoured Hidden Items only, so a grand total's cell narrowed the other views to traders the
report did not show. It now takes the rows the engine says the pivot shows: `rowsShown` (`PivotEngine.RowsShown`), new and
public, since a server that answers `Under` for itself needs the same rows.

## Consequences

- ExPivot is unchanged. A pivot with no Link by its filters asks nothing more.
- A server that answers `Under` with its own SQL has to honour the layout's filters. It did for Hidden Items already.
- The Board says the Link in words as "The filters of X narrow Y on Z."
