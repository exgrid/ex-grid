# A Blazor adapter fills a slot by moving its Razor into it, and the script wires the controls

*Proposed on 2026-10-27 in the project thread "ExPivotのBlazor包みを仕上げる" ("Finish ExPivot's Blazor
wrapper"), as every product's Blazor adapter reached its Chrome at once, and decided by the user on
2026-10-28: option A, sections 1 to 6 below.*

This fills in [ADR-0370](./0370-the-whole-family-moves-to-typescript-and-blazor-only-adapts-it.md)
section 1's "fills Chrome and Template slots with Razor components", which says what a Blazor adapter
does but not how, and amends [ADR-0010](./0010-chrome-seams-column-menu-editor-loading.md)'s C# Chrome
contracts for the Script Core.

## Context

On 2026-10-27 (`main` at `90c1036`):

- **The Script Core's slots are mount functions.** A Chrome slot is `(slot, context) => cleanup`
  (ADR-0350 section 5): the core makes the slot element where the part stands, hands a context of data
  and functions, and calls the cleanup when the part goes. ExGrid has eleven slots, ExPivot ten, ExSheet
  and ExChart their own.
- **React fills a slot through a portal, and a hook wires its controls.** `useMenuItems`,
  `useFilterPanel`, `useCellEditor` and the rest hand the contents props to spread: the role, the
  `data-ex-claims` an input is numbered by (ADR-0240), and handlers that ask the core what a key means
  (`resolveKey`), take the focus a request asks for (`takeFocus`, ADR-0204) and report a popup of their
  own. The core reads a text field's value from the field drawn, never from the framework's state.
- **The Blazor adapters refuse every slot.** `ExGrid.Script.ExGrid` refuses a Template column by name and
  takes no Chrome; `ExPivot.Script.ExPivot` takes no Pivot Chrome. `ExGrid.MudBlazor`,
  `ExPivot.MudBlazor`, `ExSheet.MudBlazor` and `ExChart.MudBlazor` still run only over the C# core.
- **The C# Chrome contracts were written for a core in .NET.** `IGridChrome`'s and `IPivotChrome`'s
  contexts call into the core synchronously: `ColumnMenuContext.ResolveKey` answers a key at once,
  `CellEditorContext.TextChanged` reports each text before the Enter that commits it arrives on the same
  circuit. Over the Script Core both cross the circuit, and on the Server host a key resolved in .NET or a
  text sent from .NET reaches the core a round trip after the Enter the browser has already handed it:
  the edit would commit the text before the last keys, which is spine rule 6 broken.
- **The ExSheet, ExChart and ExBoard Blazor threads wait on this**, so it is decided once, here.

## Options considered

| | A. Move the Razor into the slot (portal) | B. A Blazor root component per slot | C. The MudBlazor Wrappers become a theme only |
|---|---|---|---|
| How | The adapter renders each standing slot's fragment in its own tree, beside the root; its script moves the element into the slot | The script adds a root component on the slot (`Blazor.rootComponents.add`) | The Script Core's built-in markup is drawn, coloured by a `MudTheme` mapped to Visual Tokens |
| MudBlazor's components in the grid | Yes, as today | Yes | No: the built-in menus, panels and editor, in MudBlazor's colours |
| Cascading values, the Consumer's services and component state | Kept: the fragment renders in the Consumer's tree | Lost: a root component has no parent, so `MudThemeProvider`'s and a page's cascading values do not reach it | Nothing to keep |
| What a Consumer adds to `Program.cs` | Nothing | `RegisterForJavaScript` for every component a slot may hold; Blazor Server's `MaxJSRootComponents` bounds the slots open at once | Nothing |
| A Consumer's own Razor Chrome, and Template cells | Both | Both, each registered | Neither Chrome; Template cells still need A's mechanism |
| Cost | Every C# context rewritten over the Script Core's, and each MudBlazor Wrapper rewritten against it | A's, plus the registration and the lost context worked around | The least: each MudBlazor Wrapper shrinks to a theme mapping, Cell Metrics and a density |

**A is chosen** (recommended, and the user's choice). It is what ADR-0370 section 1 already says the Wrappers do ("fills the Chrome seams
with MudBlazor's components"), it keeps the MudBlazor Wrappers in step with the Mantine and MUI ones, which
fill the same slots with their kits' components (ADR-0390), and a Template cell needs its mechanism
whatever is chosen. B costs A's work and loses what A keeps. C is the cheapest and changes what a
MudBlazor Wrapper is: a Blazor Consumer would get MudBlazor's colours but none of its controls inside the
grid, and could write no Chrome of its own.

## Decision

### 1. The Razor renders in the adapter's tree and the script moves it into the slot

The component renders, beside its root and never inside it, one holder per standing slot: a hidden
element whose only child is the element the slot's fragment is drawn in. That child never gains siblings,
so Blazor never inserts beside it, and its own children are Blazor's to change as they are anywhere.
When the core mounts a slot, the adapter's script asks .NET for the fragment; once .NET has rendered it,
the script moves the child into the slot. At the cleanup the script moves it back into its holder,
synchronously and before the core takes the slot away, and .NET removes the holder at its next render.

Blazor keeps the element's identity, its delegated events (heard on the document, ADR-0240) and the Razor
component's state while it stands in the slot, and the fragment renders under the Consumer's cascading
values and services, `MudThemeProvider`'s and `MudPopoverProvider`'s among them.

*Note of 2026-10-28.* The contents go back to their holder at the end of the task in which the core took
the slot away, not synchronously at the cleanup: a focus request takes the slot away and mounts it again
in one task, and contents moved out and back would drop the keyboard they hold. Contents that held the
keyboard as their slot went hand it to the product, never to the page's body. The mechanism is one host
for every product, the Shared Script's `RazorSlotHost` (ADR-0411) and .NET's `RazorSlotHolders`, compiled
into each adapter that fills slots with Razor: a product registers each of its slots as a kind, which says what its context crosses as,
how the contents are wired, whether they take the keyboard and when they stand whole. A product without a
Settled Mark or an Input Order, ExChart's, gives the host neither, and none of its kinds may take the
keyboard: a host handed such a kind without an Input Order and a way to hand the keyboard back refuses it.

### 2. Razor draws; the script wires

What a slot's controls do on a key, a press, a focus request or a popup of their own is wired by the
adapter's script on the moved markup, from attributes the contents write: a menu item's index, the panel's
first, last and search controls, the value list, the text field the core reads. The wiring is the logic
of React's hooks (`useMenuItems`, `useFilterPanel`, `useFindPanel`, `useCellEditor`, the Formula Bar's and
the Name Box's), moved into plain DOM functions in the Script Core's packages that React's hooks and
Blazor's script both call, so the two adapters cannot drift.

So a key on a MudBlazor menu item is resolved in the browser against the core's place for the menu, a
focus request is taken in the browser, and the text the core commits is read from the field drawn, never
from .NET. Nothing a key means waits on the circuit.

*Note of 2026-10-28, as the filter panel was built:* a choice is read in the browser too, from a control
the browser hears, never from a component's .NET handler. A value's checkbox, the search box, an
operator's `select`, a condition's value and the join each carry an attribute
(`ScriptSlotAttributes.Filter…`), and the script hands the change to the core as the browser fires it.
A checkbox names its entry by index, read against the view the contents were drawn from, whose number the
element they are drawn in carries (`data-ex-version`): the value the user saw, though the core's list has
moved since. A text field is drawn with no value bound to the view, which arrives a round trip behind
the typing (SRV-7); a value field is given the operand it opens with, and nothing after.

*Note of 2026-12-31, as a value was found shown clear that was ticked (ADR-0451):* a press ticks the browser's own
box at once, a round trip before .NET draws it, so the box is not what .NET last wrote. Two things made it stay wrong
once everything was drawn. A search typed and a value pressed before the list was narrowed: Blazor kept that value's box
for the value drawn in its place, tick and all. And several changes drawn at once, which is what a circuit does once ten
drawings wait for the browser's word: a box pressed, and put back by "(Select All)", is to .NET as it was, and nothing is
written. So:

- **A list whose rows can change is keyed by what each row stands for** (`@key`), never left to its place. Two values that
  read alike are told apart by their order.
- **A slot's kind names the checkboxes its contents draw from the data** (`RazorSlotKind.ticks`), and once the contents
  drawn from the data last sent stand, each box is given the tick those data say, "some of them" (`indeterminate`)
  included. Not before: on older contents a press is on its way that the box already shows. It is the rule the panels' text
  fields have.
- **A component that ticks itself is not used for one.** `MudCheckBox` hears the change in .NET as well, which the
  script cannot keep from it (Blazor listens on the document, before anything inside), and draws its own answer; it stays
  so where the next `Value` is the one it had. The Wrappers draw it as `MudDrawnCheckBox`, which is ticked as its `Value`
  says and nothing else.

What a press means is as it was: the value the row said, to the other state than the one its box was in.

### 3. What crosses the circuit

- **To .NET:** the slot's context as data: words, commands' ids and whether each is enabled, the column,
  the type, and a part's view (the filter panel's, the find panel's, the editor's) each time the core
  changes it, as React's hooks re-render on the context's `subscribe`.
- **To the browser:** what the contents' own handlers do that the attributes do not carry: a choice
  ticked in a MudBlazor checkbox, an operator chosen in a `MudSelect`, a command invoked from a component's
  `OnClick`. Each calls the core's function for it. An input that commits or moves the keyboard is numbered
  in the Input Order by the `data-ex-claims` the contents write, as under the C# core (ADR-0240).
  *Note of 2026-10-28:* this path is not used for a choice that a commit reads. `MudSelect` tells .NET
  of a choice only after awaiting the close of its list, so on a circuit the choice reached the core after
  an Enter typed straight after it, which had applied the panel without it: an outcome that depended on
  the round trip (spine rule 6). `MudGridChrome`'s filter panel therefore draws its operators as native
  selects and a condition's value as text for every type, as the MUI Wrapper's does, and section 2's
  note reads each in the browser.
- **Never:** a member that must answer synchronously. `ResolveKey`, `TextChanged` and the pull for
  distinct values are not carried; their work is section 2's or the view's.

### 4. The C# Chrome contracts are rewritten over the Script Core's

`IGridChrome` and `IPivotChrome` keep their names and their slots; their contexts become views of the
Script Core's slot contexts (section 3), with the attributes of section 2 named as constants. A Chrome
written against the C# core's contexts is rewritten; each product's Change Note says so (ADR-0190). The
MudBlazor Wrappers are rewritten against the new contexts, keeping their components and their look.

*Note of 2026-10-28, as the first slice was built on ExGrid:* while the C# core still draws the
grid (ADR-0350 section 7), the views stand beside its contexts rather than replacing them, so a Chrome
answers both cores. `IGridChrome.ScriptSlots` names the slots a Chrome fills over the Script Core, and
each is asked for through an overload that takes a view (`ColumnMenu(GridMenuView)`,
`ContextMenu(GridMenuView)`, `LoadingIndicator(GridLoadingView)`); the members have defaults, so no
Chrome breaks before the C# core goes, and the C# contexts go with it. A slot a Chrome does not name
stays the Script Core's own. `ScriptSlotAttributes` holds section 2's attributes, `MenuItem` first.

*Note of 2026-10-28, as the find panel was built:* a product that draws a part of its own in a grid
slot keeps it where a Wrapper forwards the Grid Chrome's slots. ExSheet's find panel is its own, with
Within (ADR-0332 section 5), and a grid's panel drawn in its place would search the Sheet shown alone, so
`MudSheetChrome` forwards every slot `MudGridChrome` names except `FindPanel`; a Sheet Chrome's own find
slot over the Script Core is ExSheet's to add.

*Note of 2026-10-28, as ExPivot's first slots were built:* `IPivotChrome` follows the same shape.
`IPivotChrome.ScriptSlots` names the pivot's slots a Chrome fills (`Menu`, `Toolbar`, `StaleReport` so
far), each asked for through an overload that takes a view (`Menu(PivotMenuView)`,
`Toolbar(PivotToolbarView)`, `StaleReport(PivotStaleReportView)`), and the report grid's slots are the
Grid Chrome's that `IPivotChrome.GridChrome` answers, named by its own `ScriptSlots`.
`PivotScriptSlotAttributes` holds the pivot's attributes: `MenuItem`, a `Press` that names the
context's callback, and a `Control` and an `Anchor` that hand an element in by name as a React `ref`
does, and hand it back when the contents go. An anchor is drawn empty, because the pivot places a
popup's frame in it and a Razor child beside the frame would be moved by Blazor's diff. The grid's slot
kinds moved into the Shared Script (`gridRazorSlotKinds`), so ExPivot's adapter fills its report grid's
slots with the kinds ExGrid's uses.

*Note of 2026-10-28, as ExPivot's panels were built:* the panels follow the grid's filter panel. A text
field (`Text`) is read as it is typed and drawn with the text it opens with, never bound after; the
script writes the draft into it only where the two differ, so Value Field Settings…' caption follows the
Aggregation as the built-in panel's does. A choice (`Choice`) is a native select, or a radio button
naming its `Value`, read in the browser; Filter…'s Items (`Item`) are ticked against the Items they were
drawn with. OK that cannot apply is drawn `aria-disabled`, not disabled: a disabled OK drawn a round trip
behind the ticks would drop a press the pivot would take, and the pivot refuses one it cannot, saying why.
A part's marks are read only outside its anchors, since what stands in an anchor is another part the
pivot placed there with marks of its own (the report filter band in the toolbar's). Space, Delete and
Backspace on a checkbox or a radio button in any slot's contents are stopped above the control, so they
do what the browser's own control does: MudBlazor 9's checkbox takes them in its .NET handler and ticks
or unticks the box it draws with no `change` the script hears, which left the box disagreeing with the
draft (found in review). Filter…'s (Select All) is judged on the draft as it stands, not on the box as
drawn, so two presses come to the same Items however many renders arrive between them (spine rule 6).

*Note of 2026-10-28, as the PivotTable Fields pane and Show Details were built:* every part of the pivot
now has a slot (`FieldList`, `DetailsTabs`, `DetailsDialog` beside the seven above). An entry of an Area
is named by its place (`Entry`, `area:index`), so a press, a drag or a drop is judged against the Areas
as they were drawn and refused when they have changed since, rather than applied to the entry that now
stands in that place (spine rule 6); whether an entry can be dragged is set from the pivot's view as it
stands, not from the drawn one. A field's box, the Defer Layout Update box and a drag between Areas are
the browser's own events, heard where they happen, and an event inside an anchor is the part placed
there. The sheet tabs are buttons in a `tablist`, not a tabs component, because the pivot owns which
sheet is shown and a component that keeps its own active tab would disagree with it for a round trip.

*Note of 2026-10-30, as a drag pressed straight after a tick was found refused:* a drag's start is judged
on the entry dragged alone: it starts while the place it was drawn at holds the same field, and is refused
once that place names another. Judged against the whole Areas, a field ticked into any Area refused every
drag for the round trip before .NET drew the pane again, though the entry pressed was the one the pane
still shows there: on the Server host the browser's drag died at once and nothing was dragged. The
gesture still carries what it was taken against (spine rule 6); a press and a drop are judged against the
Areas as before, since a drop lands at an index among entries that may have moved.

### 5. A slot's contents arrive a render later, and the grid is settled only once they stand

On the Server host the contents arrive a round trip after the slot. Meanwhile the core already owes the
opening focus (ADR-0204), numbers the inputs that arrive (ADR-0240), and answers a menu's keys against the
place it keeps, which needs no drawn item: a key typed on the grid while a menu's contents still owe
the opening focus is the menu's, and a move it makes renews the focus request, which names the item
the place stands on (`focusItem`), so the contents take the keyboard there when they arrive (note of
2026-10-28: the first build answered such a key as the grid's, and a Server-host test of End and
Enter typed as the menu opened caught it). The Settled Mark (ADR-0220) is not raised while a mounted
slot's contents have not been moved in, so a test reads a part only once it stands, and a reading never
depends on the round trip's length (spine rule 6).

*Note of 2026-10-28, as the filter panel was built:* keys typed before a panel's contents arrive have no
place the core keeps to be answered against (a Space on a value, letters in the search box), so the
Blazor adapter holds every input made after a part that takes the keyboard is mounted, in its order
(ADR-0240's `inOrder`), until that part's contents stand and have taken the keyboard, and the core then
takes each where the keyboard is, its default done as the held inputs' are. A menu's keys reach its
drawn items this way on Blazor; the core's answer against the menu's place stays for an adapter that
holds nothing. A loading indicator, which takes no keyboard, holds no input.

*Note of 2026-10-28, as ExPivot's slots were built:* a product with more than one grid holds the inputs
and the Settled Mark of the grid the slot stands for, so the host's `hold`, `order` and `keyboardBack`
are handed the slot: ExPivot answers the grid whose Input Root the slot stands in, a Show Details
grid's or the report's (`PivotHandle.gridAround`, `holdSettled`). Building it found that the TS pivot
made its report grid on a root not yet in its box, so the grid took its own root as its Input Root and
kept an order of its own, against section 6 of ADR-0240; the root now stands in the pivot's box before
the grid is made. A report that draws no grid has no order to hold inputs in: a key typed before an
empty report's Layout menu's contents arrive is not held, and the Settled Mark held meanwhile waits for
the report's next grid. A part a grid mounts before placing it, as a grid's first paint mounts its loading
indicator, stands in no Input Root yet: its hold takes every grid's mark, and the mark of the grid it comes
to stand in once that grid is made. This gap stays until the pivot keeps an order of its own beside its grids.

*Note of 2026-10-28, as Show Details' tabs and dialog were built:* the focus the pivot owes to a control
not yet drawn was let go by the first focus, press or key anywhere in the document, so a key typed as
Show Details opened, held in the pivot's order until the new tab or the dialog's Close stood, let that
focus go before the control arrived: the key was then taken on the report the records cover, or on the
page (Server-host tests of a key at a 150 ms round trip caught both). A key no longer lets owed focus go,
since a key that moves the keyboard moves focus, and one typed meanwhile is held to be taken where the
owed control stands. The dialog's frame also takes the keyboard as it opens, when the keyboard was the
pivot's, so the report it covers, made inert, does not drop it on the page while Close is on its way.

*Note of 2026-12-10, issue #574:* React's adapter holds too. Its contents were taken to need no hold: they are
rendered in the microtask after their slot's mount, before the browser hands over the next input. But the core
hands inputs over itself. The inputs held behind a Pending Commit or placed work are taken one after another in
one task (ADR-0380 section 3), so the key after a held key that opened a Wrapper's editor was taken before the
editor's field stood. The commit that followed threw `The cell editor's contents drew no text field to commit`,
the editor was left open, and the inputs behind it were lost (seen in a Consumer's application on 0.3.0, driven
by Playwright with a Mantine Chrome). A word typed after a held Ctrl+F went into a cell's editor in place of the
find field, which under a built-in editor would have been written to the cell. `GridPortals` therefore places a
hold in the product's Input Order (`inOrder`) at the mount of a part that takes the keyboard, the two menus, the
filter panel, the find panel and the Cell Editor, and a Sheet's Format Cells, and lets it go once the render it
owes is made. For an input of the browser's the hold begins and ends inside that input's own task, and nothing a
user or Playwright does meets it. In a replay the next held input waits for it, as it waits for a Razor Chrome's
contents. So the note of 2026-10-28 above, as the filter panel was built, is the rule of every adapter whose
contents are not drawn by the time its mount function returns, and no adapter is exempt for being quick. One
thing changes for a script: an event it dispatches in the same task as the input that mounted such a part is
held until the part is rendered, where it was taken at once against a part not yet drawn. ExPivot's, ExBoard's
and ExChart's React adapters hand `GridPortals` no order: their products place no work and hold no commit from
React, so no input is taken again there. The order was fixed in the adapter and not in the core's replay, since
only the adapter knows when its contents stand: the core waiting for a slot's owed focus would wait for ever on
a menu with no enabled item, and waiting on the Settled Mark's holds would make every held key wait for a
loading indicator's round trip, which that note refuses.

### 6. Template cells use the same mechanism, and ExGrid takes it first

A Template cell (ADR-0020) is a slot like any other, drawn from the row .NET holds. The mechanism is built
on ExGrid first, `ExGrid.MudBlazor` over `ExGrid.Script.ExGrid`, and each product's Blazor adapter then
uses it for its own slots.

## Consequences

- A Blazor Consumer keeps MudBlazor's components inside the grid, and a Chrome of its own, with nothing
  added to `Program.cs`.
- Every Chrome written against the C# core's contexts, the four MudBlazor Wrappers included, is rewritten
  once. The contexts lose their synchronous members.
- React's Chrome hooks become thin calls of DOM functions the Blazor adapters share.
- The adapter renders holders beside its root, so the component's markup is the root and its holders. A
  Consumer's CSS that selects the component's element by position (`:first-child` of a wrapper) still
  finds the root first.
- A layer-3 spec that judges a Razor-filled slot is a Blazor spec (ADR-0370 section 11), on both Blazor
  hosts.

*(2026-12-24, [ADR-0876](./0876-a-row-panel-is-room-under-its-row-that-the-consumer-fills-and-the-source-opens.md).)* **The grid's own `RowPanel` is a slot of this
kind too**, without a Chrome: .NET renders the page's fragment for the row it holds, and the adapter puts it in the Row Panel the core opened. It
says when the contents asked for stand there, which is what F6 waits for before it hands them the keyboard.
