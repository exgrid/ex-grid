# A column may leave its own menu out, and a header's label never lies over its box

*Asked for by the user on 2026-12-30, for a grid with a column for each weekday, 46 px wide, in which a ✓ is all a cell shows. The user
settled that a column can leave out its own menu, that the others keep theirs, that Alt+↓ does nothing on such a column and an Auto width is
not charged for the button, that it does not follow from `queryable: false`, and that a label and a button never overlap. The names and the
rest of the detail below are this ADR's.*

This amends [ADR-0050](./0050-what-exsheet-asks-of-exgrids-core.md) (item 12, the grid's `hideColumnMenu`),
[ADR-0500](./0500-a-header-may-be-drawn-compact-with-one-box-for-the-menu-and-the-columns-state.md) (sections 1 and 2) and
[ADR-0029](./0029-the-presentation-surface-is-a-short-list-of-classes-and-tokens.md) (one class).

## Context

A name, five narrow columns headed Mon to Fri, and a sortable count. Two things were wrong with it in Chrome.

1. **Every narrow column had the ▾.** The menu of a column that is not `queryable` holds nothing to sort or filter, only hiding, pinning,
   sizing and selecting, and on a 46 px column the ▾ and its inset take 22 px of the 30 px between the paddings. `hideColumnMenu` removes it
   from the whole grid, and the name and the count then lose the filter they need.
2. **The label was painted over the ▾**, as `M…` with the ellipsis across the picture, in both Header Displays. ADR-0500 section 2 says that
   the label "is cut with an ellipsis in the room left of it, down to no label at all". What was observed there at 60 px and 40 px was the
   box, not the label beside it.

The cause of the second is a rule of the browser's. Where a line is too long, Chrome keeps its first letter however little room there is, and
paints the whole ellipsis after it. With 8 px of room `M…` is 26 px wide. `overflow: hidden` clips it at the padding edge of the element that
holds the text, and that element was the header cell, whose edge lies beyond the ▾. A cell cannot clip its own text before a child it holds.

## Decision

### 1. `hideColumnMenu` on a column leaves out that column's menu

```ts
// GridColumn, ActionColumnOptions and markColumn's options
readonly hideColumnMenu?: boolean;   // the menu is there unless given
```

Blazor's `GridColumn<TRow>` has `HideColumnMenu`, set in an initializer or a `with`.

- **It means for one column what the grid's option means for all**, so it has the option's name. The header has no ▾, and an Auto width and
  Size to fit charge it nothing for one. A sortable column's Sort, and the Filter of a column a Consumer filters itself, are marked as
  they are in any header without the ▾: the sort mark in its own box, the compact display's Header Box as a mark, the box a funnel takes
  while the column is filtered (ADR-0500, ADR-0502).
- **The grid's option wins.** With `hideColumnMenu` on the grid no column has a menu, and `false` on a column does not bring one back: two
  switches that each only take away cannot contradict each other.
- **Alt+↓ on such a column does nothing, and is still the grid's**, as on a grid that hides every menu. Left to the browser it scrolls the
  rows by a page, so one key would open a menu on one column and move the reader's place on the next.
- **It never follows from `queryable: false`.** Hiding, pinning, sizing and moving are in the menu too
  ([ADR-0581](./0581-a-columns-menu-moves-and-sizes-it-without-a-drag.md)), and a Consumer may want them on a column that cannot be
  sorted.
- **What the menu alone offers is then not offered on the column.** The grip still resizes it, its header still drags to reorder, and a
  Shift+click on the header still selects it. For the keyboard and for a single press, Move and Column width are the menu's
  (ADR-0581, WCAG 2.5.7 and 2.1.1): a Consumer that leaves the menu out and lets the columns be moved or sized offers them another way. This is
  said on the member's own documentation and on the Docs Site, and the grid does not refuse it, as it does not for the whole grid.
- **A menu that stands open on a column whose definition now leaves it out closes**, as one whose column is gone does. A press on a ▾ painted
  before the change opens nothing (the spine's sixth rule).
- **A date column with no menu asks for no `temporal`**, which its filter needed, unless the grid shows the Filter Row or the conditions
  across columns: a date can be typed for the column in those too.
- **The Filter Row's field is unchanged.** Where a condition can be shown only as a sentence, a press on the field opens the menu
  ([ADR-0853](./0853-the-filter-row-holds-each-columns-condition-as-a-line-of-text.md)); on such a column it opens nothing, as it does
  where the grid hides every menu.

A Consumer's own Header Button ([ADR-0911](./0911-a-consumer-declares-a-header-button-the-grid-draws-it-and-notifies-its-press.md)) stands
in the ▾'s place as before, whether or not the column has a menu.

### 2. A header's label stands in a box of its own, clipped where the header's box begins

The core writes a header's label into an element of its own, `ex-header-label`, internal (ADR-0029). It is clipped at its own edge, which is
where the ▾, the Header Box or a Consumer's button begins. In a header with none of them it is the cell's edge, as it was. The label's room
is what it was too: the text is laid out within the same paddings, so a label that was whole is whole, one that was cut is cut in the same
place, and nothing about a width changes. What is new is that what the browser paints past the room is not seen.

- **Down to no label at all**, as ADR-0500 has it: with less room than a letter, a sliver of the letter or nothing is painted, never
  anything over the box. The whole label is shown where the pointer rests (ADR-0859), and is the column header's name to assistive technology
  as before.
- **The sort mark of the standard display is drawn in that box**, after the label's text and on its line, so where the two do not both fit
  they are cut as one text, as before.
- **The Mark Column's label has no box.** Its checkbox stands on the label's own line
  ([ADR-0043](./0043-row-marks-belong-to-identity-and-are-held-by-the-consumer.md)), and a block around the label would break that line. Its header is the
  checkbox's, and what little label it is given is not cut by a ▾ in any width the checkbox fits.
- **No layout is read and no width is computed.** It is one element more per painted header and one rule in the stylesheet.

## Considered

- **`columnMenu: false` on the column.** It reads better alone. Beside a grid option named `hideColumnMenu` it would be a second word for one
  thing, and a boolean whose default is `true`, which no other member of a column's but `groupable` has.
- **A list of names on the grid** (`columnsWithoutMenu`). It puts a column's fact away from the column, and has to be kept as columns come and
  go.
- **No ▾ on a column too narrow for it.** The menu would come and go as a column is dragged, and the way back to a width would go with it.
- **Painting a ground behind the ▾**, as a Consumer's button has. A header's ground is the theme's, the band's stripe and the Heading Mark's
  at once, and an opaque box over a cut label still shows half a letter ending at nothing.
- **`text-overflow: clip`.** It paints no ellipsis, but the browser still paints the letters the cell does not clip, over the ▾.
- **A right margin on the text by a narrower cell**, with the ▾ outside it. It moves the ▾ out of the header cell, where the press band, the
  Header Group's edges and every Consumer's stylesheet find it.

## Consequences

- A Consumer's stylesheet that reached the sort mark by `.ex-header-cell::after` finds it at `.ex-header-label::after`. That was never on the
  stable list (ADR-0029).
- ExSheet and ExPivot draw their grids with the grid's `hideColumnMenu`, so section 1 changes nothing there. Their headers get section 2.
- FN-12m and FN-12n in the Definition of Done hold the two sections.
