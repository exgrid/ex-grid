# A position may stand in groups, whose names are said once under them

*Seventh pull request of the charts the user asked for on 2026-12-24
([ADR-0750](0750-an-amount-is-a-bar-from-zero-beside-or-on-top-of-the-others-at-its-position.md)). What is decided here was
decided inside that request, for the user to change.*

## Context

A pivot chart of two row fields named each position by its whole path, `North America / Canada`
([ADR-0752](0752-a-pivot-chart-is-the-chart-of-a-pivot-report-made-from-the-report-itself.md)). Said in full under every bar, the
region is there twelve times, takes the room the country needed, and pushes the names to 90 degrees, where they are cut:
the pictures of that pull request show `North America / C…` twice, which are Canada and Costa Rica to nobody. Excel's pivot
chart writes the country under its bar and the region once, under its countries.

It is not only a pivot's: months stand in years, tenors in currencies, desks in regions.

## Decisions

### A labels axis takes groups

`groups` (`Groups` in C#) says, for each label, the names of the groups its position stands in, outermost first:

```ts
axis: { values: 'labels', title: 'Region / Country',
    labels: ['Canada', 'Mexico', 'France', 'Italy'],
    groups: [['North America'], ['North America'], ['Europe'], ['Europe']] }
```

- **Neighbours whose groups have the same names from the outermost down are one group**, whose name is said once. The same
  names further along the axis are another: an order by value that parts a region says so. The order is the Consumer's, as
  the labels' is; the chart does not gather what they left apart (spine rule 3).
- **Positions may stand in different numbers of groups.** One with none has its own name alone, under or beside its bar,
  whatever stands around it.
- There is a list for each label and no more, or the definition is refused; and so are groups on dates and numbers, which are
  read off an axis that already says year and month.

### The whole name is said wherever a name is said alone

The tooltip, the table, the files, the summary, the notes and Chart Filters write a position as `North America / Canada`.
Under the bars the group stands beside the name; in those places nothing does, and `Other` of one region is not `Other` of
the next.

### Under the plot

The names stand first, by [ADR-0754](0754-every-name-of-a-labels-axis-is-shown-whatever-the-series.md)'s rule and with its
angles, and are now short enough to need them less. Under them is a line for each level of groups, the innermost first: **a
thin line as long as the group's positions, with its name centred under it.** The names keep the third of the chart's height
they may take, and a level adds a line and a half of text, so a name that was whole is not cut for its group's sake.

A group's name is written level and never turned. One wider than its positions is cut with `…`, and one of which not even a
letter fits is left out and counted with the names that do not fit; the tooltip says each whole.

### Beside a Down axis

The groups stand left of the names, the outermost leftmost, each with its line down its positions and its name beside the
line's middle, written level: names one above another are read as a list, where Excel turns the outer ones on their side.
Names and groups together take at most half of the chart's width, where names alone take two fifths
([ADR-0753](0753-a-charts-positions-run-down-its-side-and-its-bars-lie-across.md)); where they ask for more, the widest are cut
first, so a short name is not cut for a long one's sake. A group of one row has a row's height, which is enough for its name.

### The pivot chart uses it

A position of a Pivot Chart is named by its innermost Item and stands in the groups of its outer ones. A collapsed Item is a
position under its own name, in the groups of the Items above it, if any: closing Europe puts `Europe` under its one bar,
where the reader's eye already is for a name, and not on the regions' line, where one bar's width would cut it.

### A Chart Spec names the groups' columns (2026-12-24)

`"groups": ["region", "desk"]` on a labels axis names the columns that say which groups a row's position stands in, outermost
first ([ADR-0320](0320-an-ai-draws-a-chart-by-writing-a-chart-spec-that-names-data-it-never-holds.md)). The table of every
series holds them; `x` itself is not one of them.

- **The reader gathers each group's positions**, in the order the rows first show the groups, and the positions within each.
  A definition's order is the Consumer's, as above. A spec's is not: its labels stand in the order the rows first show them,
  which the reader made, and an AI cannot reorder a table it never holds. Rows ranked by size would part every region, and a
  long table would put a country first seen in February after the last region. A line's points then run along the axis and
  not down the table.
- **A `change` is not gathered.** Its rows' order is what it adds up in, and moving one across a total would change what the
  total says. Its groups stand where its rows do.
- **A position is its groups and its label together**, so `Other` of two regions is two positions. A Reference Line or an
  Event Mark names one by its label where one position has it, and whole where several do: `Asia / Other`. A name that says
  several marks none of them, and a remark says how to name one. It is no refusal, as a chart drawn again over tomorrow's
  rows may hold a second `Other`.
- **A row whose innermost groups are empty stands in fewer**, in none where all are. An empty one round a named one is
  `(blank)`, as a split's value is ([ADR-0811](0811-a-chart-spec-splits-a-long-table-into-a-series-a-value-and-names-a-series-look.md)).

## Rejected

- **Lines between the groups, from the axis down**, as Excel draws them: they cross names at 45 degrees, and at 90 say no more
  than the gap between two brackets does.
- **Turning a group's name where its positions are narrow**: the depth it would take is the names'.
- **Labels that are paths**, `labels: [['Europe', 'Italy'], …]`: every reader of `labels` would have to know two forms, and a
  chart already written keeps working with a key beside it.
- **Working the groups out from a separator in the labels**: a name may hold a slash.

## Later

A click on a group's name; and an events' table that says its positions' groups in columns, where it now says a name whole.

*(2026-12-25: an axis of dates knows its groups itself, and with `grouped` says its months over their year and its days over their month, under the same lines
([ADR-0946](0946-a-dates-axis-may-say-each-year-once-under-its-months-and-a-bars-tick-is-its-own.md)). `groups` stays the labels'.)*
