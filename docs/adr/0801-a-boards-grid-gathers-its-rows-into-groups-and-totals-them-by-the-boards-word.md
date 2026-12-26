# A Board's grid gathers its rows into groups and totals them, by the Board's word

*Decided 2026-12-24, inside the work the user asked for that day: that an AI makes grids as well as sheets and charts, and
that what of it can go in parallel does. An AI draws with `draw_board` alone
([ADR-0720](0720-an-ai-hands-a-board-its-data-by-value-or-by-name.md)'s note of 2026-12-22), and sends the Board again
whole to change it
([ADR-0722](0722-an-ai-redraws-a-board-whole-and-keeps-what-the-user-changed-unless-it-changed-it-too.md)). The choices
below are the author's; the user judges them by the screen they make.*

It amends [ADR-0342](0342-a-grid-builds-its-columns-at-run-time-from-a-sources-shape.md) (what a grid view's spec holds) and
[ADR-0710](0710-the-bundled-source-groups-its-rows-and-the-grid-still-computes-nothing.md) (sections 3 and 6: how groups
are ordered by their rows, and what a toggle is called), and builds on
[ADR-0711](0711-an-open-groups-row-is-held-under-the-header-while-its-rows-scroll-by.md) and
[ADR-0600](0600-pinned-rows-are-the-leading-and-trailing-rows-of-the-result.md).

## Context

"The trades by desk, with each desk's P&L and the total" has no answer from a Board's grid. It lists rows. A pivot gives
the figures and loses the rows, and a Board of both asks the user to read two views as one. `GridSource.from` has
grouped, totalled and held group rows since ADR-0710, but through functions of the Consumer's, which an AI cannot write.

What an AI must not do is add the figures itself (a constant nobody can check) or be given the rows to add.

What other tools call these, read 2026-12-24, since a name the model has met is a name it writes right the first time:

| | groups by | figures | grand total | open at first |
|---|---|---|---|---|
| AG Grid ([AI Toolkit](https://www.ag-grid.com/javascript-data-grid/ai-toolkit.md), [aggregation](https://www.ag-grid.com/javascript-data-grid/aggregation/), [opening](https://www.ag-grid.com/javascript-data-grid/grouping-opening-groups/)) | `rowGroup.groupColIds` | `aggFunc` per column | `grandTotalRow` | `groupDefaultExpanded`, all closed |
| MUI X ([AI assistant](https://mui.com/x/react-data-grid/ai-assistant/), [aggregation](https://mui.com/x/react-data-grid/aggregation/)) | `grouping` | `aggregation` | a footer, there by default | all closed |
| The Board's own pivot (ADR-0059, ADR-0723) | `rows` | `aggregation` per value | `grandTotalRow` | `collapsed` per field |

## Decisions

### What the AI writes

```json
{"id": "blotter", "title": "Trades by desk", "grid": {
  "data": "trades",
  "columns": [
    {"column": "desk", "header": "Desk"},
    {"column": "trader", "header": "Trader"},
    {"column": "tradeId", "header": "Trades", "aggregation": "count"},
    {"column": "pnl", "header": "P&L", "format": "#,##0.00", "tone": "sign", "aggregation": "sum"}
  ],
  "groupBy": ["desk", "trader"],
  "openLevels": 1,
  "sorts": [{"column": "pnl", "direction": "Descending"}]
}}
```

- **`groupBy`** names the columns the rows are gathered by, outermost first.
- **`aggregation`**, on a column, is the figure each group and the grand total show there: `sum`, `count`, `average`,
  `max` or `min`. It is the pivot value's member and the pivot value's words, in the same schema, so there is one
  spelling to know (`average`, not `avg`).
- **`openLevels`** is how many levels are open at first. Left out, every group is closed.
- **`grandTotalRow`** is `true` unless written `false`, once a column has an `aggregation`.

All four are optional. A grid that writes none is read, drawn and said as before.

### The figures

- **Five Aggregations, and a column takes those its kind has** (a column a Board computes by dividing has a sixth figure,
  `ratioOfSums`, [ADR-0802](0802-a-board-input-computes-columns-from-its-own-by-a-formula-over-the-row.md)). A decimal, a double and an integer take all five; a text, a
  date and a boolean take `count` alone. The family's Aggregations count such a value and never read it as a number
  ([ADR-0060](0060-the-pivot-engine-answers-as-excels-pivottable-and-is-the-reference.md)), so the latest of a column of
  dates would be 0. `count` counts the values that are not Blank, as it does in a pivot. The other six (`product`, the
  deviations and variances, `countNumbers`) are a pivot's; none of them is a line under a list of rows.
- **They are the one definition the family has** (`packages/data/src/aggregates/`, `ExGrid.Data.Aggregates`), read from the
  **Snapshot's own values**, not from the grid's numbers: decimals are added as decimals, whole. **The text is written from
  the exact figure**, so a total past fifteen digits is shown whole, where ADR-0342's rule refuses a value of a row past them.
- **A figure is written by its column's format and toned by its column's tone**, except a `count`, written `#,##0` and toned
  none: it counts, and the format's places and the sign are the amount's. An `average` of an integer column needs a
  `format`, since its places are a choice, as a decimal's are (ADR-0342).
- **The header says what a figure is, unless it is a sum.** `Price (average)`, `Trades (count)`. A sum under "P&L" is what
  a reader takes it for. An average of prices, or a largest loss, standing in a total row without a word is a figure that
  looks right and is read wrong (spine rule 1). AG Grid and MUI X both write the function in the header, and write
  the sum's too.
- **An empty column of figures is Blank, never 0**: a group in which every P&L is missing has none.

### Where they stand

- **On the group's own row, above its rows**, shown open or closed. ADR-0711 holds that row under the header while its rows
  scroll by, so the desk's name and its figure stay in sight together. No second row of the same figures stands under an
  open group. MUI X does the same by default.
- **The grand total is the last row, pinned** at the bottom of the viewport (ADR-0600), so it is seen without scrolling. It
  stands without `groupBy` too: a list with one total row.
- **`"grandTotalRow": false` leaves it out**, for groups that are not to be added together: a grand total over groups of
  currencies would add dollars to yen.
- **A group's row shows its path in the grouped columns** (`Rates`; `Rates`, `Ann`), a Blank value as `(Blank)`, and its
  figures; its other cells are empty. A path is readable at any level without an indent. *(ADR-0860 gave the grid
  one, `rowDepth`, after this was decided; a Board does not use it.)* The total's row reads `Total` in the outermost grouped column, or, without groups, in the first column with no
  `aggregation`.
- **The toggle stands in the outermost grouped column**, on every level's row. It is one column in ADR-0710. Its accessible
  words are made from that cell's text, so `Rates` and its trader `Ann` would both be "Collapse Rates". **The
  grid takes the words' name from the Consumer where it is given** (`rowToggleLabel`, a function of the row, a new option of ADR-0710's
  section 6); a Board gives the path, "Collapse Rates, Ann".
- **Grouped columns cannot be hidden** by the user, as a grid's last column cannot: a group's row would stand with no name.

### Closed at first

A person who asks for trades by desk wants the desks first, and to open one. Open, a Board's grid shows the first
desk's trades and nothing of the second. Closed is what AG Grid and MUI X do. ADR-0710's source opens every level
unless told; a Board tells it. The answer says which it is, so an AI asked to show the rows writes `openLevels`.

### What moves the figures

- **A figure is always of the rows the grid holds now.** A filter, the AI's or a link's narrowing, is applied before the rows are
  gathered (ADR-0710 section 3), and the totals are of what is left. No total of rows that are not shown stands beside
  those that are.
- **A Sort orders the groups by their own figures**, and the rows inside each group by their values, as ADR-0710 has it. By P&L
  descending, the best desk is first. By a column with no `aggregation`, sibling groups have nothing to order by and stand by
  their own value, ascending.
- **ADR-0710's order of groups is given its values by the Consumer where they are not its columns'** (`orderValue`, a
  grouping option: a group and a column's name to a number or nothing). Today a group is ordered by reading its row
  through the Sort's column, and a count in a column of text is refused by the engine as a value of the wrong type
  (`packages/core/src/query/query-engine.ts:304`): sorting `Trades` would throw. The number is the one a grid holds, fifteen
  digits, on both sides; groups equal to that many stand by their own value.
- **A filter is of rows, not of groups.** "Desks that lost more than a million" is a pivot's Value Filter (ADR-0641).

### Selecting a group

- **For a link, a group's row stands for its rows, and the total for every row shown**, open or closed. A selected subtotal
  in a pivot narrows by what is under it ([ADR-0345](0345-a-link-from-a-pivot-over-a-server-asks-the-source-for-the-values-under-its-cells.md));
  a grid's does too.
- **For an output, only rows of the input are handed on.** An output is what the user chose for a workflow to act on
  ([ADR-0340](0340-an-ai-composes-a-board-once-and-a-workflow-reuses-it-without-ai.md)), and a closed group's rows are not
  on the screen. Where a selected group has a row that is not itself selected, a press hands nothing on, and the
  status line says `The selection holds a group whose rows are not all selected. Open it and select the rows to hand on.`
  Selecting everything in an open grid hands on every row.

### What the user can do, and what is kept

- **The user opens and closes groups**, by the toggle or by Space on its cell. Grouping by another column, or choosing another
  figure, is asked of the AI: a grid has no field list, and a pivot is the view that does.
- **What is open is part of the Board Diff**, as a pivot's opened and closed items are:
  `{"groups": {"by": ["desk", "trader"], "toggled": [["Rates", "Ann"], ["FX"]]}}`, the groups whose state is not
  `openLevels`' own, by the values of their paths. A Board that groups by the same columns to the same levels keeps
  them; over any other they are dropped, in ADR-0722's words: `views.blotter.grid.groups: the Board groups this grid
  anew.` A group the data no longer has is kept and matches nothing, as an opened desk that comes back tomorrow
  should be open. A column the user hid and the Board now groups by is shown again, said the same way
  (`views.blotter.grid.hidden: the Board groups this grid by column 'desk'.`). The answer's list of what was kept does not
  name the opened groups: no figure depends on them.
- This needs the bundled source to be **given** the groups toggled and to **answer** them, neither of which it does today
  (`packages/core/src/source/row-groups.ts:109` holds them privately). It can follow in a pull request of its own; until it does,
  a Board sent again opens as it says.

### An input held on a server

**Refused at binding, by the path of the member** (`views[0].grid.groupBy`, or the first column's `aggregation`): a grid
over a server's input ([ADR-0343](0343-a-board-over-a-source-held-on-a-server-hands-it-the-query-and-the-narrowing.md))
holds the pages scrolled to. A figure over them would be a total of what the user happened to have read, and
`GridSource.fetch` does not group (ADR-0710 section 7). A pivot answers the same question over the same input, because its
source is asked for Leaf Aggregates (ADR-0066), and the refusal says so. Asking a source for a grid's groups is a wire
between the Board and every host, and is not decided here.

### What the answer says

One clause of the grid's sentence, after the tones, the headers as they are drawn:

> `; grouped by Desk and Trader, 1 of 2 levels open, each group and a total row showing the count of Trades and the sum of P&L.`

`closed` and `open` stand for none and all of the levels; `with a total row showing the sum of P&L` stands alone without
`groupBy`; `grouped by Desk, closed` without figures. The figures themselves are told where a Board's answer carries them
([ADR-0761](0761-draw-boards-answer-tells-the-ai-the-key-figures-of-what-it-drew.md)): those of each outermost group, up to
the first ten in the order shown and of how many, and the grand total's, as a larger pivot's outermost items are told.

### What is refused

Each before anything is drawn, `views[0].grid` standing for the view's place:

| Path | Sentence |
|---|---|
| `.groupBy` | `A grid groups by a list of its columns, outermost first.` (not a list, or an empty one) |
| `.groupBy[1]` | `The grid groups by column 'x', which it does not show.` |
| `.groupBy[1]` | `The grid groups by column 'desk' twice.` |
| `.openLevels` | `The grid opens a number of its 2 levels, 0 to 2.` |
| `.openLevels` | `The grid opens levels of groups, and groups by no column.` |
| `.grandTotalRow` | `The grid has a grand total row, and no column has an aggregation for it to show.` (`true` only) |
| `.columns[3].aggregation` | `Column 'pnl' is aggregated by sum, count, average, max, min or ratioOfSums.` |
| `.columns[1].aggregation` | `Column 'trader' is text, which a grid counts; its aggregation is count.` |
| `.columns[0].aggregation` | `Column 'desk' names the groups, so it shows no figure of its own.` |
| `.columns[2].format` | `Column 'lots' is averaged and has no format; the places of an average are yours to choose.` (an integer) |
| `.groupBy`, `.columns[3].aggregation` | `Input 'trades' is held on a server, whose rows a grid reads a page at a time and cannot group or total; a pivot over it asks the source for its figures.` |

An `aggregation` with no `groupBy` and `"grandTotalRow": false` is refused at `.grandTotalRow`: `The grid's columns have
aggregations, and nothing shows them: no groups, and no grand total row.`

## Rejected

- **`subtotals`, a list beside the columns** (`[{"column": "pnl", "aggregation": "sum"}]`). It names each column twice, and one
  that `columns` does not show is a new refusal. A figure stands in its column, and is written there.
- **Subtotal rows under the groups, as Excel's Subtotal command writes them.** The core can (`subtotalRow`). With the
  group's own row it would be the same figures twice, some rows apart; without it, a closed group would have none. If a user
  asks, `"subtotals": "below"` can be added and no Board changes its meaning.
- **A group column the grid adds at the left**, as AG Grid and MUI X do. It is a column the AI did not write, that a View
  State, a Diff and an output would each need a rule for.
- **An AI that groups by drawing a pivot in tabular form.** A pivot answers aggregates; the rows are Show Details.
- **Figures handed to the grid as plain numbers.** A TypeScript grid's number is held to fifteen digits, so a large total would
  be shown rounded or refused, and `format`, `tone` and the engine read a cell's value alone: a count could not be told from an
  amount. A figure is an object that carries its own text, as a pivot report's cell is
  (`packages/pivot/src/report-grid.ts:24`). Its raw text, which a copy carries, is the exact figure's.

## Consequences

- `draw_board`'s schema grows by four members; the size is measured when it is written, as ADR-0723's was.
- `ShapedRow` is no longer always a row of the Snapshot. A row says whether it is one, a group's or the total's, and
  everything that reads a selected row's values (links, outputs) reads it through that.
- `ShapedColumn`, `GridViewSpec` and their TypeScript counterparts gain members; the core gains `orderValue`, `rowToggleLabel`,
  and, with the Diff, the toggled groups. All are additions.
- ADR-0342's "A grid view of a Board" gains the four members, ADR-0710 sections 3 and 6 the two options, and `CONTEXT.md`'s Board
  Diff names opened and closed groups. Row Group and Row Kind already say the rest.
- Totals are recomputed when the rows change, not when the grid paints. Shaping 100,000 rows gathered by two
  levels, measured in this repository's cloud container on 2026-12-24: in the Script Core under Node 329 ms with every group
  closed, 677 ms with every group open and 1,507 ms sorted as well; in C# on .NET 10 168, 329 and 694 ms.
