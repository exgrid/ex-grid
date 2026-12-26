# The Field List is Excel's pane, and ExPivot decides what every move in it means

*(Numbered ADR-0060 until 2026-10-01. ExSheet's Pointing Scope took ADR-0058 first, and ExPivot's
ADRs moved up by one into the block [`docs/agents/numbering.md`](../agents/numbering.md) reserves
for them. Commit messages before then use the old numbers.)*

*(Proposed 2026-09-30 with [ADR-0059](./0059-expivot-is-a-pivot-table-drawn-by-exgrid-as-its-consumer.md),
and decided with the user the same day. The grilling kept the pane and its rules as built. It added
three things, each marked **Changed when decided** below:*

- *the Pivot Toolbar above the report, with the Layout menu and the pane's toggle (Q4, Q17);*
- *Defer Layout Update (Q14);*
- *a correction to how a drop target says what it accepts, which brings the text in line with what
  was built.)*

The **Field List** is where a user builds a report: Excel's "PivotTable Fields" pane. It is
ExPivot's own UI, not ExGrid's, and it stands beside the report, on the right by default. *(Note, 2026-12-24: or at a
place the Consumer gives it on the page, [ADR-0784](./0784-the-field-list-stands-at-a-place-the-consumer-gives-and-stays-the-pivots.md).)*

- **At the top**, it lists every Pivot Field the source offers, each with a checkbox, and a search.
- **Below that**, it shows the four **Areas** — Filters, Columns, Rows and Values — each listing the
  fields placed in it.
- **At the foot**, it has Excel's **Defer Layout Update** checkbox and its **Update** button.

## What each gesture means

The rules are the engine's functions (`PivotLayoutEdits`), so the component, a substituted Chrome
and a server all apply the same ones
([ADR-0060](./0060-the-pivot-engine-answers-as-excels-pivottable-and-is-the-reference.md)).

- **Ticking a field** that stands nowhere places it where Excel does. A field declared Number goes
  to Values, with its default Aggregation. Any other field goes to the end of Rows.
- **Unticking a field** removes it from every Area it stands in, each of its Value Fields included.
- **A field stands at most once across Filters, Rows and Columns.** Placing it in one of them moves
  it out of the other two, and **its settings travel with it** — its Hidden Items, order, subtotals
  and collapse state — as a PivotField's do in Excel.
- **A field may stand in Values any number of times**, each time as a Value Field of its own, and
  also in one of the other Areas. `Region` in Rows with `Count of Region` in Values is an ordinary
  report.
- **Dragging** a field from the list, or a placed entry from an Area, and dropping it on an Area
  places it where it was dropped. That is a move between Areas, or a reorder within one.
  - A field dropped on Values from the list becomes a new Value Field.
  - An entry dropped on Values from another Area moves there.
  - A Value Field dropped on another Area moves there too, as Excel does.
- **Dropping an entry on the list of fields or this ExPivot's report removes that placement.**
  Other placements of the same field remain; the Source Records are unchanged.
- **Σ Values** appears in Columns when a second Value Field is placed, and leaves when fewer than two
  remain.
  - It moves between Rows and Columns only.
  - In the first version, it always stands innermost in its Area (ADR-0060), so a drop anywhere in
    the other Area moves it there, last. *(Note, 2026-12-24: it stands where it is dropped, and its menu moves it
    among its Area's fields; a field dropped below it stands inside its blocks,
    [ADR-0782](./0782-the-values-pseudo-field-stands-at-any-position-of-its-area.md) section 3.)*
- **Some edits are refused**: hiding every Item of a field, and giving a Value Field a caption that
  another already carries (ADR-0060).

**Each placed entry has a menu, Excel's.**

- It offers Move Up, Move Down, Move to Beginning and Move to End.
- It offers Move to Report Filter, to Row Labels, to Column Labels and to Values.
- It offers Remove Field, and Field Settings… or Value Field Settings….
- **A field in Rows or Columns also carries the commands Excel puts on its dropdown in the report**:
  Sort A to Z, Sort Z to A, Filter…, and Expand and Collapse Entire Field. The report's headers here
  carry no dropdown (ADR-0059). *(Note, 2026-12-24: they do now, over these same commands,
  [ADR-0912](./0912-a-reports-headers-carry-excels-dropdowns-over-the-layouts-own-commands.md).)*
- A field in Filters carries Filter….
- *(Note, 2026-12-24: a field of numbers or dates in Rows or Columns also carries Group… and Ungroup, as Excel's Context
  Menu does, [ADR-0783](./0783-a-layout-groups-a-field-and-the-source-sorts-its-records-into-the-groups.md) section 4.)*
- **A command that would change nothing is disabled.** It is never offered and then ignored.

The panels:

- **Field Settings…** sets a row or column field's subtotals (Automatic or None) and its order: by
  label, ascending or descending, or by a Value Field.
- **Value Field Settings…** sets the caption, the Aggregation, Show Values As and the number format.
  - The number format is a .NET format string. It is shown on a sample before it is applied, and one
    that cannot format is refused.
  - **An Aggregation the Pivot Source does not answer is offered disabled, with the reason**
    ([ADR-0066](./0066-expivot-asks-a-pivot-source-and-a-server-answers-with-leaf-aggregates.md)).
- **Filter…** lists all of the field's Items, in the field's order, each ticked while it is shown,
  with (Select All) and a search that narrows the list.
  - The search only narrows what is listed. Applying keeps every tick as it stands. *(Excel's search
    replaces the filter with its results unless "Add current selection to filter" is ticked. That
    rule is later.)*
  - At most 10,000 Items are listed at once, and beyond that the search narrows them. Painting a
    million checkboxes is not something to execute: principle 5 puts the cap on what cannot be.
  - The Items come from the source, under the report's Source Version (ADR-0066).

**Every change is a new Pivot Layout**, applied at once and raised through `LayoutChanged`
(ADR-0059). A panel's edits are a draft the core holds until OK; Cancel and Escape discard it.

**Defer Layout Update.** *Changed when decided* (Q14). The proposal left it for later, "measured
first". The measurement came: over a million records, one layout change took the first engine 7 to
11 s in the browser. **While the checkbox is ticked, the pane's changes build a pending layout that
the report does not follow.**

- The pane shows the pending layout.
- The report stays on the layout it has, and no question is asked of the source.
- **Update** applies the pending layout in one change.
- Unticking the checkbox applies the pending layout too, as Excel does.

`LayoutChanged` is raised for the layout the report shows, never for a pending one.

## The Pivot Toolbar above the report

*(Named the Pivot Toolbar on 2026-10-02, with the user, when ExSheet's Sheet Toolbar
([ADR-0100](./0100-the-sheet-toolbar-ships-as-an-opt-in-part-of-exsheet.md)) put "toolbar" on its
own among the words to avoid. Until then this ADR and ExPivot's others called it "the toolbar".
Nothing about it changed but the name.)*

*Changed when decided* (Q4, Q17). The engine held every report-wide setting from the start, but
nothing on screen changed them: Excel's Design tab had no counterpart, and only the Consumer's code
could set a form. The user also asked that the pane be shown and hidden by the user. A menu in the
pane's heading would be out of reach while the pane was hidden, so **the settings stand above the
report instead, in the Pivot Toolbar.**

- **On the left is the report filter band.** Each field in Filters is shown as Excel shows its page
  fields: its caption, followed by `(All)`, the one Item shown, or `(Multiple Items)`. Its button
  opens Filter… under the band.
- **On the right, in this order:**
  - **Layout ▾**, a menu of Excel's Design tab settings, under Excel's names: Subtotals (Do Not Show,
    Show at Bottom, Show at Top), Grand Totals (Off for Rows and Columns, On for Rows and Columns, On
    for Rows Only, On for Columns Only), and Report Layout (Compact, Outline, Tabular, Repeat All
    Item Labels, Do Not Repeat Item Labels).
    - Excel's Blank Rows is left out: the engine has no blank row.
    - The menu works as a placed entry's menu does: the current choice is marked, and a choice that
      would change nothing is disabled. Report Layout's label choices, for example, are disabled in
      the Compact form, which has no outer label columns to repeat into.
  - **Refresh**, when the source can be asked again (ADR-0066).
  - **The Field List's toggle.** The pane's visibility is a parameter the Consumer can bind
    (`@bind-ShowFieldList`), so the Consumer can remember it. The Context Menu still offers
    Show / Hide Field List, as Excel's does.
- **Under the Pivot Toolbar**, when there is one, is the Stale Report's notice
  ([ADR-0067](./0067-live-data-a-change-batch-makes-the-next-snapshot-and-expivot-folds-it-in.md)),
  with Retry.

### Closing a cramped Field List

*Added 2026-10-05, decided with the user.* A close icon stands at the right of the Field List's
title in both Chromes. The heading stays in view while the pane's body scrolls; a narrow heading
truncates its title before squeezing the button. It uses the same visibility binding as the
Pivot Toolbar's toggle, closes the pane's menu or panel, and preserves the layout and any pending
Defer Layout Update edits. The Pivot Toolbar's toggle reopens it.

## Drag and drop without new JavaScript

*(2026-10-19, responsive/touch Q8, [ADR-0045](./0045-exgrid-is-a-desktop-grid.md): the mobile
design includes both tap commands and touch drag and drop. Both reuse the movement meanings
above. The implementation below is the existing drag-event path; it does not prove touch
support. Q12 chooses a dedicated narrow Field List surface with touch drags starting only on a
grip, leaving the rest of an item for taps and scrolling. It shows destination and insertion
position; a release outside that surface cancels. Remove and an explicit removal drop target
within the surface replace the hidden report as a touch removal target. The desktop report target
below remains. Q20 makes interruption discard the unconfirmed drag. Q23 agrees a bounded
`elementFromPoint()` exception while a Pivot touch drag is active: registered targets and the
rendering they refer to are reported, with C# judging validity. No target is rediscovered at
replay time. [ADR-0263](./0263-pivot-touch-drag-resolves-only-registered-live-targets.md)
and ADR-0021 now formally register this exception. Q24's input bridge is recorded in
[ADR-0260](./0260-touch-input-reports-browser-facts-and-keeps-command-meaning-in-csharp.md);
the input paths and Q20's interruption rules still need implementation and verification.)*

*Extended 2026-10-05, decided with the user.* Removal originally accepted only a drop on the
list of fields. The report (including its empty state) now accepts the same removal, showing an
outline and **Remove Field** while a removable entry is dragged. A details tab's records, a
Show Details dialog, another ExPivot, an unplaced field from the list, and external drags are
not removal targets. Passing over the report or cancelling a drag changes nothing. **Σ Values
is never removable.** Removal follows Defer Layout Update just as the entry's Remove Field does.

A drag carries the source and the pane's immutable layout from the render it began against.
Every drop checks those against the current source and pane layout, and checks its target's
rendered layout too. If either has changed, the drop does nothing: an index must never name a
different field after a reorder. Hiding the pane ends its drag.

The drag uses Blazor's own drag events: `dragstart`, `dragenter`, `drop` and `dragend`. `dragover`'s
default is prevented by a directive, not by a handler. These are the framework's events, as
`onclick` is, and they add nothing to
[ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md)'s list. On a Server circuit a drag is
therefore a few messages, not one per frame, because `dragover` has no handler.

*Changed when decided:* **every drop target prevents `dragover`'s default, always**, and a drop that
means nothing changes nothing. **Whether a target takes what is being dragged is shown by how the
target looks.**

The proposal had a target that cannot take the dragged item leave the default alone, so the browser
would show its no-drop cursor. That turned out to be wrong on a Server circuit. Whether to prevent
the default is decided when the page renders, and the render that follows a `dragstart` arrives a
round trip later. For that round trip, the targets would still carry the previous drag's answer, and
a drop there would be lost. The build did what this paragraph now says, and the rules above still
check every drop that arrives.

**Every drag has a keyboard route**: the entry's menu moves it, and a field's checkbox places it.
The target browsers are Chromium only
([ADR-0017](./0017-target-chromium-browsers-only.md)), which start a drag without data set on
`dragstart`. What is dragged is held in C#, never in the `DataTransfer`.

## Menus and panels open in place

ExPivot measures nothing (the rule ADR-0021 states for the grid). **A menu or a panel opens directly
under the entry that opened it, as wide as the pane and over what follows**, as Excel's menu drops
down over its pane.

- Its width is the pane's.
- Its height on the page is its static position. An absolutely positioned box whose top is left to
  the browser stands where the flow would have put it, so nothing is measured and nothing needs a
  position ExPivot computes.
- The pane scrolls, and nothing is clipped by it.
- A menu's first command scrolls into view as the menu takes the keyboard.
- A Chrome places the frame under its entry. Its full-width scrolling body is the frame's
  containing block; no positioned Area or entry may intervene, since that would narrow the frame.

*Refined 2026-10-05 after CI exposed the split heading's scroll bug.* The original rule forbade
every positioned Chrome ancestor. Once the heading stayed outside the scrolling body, that left
popups positioned against the outer pane: scrolling moved their opener but not the popup. The
full-width body now establishes their containing block, so both scroll together and the popup's
full height is reachable through that scroller. The heading and its close icon stay outside it.
The body's horizontal padding is inside that full width; an Area never supplies the width.

*Revised 2026-09-30, before it was decided.* The first version opened a menu or panel in the flow,
pushing what follows down. Seen in a browser, that failed in two ways:

- A panel under an entry was only as wide as that entry's Area, which is half the pane. Value Field
  Settings cut its words to "Summarize v…".
- It pushed the Areas below it out of the pane's view, where a drag cannot reach them.

The static position keeps what the in-flow version was for — nothing measured and nothing clipped —
and drops both failures.

### A Field List menu closes when the user moves elsewhere

*Added 2026-10-05, decided with the user after a browser reproduction.* A Field List menu used to
stay open after the user pressed the report. Pressing a disabled command then left DOM focus on
`body`, so Escape could no longer reach the menu. The same loss happened when a disabled command
was pressed directly after opening the menu, without visiting the report.

- A press outside the menu, or DOM focus moving to another control **in the same ExPivot**, closes
  the Field List menu. The press keeps its meaning: a report cell is selected, and a search field
  takes the keyboard. Dismissal does not ask the opener for focus.
- The menu and its own opener are inside that boundary. Pressing the opener still toggles the
  menu; focusing it alone does not close it. Another entry can open its own menu normally.
- Escape and a command keep their existing way back to the opener. Panels retain their existing
  Apply/Cancel rules and Inner Popup handling; this outside dismissal is for Field List menus.
- The core's menu frame can take DOM focus without adding a Tab stop (`tabindex="-1"`). A press
  on a disabled item or on the frame's padding then leaves Escape inside the menu. The command
  remains disabled, and opening still focuses the first enabled command.
- The boundaries use Blazor's own events, under the instance root. A Chrome keeps presses and
  focus on an open entry from bubbling to that root; the core protects its popup frame itself.
  Nothing listens on `document`, nothing is measured, and no JavaScript is added (ADR-0021).
- A dismissal names the menu it was rendered for. A late dismissal cannot close a replacement
  menu or a settings panel, and a pointer dismissal never requests focus back across a circuit.

*(Refined 2026-10-26, with the menus of the Script Core, ADR-0370.)* A command that moves its entry
takes away the button that opened the menu, so "back to the opener" names where the keyboard goes:

- To the button of the entry its field stands at after the command: in the Area it went to, at the
  place it landed. A field taken out of the Areas hands the keyboard to its tick box in the list.
- A field menu that goes because the pane left the layout it was opened on — a refused question, a
  layout the Consumer handed in — hands the keyboard it held to its field's entry in the same way.
- The keyboard is never left on `body`. The Razor component still hands it to the entry
  at the old place, as it did; it takes this rule when it moves onto the Script Core (ADR-0350).

**The Pivot Toolbar's popups** — the report filter band's Filter… and the Layout menu — open
under it, over the report, with a backdrop that closes them on a press elsewhere.

- Escape, Cancel and the backdrop close them.
- The keyboard goes back to the button that opened them.
- One menu or panel is open at a time in each ExPivot, and two ExPivots on one page share nothing
  ([ADR-0018](./0018-multiple-instances-must-be-independent.md)).

*(2026-10-13, decided with the user: the keys typed as the keyboard goes back are held and handed on in
order, family-wide — ExPivot's menus and panels among the frames.)* A menu or a panel closed from inside
it — Escape, a command, OK, Cancel — gives the keyboard back to its button a round trip later on a
circuit, and a key typed meanwhile was the closing menu's: Enter typed straight after Escape ran its first
command.

- **Closed from inside with DOM focus in it, it stands until the keyboard has left it** for its button,
  which the frame's `focusout` tells; its commands and OK do nothing meanwhile.
- **The keys typed in it meanwhile are the button's**, in order: Enter or Space presses it; Tab, which only
  the browser can act on, is dropped with every key after it (ADR-0010); anything else means nothing on a
  button.
- Closed with the keyboard outside it — its button pressed again, a press elsewhere — it goes at once.
- Nothing listens on `document`, nothing is measured, and no JavaScript is added: the frame's own Blazor
  `keydown`, `focusin` and `focusout` (ADR-0021).
- Layer 3: Escape in a field's menu, then Enter typed at once, runs no command and opens the menu again,
  under both Chromes, on both hosts.

*(2026-10-13, decided with the user: the keys typed as the keyboard goes back are held and handed on in
order, family-wide — ExPivot's menus and panels among the frames.)* A menu or a panel closed from inside
it — Escape, a command, OK, Cancel — gives the keyboard back to its button a round trip later on a
circuit, and a key typed meanwhile was the closing menu's: Enter typed straight after Escape ran its first
command.

- **Closed from inside with DOM focus in it, it stands until the keyboard has left it** for its button,
  which the frame's `focusout` tells; its commands and OK do nothing meanwhile.
- **The keys typed in it meanwhile are the button's**, in order: Enter or Space presses it; Tab, which only
  the browser can act on, is dropped with every key after it (ADR-0010); anything else means nothing on a
  button.
- Closed with the keyboard outside it — its button pressed again, a press elsewhere — it goes at once.
- Nothing listens on `document`, nothing is measured, and no JavaScript is added: the frame's own Blazor
  `keydown`, `focusin` and `focusout` (ADR-0021).

## The seam: Chrome renders and calls back

ExPivot's Chrome, `IPivotChrome`, has one member per surface. Each member returns the content to
draw, or null for ExPivot's built-in plain markup. The surfaces are:

- the Field List;
- the Pivot Toolbar with its report filter band;
- a menu, which also serves the Layout menu;
- Filter…, Field Settings… and Value Field Settings…;
- the Details tabs;
- the Stale Report's notice.

It is [ADR-0010](./0010-chrome-seams-column-menu-editor-loading.md)'s shape:

- **ExPivot owns** the rules and every piece of state: the open menu, a panel's draft, what is being
  dragged, the pending layout, and the pane's visibility. It also owns the frames of menus and
  panels — where they open, what closes them, their role and their name — and the words.
- **The Chrome draws** what it is handed, and calls back. It is handed the commands with their
  `Enabled` states, the drafts with their setters, and the drop targets with what each accepts. It
  decides nothing, and **swapping it changes no behaviour**.
- **The report's grid has its own Chrome, ExGrid's `IGridChrome`.**
  - An `IPivotChrome` may supply one too, so that one Chrome dresses both. A `Chrome` written on
    ExPivot beats it.
  - ExPivot hands that grid Chrome the words of its Context Menu commands: the Consumer's through
    ExPivot's `Label` first, then ExPivot's own words, and null for an id that is not ExPivot's.
  - It must, because a grid Chrome that words its menus itself never consults the grid's
    `CommandLabel` (ADR-0036). Without the words, it would paint `remove-named-field:Region` where
    the built-in markup says `Remove "Region"`.
  - ExPivot asks once per Pivot Chrome, and holds the answer. A grid Chrome made on each render
    would be a new parameter every time, and the grid would re-render with each one
    ([ADR-0003](./0003-cells-are-plain-markup-by-default-not-components.md)).
- **A Chrome's content takes DOM focus when the core's `FocusRequest` asks**, as the grid's popovers
  do ([ADR-0039](./0039-a-popover-takes-the-keyboard-and-may-hold-popups-of-its-own.md)).
- **A design system's own popup inside a panel**, such as a select's options, is an Inner Popup of
  that panel.

*Note of 2026-12-24*: the list of fields may stand in folders of the Consumer's
([ADR-0910](./0910-the-field-list-stands-in-the-consumers-folders-which-no-layout-knows.md)). A Chrome draws the view's `rows`; one that
draws its `fields` keeps the flat list.

## Consequences

- **The Field List's rules, the Layout menu's choices and Defer Layout Update are layer-1 tests**,
  against the engine's functions. The component's layer-2 tests drive the same rules through the
  built-in markup and through a substituted Chrome, and expect the same layouts.
- **`ShowFieldList="false"`** leaves the pane out, for a report whose layout the Consumer fixes. The
  Pivot Toolbar's toggle and the Context Menu bring the pane back.
- **Layer 3 drags in a real browser**, because only a browser can say that a drop lands where the
  pointer was.
