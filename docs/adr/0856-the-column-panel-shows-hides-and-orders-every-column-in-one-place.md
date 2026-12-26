# The Column Panel shows, hides and orders every column in one place

*Decided on 2026-12-24, in the project thread "Strengthen ExGrid's editors and search", as item 31 of the gap analysis.*

## Context

A column's menu hides it, and nothing in the grid brings it back: the grid is handed only the columns it shows (ADR-0001), so it does not know that a hidden one exists. A Consumer has to
build a list of its own for that, and every one of them has to solve the same things: where a column shown again stands, and that a Header Group's members stay beside each other (ADR-0032). Ordering
thirty columns by dragging headers means scrolling the grid under the pointer.

## Decision

### 1. The Consumer names every column it could show

`columnChoices` lists them, those shown now and those hidden: a `name`, a `header`, and optionally `groups` and `required`.

```ts
columnChoices: [
    { name: 'Id', header: 'Id', required: true },
    { name: 'Cva', header: 'CVA', groups: ['Valuation'] },
    { name: 'Fva', header: 'FVA', groups: ['Valuation'] } ]
```

- `groups` are the labels a choice stands under, outermost first. Choices with the same labels stay beside each other through every move, so the order that comes back can be drawn under Header Groups. The panel cannot read
  them from `headerGroups`, which may name only the columns shown.
- `required` is a column the user cannot hide.
- Every column the grid is given is one of the choices, or the grid refuses the declaration by name: a column missing here could be hidden and never brought back.

The columns themselves stay the Consumer's. The grid is not handed the hidden ones as columns: it would then hold what is shown, which is View State (ADR-0001).

### 2. One answer, once

The panel is a draft with OK and Cancel. OK reports `onColumnsChosen({ columns, order, pinnedCount })` once:

- `columns`: the names to show, in order. The Consumer hands them back as `columns`.
- `order`: every choice in the panel's order, the hidden included. A Consumer that hands `columnChoices` back in it keeps a hidden column's place for the next time.
- `pinnedCount`: how many of `columns` are pinned, since hiding a Pinned Column makes the block shorter.

Applying each press as it is made was rejected. Each would be a layout of its own, and on a circuit a round trip; the grid under the panel would move with every one; and there would be no Cancel. `onColumnHidden` and
`onColumnOrderChanged` are not raised by the panel: three reports for one answer could be drawn half done.

**The answer is to the columns the panel was opened on.** When the Consumer hands the grid other columns, another order or other choices while it stands, the panel closes and reports nothing.

### 3. The order in the panel

The shown columns stand as the grid shows them. A hidden one stands beside the choices it shares its groups with, after the nearest that comes before it in `columnChoices`, and never in the middle of a group that is not its own.

A move takes a column past one neighbour, or a whole group past one neighbour, inside its own group and on its own side of the pinned boundary: what a header drag may do (ADR-0011, ADR-0032). The Pinned Columns stand
under a heading of their own. The panel pins nothing; the column's menu does.

A row is moved by dragging it, by its two arrow buttons (WCAG 2.5.7), or by <kbd>Alt</kbd>+<kbd>↑</kbd> and <kbd>Alt</kbd>+<kbd>↓</kbd>. While the search field holds words, only the columns found are listed and nothing moves, because
the neighbour a column would pass might not be on screen.

At least one column stays shown: with none there is no header, and no menu to open the panel from.

### 4. Where it opens from

The column menu's **Columns…**, which stands in every column's menu once `columnChoices` is declared and is left out otherwise, and `openColumnPanel()` on the handle, for a button in the Consumer's toolbar. The panel stands in the grid's
popover frame. The core draws it under every Chrome from the Chrome's tokens, as it draws the Filter Builder (ADR-0855).

There is no band or button of the grid's own for it. The band above the header holds what is asked of the rows; a button for the columns there would take a row's height from every grid that has the panel.

### 5. Grouping by a column is not in it yet

Grouping the rows by a column (ADR-0862) is being added in another stack of pull requests. Once both have landed, the panel can carry that choice too. Nothing here has to change for it: it is one more member of the answer.

## Consequences

`GridCommandIds` gains `Columns`. A Chrome that lays out the menu's commands draws it with no change, by its label. The words are `columnPanelLabelIds`, resolved through `commandLabel`.
