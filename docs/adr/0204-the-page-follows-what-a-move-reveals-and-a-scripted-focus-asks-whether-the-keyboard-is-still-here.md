# The page follows what a move reveals, and a scripted focus asks whether the keyboard is still here

*(Decided with the user on 2026-10-11, while closing the gaps the Definition of Done's Step 7 would
find. It amends [ADR-0012](./0012-anchor-focus-and-keyboard-navigation.md)'s "The Focus must always be
visible" and settles [ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md)'s "Open, not decided
here".)*

Two things a keyboard user meets were recorded as undecided.

- **The page does not follow the Focus.** A grid taller than the window, its lower part below the
  fold: the arrow keys move the Focus out of the window, and nothing brings it back. The grid reveals
  the Focus inside its own Viewport (ADR-0012), which is all "always visible" was ever scoped to, and
  the page stays where it is. Opening the editor does scroll the page — 442px on `/exsheet` — because
  `focusEditor` focuses the field without `preventScroll`, deliberately. So the same cell is followed
  when it is edited and not when it is reached (`verification/2026-10-09-windows-remote-isolation`).
- **A popover's opening focus and a Template cell's own focus are taken a round trip after the
  gesture**, unconditionally. The editor had the same race, and CI saw it lose the keyboard on Edge
  under Blazor Server with 40 ms injected, 9 times in 40 (ED-26). The editor was fixed: it focuses only
  while DOM focus is inside this root or nowhere. Popovers and Templates were left "open, not decided
  here" (ADR-0021), and nothing has been seen to fail. `0.1.0` claims Blazor Server
  ([ADR-0200](./0200-the-first-stable-version-is-0-1-0-and-carries-the-whole-family.md)), where that
  round trip is real, and principle 6 says an outcome never depends on timing.

## The decision

### The page follows

- **After a move the grid makes, the page follows what the grid revealed.** Arrow keys, Ctrl+arrows,
  Home and End, PageUp and PageDown, Enter and Tab cycling, Ctrl+Backspace: once the grid has revealed
  the Focus in its Viewport (or the Extent, while extending — ADR-0052), the browser is asked to bring
  the Keyboard Field, which stands over that cell
  ([ADR-0080](./0080-a-keyboard-field-holds-the-keyboard-so-an-ime-can-start-on-a-selected-cell.md)),
  into the window at the **nearest** edge. A cell already in the window moves nothing.
- **Opening the editor follows the same rule**, so a cell is followed the same way whether it is reached
  or edited.
- **Only while the keyboard is still this grid's**, the editor's condition: DOM focus inside this root
  or nowhere. A request carries the Focus it was taken for and is dropped if the Focus has changed or
  the keyboard has left before it runs. A page the user scrolled meanwhile so that the cell shows moves
  no further.
- **Not when the box changes.** A resize or a Drawer that moves the Focus off screen is not followed,
  as ADR-0012 already scopes the grid's own reveal (2026-09-25).
- **The browser places, the grid does not measure.** ADR-0021 refused `scrollIntoView` for the grid's
  *own* reveal because it knows nothing of a sticky header or a pinned block. Here the grid has already
  revealed the cell inside its Viewport by its own arithmetic, and asks the browser only to move the
  *page* so that the field over that cell shows. That is the scroll entry of the allowlist, applied to
  the page; no new JavaScript use, and nothing read on the path to a paint.
- **A page with a fixed bar sets `scroll-padding`** on its scrolling element, so that the cell is not
  brought under the bar. That is the page's to know; the Docs Site sets it for its app bar, and the
  Docs say so.

### A scripted focus asks first

- **Every focus the grid takes a round trip after a gesture asks the editor's question first**: is DOM
  focus inside this root, or nowhere? Otherwise it is not taken.
  - The built-in popovers' opening focus (the column menu, the filter panel, Find).
  - **A Wrapper's popover is handed the core's focus function**, as a Chrome's editor already is
    (ADR-0010), instead of calling `FocusAsync` itself.
  - **A Template cell's control takes the keyboard through `HandKeyboardToAsync`**, which already asks
    that question (ADR-0021, 2026-10-02), instead of its own `FocusAsync`. No new public member.
- **Tested where the race is real**: layer 3 on the Server host with latency injected, the keyboard
  moved to another grid during the round trip, and the second grid keeps it (SRV-5).

### A press inside the popover keeps the keyboard there *(decided with the user on 2026-10-17, ticket 240)*

The question above asked only whether the keyboard had left the grid. A press inside the popover
itself, made before its opening focus lands, is inside the root, so the opening focus went through and
took the keyboard back from where the user had pressed. CI saw it on the Server host with no latency
injected (#140, run 39031949301): Format Cells drawn, Percentage pressed 33 ms later, OK focused and
Enter typed, and the opening focus, landing after them, put the keyboard on the first tab, where the
Enter did nothing.

- **A popover's first scripted focus is refused when a press inside that popover has already put DOM
  focus there.** It was taken against a popover nobody had touched, which no longer holds. Later
  requests — a key's move in a menu, Tab's wrap — answer a key typed in the popover, and are asked as
  before. A press on the popover's own ground, which takes no focus, leaves the opening focus to place
  the keyboard.
- **A Consumer's popover (ADR-0050 item 16) is handed the core's focus function too**, as
  `GridPopoverContext.TakeFocus`, and answers `FocusRequest` and `FocusLastRequest` through it instead
  of its own `FocusAsync`; ExSheet's Format Cells does. Only the press question is asked of it, not the
  editor's: a Consumer's popover may open from a control of the page's, outside the grid.
- **Tested where the race is real**: layer 3 on the Server host with a 300 ms round trip, the choice
  pressed in the frame it is painted, and it keeps the keyboard (`format-cells.spec.mjs`, ticket 240).

### Under the Input Order (ticket 07, 2026-10-25)

`pressedPopovers` is **kept**. The opening focus is not an input of its own: it is the answer to the
input that opened the popover, landing after a press the user made inside it. The Input Order puts
that press behind the opening input, so it is handled after it, but the browser has already moved DOM
focus to what was pressed, and the opening focus arriving afterwards would still take it back.
Removed, ticket 240's test failed 3 runs of 3 on the Server host.

### A scroll the browser makes by itself is told what covers the scroller *(2026-12-10, issue #575, found from qube)*

The grid's own reveal is arithmetic, and its own focuses are taken with `preventScroll`, so that the browser
never places a cell inside the grid's scroller. It does so all the same, without being asked by the grid:

- a key typed in the Cell Editor after the rows were scrolled on with the wheel, which reveals the caret;
- a `focus()` without `preventScroll`, or a `scrollIntoView()`, that a Consumer's code or a tool makes on the
  field holding the keyboard;
- the grid's root moved in the document while the field holds the keyboard (`Element.moveBefore`, Chromium).

The header band covers the top of the scroller's box, and the Pinned Columns with the Row Headings its left.
The browser knows of neither, which is ADR-0021's reason for refusing `scrollIntoView()` for the grid's own
reveal, so it brought the field in under them: the editor drawn over the Pinned Columns' cells, its heading
behind theirs (qube, Chromium 153; here, Chrome 158, on `/sheet`).

- **While the Cell Editor stands, the scroller declares the two as its `scroll-padding`**: the band's height
  at the top and the Pinned Columns' width at the left, inline from the resolved geometry, as every pixel is
  (ADR-0027, ADR-0028). Nothing is measured and no script runs: the browser is told, and it places.
- **With no edit open, the Keyboard Field carries the same as its `scroll-margin`**, so that the Focus is
  brought in clear of them when the field is scrolled into view. One of the two is declared at a time: both
  together clear the band and the Pinned Columns twice (seen with the padding left on: the field landed a band
  and a Pinned Column further in).
- **Nothing is declared sideways over a Pinned Column.** A Pinned Column is held in place and never needs
  revealing (ADR-0012). Told that the Pinned Columns cover it, the browser scrolls the other columns back
  under it to bring it out, which cannot be done: with the padding declared, each key typed in a Pinned
  Column's editor moved `scrollLeft` (522 to 438 at one key, measured on `/sheet?pin=2`).
- **The padding is not declared while no edit is open**, for the same reason one step out: a control of the
  header's or of a Pinned Column's that takes the keyboard is held in place inside what the padding calls
  covered, and the browser would scroll the rows for it. A scroll margin is the field's own and reaches
  nothing else, which is why the Keyboard Field can carry one whenever it holds the keyboard.
- **What the browser brings in is what it was asked for.** A field scrolled into view (a focus, a
  `scrollIntoView()`, a move in the document) is brought in whole. A key typed reveals the caret alone, as in
  any text field, so the editor may still stand partly under a Pinned Column with its caret clear of it.
  *(No longer so for a key typed in the Cell Editor or on the Focus: the grid reveals the cell first, the
  section of 2026-12-12 below.)*
- **Where the Pinned Columns are wider than the Viewport, nothing is clamped.** The browser then puts the
  field just past them, out of the Viewport, which is where the grid's own reveal puts the cell.
- **A reveal the browser makes this way is not the grid's.** It moves the scroller and no more, as a wheel
  does. What is settled here is only where it lands.

**Not decided here:** text the browser's own find in page lands on, and a `scrollIntoView()` on a cell's
element with no edit open, are still brought in at the scroller's edge. The padding that would clear them is
the one refused above. Nor whether a key typed in an editor that was scrolled out of view should bring its
cell back whole, as the grid's reveal would: today the browser brings the caret in, and the grid adds nothing.
*(That question is decided by the section of 2026-12-12 below: it does.)*

Rejected: **the padding at all times**, which is what the issue proposed (the measurements above); and
**putting the scroll back in script** when the browser has moved it, as qube does around its own move, since
the grid cannot tell the browser's scroll from the user's.

### Typing brings its cell clear of the header and the Pinned Columns *(decided with the user, 2026-12-12)*

The question the section above left open. After the wheel or the scrollbar left the Focus, or the cell an edit
stands on, partly under the header band or the Pinned Columns, a key typed there showed only the caret: the
character opened the editor where the cell stood, 30px of it under column A, and a key typed in an open editor
had the browser bring in the caret's line and no more (measured on `/sheet`, Chrome 158: 15px still under column
A and 4px under the band after a key). The user asked for the whole cell.

- **Opening the Cell Editor on its cell reveals that cell**, by the grid's own arithmetic (ADR-0012): brought
  whole into the Viewport at the nearest edge, clear of the band and the Pinned Columns, and then followed by the
  page as the section above says of an editor opening. A character, F2, Backspace, a composition's text and a
  double click open it so; a cell wholly in view moves nothing. Excel scrolls to the active cell when typing
  begins, which ADR-0080 already followed for a composition on a Focus scrolled away; it now does so for a Focus
  partly covered as well.
- **A key typed in the Cell Editor reveals its cell the same way**, before the input is made: the grid hears the
  field's `beforeinput`, owes the reveal, and its pass writes the offset in the same task, before the browser
  reveals the caret, which then finds it in view. Whatever the key types, a deletion and a composition's text
  included. A caret moved by an arrow, which types nothing, is still the browser's to reveal.
- **Over a Pinned Column only the rows move.** A Pinned Column never needs revealing sideways (ADR-0012), so a
  key typed in its editor scrolls no column, as the section above requires.
- **An editor away from the rows painted is not chased.** One whose row a scroll took out of the rows painted, or
  an order move took elsewhere, is typed in unseen as before (ADR-0011's section of 2026-10-07): the grid does not
  move the view after a row, and a key typed is no move. Only an editor standing over its own cell, however
  little of it shows, has its cell revealed.
- **A Formula Bar edit moves nothing**, for the same reason the page does not follow it: it is typed where the
  user already is.

This widens ADR-0012's scope of a reveal ("a rule about the moves the grid makes") by two inputs that are not
moves, an edit opening and a key typed in it, and nothing else: the box changing is still not chased, and a
wheel the user turns stands until they type.

Rejected: **leaving it to the browser with a wider padding**, which brings the caret alone whatever is declared
(the section above).

### Typing on a cell scrolled far away waits for its row *(2026-12-25)*

The section above brings back a cell the wheel left partly covered. One it left far behind was lost instead. A grid
holds one Window of rows, a Sheet's about a screen above and below what is shown, and no edit opens on a row that is
not in it (ADR-0012, ADR-0035). So a character typed after the wheel had gone 480 px, some 17 rows, opened nothing,
moved nothing and said nothing (measured on `/sheet`, Chrome). F2, Backspace, Space and an IME went the same way, and so did what was typed on a row still being read, straight after Ctrl+↓ on a
server's rows. Excel goes back to the active cell and starts the edit there, however far away it is.

- **What is typed on a cell whose row is not in hand brings the cell into view and waits for the row.** A character,
  F2, Backspace, a composition's text, and Space where it writes: where the column is Editable, the grid reveals the
  cell as the section above says, which asks the source for its row, and the input takes its turn once the row is
  there. ED-8 stands: no editor appears until then.
- **It waits in the Input Order** (ADR-0240), as what is typed after an undo waits for the row the undo went to
  (ADR-0790 section 8). Every input made meanwhile is held behind it, so a number and Enter typed at machine speed land
  whole, in the cell they were typed on, however long the source takes. An Escape made meanwhile is held too, and
  closes the edit it finds.
- **The view stays at the cell until the row is there.** A wheel still turning then would take the range away
  again, and the input would have nothing left to wait for.
- **An IME can start there.** The Keyboard Field takes text over such a cell (ADR-0080's note of this date), since
  a composition is on its way to the cell before anything can be asked of its row.
- **What cannot be taken is said.** A Selection dropped meanwhile discards the typing, and the Consumer is told, as of
  every edit thrown away (ADR-0142). A row that does not come, or a Focus that is on another cell by the time it does,
  takes none of the typing: the live region says once that nothing was typed and to type it again
  (`typing-not-taken`), and typing it again asks the source again. A row that answers no to being Editable opens nothing
  once it is there, and the Consumer is told as it is where the row was there from the start (ADR-0650 section 7).
- **Where no typing can open an edit, nothing changes and nothing moves**: a column that is not Editable, and a
  display-only grid. Nor does Space reach for an action or a control in a cell nobody can see. Delete and Ctrl+D are not
  typing, and clear or fill without scrolling, as before.

Rejected: **raising the Edit Intent without the row.** An intent carries the row it is of, and the row is what says
whether the cell takes an edit. **Holding more rows around the Focus**, so that its row is always in the Window: the
Window is the source's to hand over, and a second stretch of rows held far away would be asked for on every scroll, for
a key that is mostly never typed. **Taking the first character alone** and dropping what follows until the row is there,
which is quietly wrong: `77` would become `7`.

## The browser never anchors the page in the grid *(2026-12-25)*

A browser that anchors scrolling keeps a node still while the content above it changes, by moving the page. Safari
has it from 27, and took a node inside the grid as the page's anchor: a grid's rows are placed in a box as tall as
the whole list and replaced as it scrolls, so a page down in the grid moved that node a Viewport's height or more,
and Safari moved the page after it. On a page scrolled by 248 px, Shift+PageDown put the page back to 0, with the
grid's own scroll right and the page's nowhere the user had asked for.

**`.ex-scroller` sets `overflow-anchor: none`**, which takes the grid's whole subtree out of the page's choice of an
anchor and leaves the page free to choose one outside it. The grid's own scroll was never anchored to anything: its
offset is the grid's (ADR-0004), and Chrome, which has had anchoring since version 56, moved nothing here before or
after. The page follows the Focus as decided above, and nothing else in the grid moves it.

## Considered options

- **The page never follows**, the editor included (`preventScroll` on its focus). Consistent, but the
  editor would open out of sight, which the 2026-10-09 record itself calls worse.
- **Accept what is there in writing for `0.1.0`.** A keyboard user losing the cell they are typing into
  is a visible defect in a component named for Excel's keyboard.
- **Fix the popovers and leave Templates**, documenting `HandKeyboardToAsync`. The race would stay in
  the one place a Consumer's code decides, and the fix is already a public member.
- **Record the race as reserved until a failure is seen.** Principle 6 asks for the deterministic fix
  when a race is found, not when it is caught failing.

## Consequences

- ADR-0012's "always visible" bullet and ADR-0021's "Open, not decided here" carry dated notes pointing
  here.
- The Definition of Done gains the page-follow rule beside the reveal criteria, layer 3 on both hosts,
  and SRV-5 the popover and Template cases.
- *(2026-12-10)* ADR-0021's refusal of `scrollIntoView()` carries a note pointing at the section on a scroll
  the browser makes by itself, the Definition of Done gains KB-45b, and the Docs Site says it beside the
  page's follow.
- *(2026-12-12)* ADR-0012's "always visible" bullet carries a note pointing at the section of that date, the Definition of Done gains KB-45c, and the Docs Site's paragraph on a scroll the browser makes
  by itself says that typing brings the cell in whole.
- *(2026-12-25)* ADR-0012's bullet on the Window, ADR-0035's on Backspace and ADR-0080's on the read-only field carry
  notes pointing at the section on a cell scrolled far away, the Definition of Done gains KB-45d and ED-8 names what
  waits, and the Docs Site's paragraph on typing says it.
- The Docs Site's keyboard pages say the page follows, and what a page with a fixed bar sets. The
  Template Example and the DemoHost's `NoteInput` move to `HandKeyboardToAsync`.
