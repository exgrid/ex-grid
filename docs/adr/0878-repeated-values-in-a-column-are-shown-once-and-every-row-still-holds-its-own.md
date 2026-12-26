# Repeated values in a column are shown once, and every row still holds its own

*Decided on 2026-12-24 in the project thread "Rows of their own height" (item 40 of the gap analysis), and shown to the user with the
design of [ADR-0870](./0870-a-row-may-have-a-height-of-its-own-named-by-the-source-for-the-whole-result.md) before the code was written: "the look alone is gathered; each row is selected and
copied by itself, and every row holds its value".*

This amends [ADR-0038](./0038-row-stripes-are-painted-from-the-rows-absolute-position.md) (a joined cell takes no stripe) and
[ADR-0033](./0033-the-accessibility-surface-is-owned-by-the-root-not-by-cells.md) (one more cell named by its value and not by what is painted).

## Context

A list sorted by desk says `Rates` forty times down its first column, and the reader looks for where it changes. Other grids gather such a run
into one tall cell. In a Sheet that is a Merged Cell ([ADR-0877](./0877-a-sheets-merged-cells-are-one-cell-to-select-edit-and-paint-and-hold-one-entry.md)), a thing the user made and the file records. In an ExGrid the rows are records that
sort, filter and are written one by one, so a cell of three of them would have no answer to "which row is this", and a different one after every sort.
What the reader wants is the look.

## Decision

### 1. `repeatedValues: 'once'` is the column's

On a column (C#: `RepeatedValues = RepeatedValues.Once`); `'everyRow'` unless given. It is refused by name on an Action, Template or Mark Column,
which paints no value of the grid's, and on one a checkbox is drawn in ([ADR-0850](./0850-a-column-declares-the-editor-its-cells-are-written-with.md)). The Consumer declares it, as `wrap` is, and the source is asked nothing.

### 2. A Value Run is rows one after another on screen that hold the same value

- **The same value**, not the same text: equal primitives, or two dates of the same moment. `1.234` and `1.2341` both shown as `1.23` are two values, and stay two cells.
- **A blank value joins nothing.** A blank under `Rates` in the same ground would read as `Rates`.
- **A run ends where one to its left does.** With Desk and Book both shown once, a Book that goes on across two Desks is shown again under the second: a
  line drawn on the left goes on to the right. Only columns that show repeats once count, in the order they stand on screen.
- **A run is of ordinary rows.** A group or total row ([ADR-0024](./0024-row-kind-is-a-declared-role-not-a-hierarchy.md)), a Placeholder, an open Row Panel ([ADR-0876](./0876-a-row-panel-is-room-under-its-row-that-the-consumer-fills-and-the-source-opens.md)), the edge of the Pinned Rows and the edge of a page end it. In a tree
  ([ADR-0860](./0860-a-row-says-how-deep-it-stands-and-the-grid-sets-it-in.md)) it is of rows at one depth: a parent's value may be a figure of its children, and is not one of theirs.

Nothing asks the rows to be sorted. Rows of one value that stand apart are runs apart.

### 3. The value stands in the run's first row in sight, and there is no rule inside the run

- The run's first row shows the value. **Once that row has scrolled away, the first row still in sight does**, so no run on screen is without
  its value: a blank cell whose value is off the page is the one thing this must not make.
- A row counts as in sight while no more than a quarter of it is hidden under the header or the Pinned Rows, which leaves its line of text whole. The
  value stands in one row at a time and goes from one to the next as the rows scroll.
- The cells of a run stand on the grid's own ground, a Row Stripe left out, with the row's rule on the last of them alone. A Fill, a Cell State or a Row
  Kind's ground lies over that as over any cell's.
- **A cell with something of its own to say shows its value**: one a Find marks, one with a Cell State, one whose Change Highlight is lit, one with a
  row toggle, one with a Cell Bar, an icon or a mark ([ADR-0771](./0771-a-consumer-declares-a-bar-and-an-icon-in-a-cells-appearance-and-the-grid-draws-them.md), [ADR-0775](./0775-a-consumer-declares-a-mark-in-a-cells-corner-and-the-grid-draws-it.md)). A mark on an empty-looking cell would name nothing.

### 4. Everything else is the row's

Each row's cell is selected, copied, edited, sorted, filtered, validated and summed by itself. Copying the third row of a run copies its value. Editing it
to another value makes it a cell of its own again, and the rows below it a new run. A screen reader hears the value in every row (the cell is named by it, as
one that shows `####` is), and no cell says it spans others, because none does.

## What it costs

Each painted row compares the value of each such column with the row above's and the row below's, once while the three stand together: a scroll's passes
ask nothing again (ADR-0003). When the first row in sight changes, the rows that take and give up the value paint again: two or three rows a step, whatever
the number of columns. A grid with no such column does none of it. Nothing is measured (ADR-0021).

## Rejected

- **One tall cell to select, as `rowspan` makes.** Which row does it copy, edit or sort? ADR-0877 answers that for a Sheet, whose rows are places.
- **The value in the middle of the run.** It moves as the run's ends scroll, and in a run taller than the Viewport it may stand nowhere in sight.
- **Joining by the text shown.** Two different figures would be shown as one.
- **A run that goes on across one that ends to its left.** The cell of a Book would then lie beside two Desks, and read as belonging to either.
- **A callback that says where a run ends.** A Consumer with a rule of its own can give the column a value that carries it. Added when one asks.
- **Leaving out the values below the first in what is copied**, as some reports are laid out. The cell holds the value, and a pasted table with holes is
  quietly wrong.

## Consequences

- The Definition of Done gains VZ-83 to VZ-85, and `CONTEXT.md` the term Value Run.
- `ex-repeated` and `ex-repeated-on` join the classes a cell may wear ([ADR-0029](./0029-the-presentation-surface-is-a-short-list-of-classes-and-tokens.md)).
