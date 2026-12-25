# A Consumer declares a Header Button, the grid draws it at a header's right and notifies its press

*Decided on 2026-12-24, for ADR-0912: the user asked for all of ExPivot's Later rows, the dropdown on a report's headers among
them, and ADR-0059 left that one to an ADR on ExGrid's header.*

A Pivot Report's headers need Excel's dropdown: "Row Labels ▾" on a column's header, and "Column Labels ▾" on a Header Group. ExGrid
has a button in a header already, the column menu's ▾ (ADR-0010), whose commands are the display grid's own (sort, filter, hide,
pin). A report has none of those: its order and filters are the Pivot Layout's. A Header Group has no menu at all.

ADR-0734 met the same need in a cell, and settled the shape: the Consumer declares the button, the grid draws it and says it was
pressed, and what opens is the Consumer's.

## Declared by a function, asked for each header painted

`headerButton(place)` answers a `GridHeaderButton` or `undefined`. A place is a column's header, `{ column }`, or a Header Group's,
`{ group }`, by its `id`; a group with no `id` is never asked about. The button says its accessible name (`label`, never empty),
whether it is `filtered` or `sorted`, and whether what it opens is `expanded` now. The function's identity is the change signal, as
`cellButton`'s is.

*Rejected: a property of the column or of the Header Group.* A column handed anew paints every cell of its column again (ADR-0003),
and a button changes each time its menu opens.

*Rejected: the Consumer's commands in the column menu.* A menu's contents would cross the seam, and a Header Group has no menu to put
them in. The Consumer that wants a button wants its own menu.

## What the grid draws

- **The Cell Button's pictures**, in the band the ▾ stands in: the ▾, the funnel, the arrow, or both.
- **On a column that declares one, it stands in the ▾'s place**, and that column's menu does not open. Two buttons in one header would
  leave the reader to find out which is which.
- **An Auto width is charged for it** as it is for the ▾. A Header Group's label still charges no column (ADR-0032).
- A hidden header has none, and no key reaches one there.

## What a press does

A click, a tap, a script's click, or **Alt+↓ on a cell of its column** calls `onHeaderButtonPress` with the place and with `box`,
where that header stands in the grid's box, in CSS pixels. The box is computed from the offsets, tiers and scroll the grid holds:
nothing is measured (rule 2). Alt+↓ takes a Cell Button on the Focus's cell first, then the Header Button, then the column menu.

- It sorts nothing, selects nothing, begins no drag and moves no keyboard. An open edit is settled first; one that will not settle
  refuses the press, as it refuses a press on a header.
- A place whose header has gone since, or no longer declares a button, is not heard: the press is read against the header as it stands.
- A grid being pointed at from outside (ADR-0058) hands the press on as the column it landed on.

*Rejected: `openPopover` in the press, as a Cell Button's has.* ExPivot's menus are drawn by a Chrome in a frame of its own, with panels
that open in the menu's place. A Consumer that wants the grid's popover can ask for it later, and the press can grow one.

**A Header Group's button has no key of the grid's**: the Focus stands on cells, and a cell stands under several groups. A Consumer
that puts a command there offers it elsewhere for the keyboard, as ADR-0912 does.

## Later

ExGrid's Blazor component does not take it yet, as it does not take `cellButton` (ADR-0734 section 8).
