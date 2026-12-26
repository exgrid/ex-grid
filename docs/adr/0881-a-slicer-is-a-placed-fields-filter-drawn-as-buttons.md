# A Slicer is a placed field's filter, drawn as buttons above the report

*Asked for by the user, 2026-12-24: item 50 of the enhancement list, slicers and a timeline. This ADR is the slicer's; the
timeline followed with the filters by date it needs, as another kind of `slicer`
([ADR-0883](./0883-a-timeline-is-a-slicer-of-a-field-of-dates-and-writes-its-date-filter.md)).*

A filter in ExPivot was behind a menu. A reader could not see which regions a report covered without opening one, and
moving from one region to the next took four presses.

## 1. A Slicer is a setting of the Field Placement

**`slicer: 'buttons'` on a placement in Filters, Columns or Rows draws a box above the report with a button for each of
the field's Items.** What a press writes is the field's **Hidden Items**, those *Filter…* writes. There is one filter, set
in two places, and nothing to keep in step.

- **The Slicer goes where its field goes**, and leaves the report with it. A saved layout carries it.
- **A field in Filters with a Slicer is not drawn in the report filter band**: the same filter would stand on the page twice.
- **`setSlicer` on a field that stands in no Area places it last in Filters**, since a filter needs an Area. Excel leaves
  such a field unticked. Here the pane shows where the filter comes from.
- **Taking the Slicer away keeps the field and its filter.** A report never changes its figures because a control left.

*Considered: a list of slicers beside the four Areas, as Excel holds them.* A field could then be filtered by a Slicer and
by its placement at once, and every reader of a layout would have to put the two together.

**The layout's JSON version does not move.** A reader that does not know `slicer` passes it over and shows the same
figures, with the filter in the band. A Slicer of a kind the reader does not know is refused, as an unknown form is.

## 2. What a press means

| Press | What the report shows |
|---|---|
| an Item | that Item only |
| with <kbd>Ctrl</kbd> (<kbd>⌘</kbd>), or while **Multi-Select** is on | what it showed, with the Item added or taken away |
| with <kbd>Shift</kbd> | the run from the Item pressed last to this one |
| **Clear Filter** | every Item |

- **Taking the last Item shown away shows them all**, as Excel's does. A report of nothing is not a filter.
- **A press names its Item by key and acts on the layout as it stands then**, so presses faster than the report each act
  on the one before.
- **On a field that carries a Label Filter or a Value Filter, every press shows that Item only** and takes the filter's
  place. Which Items such a filter hides is known only once the report has landed; adding to them would make a press mean
  one thing before that moment and another after. The buttons show what the filter hides.
  *(ADR-0882, 2026-12-24: a Date Filter gives way too, and none does where the layout lets a field carry several.)*
- **An Item that first appears later is shown**, because the layout holds what is hidden (ADR-0060). A Slicer pressed to one
  region shows a region that arrives tomorrow as well. *Filter…* has always done so.

The Items are one Tab stop. The arrow keys, Home and End move among them.

## 3. What it draws

**The box is ExPivot's own markup under every Chrome**, coloured by the Visual Tokens the Field List's entries use. It
stands between the Pivot Toolbar and the report, Filters' first, then the columns' and the rows'.

**A Slicer draws at most 1,000 Items.** It stands on the page all the time, where *Filter…* is opened and closed. A field of
more says so and names *Filter…*, which has a search. It never draws the first thousand as if they were all.

A field's menu carries **Add as Slicer** and **Remove Slicer** (`add-slicer`, `remove-slicer`).

## Later

- A Slicer as a Chrome part, drawn by MudBlazor, Mantine or MUI components.
- Greying the Items that have no records under the other filters, as Excel does: it needs a question of its own.
- A place of its own on the page, and one Slicer over several reports.

## Consequences

- `draw_board`'s schema names the setting, so an AI can hand a reader a report with its filters in sight.
- New term: **Slicer**. Definition of Done: PV-81 to PV-83. Excel's own readings are 66 to 68 of
  `docs/specs/expivot/excel-behaviours.md`.
