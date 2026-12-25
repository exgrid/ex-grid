# Saved Reports are the application's, and the Pivot Toolbar opens, saves and deletes them by name

*Asked for by the user, 2026-12-24: item 54 of the enhancement list, saving a report under a name and opening it from a list.*

A Pivot Layout has always been the Consumer's to keep, and its JSON makes it a line to store. What each application then built
for itself was the list: a select of names, a box for a new one, and the question whether the report on screen is the saved one.

## The application holds the list, and the pivot shows it

**`savedReports` (`SavedReports`) is a list of `{ name, layout }`, a Saved Report each.** Given one, the Pivot Toolbar has
*Reports ▾*, whose menu lists the names in the order given; choosing one shows that layout. Given none, there is no button.
Where the list lives, a server, a file or the browser's storage, and who may see which, is the application's: the pivot
neither holds nor fetches it (ADR-0001's rule for data, kept for its reports).

**What the user asks is told as one operation, never as a new list.** `onSaveReport` (`OnSaveReport`) hears a name with the layout
on screen, and `onDeleteReport` (`OnDeleteReport`) a name. The application changes its list and hands it back. *Rejected: raising
the whole new list*, as `onLayoutChanged` raises a layout: two reports saved before the first list came back would lose one, on
a round trip's timing (spine rule 6). Each command stands only where its handler is given, so a list alone is read-only.

## What the menu says

- **The report on screen is marked**, by what its layout says, not by which was opened last: a field moved since takes the mark
  away, and moving it back brings it back.
- ***Save Report As…*** asks for a name, the last opened or saved report's to begin with. A name in the list says beneath it
  that it will be replaced, before OK; a blank one is refused. Names differ by any character, and lose the spaces around them.
- ***Delete "…"* stands only for the report marked.** Its layout is then still on screen, so a deletion by mistake is saved back
  under its name. That is why no confirmation asks.
- **A report whose field the source no longer has is not opened**, and the sentence names the field; the report on screen stays.
- With Defer Layout Update ticked, opening one replaces the pending layout too, as every choice of the toolbar's does, and
  saving saves the report on screen.

Two reports of one name, or a blank one, are refused when handed in.

## In every Chrome

The toolbar's view gains `reports`, its context `toggleReportsMenu`, a control and an anchor `reports`; the panel is the slot
`saveReport`. A Chrome made before draws its toolbar without the button, and nothing opens that it cannot place. In .NET,
`PivotToolbarView` gains two members with defaults, since a Consumer's Chrome reads it by name.
