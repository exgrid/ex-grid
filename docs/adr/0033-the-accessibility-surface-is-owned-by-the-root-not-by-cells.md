# The accessibility surface is owned by the root. No cell carries selection

**`role="grid"` and every count, index and name the ARIA grid pattern needs are emitted — but
`aria-selected` is not, on any element.** The root states the totals, points at the Focus, and
announces the selection *extent* in words. The cells stay what
[ADR-0003](./0003-cells-are-plain-markup-by-default-not-components.md) made them: plain markup
that no selection change touches.

[ADR-0029](./0029-the-presentation-surface-is-a-short-list-of-classes-and-tokens.md) recorded this
surface as **not designed** while listing what it must contain. Most of that list turned out to be
derivable from decisions already taken. Exactly one item was a genuine choice, and it is the whole
of this ADR.

## What derives, and from where

None of this needed a decision. It is written down so that nobody re-derives it, and so that the
one line that *was* a decision is visible as the exception.

| Emitted | Derived from |
|---|---|
| `role="grid"` on the root, `row` / `gridcell` / `columnheader` beneath | the ARIA grid pattern, unmodified |
| `aria-rowcount` / `aria-colcount` = **the total**, not what is in the DOM; the row count holds the header's rows as well as the data rows *(2026-10-12, below)* | virtualisation. The DOM holds a Window ([ADR-0001](./0001-consumer-pushes-the-window-grid-does-not-fetch.md)); `TotalCount` is already a parameter |
| `aria-rowindex` / `aria-colindex` = **the absolute index**, on every painted row and cell, header rows and Header Group cells included; a row's index counts the header's rows before it *(2026-10-12, below)* | the same lie, on both axes. Column virtualisation slices horizontally too, so a cell's position among its siblings is wrong in exactly the way a row's is |
| one tab stop; `tabindex="0"` on the root and `aria-activedescendant` naming the Focus cell | the capture-phase listener is already on the instance root ([ADR-0018](./0018-multiple-instances-must-be-independent.md), [ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md)), so DOM focus already lives there and nowhere else. `aria-activedescendant` is the only way to say "the Focus is over there" without moving it. [ADR-0020](./0020-action-and-template-columns.md) already committed to the one-tab-stop pattern |
| `aria-sort` on the sorted header | `SortSpec` is already there ([ADR-0011](./0011-selection-is-rectangles-in-index-space-and-is-dropped-on-reorder.md)) |
| the real value as the accessible name of a `####` cell | [ADR-0016](./0016-column-width-and-overflow.md) already promises it. Overflow is already decided per cell before paint, so the attribute is written only on cells that hash |
| `aria-busy="true"` on Placeholder rows | [ADR-0004](./0004-cap-the-cells-touched-per-frame.md). A row whose values have not arrived must not be read out as though they had |
| `aria-busy="true"` on the root, and **no** `tabindex`, while the grid is **Prerendered** | *(Added 2026-09-25, with the Blazor Server host — a decision, not a derivation.)* A prerendered grid looks complete and answers nothing: a key pressed into it is gone. Leaving it out of the tab sequence means the keyboard cannot land somewhere that will not listen, and `aria-busy` says why. Both are lifted by the render that follows the key listener's attach — not by the first interactive render, which on a circuit comes a module import and a call before the listener does, a gap in which a key is as lost as in the prerender (found by layer 3 at a 150 ms round trip). The rows keep their own `aria-busy` where they are Placeholders |
| `aria-label` on the root (on the Grid Element since ADR-0610, below), the grid's name: the Consumer's `ariaLabel`, else the Chrome's words for `grid` *(added 2026-12-14, decided with the user, [ADR-0620](./0620-a-grid-is-named-and-its-keyboard-field-carries-the-name.md))* | the ARIA Authoring Practices grid pattern asks for a label; the Keyboard Field, which holds the keyboard on a grid that edits, carries the same name |
| `aria-hidden="true"` on the selection Overlay elements | [ADR-0008](./0008-selection-is-painted-by-an-overlay.md). They are paint, and a `role="grid"` whose rows are interleaved with unnamed `div`s is a malformed grid |

Every id is prefixed per instance, for the reason ADR-0018 exists.

## The one decision: selection is described, never attributed

ADR-0029 states the constraint from the other side — "selection deliberately has no per-cell
attribute to select on at all" — because ADR-0008 removed it deliberately. Restoring it for ARIA
is not a small addition:

> **Selection state never has to enter the row's parameters.** With the class approach, the row
> must know about selection. — ADR-0008

`aria-selected` on a cell **is** selection entering the row's parameters. `ShouldRender()` then
returns true for every row the selection touches, and dragging a range re-renders rows — the path
ADR-0008 measured at **19.70 ms at its maximum** and rejected. The row memoisation of ADR-0003 is
the thing that pays for it.

So the root does the talking:

```
root   role="grid"  aria-multiselectable="true"
       aria-rowcount="1000001"  aria-colcount="40"
       aria-activedescendant="ex-7-r412-c3"
header aria-rowindex="1"
row    aria-rowindex="414"
cell   aria-colindex="4"  id="ex-7-r412-c3"
       — and no aria-selected, here or anywhere
live   "4 rows by 3 columns selected, B2 to D5"
```

**What is given up is real and is not hidden:** a screen reader cannot ask a cell whether it is
selected, so cell-by-cell exploration of a range does not report membership. What is kept is that
the answer to "what is selected" is always available, in one sentence, at any moment — which is
the question a person actually asks. This is the first entry in the project's spine: **describing
the range plainly beats a per-cell attribute that quietly costs the grid its memoisation.**

Rejected on the way here:

- **`aria-selected` on painted selected cells.** Standard, and correct to an assistive technology.
  It overturns ADR-0008's central consequence and ADR-0003's memoisation together, and the DoD's
  re-render criteria with them. Bought for cell-level exploration of a rectangle whose bounds were
  already announced.
- **`aria-selected` on the Focus cell alone.** One attribute, memoisation intact — and it says
  "one cell is selected" while four hundred are. It is the shape of failure this project refuses
  first: not missing information, but **plausible wrong information**.
- **Nothing at all.** Cheapest, and leaves a selection-centred component mute about selection.

## When the announcement is made

**On settle, not on every intermediate rectangle.** A pointer drag crosses hundreds of rectangles
and a held `Shift+Down` repeats; announcing each one floods the queue and the user hears the
journey instead of the destination. The live region is `polite` and is written after the same
settle the loading path already uses (ADR-0004) — one sentence, naming the extent and the corner
cells.

A keystroke that moves the Focus without changing the selection announces nothing: the Focus moved,
`aria-activedescendant` moved with it, and the assistive technology reads the new cell itself.

## The live region has a second writer

*(Added by [ADR-0034](./0034-validation-is-a-consumer-verdict-enforced-only-at-the-editor.md).)*
The region was written for the selection extent and nothing else. A **Reject** writes to it too:
a rejected commit is a keypress that deliberately does nothing, and a user who cannot see the
editor's border and its popover would otherwise be told nothing at all.

It stays **one region and stays `polite`**. A Reject changes no selection, so it never races the
sentence this ADR was written for, and `polite` is right for a message the user provoked and is
waiting on. The criteria that make this region quiet — a Focus move announces nothing, a drag
announces once on settle — are untouched, because neither is a commit.

The grid still writes no sentence of its own: the text is the Consumer's, carried in the verdict
and relayed verbatim. What the grid owns is the region, which is what this ADR said it owned.

## The dangling reference, which will be hit in implementation

`aria-activedescendant` must name an element that is **in the DOM**. The Focus normally is —
[ADR-0012](./0012-anchor-focus-and-keyboard-navigation.md) reveals it after every keyboard move.
**A wheel or scrollbar scroll moves the Viewport without moving the Focus**, so the Focus cell can
leave the Window entirely, and the attribute is then pointing at an id that no longer exists.

The attribute is **cleared while the Focus is not painted, and restored when it is painted again.**
Not left dangling (invalid, and assistive technologies differ in what they do with it), and not
prevented by forcing a scroll back to the Focus, which would make the grid fight the user's own
scrolling — the opposite of ADR-0012, which reveals the Focus in response to *moving* it.

## Consequences

- **The Wrapper still may not touch any of this** ([ADR-0030](./0030-what-a-design-system-wrapper-owns-and-what-it-may-not-touch.md)). This ADR is what
  that prohibition was reserving.
- **The class list of ADR-0029 is unchanged.** Semantics went onto the root and onto rows and
  cells as *indices*; no state joined the class vocabulary, and no ARIA attribute became a
  styling hook.
- **`aria-multiselectable="true"` is stated even though no cell carries `aria-selected`.** It
  describes what the component permits, and it is what makes the live region's sentence
  intelligible rather than surprising.
- **This is the second reason the Focus cell is never merely "the cell with DOM focus".** The
  first was the capture-phase listener; this is `aria-activedescendant`. Anything that moves DOM
  focus into a cell breaks both at once. *(The first decision made against this line was
  entering a cell, [ADR-0037](./0037-entering-a-cell-never-reaches-into-content-the-core-did-not-render.md),
  and it kept both: over the core's own actions the keyboard stays on the root and
  `aria-activedescendant` moves to the chosen action's **button** — the attribute may name any
  descendant, and Chromium's accessibility tree resolves it to that button (checked over CDP;
  what a screen reader then says is still owed a real one, like the wording below — *no longer
  owed: the tree is the check, 2026-10-13, "Verified against the accessibility tree" below*). Only a
  Template's control takes DOM focus, which it already did when clicked; leaving it by Escape
  puts both back.)*
- **On a grid that edits, the tab stop and `aria-activedescendant` are the Keyboard Field's**
  *(decided with the user, 2026-10-02, [ADR-0080](./0080-a-keyboard-field-holds-the-keyboard-so-an-ime-can-start-on-a-selected-cell.md))*. So that an IME can start on a selected cell, a
  text field of the grid's own inside the root holds the keyboard. It is the one tab stop
  (`tabindex="0"`, the root `-1`), because Shift+Tab from it would otherwise land on the root, which
  passes focus back to it: a trap. And the element holding the keyboard carries
  `aria-activedescendant`, with every rule above. The root keeps `role="grid"` and the rest of the
  table. Chromium's resolution of the field's active descendant is checked over CDP; what a screen
  reader says is still owed a real one. A display-only grid keeps both on its root. The header's ▾
  buttons left the tab sequence on every grid the same day, as the action buttons did (ADR-0037), so
  that a Tab into the grid reaches the cells first; Alt+↓ opens a column's popover by keyboard.
  *(The sixteenth Windows run, 2026-10-02, tried Narrator: Tab into `/sheet` read "Enter Table, 1048576
  by 16384, edit", and ↓ sent DOM focus to `body`, though the run's own way of recording the speech
  may have caused that. Not settled; the real screen reader stays owed, as the user chose. ADR-0080.)*
  *(2026-10-12, decided with the user after the seventeenth Windows run: Narrator's scan mode taking
  the arrows is not a keyboard defect, since with scan mode off every arrow reached the grid, and
  NVDA's silence on that run's first pass is recorded only. ADR-0080 has what each reader said: with
  Narrator's scan mode off, DOM focus stayed on the Keyboard Field; in scan mode it did not.)*
  *(2026-10-13, decided with the user: no screen reader is owed; see "Verified against the
  accessibility tree" below. Where DOM focus goes after ↓ was read by the seventeenth Windows run's
  Part F under NVDA, under Narrator with scan mode off, and with neither: on the Keyboard Field after every ↓, so ↓ to
  `body` was the sixteenth run's recording, not a keyboard defect.)*
- **The scroller is not a tab stop either** *(found while implementing, 2026-09-26)*. Chrome makes
  a scroll container with no tabbable content a tab stop of its own once it overflows, so every
  overflowing display-only grid had a second stop inside it — `/wide` at any size, and `/cells`
  once its headers were charged their full need. Shift+Tab from after the grid landed on the
  scroller, not the root. The scroller now carries `tabindex="-1"`, which takes it out of the
  sequence. That also makes it focusable by a click, and focus there would take the keys and
  `aria-activedescendant` away from the root, so focus arriving on it is handed straight to the
  root. That uses Blazor's own focus call, the one popovers already return focus with, so no
  script is added ([ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md)).
  *(Found by layer 3 on the Server host, 2026-09-26.)* On a circuit that hand-off lands a round
  trip after the press, and the capture-phase listener read a key typed in between as a
  descendant's — a Consumer control's — and let it go: a number typed straight after a click
  was lost (ED-22). A copy or a paste in that gap was ignored the same way — the copy-refusal test on the Server
  host, which copies straight after a click, found it. The
  keydown, copy and paste listeners now read an event on the grid's own scroller as one on
  the root. Those listeners change; no allowlisted use is added.
  *(Found on the Server host, 2026-10-03, through ExPivot's details dialog.)* The hand-off needs a
  root that can take focus, and the root is no tab stop until the render that follows the
  listener's attach (A11Y-20). The rows can paint up to two round trips before that render: the
  attach starts the Viewport's report, and the render waits for two more answers. A press on the
  rows in between gave the scroller focus. The hand-off's request then found a root that could not
  take it, did nothing, and was never made again. The keyboard stayed on the scroller. The keys
  still reached the grid, which reads them as the root's, but `aria-activedescendant`, on the root,
  was read by no one. A test of ExPivot's dialog that pressed into the records as soon as they were
  painted failed in 1 run of 3, with no latency injected. A probe found one such press 14 ms before
  the tab stop.
  - **The hand-off is now owed.** Focus that arrives on the scroller before a render has made the
    root a tab stop is handed to the root after that render. It goes under the hand-back's own
    condition: DOM focus still inside this root, or on nothing. A press elsewhere in the meantime
    therefore keeps the keyboard. Whichever comes first, the press or the attach, the keyboard ends
    on the root. No script is added: the request is the hand-back the grid already makes.
  - **Making the root a tab stop sooner was rejected.** It narrows the window and does not close it
    (AGENTS.md, principle 6): a press can come before the attach itself, a module import away.
  - **Before the attach, the hand-off is owed as well.** There is no listener then, so nothing was
    asked; now the request waits for the render that makes the root a tab stop.
- **Layer 3 owns the verification.** Counts and indices are assertable in bUnit, but "the Focus is
  reachable by one tab, and the announcement is made once per settled selection" is a real-browser
  question. It joins the list in [ADR-0026](./0026-layer-three-runs-on-playwright-against-the-installed-chrome.md).

## Open

- **Which conformance target applies**, if any, is the first Consumer's to state. Nothing here
  depends on the answer: the surface above is the ARIA grid pattern, and a stated target would
  add an audit, not a redesign.
- **The Cell Editor's own semantics** are settled when the editor is built (ADR-0010), like its
  classes.
- ~~**Interactive mode's semantics**~~ — settled with the mode
  ([ADR-0037](./0037-entering-a-cell-never-reaches-into-content-the-core-did-not-render.md)): the
  grid announces nothing new. A chosen action is exposed through `aria-activedescendant` by the
  name ADR-0020 already requires every action to carry; a Template's control by its own label
  when it takes focus. The live region keeps its two writers.
- **Whether the announcement should name the corner cells by column header or by index** is a
  wording question, settled against a real screen reader in layer 3 rather than in prose here.
  *(2026-10-13: no screen reader settles it, "Verified against the accessibility tree" below. The
  sentence stays as built, the corners by index, until a user's report asks for a change.)*

## Added after the fifth Windows run: a collapse to one cell empties the range sentence *(2026-09-29, decided with the user)*

The live region kept its last range sentence when the Selection became a single cell. For example,
it still read "2 rows by 2 columns selected, B 2 to C 3" after a click, an arrow key, or a plain-text
paste had collapsed B2:C3 to B2. The fifth Windows run saw it after the paste
(`verification/2026-09-29-windows-5/results.md`, Part B item 3). An existing layer-2 test had pinned
it as intended.

The region is where "what is selected" can be read at any moment. A sentence naming a range that is
no longer selected is the plausible wrong answer this design refuses.

**The decision:** when the Selection becomes one cell or none, the region is emptied if it holds a
range sentence. Emptying a `role="status"` region is not read aloud. A relayed Reject or a copy
refusal stays where it is. A Focus move that changes no Selection still writes nothing (A11Y-10).

## Added after the seventeenth Windows run: the header's rows are counted *(2026-10-12)*

The indices above counted the data rows alone: the first data row was `aria-rowindex="1"`, and the
header row carried no index. The seventeenth Windows run read NVDA on `/sheet`
(`verification/2026-10-11-windows-17/report.md`, Part F): near the top D10's row was `row 11` and
A1's `row 2`, while the attribute said 10 and 1, so NVDA counted the rows before a row, the header
row among them. Far down, where the DOM holds a Window, the only number the page gives a reader is
`aria-rowindex`. The same row could have been given two numbers, one at the top and one a scroll
away.

*(2026-10-12, decided with the user: **ARIA's row indices count the header's rows first.**)*

- The header row is `aria-rowindex="1"`. A data row's `aria-rowindex` is its position plus the
  header's rows plus one; `aria-rowcount` is the data rows' total plus the header's rows. A hidden
  header ([ADR-0050](./0050-what-exsheet-asks-of-exgrids-core.md)) has no rows, and the first data row
  is 1 again.
- Cell ids are unchanged: `ex-7-r412-c3` still names the row at position 412, now
  `aria-rowindex="414"`.
- ExSheet and ExPivot inherit it. Under ExSheet's Column Headings, A1 is row 2, so the grid gives a
  Sheet row its number plus one, at the top and far down alike: the number NVDA and Narrator counted
  near the top.
- *(Found while building, 2026-10-12.)* Under Header Groups
  ([ADR-0032](./0032-tiered-headers-are-declared-rectangles-not-a-column-tree.md)) each tier is a row
  of its own, top first, before the header row, and the header is a `rowgroup` holding them. Each of
  those rows is `display: contents`, so the band lays out, paints and stacks as the one element did. A
  rectangle carries `aria-colindex` (its first member's), `aria-colspan`, and `aria-rowspan` where it
  spans more than one tier.
- *(Left open while building, 2026-10-12.)* Saying the Sheet's own row number — `aria-rowindextext`,
  or a Row Heading as a `rowheader` cell — is not done. It stays open, to be taken up on a user's
  report: since 2026-10-13 no run reads what a screen reader does with either ("Verified against
  the accessibility tree" below), so no Windows run is asked.

Chromium's accessibility tree holds each header row as a row owning its column headers,
`display: contents` included, and the data rows' indices consecutive after them, at the top and
after a scroll far down (layer 3, over the DevTools protocol: `aria-rows.spec.mjs`). That is the
check, as the section below has it. The seventeenth run heard readers near the top only; what one
says of a row far down is learned from users' reports.

## Verified against the accessibility tree, not a screen reader *(2026-10-13, decided with the user)*

**The accessibility surface is verified against the browser's accessibility tree. No screen reader
is run to verify a release.**
- **The checklist** is the W3C ARIA Authoring Practices grid pattern: the roles, names and states,
  and the keys its tables list.
- **Layer 2** asserts the roles and `aria-*` attributes the core renders, before and after an
  interaction (A11Y-1 to A11Y-20).
- **Layer 3** reads Chromium's tree over the DevTools protocol's `Accessibility` domain (A11Y-21).
  It also reads where DOM focus is after a key: `key-field.spec.mjs`'s ADR-0080 and KB-12 tests.

**The model.** This is how MudBlazor verifies its components. Its contributor guide says a screen
reader is not required: it diagnoses against the tree and the APG pattern, with axe-core optional.
The user weighed it against the grid's heavier pattern — a single tab stop, an active descendant,
counts and indexes across a virtualised Window, a live region — and chose it on 2026-10-13. Those
are all properties of the tree, and the tree is what a screen reader reads.

**What it gives up, said plainly:** what a particular screen reader makes of a correct tree. It is
learned from users' reports and taken up then.
- The sixteenth Windows run's Narrator transcript ("Scan" for ↓) was such a case. The seventeenth
  run's Part F found DOM focus on the Keyboard Field after every ↓ without a reader, under NVDA,
  and under Narrator with scan mode off. In Narrator's scan mode the arrows belonged to the reader,
  as the record above distinguishes.

**What it closes.** The places above that kept a real screen reader owed are closed: the action
button's spoken name, the Keyboard Field's active descendant, and the corner cells' wording. The
Definition of Done's §21.11 row on the Cell Editor's own ARIA semantics leaves the checks by hand.
- The richer announced contract — the mode announcements — stays out of `0.1.0`'s scope, as decided
  on 2026-10-11.
- A later version that takes it up specifies it as a tree and checks it in layer 3.

## Amended: the grid is an element of its own *(2026-12-15, [ADR-0610](./0610-the-grid-is-an-element-of-its-own-that-owns-the-rows-and-the-root-is-its-frame.md))*

The table above put `role="grid"`, the totals, the tab stop and `aria-activedescendant` on the root,
reasoning that DOM focus already lived there with the key listener. It made everything else the root holds
(the scroller, the status region, the Keyboard Field, the Cell Editor, the layers, a Sheet's Name Box and
Formula Bar) the grid's child, which WAI-ARIA does not allow: axe-core reported `aria-required-children` on
every grid (issue #628). Those attributes are now written on the **Grid Element**, a sizeless element that
owns the header and the rows by `aria-owns`; the root keeps the listeners and has no role. "Owned by the
root" in this ADR's title now reads "owned by the grid", the root's or not: the decision it records, that
no cell carries selection, is unchanged.

## One more cell named by its value *(2026-12-24, [ADR-0878](./0878-repeated-values-in-a-column-are-shown-once-and-every-row-still-holds-its-own.md))*

A cell that shows `####` is named by its value, because what it paints says something else. A cell of a Value Run that leaves its value to
the first row in sight paints nothing, and is named by its value for the same reason. It claims no `aria-rowspan`: each row holds its own.
