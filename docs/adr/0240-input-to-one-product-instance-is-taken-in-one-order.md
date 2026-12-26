# Input to one product instance is taken in one order

Decided with the user, 2026-10-18, for `docs/specs/input-order/issues/01`. Grilled in two rounds; the
user took the recommendation of every question, and of (1) after it was explained with an example.
The inventory it rests on is `docs/specs/input-order/inventory.md`. Tickets 02 to 07 of the same spec build
it in turn (7); tickets 02 and 04 are built ("As built", below).

## Over the Script Core, as it stands (rewritten 2026-10-30)

*(Rewritten when pull request #501 removed the Razor components, the C# core and `ex-grid.js`, which this decision was
built on. The sections below are kept as they were decided and built, for their reasons; this section says which of
them still hold, and how they read now. The notes of 2026-10-27 to 2026-10-29 at the end are where the Script Core met
each one first.)*

Every product is drawn by a Script Core, in the browser, and **the order is made where the input is heard**. The
browser hands the core one event at a time, in the order the user made them, and the core answers each before the
next: there is no round trip between an input and its answer for the order to cross, so nothing is numbered for the
core's own sake.

- **Section 1 holds.** What is in the order, what a draft is, and the rule that a render never writes back over a
  draft's choice are the same.
- **Section 2 is replaced.** The script no longer numbers input for a C# core to take by number. What the core waits on
  is the Consumer: a verdict or an `onEdit` answered later (a Pending Commit,
  [ADR-0380](./0380-a-verdict-or-a-refusal-may-be-answered-later-and-the-next-input-waits-for-it.md) section 3), work
  placed with `inOrder` and the turn it is handed (section 12, the note of 2026-10-28), an asynchronous declared key,
  or a held row command (the note of 2026-10-27). While one is out, every input made on the Input Root is heard in the
  capture phase ahead of everything in it, held with its default prevented, and taken again at its turn where it lands
  then. Over Blazor, what crosses to .NET is numbered as it crosses, which is section 11's rule over the Script Core
  (the note of 2026-10-29).
- **Section 3 holds, in the browser.** One input is taken at a time; a turn that waits on the Consumer holds every
  input behind it until it ends. WebAssembly's gap, a handler that awaits and lets the next event in, has no
  counterpart: the core's handlers do not await.
- **Section 4 holds.** Every wait is on an answer or a mark; an input that can no longer be carried out is refused
  aloud and never replayed against whatever stands.
- **Section 5 is moot.** The core hears a field's text from its own `input` events as it is typed, so no text rides
  with a later input. Text the core types into a field from a held input is committed when the field is left, as
  [ADR-0210](./0210-held-text-commits-when-its-field-is-left.md) has it ("Over the Script Core").
- **Section 6 holds.** The unit is the product instance; its outermost element marks itself `data-ex-input-root`, and
  a grid an ExSheet or ExPivot draws hears its input there and takes its place in that product's order. A Chrome or
  Wrapper surface is a slot in a frame the core owns ([ADR-0350](./0350-exgrids-core-moves-to-typescript-and-react-and-blazor-both-take-it.md)
  section 3). The queues ticket 04 to 06 replaced, and the handle MudBlazor's own surfaces joined, went with the
  Razor components.
- **Sections 7 and 9 are history**: the stages were built, and the breaking changes section 9 allowed them are
  their Change Notes.
- **Section 8 holds.** The differential test types at machine speed and one input at a time, and the two must agree
  (`differential.spec.mjs`).
- **Section 10's journal went with `ex-grid.js`.** The Script Core keeps none, and layer 3's reading of one finds
  none; the press journal of RT-1 and KB-23 (`tests/ExGrid.Browser/press-journal.mjs`) is a test's own.
- **Sections 11 and 12 hold**, as the note of 2026-10-29 carries them: what crosses to .NET is numbered and found lost
  by count, and an Escape cancels a paste or a Consumer's work still under way, with both outcomes said aloud.

The "As built" sections that follow describe the C# core and the script that held input across a circuit's round
trip. That machinery is not ported (ADR-0350 section 6); they are kept for the defects they record.

## Why

The races of 2026-10-16 and 2026-10-17 were each fixed at the entry point where a test happened to
find them: ADR-0230's three (with `InputOvertaken`, which is what PR #148 added), ADR-0204's
addendum (ticket 240), tickets 260 and 261. Each fix is right and each is local. The inventory shows
why they keep coming:

- **One entry point is ordered, and only part of it.** The key gate (`ex-grid.js`) numbers keys,
  presses on the rows, paste, copy and the Keyboard Field's composition, and the core echoes the
  numbers on the Settled Stamp. Text typed into the Cell Editor, the Formula Bar and the Name Box, a
  click on a heading, a ▾ opener, a menu item, the completion list, the pager, ExSheet's toolbar and
  Format Cells, and all of ExPivot's field list reach the core as Blazor events with no place in that
  order.
- **ExSheet and ExPivot each keep a hold of their own.** The Sheet Toolbar's band replays its own
  `_typedOnTheWay`, ExPivot's popups their `_popupKeys`, the Wrapper's Format Cells dialog its own
  `_keysReady` gate. Three products, four queues, none aware of the others.
- **The C# side is not serialized.** Each `[JSInvokable]` and each Blazor handler runs on the
  renderer's context and lets the next one in at every `await`. Order comes from the script's hold
  (only for keys whose verdict is `mode` or `popover`), the commit barrier, `_pressAnswer`'s chain and
  the reorder buffer in `InputAnswered`; a key with the verdict `core` is sent without waiting, so its
  handler can overlap the one before.
- **Some waits end on a clock.** `editorSettled` polls a frame at a time for the editor's or a
  popover's focus and gives up after 2 s, replaying the held keys against whatever is there. On a
  slow circuit that is an outcome that depends on timing, which the spine's sixth principle refuses.

The user's goal: the product family takes input at machine speed, on Blazor Server and WebAssembly
alike, without dropping or reordering it, with no overhead it does not need, and **the same way in
every product**, not ad hoc per product.

## Decision

### 1. What is in the order: every input that changes the instance's state or where the keyboard is

The **Input Order** of an instance takes, one at a time and in the order the user made them:

- keys, presses and releases on the rows, the double click, paste, copy, the Keyboard Field;
- **text typed into the Cell Editor, the Formula Bar and the Name Box** (it changes what the next key
  means, so it cannot stay outside);
- a click on a heading, a ▾ opener, a menu item, a completion candidate, a toolbar command, a pager or
  status button;
- a popover's or dialog's opening and closing, and the input that commits it: OK, Apply, Find's
  Next, a Pivot layout dropped;
- the keyboard moving into or out of a Chrome surface (a popover, a dialog, a Consumer's frame).

**A draft inside a popover or dialog is not in it**: the filter's search field and check boxes,
Format Cells' controls, a Pivot settings dialog's fields. They change nothing in the instance until
the input that commits them, which is in the order and judges the draft once. Inside the draft the
browser's and Blazor's own event order holds, because every one of those events comes through the
same Blazor path; the races found so far were all between the script's path and Blazor's.

What a draft needs instead is a rule: **a render never writes back over what the user chose in a
draft.** Ticket 260 was that defect, and an order cannot prevent it. A draft's value is set when it
opens and by the user, never re-read from a parameter on a later render (the CLAUDE.md `@bind` trap,
stated for drafts).

*Option rejected: every control inside a popover numbered as well.* The outcome is the same, because
the commit is judged after the opening and the next key after the commit; it costs a number and a
wait per check box and rewires every MudBlazor control in the Wrappers.

### 2. Where the order is made: the script numbers, Blazor carries, C# takes them by number

The capture-phase listeners the key gate already has give each input its number as it happens, as
`PressTakenAt` does today for a press on the rows. The input's content still reaches C# the way it
does now: a key through `OnKeyAsync`, a click or a commit through its Blazor event, which claims the
number told ahead of it (`AsTaken`, generalised). The core takes inputs by number, never by arrival.
An input whose number was told and whose event never comes is answered void, as a press is today.

*Option rejected: every input through the script, Blazor's `@on…` handlers removed.* It would widen
ADR-0021 a long way (a listener per kind of control, and the script reading controls' values) for an
order the numbers already give.

### 3. C# takes one input at a time

Each instance has **one queue**. An input's handler does not start until the previous input's
handler has finished, `await`s included; finishing means its state is written and its render asked
for, not that the render has reached the browser (the Settled Stamp still says that). The commit
barrier (`AfterCommitInFlightAsync`), `_pressAnswer`'s chain and the `core` keys sent without waiting
fold into the queue. A handler that waits on the Consumer (a commit the Consumer hears) holds the
inputs behind it, which the commit barrier does already.

This closes WebAssembly's gap, where a handler that awaits lets the next event in, by construction
rather than per handler.

### 4. Nothing waits on a clock

Every wait is on a number or on a mark the render carries: the editor's or a popover's focus, the
hand-off of the keyboard, a render the input owes. `editorSettled`'s 2 s give-up and every fallback
like it go. An input that cannot be carried out any more, because what it was taken against no
longer holds, is **refused visibly**: the live region says so, as `KeyRefusalLabelIds` does today
(ADR-0203), and the inputs behind it are judged against what now stands. It is never replayed
against whatever happens to be there.

### 5. The text of a field rides with the next numbered input

Text typed into a field gets no number of its own. **Every numbered input carries the text of the
field that holds the keyboard**, and the core adopts it before handling the input, then drops the
Blazor input events older than that text as overtaken. `InputOvertaken` does this today for a key
alone; it becomes the rule for every numbered input: a press, a click on a heading, a commit.
Typing adds no message, so a character still goes at the browser's speed.

The Settled Mark gains a condition: the text the field holds is the text its surface last rendered
(`data-ex-mode-text`), so a burst of typing is not settled until the core has heard all of it. ASY-7's
exclusion of "text typed into a field" goes.

*Option rejected: a number per character.* A message more per character on the Server host, for an
order the next input's text already gives.

### 6. One order per product instance, offered to every surface through Chrome

- **The unit is the product instance**, not the grid: an ExGrid on its own; an ExSheet with its grids,
  Headings, Formula Bar, Name Box and Sheet Toolbar; an ExPivot with its report, field list, popups
  and details. Its outermost element is the **Input Root**, where the key gate's capture listeners
  attach (for an ExGrid on its own it is the grid's root, as ADR-0018 has it). A grid an ExSheet or
  ExPivot draws takes its place in the product's order rather than keeping one of its own.
- **ExGrid's core owns the order**, and offers it through the Chrome contexts as a seam: a surface
  that takes input (a Built-in Chrome, a Wrapper's, a Consumer's, ExSheet's toolbar, ExPivot's field
  list) puts its input in the order through its context, as `GridPopoverContext.TakeFocus` hands it
  the core's focus today. **The seam is public**: a Consumer's own Chrome or popover would otherwise
  be the next hole. The queues of ExSheet's toolbar, ExPivot's popups and the Wrapper's Format Cells
  dialog are replaced by it.
- **A surface MudBlazor renders outside the Input Root** (a `MudDialog` under its provider, a
  `MudPopover` at the body) joins the instance's handle while it is open: the context gives the
  script its element, and the same capture listeners hear it. It joins nothing else on the page.
- **A Pointing Scope stays** what ADR-0058 says: grids grouped for pointing. A press handed on to a
  grid of the same scope that belongs to another instance takes a number in the order of the
  instance that holds the keyboard.
- ExCharts, when it comes, takes input through the same seam from its start.

### 7. How it is built: in stages, each green before the next

Each stage is a pull request of its own. Normal CI must pass. Before the next stage starts, the
**related input tests** must also pass the hunt's repeated run and the widened run
(ADR-0220 §4, §5), on Server and WebAssembly in Chrome and Edge. Use the hunt's current settings:
ten repetitions, plus the widened run with a 150 ms round-trip floor and CPU throttled by four.
Record the selected specs, why they cover the changed input paths and their neighbours, the
implementation revision, and the results in the stage's ticket or PR. Select the scope before
reading its results; a failure is fixed, not excluded to make the gate green. Documentation-only
changes do not invalidate results for an otherwise unchanged implementation and test revision.

**The full hunt runs alongside the work; its completion is not a condition for starting the next
stage.** Its findings still enter ADR-0220 §3's defect process. An observed defect in the stage's
input paths must be resolved; an unfinished whole-suite run does not hold unrelated implementation.

*Revised with the user, 2026-10-20:* this section originally required the whole daily hunt and
widened run to finish before every stage. Running every browser test ten times made unrelated
coverage the critical path for input work. The user chose to retain repeated and widened
verification of the related input paths as the stage gate, and let the whole-suite hunt continue
asynchronously. Normal CI and the rule against treating a passing re-run as a fix are unchanged.

The stages are:

1. **02** — the core's queue (3), numbers for every input the script hears (2), no clock (4), in ExGrid.
2. **03** — field text rides with the next input (5), and the Settled Mark covers typing.
3. **04** — ExSheet: the toolbar, Headings, Name Box, Format Cells and the Pointing Scope on the order.
4. **05** — ExPivot: the field list, popups, toggles and details on the order.
5. **06** — the Wrappers: their dialogs and popovers join the handle (6), drafts follow (1)'s rule.
6. **07** — the local fixes that the order now covers are removed (see Consequences), and the
   differential test of (8) is the acceptance.

### 8. Accepted by a test that types fast and slow and compares

Layer 3 gains a **differential test**: a sequence of keys, presses, typed text and menu and toolbar
commands, generated from a seed, sent at machine speed on the Server host (150 ms round trip through
the latency proxy) and on WebAssembly, and compared with the same sequence sent one input at a time,
each read after the Settled Mark. The two must agree in every product. The seed is fixed per test and
printed, so a red reproduces from its seed alone (ADR-0220 §3: a red is a defect, never settled by a
re-run). The Definition of Done gains it as a criterion when it is built.

### 9. Breaking changes are allowed in 0.2.0

The Chrome contexts' delegates may change shape to carry the order. Each change is a Change Note
(ADR-0190). No old path is kept beside the new one: two ways in is the defect this decision removes.

## As built: ticket 02 (2026-10-18)

- **The queue** is `InputOrder` (`src/ExGrid/InputOrder.cs`): one per instance, numbered inputs handled
  one at a time in number order, every `await` included; a handling asked for inside the flow of the one
  under way runs at once (the commit barrier's `_commitFlow`, generalised). Every numbered entry point
  goes through it (`AnsweredAsync`); the commit barrier holds only what is asked for outside it.
- **A told number is never voided by a later number.** A press the script told of can reach the core
  after a key numbered behind it on the Server host (`SettledMarkTests`), so the key waits for the press.
  A told number is void only at the next telling of the same kind of input, or at a claim of another kind
  (`AsTaken`'s rule since 2026-10-16), or at disposal.
- **Clicks, and the keys a popover's own handlers answer, are numbered** through `data-ex-claims` on the
  control (`click`, `dblclick`, `contextmenu`, `mousedown`, `keydown`, `submit`, `focus`) and
  `InputTakenAt`; the handler claims the number (`ClaimedAsync`, `ClaimedByKeyOrAsync`). The Wrapper's
  controls carry the same marks, so swapping Chrome does not change the order. A copy run by a numbered
  menu click or key takes no number of its own, which would wait behind the input running it. ADR-0021
  gains two entries for the listeners this needed.
- **No clock is left in the script.** Every wait ends on a number the Settled Stamp answers or on
  `data-ex-focus-owed`, which the stamp renders while the editor, a popover's control, a substituted
  Chrome's contents or a Consumer's popover contents still owe the keyboard. A Consumer's popover owes it
  from its opening until DOM focus enters its contents (however they take it: `TakeFocus`, or their own
  focus, as the toolbar's lists do), until a `TakeFocus` it asked for has been told, or until it closes; owed
  only from its sentinels at first, the keys held for a list opened from the ExSheet toolbar's KeyTips
  were refused before the list's focus landed (CI, 2026-10-18). The core tells the script of a hand-off
  to such a popover before the render that draws it, so the stamp read as that telling arrives is a
  render behind: the script numbers the telling, the core answers it in its place after the opening
  (`HandOffHeardAsync`), and the wait counts that number before it judges the keyboard missed. Held input that can no longer be carried out is refused aloud
  with `KeyRefusalLabelIds.KeyboardDidNotArrive`. A Consumer's frame is waited for until it takes the
  keyboard, another grid does, or the grid is disposed.
- **A drag's moves are held behind its press until the press is answered.** The core attaches a drag's
  move and release handlers in the render that answers its press (a heading drag, the rows' selection
  drag, a grip's or a reorder's), so on the Server host a move made within a round trip of the press
  reached no handler, and a drag faster than that grew nothing (`sizing.spec.mjs` SR-2d under the widened
  run). While the press, or a press held before it, is unanswered and the primary button is down, ADR-0021's
  pointer listener holds the move among the held inputs, keeping only the last; the release and the click
  behind it stay behind it. At its turn the move is dispatched where it was made and the drag's handler,
  attached by then, takes it. Decided on the recommended option of the question put to the user on
  2026-10-18; ADR-0021's fifth entry is widened, not added to.
- **A Chrome that marks a control `data-ex-claims` must reach the core every time that event comes**: a
  telling no handler claims holds the inputs behind it until the next telling. The Wrapper's filter form
  therefore hands every submission to `Apply`, which refuses one it cannot apply.
- **Measured** (2026-10-18, `spikes/render-bench/results/20261018-input-order/`, headless Chromium,
  interleaved against `main`): typing, presses, and a menu opened and closed with each step waited for
  cost the same on the Server host at 0 and 60 ms and on WebAssembly; the largest difference, 20 clicks in
  one task on WebAssembly, is about 10 ms in 170 and swaps sides between passes. Ten Shift+F10, Escape, ↓
  in one task at 60 ms end on the wrong row on `main` in every round (four of the ↓ lost); the branch ends
  on the right one in about 3.1 s, the round trips each step waits for.

## As built: ticket 04, ExSheet in the order (2026-10-21)

Five questions were put to the user on 2026-10-20; the user took the recommendation of each.

- **The seam is a method and a mark.** `ExGrid.InOrderAsync(GridInputKind, Func<Task>)`, and the same as
  `GridPopoverContext.InOrder`, put a surface's handler in the order; the control carries
  `data-ex-claims`, documented, so the script numbers its event. A handler whose input was told runs in
  that number's turn; one called with nothing told runs after every input received so far.
- **The Wrapper's lists and its Format Cells dialog wait for ticket 06.** ExSheet's Built-in surfaces
  join here: the Sheet Toolbar's band and buttons, the Sheet Tabs (a press and the tab list's keys), and
  Format Cells' OK and Cancel. The band's own queue of keys is gone; it holds keys only for a list on its
  way, marking itself `data-ex-holds` so the script hands it the held keys in their order.
- **The keyboard on the toolbar or the tabs is inside the Sheet.** A grant to hand the keyboard on widens
  from the grid's root to the Input Root, for the grid's own hand-offs only: a late focus the grid asked
  for no longer takes the keyboard back from the band.
- **The Input Root is a DOM mark**, `data-ex-input-root`, on `.ex-sheet`. The script's capture listeners
  attach there when the grid finds one around it, and to the grid's root otherwise.
- **The keyboard crossing the Input Root's edge is numbered**, as `GridInputKind.KeyboardIn` and
  `KeyboardOut`, through the focus listeners already allowed, when the Input Root names `focusin` and
  `focusout` in its own `data-ex-claims`. That replaces the Pointing Scope's wait for a browser turn
  (`BrowserTurn`, ADR-0058): a Sheet learns that it holds the keyboard in its place in the order. A crossing
  is told only for an Input Root; asked of any other element, the two kinds do nothing.
- **Found while building it:** a focus event whose target is not the active element is not a crossing; the
  first focus inside the Sheet is its arrival when none was told; a Scope given again counts the next focus
  inside as an arrival; the window returning counts only when focus comes back to the element it left;
  Enter on a radio button or a checkbox in a popover form holds the keys behind it only once the form's
  submission arrives, so a browser that submits nothing holds nothing.

## As built: ticket 05, ExPivot in the order (2026-10-22)

- **The pivot's box is the Input Root** (`data-ex-input-root` on `.ex-pivot`), and the report's
  grid owns its order: the Field List, the Pivot Toolbar and its band, the menus and panels, the report's
  expand toggles and the Details tabs and dialog put their input in it through the grid's seam. While the
  report is empty there is no grid, and an input is handled at once, with nothing to order it among.
  *(Changed 2026-10-25, ADR-0360: with no grid the pivot's inputs still take their turns one after
  another, in the order they arrived, and a turn the grid orders joins the same line, because a turn's
  hand-off of the keyboard can wait on the browser and a turn overlapping it lost its own.)*
- **Each details grid keeps an order of its own**, inside an Input Root of its own (decided with the user,
  2026-10-22, on the recommended option): a details grid shows records, not the report, and holding its keys
  behind the report's would make it wait on work it does not depend on.
- **An input's turn ends with the keyboard where it leaves it.** A menu or a panel that opens takes the
  keyboard, and one that closes gives it back to its opener, inside the turn of the input that opened or
  closed it: the turn waits for the render that draws the control asked for, then hands the keyboard on
  through the grid's guard. The keys typed meanwhile are held by the grid behind that input and handed on
  where it left the keyboard, so the local queues of 2026-10-13 (`_popupKeys`, the opening queue) are gone.
  A menu or a panel closed in a turn stands, doing nothing, until its opener has the keyboard, so DOM focus
  never falls to the page's body, where no listener of the grid's hears a key. The render the turn waits
  for is the one that carries its mark, and no other: under the Server host an after-render runs when the
  browser acknowledges a batch, and an earlier batch's acknowledgement arriving during the turn ended it
  before the menu asked for the keyboard, so the Enter held behind the opening click was handed to the
  button that opened it. The Focus a toggled Item keeps is placed the same way, by the render that hands
  the toggled report's Row Sequence Version to the grid and no earlier one: placed from an earlier batch's
  acknowledgement, it was asked under a version the grid did not have yet, dropped as stale, and a double
  click on the Item's label left the report with no Focus about one time in three (PV-13, 2026-10-23).
  A menu's request to take the keyboard stays with the command it was given to:
  a choice pressed is disabled, as a choice that would change nothing, and a request that moved on to the
  next enabled choice took the keyboard from the opener after the turn had handed it back.
- **A button presses at Enter's keydown.** A key held behind an input is handed on as a keydown, which
  activates no button. The pivot's buttons therefore claim `click keydown`, press on Enter, and on Space
  but its repeats, in that key's turn, and claim the click the browser then makes of the same key (detail 0)
  with nothing done. Any other key on a button is the frame's around it.
- **A draft's controls claim nothing** (`data-ex-claims=""`): the search, the ticks, the selects and the
  fields of Filter…, Field Settings… and Value Field Settings…. That makes each, holding the keyboard, the
  pivot's own, so the grid hands the keyboard on from it; what it holds takes no turn (section 1).
- **A held press brings the keyboard from a standing surface.** A primary-button press held while the
  keyboard stood on a surface of the product's own (a closing menu's command) is replayed with its default
  gone, so the keyboard stayed there and the keys after it went to a surface already closed. At its turn,
  when DOM focus is still on that surface, the script puts it on the grid's keyboard field before the press
  is dispatched, as the press's own default would have (PV-11 under the Server host). It reads
  `document.activeElement` and nothing of the layout; it is the first entry's hold (ADR-0021), not a new one.
- **A press that may start a drag is not held.** A press on an element the browser may drag
  (`draggable="true"`: a Field List entry) made while an earlier input is still answered went into the hold
  with its default gone, and the drag the browser starts from it with it: an entry dragged off the report
  straight after Defer Layout Update was ticked removed nothing. Such a press goes as it comes; its click is
  numbered as it comes and handled in its turn. A drop takes what is dragged as it arrives, before the
  dragend after it clears the drag, and makes its change in the order, behind every input received before
  it, under any Chrome; it is refused when an input answered meanwhile replaced the layout it was made on.
  *(Corrected 2026-10-25 by [ADR-0362](0362-a-press-let-through-for-its-drag-takes-its-place-among-the-held-inputs.md),
  found by the differential test: numbered as it came, the click went ahead of the keys held from before
  it. Behind an input the gate holds, the press still goes as it comes, but its click is held and numbered
  in its turn, the press takes a place of its own among the held inputs to give the keyboard back to what
  it pressed, and the keys typed after it are held behind it. Since 2026-10-26, ADR-0362's note of that day,
  the press itself, its release and the focus its default moves reach the product only in its turn too.)*
- **The seam reaches a Chrome of the Consumer's** (ticket 06's part for ExPivot): every Pivot Chrome context
  carries `InOrder` and `TakeKeyboard`, and the MudBlazor Wrapper's pivot parts use them as the built-in
  parts do: its buttons claim `click keydown` and press at Enter's keydown, its boxes claim `click`, its
  drafts claim nothing, on the element that takes the keyboard. A box handed the keyboard gives it to its
  first text field, and failing one to its first enabled control, a read-only input among them, because a
  MudSelect's input is read-only and is still where its keys are heard. MudTabs' tab element carries no mark, so
  the keys MudTabs answers on a Details tab stay outside the order; a click on the tab is claimed by the
  wrapper around it.
- **Trade-offs.** Keys typed into a draft's field while its panel closes are the draft's, and go with it.
  A Tab held behind an input cannot be handed on from script, and is refused aloud as before (section 4).
  An Enter or a Space held and handed on presses its button at the replayed keydown, which makes no
  click; the click the button counts as owed by that key is taken by the next click on it that no pointer
  makes (`element.click()`, an assistive technology's), until a key or a pointer presses it again. While
  the report is empty there is no grid, and a box a Chrome names takes the keyboard by its own focus, which
  a box drawn with `display: contents` cannot take: the MudBlazor Wrapper's Field Settings… opened from a
  Report Filter while nothing else is placed leaves the keyboard where it was (ticket 06's remainder).
  *(Closed 2026-10-24 by [ADR-0360](0360-a-boxs-first-control-takes-the-keyboard-from-the-grids-script-where-no-grid-stands.md):
  with no report grid, the grid's script focuses the box's first control. Field Settings… is offered on
  a row or column field only, so the case is a report not yet drawn — its first answer on its way, or
  failed — rather than a Report Filter alone.)*

## As built: ticket 06, the Wrappers' surfaces outside the Input Root (2026-10-23)

The first part: the mechanism, and ExSheet.MudBlazor's Format Cells dialog and its More Colours popup on it.

- **A surface joins by a call of the grid's** (`ExGrid.JoinSurfaceAsync`): the element, or with a selector
  the nearest element around it that matches — the box a design system draws round the Chrome's content and
  gives it no reference to, a MudDialog's `[role="dialog"]` —, and an Escape to run in its turn. Disposing
  the membership leaves, by the number it joined by, since a surface already off the page has no reference
  left; a surface removed from the page leaves by itself. One inside the Input Root, one around it, or one
  joined already does not join, and its membership does nothing, so disposing it cannot unjoin another's. Joined, it is heard as the Input Root's surfaces are (section 6): a claimed
  press, click or submission is numbered and handled in its place, focus crossing it is told, a keyboard
  standing on it is the instance's (handed on from it, never taken from it), and the hold's replay waits on
  a key told there.
- **A claim may name a key** (`keydown:Enter`, `keydown:Space`), and the claim is told in the bubble phase
  on a joined surface: after the controls inside it have heard the key, so a key one of them keeps — Escape
  closing a dropdown's open list — reaches no claimant.
- **The surface's own Escape** — one no control of it claims, and no control kept — is numbered by the
  script and told straight to the core with the surface's number, which runs the Escape the surface joined
  with in that number's turn. Its default and Blazor's handlers do not hear it. A surface that joined with
  no Escape lets one go as it comes, to its own handlers. The dialog's Escape cancels
  Format Cells, unless a More Colours popup of the dialog's is open; the popup's own closes the popup.
- **While an input is answered, every key typed in a joined surface is held** behind it, with those typed on
  the root, and handed on where its turn left the keyboard (decided with the user, 2026-10-13). So the keys
  typed after Escape, OK, Cancel or × go to the Sheet, and those typed as More Colours opens go to HEX, with
  no queue of the Wrapper's (`KeysOnTheirWay`, `HoldKeysForPopup` and the dialog's `_keysReady` gate are gone).
- **The keyboard can wait on a frame's own element** (`ExGrid.HandKeyboardToFrameAsync(ElementReference)`).
  MudBlazor's dialog gives the keyboard back, as it closes, to whatever held it as it opened; Format Cells
  opened from a page's button would give it to the button. The frame's empty element (`data-ex-claims=""`)
  takes DOM focus as the hand-off to the frame is told, granted where the grid's own hand-on is granted and
  also from the control the hand-off started on, and becomes where the keyboard comes from, so the hand-off
  arrives at the tab. The keys typed on it while it waits are held with those typed on the root, though it
  claims nothing, and handed to the tab in order. The script moves DOM focus for it, a ninth place
  (ADR-0021's note of today).
- **A turn closes in order:** OK sets what was touched, or Cancel ends Format Cells, then the keyboard goes
  back to the Sheet from the dialog — the instance's, so granted —, and only then does the dialog close;
  More Colours hands the keyboard to its opener before its popup goes. The dialog's tabs take the keyboard
  only once the dialog has joined.
- **Trade-offs.** A press outside More Colours' popup closes it, MudBlazor's own close, and the keyboard
  goes to the opener from wherever in the dialog it was. A press on the dialog's backdrop is MudBlazor's and
  not in the order: it closes as before, the core's focus function called once the dialog has left the page.
  The frame's one-second check that a `MudDialogProvider` drew the dialog stays: it reports a page set up
  wrong, not a race. A key MudSelect keeps for its list is not told, and stays its.
- **Left for the second part:** the Wrapper's toolbar lists, ExGrid.MudBlazor's Find panel and toolbar
  items' focus through the seam, the drafts' sweep (section 1), and the pivot's Field Settings… gap.

## As built: ticket 06, the second part — the toolbar's lists (2026-10-23)

- **A Chrome's own toolbar list is on the seam, and the toolbar's queues for it are gone.**
  `ToolbarItemContext` carries `InOrder`, `TakeKeyboard` and `JoinSurface`, as `FormatCellsContext` does;
  `ChoicesClosing` and `ChoicesOpened` are removed, and `ChoicesClosed` takes the choice and whether Escape
  closed the list (section 9: a Change Note). The outcomes decided with the user on 2026-10-12 and 2026-10-13
  stand — the keys typed while a list opens are the list's, those typed while it closes go where the
  keyboard lands — and the grid's hold now gives them, not a queue of the toolbar's or the Chrome's.
- **Opening.** The key that asks for a Chrome's own list tells the grid a hand-off to a frame in its turn,
  as the KeyTips do for the band: the keys after it are held until the list's control takes the keyboard
  through the grid (`TakeKeyboard`, `HandKeyboardToAsync` in turn), and handed to it in order. The list
  joins the Sheet's order first. A list that cannot open says so with `ChoicesClosed` and no choice, and
  the toolbar gives its band the keyboard through the grid, which ends the hand-off with the held keys the
  band's. The built-in list, the grid's popover, keeps the band's hold of ticket 04.
- **Closing.** A key or a choice in the list is claimed and answered in its turn. That turn makes the
  choice, hands the keyboard on from the list — granted there because the list has joined — to the Sheet,
  or to the band for the KeyTips, and only then closes the list and leaves the order. The item's own
  element the keyboard used to leave through (`mud-ex-sheet-toolbar-leaving`) is gone. MudBlazor's own
  close, a press outside, still tells the toolbar at once; with the keyboard not in the list, once the
  list has left the page.
- **Every button of a MudBlazor item claims its click**, and its list's choices claim theirs and the list's
  keys typed on them, a disabled choice none, since it hears no click. The nearest claimant is the one
  asked: a choice claiming its click alone left an Escape typed on it unnumbered, and on the Server host
  the key held behind it reached the list that Escape was closing.
- **A list a press opened is heard before anything after the press is.** The press's turn ends once the
  list has joined, and a press in the list leaves the keyboard where it was, as on the built-in list. Drawn
  before it joins, the list is on the page, and a Ctrl+Z typed on a colour pressed there was the closing
  list's, never the Sheet's: now the key is typed on the Sheet, and held behind the press.
- **A surface's Escape voids a telling nobody claimed.** The keyboard crossing into a joined surface is
  told, but the Input Root's handlers do not hear it there, and only the next telling voided it. The surface's
  own Escape is told straight to the core and is no telling: in More Colours on the Server host, after a press
  on the RGB/HSL switch moved the keyboard through the page, the Escape waited for that crossing, with every
  input behind it. It now voids an unclaimed telling as a telling does, safely, since every event told before
  it has reached its handler by then.
- **The Find panels' fallback.** Where MudBlazor has not yet handed out the field's input, the panel's form
  goes to the core's focus function, which takes a box's first text field; the field's own focus is left
  only for a panel drawn with no grid.
- **The drafts' sweep (section 1)** found no other parameter set again over what a control holds: each
  draft's value is set from the draft the user's change updates, and ticket 260's mode is the one case.
- **Left:** the pivot's Field Settings… with an empty report. With no grid there is no script, and a box
  drawn with `display: contents` cannot take focus; MudSelect hands out no reference to its input. Closing it
  needs a seam member a Wrapper can name the field by, or a focus made in script with no grid, which is
  another ADR-0021 entry: a decision, not left to an implementation.
  *(Decided with the user 2026-10-24: the ADR-0021 entry,
  [ADR-0360](0360-a-boxs-first-control-takes-the-keyboard-from-the-grids-script-where-no-grid-stands.md).
  With no report grid, ExPivot's hand-off goes through the grid's script, which finds the box's control as
  the grid's hand-on does; ticket 06 is done.)*

## Added 2026-10-20, decided with the user: the Input Journal, a circuit that is down, and a paste cancelled

Three questions the order left open, asked after the Hunt traces of 2026-10-19 had to infer which inputs
were held and answered (FD-6, KB-31, ED-22 nested), and after the ~10 MB paste was seen to hold every
input behind it for a minute on the widened run. Each was put to the user with a recommendation.

### 10. The Input Journal is internal

Each instance keeps an **Input Journal**: in order, every input the script numbers (number, kind, held or
sent, the mode it was gated against), every hold and its release, every answer the core gives, and the
core's side of each number (entered, finished, made void). The script's side is a bounded ring buffer,
always on, kept by the listeners the order already has: it adds no listener, reads no layout and sets
no timer, so ADR-0021 gains no entry. The core's side goes to `ILogger` at Debug, under its own
category. Neither is a public API: no parameter turns it on and no Consumer reads it. Layer 3 attaches
both to a failed test, per instance. *Rejected:* a Consumer-facing opt-in (a public surface and a
Change Note for a diagnostic), and a hook only the DemoHost turns on (blind outside CI).

*As built (input-order ticket 08, 2026-10-20):* the script keeps 512 entries per instance, read through
`Symbol.for('ex-grid.input-journal')` on the root and deleted with it; calls that report the pointer are
not journaled, and a value is kept as a number, a boolean, a string of up to 16 characters or its kind,
so a paste or a field's text never is. The core writes under `ExGrid.InputOrder`
(`InputOrder.JournalCategory`); the Server DemoHost lets that category through to its log file at Debug,
and `fixtures.mjs` attaches both halves to a failed test as `input-journal.json`. On WebAssembly the
core's half is not written to the console, which CON-8 keeps silent.

### 11. Input made while the Server circuit is down is refused, never replayed

A numbered input made while the circuit is disconnected is **not** held for the reconnection. Its number
is made void, so the inputs behind it are not kept waiting, and the input is refused aloud (section 4,
`KeyRefusalLabelIds.LostOnTheWay`) only if it never reached the core: a call that reached the core before
its reply was lost is not refused. A circuit that does not come back is Blazor's to show. *Rejected:*
holding the input and replaying it after the reconnection, which would act against whatever stands then
(section 4).

**How the loss is found (the mechanism was replaced once, 2026-10-20, before it was built).** As first
written, the script was to learn of the failure from its own call's rejected promise. It cannot:
`blazor.web.js` (10.0.7) does not await the send of a call to .NET, so on a connection that is down the
send's rejection escapes as an uncaught error and the call's promise never ends. Reproduced on the
Server host through the latency proxy: two ↓ typed while the connection was cut never arrived, and the ↓
typed after the reconnection reached the core and waited for them for good.

So the loss is found by count, decided with the user (decision card, 2026-10-20; *rejected:* listening
to Blazor's reconnection, which needs an ADR-0021 entry and does not fire under a Consumer's own
reconnection handler):

- **Every number reaches the core in order, or not at all.** The script gives a number in the call that
  carries it (`nextInput` as an argument), so numbers are sent in order, over one connection that
  delivers in order, and each call's first synchronous step runs in that order on the renderer. This rests
  on the hub taking one invocation at a time per client (`HubOptions.MaximumParallelInvocationsPerClient`,
  1 by default); a host that raises it can see a number overtaken, which reads here as lost.
- **So a number missing when a later one arrives was lost.** Every call that carries a number marks it as
  having reached the core first (`InputOrder.Reached`), and the numbers between the last that reached it
  and this one are void and refused. An earlier number never arrives after a later one any more, so the
  layer-2 tests that sent them out of order now hold the order with a paste still being read instead.
- **A hold says how far the numbers went.** A key typed behind an unanswered call is held, so nothing
  numbered follows a lost call that a hold waits on. An input taken into the hold while a numbered call is
  unanswered sends the core how far the numbers have gone (`InputsSent`, unnumbered), which finds the lost
  ones the same way. One small message per input held on a slow circuit is the cost.
- **The script's waits end.** The core tells the script the numbers it found lost (`inputsLost` on the
  instance's handle), and the calls that carried them end with null, as a call that did nothing, so a
  hold waiting on one lets go.

Nothing listens to the reconnection, so the refusal is said when the user's next input after it finds
the loss, not at the reconnection itself; ADR-0021 gains no entry. **Not covered**, each a case of the
connection dropping between two messages already on the wire rather than of input made while it is down:
a reply lost after its call reached the core (the script's wait on it does not end), and a click whose
telling arrived and whose Blazor event did not (its number waits for the next telling, as section 2
says).

### 12. Escape cancels a paste still being read: the one input that acts ahead of its turn

*(2026-10-26: [ADR-0380](./0380-a-verdict-or-a-refusal-may-be-answered-later-and-the-next-input-waits-for-it.md)
section 3 adds a second such input. An Escape cancels a Pending Commit, on this section's terms: it is
decided by what the Escape's keydown sees, and both outcomes are said aloud.)*

A paste whose streams are still being read or parsed is under way: the root says so (`aria-busy`) and
the live region announces it once. **An Escape typed while it is under way cancels it.** The script
numbers that Escape as a cancel and also tells the core at once, outside the order; the paste, if it
has not raised its Edit Intent, stops reading and is refused aloud (`PasteRefusalReason.Cancelled`). If
it has, the cancel finds nothing, and the Escape's turn says aloud that the paste had already landed.
The Escape's turn does nothing else: it closes no editor and no popover.

This is the one place an outcome depends on timing, against the spine's sixth rule, and it is accepted
deliberately: a cancel exists to race the work it cancels. What keeps it honest is that both outcomes
are said aloud, and which one happened is never left to be guessed. *Recommended against, and chosen:*
progress alone, with no cancel.

*(2026-12-26, [ADR-0980](./0980-a-large-copy-is-made-a-part-at-a-time-and-the-grid-says-how-far-it-has-come.md)
sections 3 and 4: a copy still being made is the third. An Escape cancels it on this section's terms, and what became of
it is said aloud and on the screen. A paste into the same grid takes its place in the order behind that copy and waits
for it, so it never pastes what the clipboard held before.)*

*As built (2026-10-20, large-paste ticket 01):* the Escape is one call, `OnPasteCancelAsync(paste,
input)`, naming the paste by its number; the core hears it on arrival and answers it in its own turn.
A cancel that arrives while the paste still waits for its turn cancels it as that turn starts, and one
naming a paste already finished finds it landed. The visible sign is the root's `ex-pasting` class,
painted from Visual Tokens (`--ex-pasting-bar`, `--ex-pasting-bar-height`, `--ex-pasting-cursor`): a
bar across the top edge and a progress pointer, nothing dimmed, since the rows shown are the ones
being pasted over.

*As built (2026-10-21, xlsx ticket 06): the exception extended to work of the Consumer's.* Opening a
file (ADR-0330 §10) is work the Consumer starts outside the grid and may take as long as a read takes.
The grid gains two seams for it. `InOrderAsync(handling)` places a call of the Consumer's after every
input received so far and holds the inputs behind it until it ends; unlike the overload that claims the
number a control's event was told, it takes no number of its own, because a call from outside the grid
has none. `CancellableInOrderAsync(handling, cancelledTooLate)` does the same with a cancellation token,
and from the moment it takes its place until it ends the Settled Stamp names it (`data-ex-work-placed`,
the latest such work) and drops `data-ex-escape-leaves`; once its turn starts the root says so as a paste
does (`aria-busy`, `data-ex-work`). Under this section's terms an Escape cancels it, both outcomes are said
aloud, and `cancelledTooLate` is told whether the work had landed or had otherwise ended. One work of this
kind runs at a time; a second started inside the first is refused.

What the Escape is taken against decides it, not when it arrives. The gate reads the stamp at the
Escape's keydown, held or not. A plain Escape typed against a stamp that names work is numbered there as a
cancel naming it and heard at once (`OnWorkCancelAsync`), and the core decides from that number alone:
the first work placed up to it that is not cancelled is cancelled; one already cancelled consumes the
Escape, which is answered as the work ends, so a second Escape gets the same answer whether it arrives
before or after; one that has ended answers it at once. An Escape typed against a stamp that names no
work is an ordinary key, whatever has been placed by the time it arrives: it never cancels, and one the
gate took as leaving leaves, and a Tab typed after it leaves the grid as it would have. A test that means
to cancel therefore types its Escape once the page shows the work, as a user does: it acts on what the
page shows, not after a wait. *(The first build decided by the Escape's number against the work's place,
which a held key took at its drain and not at its keydown, and kept a second path for an Escape the root
had named the work for; review of 2026-10-21 replaced both with this one rule.)*

## What it may cost

Nothing per character (5) and nothing per cell. A click that was not numbered gains the number told
ahead of it, a message without a round trip, as `PressTakenAt` is. On the Server host nothing waits a
round trip that does not wait one today. Rows still skip their render (ADR-0003, ADR-0027 P1–P9). It
is measured before it is called done: `spikes/render-bench` gains a mode that types, presses and
opens menus at machine speed over the Server host's 0 and 60 ms round trips and on WebAssembly,
against the same page built from `main`.

The script uses the capture-phase `keydown`, `mousedown` and `input` it already has (ADR-0021's first
and seventh entries), attached to the Input Root and, while one is open, to a surface rendered
outside it. If building it shows another listener is needed, ADR-0021 gains the entry in the same
pull request, with its reason.

## Consequences

- ADR-0018's per-instance listener moves from the grid's root to the Input Root; one product instance
  is still independent of every other on the page.
- ADR-0220: ASY-7's exclusions narrow to drafts inside a popover (5); RR-14 still holds.
- ADR-0230 §1–§3, `InputOvertaken`, ADR-0204's addendum (`pressedPopovers`) and ADR-0210's synthetic
  `change` are each kept, folded into, or removed by ticket 07, and each of those ADRs gains a note
  saying which. *(Done 2026-10-25: ADR-0230 §1 and §2 kept; `InputOvertaken` kept as §5's rule;
  ADR-0230 §3 folded into the order; `pressedPopovers` and the synthetic `change` kept. None was
  removed: each covers what the order does not, the browser's own move of focus, a key's meaning
  inside a field, or a native event script cannot fire. §8's differential test runs ExGrid and
  ExSheet; ExPivot's sequences found races still open, which ASY-8 names, so ASY-8 is not yet met for
  it.)*
- The Docs Site's page on automation (the Settled Mark) and the Chrome seams' pages say what the order
  is and how a Consumer's Chrome takes part; each stage writes its Change Note.
- `CONTEXT.md` gains **Input Order** and **Input Root**.

## Row Action and row Mark paths, 2026-10-19

Upstream ticket 02's implementation left the row Action and row Mark callbacks outside the
order: an isolated component reproduction on main `04530f84` passed ordered keys and header
clicks, but both row callbacks overtook a preceding asynchronous Consumer key. These paths join
the existing Input Order; no second queue is introduced.

Decided with the user: a waiting row command tracks identity only while continuously present
in the current Window. If it leaves, the command releases the row/key and is refused in its
turn even if the identity returns. ADR-0160 records the retention tradeoff; ADR-0142 and ADR-0043
record the resulting Action/Mark behavior. Source replacement continues to take precedence.

The row listener registers the existing press descriptor at the click, before the browser
hold, including a Mark's painted checked state. C# tracks its current-Window target from that
point. The browser puts execution in its existing held sequence and assigns the number in
that turn, so an earlier held key or heading click cannot be overtaken. It tells the ticket and
number, dispatches the captured element once, and tells that dispatch finished. The normal
Blazor callback claims the command; if it was discarded, the finishing notification recovers
the same command and number. A missing target is never looked up anew in the DOM. Ticket
cancellation and ordinary claim abandonment release the target and void any assigned number.
Existing unnumbered interop methods remain callable; the shipped row listener uses the ticket
protocol. This adds no parallel command queue: tickets capture targets, and Input Order still
executes every command.

*As built, corrected after the 2026-10-20 hunt (RI-13):* a row Mark with no earlier browser-held
input is dispatched immediately through that same ticket protocol. Mark changes no keyboard mode
(ADR-0043), so C# can serialise its handling without a browser round trip before the next Mark is
sent. Holding every Mark until its reply had made a Consumer's button outside the root read only
the first of two rapidly marked rows. A Mark behind a held key or Action still joins that hold;
target retention, numbering, refusal and discarded-event recovery are unchanged.

*Note of 2026-11-02, over the Script Core:* the same reading came back on Blazor's Script ExGrid (the Hunt's widened
Server runs, every day from 2026-10-30): the browser sent the second Mark at once, but .NET, which hands the grid's
events to the Consumer one after another, waited after each for the browser's reply to the state its handler wrote
before handing on the next, and the Consumer's button, pressed after both, was heard in that wait. .NET now sends the
state, then the event's answer, which the connection delivers after it, and hands on the next event without waiting
for the state's reply; a reply that refuses the state still fails the component. D1 holds: the browser takes the
state in once it hears the write was handled, never before.

Integrating section 11 also removed the browser's wait for the unnumbered registration and
dispatch-end replies. Those calls are still sent and their errors reported, but a row click waits
for its numbered Begin and answered stamp. Otherwise a click made while disconnected kept the
hold waiting for two replies Blazor never supplies, even after the core declared its number lost.
The partial-wire exclusions in section 11 are unchanged.

## As built: ticket 03 field text (2026-10-20)

The existing numbered interop calls carry `GridInputText` for the owning Cell Editor, Formula Bar
or Name Box. Keys reuse the editor text they already carry rather than sending it twice.
Tellings ahead of Blazor events keep their text by input number; the existing Input Order adopts
it in that number's turn, and voiding or disposal releases it. This is no second command queue.
The existing overtaken-input rule covers presses and claims as well as keys. Name Box submission
claims its existing form event before reading the carried text; a later acknowledgement cannot
restore a Name Box submission that has already ended.

The first implementation treated each carried reading as fresh typing. The widened Server
run exposed the mistake: a press inserted a Reference, then its acknowledgement or release
carried the same pre-render text and erased that Reference. The field reading now carries a
revision shared by inputs that carry the same browser input event's text. The core adopts a
revision once; unchanged text can still report a moved caret. The existing input listener
advances the revision for new typing even when it returns to the same value. A rendered value
with no matching input event in this edit is not fresh typing and cannot replace the core's
newer text. The persistent Formula Bar's input belongs to the edit in which it was typed.
These revisions add neither an input number nor an interop message per character.
Keys carry the revision alongside their existing text argument, without repeating the string.

The first revision fix also advanced a revision when reading a changed value, which was wrong:
normal CI's cell-to-bar typing case showed the bar's older render acquiring a new revision and
overwriting the cell's typing. Revisions now originate only in the existing input listener.
Reading a surface or receiving a render does not create one.

Typing still uses its existing Blazor input message. The existing root input listener remembers
only typed owned surfaces, and the Settled Mark remains off until their rendered text agrees
with the field. Animation frames check attributes and values while text is owed; they read no
layout. A removed editor or a Formula Bar whose editing mark has gone no longer owes typing;
its closing command still owes its numbered answer. No per-cell observer or new event listener
is introduced. Popover and dialog drafts keep section 5's exclusion.

The typing-then-menu regression also exposed two gaps in section 4's existing hand-off. A
right-click now holds following keys for its popover just as Shift+F10 does, including when no
edit was open. An older render's after-work must not consume a newer popover's focus request
before that opening has rendered its control references. The request remains pending until
the render bearing it is built. Neither wait uses a clock or adds another queue.

## As built: a hold ends at the key that finds it met (2026-10-21)

Section 4 removed the clock from the waits, but `editorSettled` still looked once an animation frame
for what it waited on. A key typed after DOM focus had arrived and before the next frame was held, and
whether it was depended on where the frame fell. For most keys that cost nothing, since a held key is
handed on in its turn; a Tab or Shift+Tab cannot be handed on from script (ADR-0021), so it was refused
with `KeyboardDidNotArrive` although the keyboard had arrived. DC-60 failed so on `main` twice in three
runs, on both browsers on the Server host: Shift+Tab typed once Format Cells' tab held the keyboard.

The script now looks again at a keydown under a hold that holds nothing — the root's, and that of a
surface of the product's own around it (section 6) — when no press's answer is still to come, no frame of
the Consumer's own is still to be handed the keyboard by the wait itself, and no standing wait has work
of its own after it settles (the Formula Bar's caret put back after a press: `editorSettled(false)`).
The wait is judged then exactly as the frame would judge it. When the keyboard has arrived, the hold
ends at that key, and the key goes as it would a frame later; a drain the key ended takes no more keys
(a hold epoch). When the wait judges the keyboard missed, the key is held behind it and refused with it,
as before. It adds no listener and reads no layout.

The hold has one more wait before its drain starts: the reply to the key that started it. On
WebAssembly Find's field held the keyboard a moment before Ctrl+F's reply came back, and a Tab typed in
between was held and refused (CI on PR #243, msedge, once in three). For a key that opens one of the
grid's own popovers, the hold keeps that key's number, and a key typed before the reply ends the hold
when the Settled Stamp already answers that number and the popover holds the keyboard. A focus the
stamp still says is owed does not keep it, as it does not keep a frame's look: ExGrid.MudBlazor's Find
field takes the keyboard from the core's focus call a round trip before the stamp stops saying it is
owed, and on the Server host a Tab typed in between was refused the same way. Layer 3's `holdReplies`
keeps the reply back in the page, so the render and the stamp come first every time; on the code before
this note the Tab was refused under both Chromes, on both hosts.

A hold started behind another — a key let through by a move's end can start one — ends at a key only
once its own answer has come, or, for a popover key, once the stamp answers it.

*Widened (2026-10-25, CI on PR #278, WebAssembly, Chrome).* A key the gate does not know opens a popover
is one when the core answers it by handing the keyboard to a Consumer's popover in the grid's frame — a
hand-off numbered after the key: ExSheet's Ctrl+1, which opens Format Cells. Its hold kept no number, so
a Shift+Tab typed once Format Cells' tab held the keyboard, before Ctrl+1's reply, was held until the
reply and refused. The hold now keeps the key's number, and with such a hand-off standing a key typed
before the reply ends the hold when the stamp answers that number and the popover holds the keyboard.
The key's number, not the hand-off's: the hand-off's is answered once the script has heard it and told
the core, a round trip on a circuit that runs beside the one the tab's focus takes, and the tab can take
the keyboard first; what that number waits for elsewhere, the popover holding the keyboard, is required
here in any case. Layer 3 holds Ctrl+1's reply and the frames, and on the Server host adds a 150 ms round
trip; on the code before this note the Shift+Tab was refused on both hosts.

*Widened (2026-10-26, CI on PR #322, the Server host, Chrome).* The stamp can trail the keyboard on a
popover key's own number too. The core focuses the popover's control from the after-work of the render
that opened it, and the stamp says the key is answered only once that after-work is over: on a circuit, a
round trip after the field has the keyboard, once the focus call has come back. Find's field held the
keyboard with the stamp still one number short, and a Tab typed in between was held and refused. A popover
key's answer now also counts as come when every input before the key is answered and a popover the
keyboard was not in when the key was typed holds it: nothing answered before the key is still to move the
keyboard, so the popover it has moved into is the key's doing. Layer 3 widens the round trip to 300 ms and types
the Tab as the field takes the keyboard; on the code before this note it was refused every time under the
built-in Chrome.

The same window, looked for on `main` with the page's animation frames held back (layer 3's
`holdFrames`): a Tab typed once Find's field held the keyboard was refused too, under both Chromes. Keys a
held replay reproduces — a menu's Tab, a tab's arrows — and the toolbar band after F10, which the wait
hands the keyboard to itself, were only delayed, with the same outcome.

## The Script Core's row commands and declared key, 2026-10-27

The Script Core held a row Action or row Mark click behind earlier input as the click event itself, and took it at its
turn on whatever stood at its point then, so a command whose row had left the Window and come back acted on it. It now
follows the 2026-10-19 rule above. The click is noted with its row, and a Mark with its painted state, as it is held.
The row is followed on every new Window while the command waits, and at its turn the command acts on that row, or is
refused as `rowLeftTheWindow` where the row left meanwhile. Its press and release mean nothing of their own, and no
target is looked for again in the DOM. The asynchronous Consumer key the rule speaks of is an `onDeclaredKey` that
answers with a promise: it takes its place in the order as `inOrder` work does, and every input made after the key is
held until it settles, as Blazor's awaited `OnDeclaredKey` holds them. Nothing new is decided here.

## Work asked for from inside a turn, over the Script Core, 2026-10-28

On the Razor component, a `ToolbarButton`'s `OnClick` runs as part of its press, so an `OpenAsync` or `SaveAsync` it
awaits is part of that press too. Blazor's ExSheet over the Script Core holds the press's turn in the browser while
`OnClick` runs in .NET, a round trip away. An opening it asked for, placed in the order like any other, waited for the
very press it belonged to, so the adapter refused both by name. It now runs them as the Razor component does. The work
a turn runs is handed that turn (`GridTurn`, and `SheetTurn` over it). What is placed through the turn while its work
has not ended starts at once, inside it. The inputs made meanwhile wait behind both, and an Escape cancels a
cancellable work placed there as it cancels any other. The browser numbers each press, and .NET names the press an
opening or a save was called from. A call whose press has ended by the time it reaches the browser takes its own place
in the order, as a call made after the press would. Nothing new is decided here: the Razor component's rule is carried
over.

## Sections 11 and 12 over the Script Core, 2026-10-29

Blazor's ExGrid over the Script Core carries out in the browser what the Razor component carried out in .NET: an arrow,
the typing in an editor, a popover's close. Those cannot be lost on a circuit that is down, and they are not numbered.
What .NET carries out or answers is numbered as it crosses: a write (an edit, a paste, a fill, a Delete, a Replace All,
a declared key, a mark), an Action, an undo or redo, a Name Box entry, a sort or filter, a Find or error step, a copy
answered by .NET, a Context Menu's commands and the command run, and a verdict. Each crosses as `Call(number, method,
arguments)`, held like any other call when it is large. .NET notes each number as the call is made in its turn, and the
section's rule finds the numbers lost. The bridge sends `InputsSent` when a key or press is made on the grid, heard on
the document ahead of the grid's own listeners, while a numbered call is unanswered. .NET answers the lost numbers with
`inputsLost` and the words of `KeyRefusalLabelIds.LostOnTheWay`. The calls end as lost. A commit or verdict is refused in
its editor in those words, and the editor keeps its text. A paste or fill is refused, and a question the core waits on is
given up as an `AbortError`. The words are said once for the rest. What .NET only hears, a Selection or a column's width,
crosses unnumbered: if it is lost, .NET's copy is stale until the next one, and nothing is refused. This is the rule's
*Not covered* list again, in another place.

Section 12's busy root and its sentence are drawn by the core while a paste's answer is out (`ex-pasting`, `aria-busy`,
`GridLabelIds.PasteUnderWay`). The cancel crosses as `CancelAnswer`, heard as it arrives and not in its turn. A cancel
that reaches .NET before the paste's arguments are taken in calls the paste off before the Consumer is asked. **Still
open:** a cancel that reaches .NET after a synchronous `OnPaste` or `OnEdit` has already written is said in the browser as
cancelled. The outcome has to come from .NET for the browser to say it truly, and that change to the wire and the core
is left for later. *(Closed on 2026-12-14, the note of that date below.)*

## What .NET carries out holds the inputs after it, and a held press keeps where it was made, 2026-11-08

Two defects the differential test found on the Server host (ADR-0451's review of 2026-11-08), each against this
decision's sections 1 and 3.

Blazor's ExGrid sent a clear, an undo or redo, an Action and a Name Box entry to .NET, numbered as section 11 has it,
and then took the next input at once. Each of those is carried out by the Consumer's handler in .NET, which writes the
rows the next input is taken against. The Razor component ran that handler in the input's own turn, so the input after
it met the rows it wrote; over the Script Core the input after it met the rows from before, a round trip early:
`Ctrl+Z` then `F2` opened the editor on the value the undo was taking back, and the edit's commit wrote it again. Each
now takes its place in the order as work placed with `inOrder` does, and holds every input made after it until .NET
has answered. What it wrote crosses before its answer (`HeardAsync`), so the next input is taken against it. A handler
that awaits something slow holds the grid's input meanwhile, as it did on the Razor component; input to a surface of the
Consumer's own outside the Input Root, a dialog the handler opened, is not held. Nothing new is decided: the Razor
component's rule is carried over, as the note of 2026-10-28 carried another.

A press held behind a commit, or the press that made the commit and is taken again once it lands, was dispatched again
with its offsets read from the press as it was made. The browser works those offsets out only when they are first
read, against the target and the layout as they stand then, and the commit's own press had not had them read when it
was held: read at its turn, after the editor had gone, they placed it 13 rows below the cell pressed. A held press now
keeps its offsets, read while it is being dispatched, as a held paste keeps its flavours. Where what it pressed has
gone by its turn, the editor the commit closed, it is dispatched on what stands at its point, and the browser works its
offsets out there from the point: kept, they were offsets into the editor, and it landed near the grid's first cell. A
press is taken where it was made.

## A cancel's outcome comes from .NET, 2026-12-14

The question the note of 2026-10-29 left open is closed (ED-34), as the user chose on 2026-12-14. .NET answers an edit,
a paste and a fill with its outcome: `{"taken":true}`, `{"refused":"…"}` (the Consumer's sentence, empty for a paste or a
fill), or `{"cancelled":true}` where the cancel reached it before the Consumer was asked, or the handler gave up on the
token. Blazor's grid tells the core that its handlers answer a cancel (`answersCancel()`, ADR-0380 section 3's note of
the same day), so an Escape aborts the signal and the commit stays pending, holding the inputs after it, until .NET has
said which happened; the core then says it: cancelled, with the editor kept, or already made, with the edit ended on
it, and a paste or a fill the same of itself. Nothing reads a clock: what decides is which of the cancel and the
handler's turn .NET reached first, and the browser says that.

## Note, 2026-12-24: a surface joins an Input Root of the Script Core

A part of the product drawn elsewhere on the page joins its Input Root by `joinInputRoot(inputRoot, surface)`
([ADR-0784](./0784-the-field-list-stands-at-a-place-the-consumer-gives-and-stays-the-pivots.md)), as section 6 and
ticket 06 had it for the C# core: the grid of that root hears it as it hears a surface inside, now and for a grid drawn
later, until the join is ended. ExPivot's Field List at its place on the page is the first to.
