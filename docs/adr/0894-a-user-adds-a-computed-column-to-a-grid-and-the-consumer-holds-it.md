# A user adds a computed column to a grid, and the Consumer holds it

*Decided 2026-12-24, inside the work the user asked for that day: item 37 of the gap analysis, "the user can add a column of revenue
less cost". An AI already adds one, to a Board ([ADR-0802](0802-a-board-input-computes-columns-from-its-own-by-a-formula-over-the-row.md)). The
choices below are the author's; the user judges them by the screen they make.*

## Context

A reader of a grid of revenue and cost wants the margin beside them. Today they export the grid, or ask whoever wrote the page. AG
Grid, MUI X and Handsontable let the user write a column themselves.

Three decisions stand in the way of the simplest answer, a grid that computes. The grid does not own its columns
([ADR-0011](0011-selection-is-rectangles-in-index-space-and-is-dropped-on-reorder.md): it reports, and the Consumer declares). It
neither sorts nor filters ([ADR-0001](0001-consumer-pushes-the-window-grid-does-not-fetch.md)): a column only the grid
knew could not be sorted by. And a wrong figure that looks right is this project's first concern: in doubles,
100 times 1.15 less 115 is a loss of `0.000000000000014`.

## Decisions

### 1. The grid asks for it, and the Consumer holds it

A column's menu gains **Add computed column…**, and on such a column **Edit computed column…** and **Remove computed column**, once the Consumer hears
`onComputedColumnChanged` / `OnComputedColumnChanged`. Unlike the menu's other commands they are not shown where they are not heard: most
grids have no such thing, and a menu that names it would promise it. The grid opens a form of its own, in the
popover the Column width form opens in, and reports what was asked: added, after which column; changed; or removed.
It changes nothing itself.

The Consumer keeps a list of **definitions**, each plain JSON: `{"name": "computed-1", "header": "Margin", "formula": "=[@revenue]-[@cost]",
"format": "#,##0.00", "after": "cost"}`. Two functions beside the grid do the rest, so that hearing it is two lines:

- `changeComputedColumns(definitions, change)` answers the list after a change, and names a column that is added.
- `withComputedColumns(columns, definitions)` answers the grid's columns with each computed one right after the column it names, of two
  after one column the later the nearer, as a column is inserted. Each is an ordinary
  Column whose function computes the row, and beside them the definitions it had to refuse.

An ordinary Column is what makes the rest hold with nothing more written: `GridSource.from` sorts, filters and finds by it, a copy and
an export hold it, and it is hidden, moved, pinned and sized as any other.

### 2. The formula is ADR-0802's, computed exactly

`+ - * /`, a sign, parentheses, plain numbers and `[@name]`, read by the same reader. The values are read as the grid compares them
([ADR-0023](0023-filter-and-sort-semantics-of-the-reference-implementation.md)): as decimals, a double by its fifteen digits. So a column computes in decimals on both platforms
whatever the rows hold, and the example above is 0. The figure a cell holds has
fifteen significant digits, or is whole and exact, as every number a grid holds has ([ADR-0350](0350-exgrids-core-moves-to-typescript-and-react-and-blazor-both-take-it.md)
section 16), since a quotient's digits do not end. A Blank among what a row reads, a divisor of 0 and an answer no decimal holds each give
a Blank. The last is refused by its row where a Board binds; here a user is typing a formula over live rows, and one row's
size is no reason to take the grid down.

A computed column may read another, computed first and handed on whole, before those fifteen digits and its format. One that would come to read itself is refused.

### 3. The form is in the user's words

- **Columns are named by their headers.** `[@Revenue]` is what the user sees and writes, and what the form shows for a stored `[@revenue]`. A header two columns
  share, or one that is another column's name, names neither, and the form writes such a column by its name, which reads anywhere. The definition holds names, so a header worded anew breaks nothing.
- **A button for each number column writes it in** at the caret, so the brackets need not be known. The column being edited, and those that
  read it, have none. A native list was the first thought; its arrow keys choose as they pass, and each pass would have written a column in.
- **The `=` may be left out**, and is put there.
- **The format is chosen from a few, each shown as it writes a number**: `1,235`, `1,234.50`, `12.3%`. A definition's own code, written by an application or an AI, is offered with
  them.
- **A formula that cannot be read is refused where it was typed**, in the grid's words, which a Consumer translates by id as every
  other: an unknown column, one that is no number, a division by 0, a parenthesis left open, the character it stops at, an end that
  comes too soon, a column
  that is itself computed from this one. Nothing is reported, and the
  refusal goes as the user types on.

Remove is disabled on a column that another one on the screen reads.

### 4. A definition that no longer holds is left out, and said

Definitions outlive the columns they were written over. One that reads a column that is gone, or whose format cannot be read, is not in the columns,
and `withComputedColumns` answers its name and the reason beside them. It does not throw, as a page that
opens with a saved column too many should still open; and it does not show an empty column, which would read as one with no values.

### 5. Over rows a server holds, the column is shown and not sorted by

A source that fetches sorts and filters on the server, which knows no such column. `queryable: false` in the options makes the columns ones the grid neither sorts nor
filters by, as it has for any such column. A server that can compute it is told the definition by the Consumer, which holds it.

## Considered and not taken

- **The grid holds the definitions and adds the columns.** One line for the Consumer. Its order, its pinned count and its saved view
  would name columns it never declared.
- **Functions, `IF` before all.** ADR-0802 leaves them out for what a Blank and a total mean. A sheet has them.
- **Picking a column by pressing its cells**, as a Formula points in ExSheet. The popover stands over the grid; a button does the
  work in one press.
- **A place in the View State's JSON** ([ADR-0207](0207-the-view-state-travels-as-json-through-an-entry-point-of-exgrids-own-each-operand-with-its-type.md)). A definition is a column, not a setting of one, and the
  View State's reader refuses a column the grid does not have: the columns come first. The Consumer stores the two side by side.

## Consequences

- `CONTEXT.md`'s **Computed Column** is a Board Input's or a grid's.
- `@ex-grid/data` and `ExGrid.Data` gain the reader for one row, `RowFormula`.
- The form's words are ids of `computedColumnLabelIds` / `ComputedColumnLabelIds`.
