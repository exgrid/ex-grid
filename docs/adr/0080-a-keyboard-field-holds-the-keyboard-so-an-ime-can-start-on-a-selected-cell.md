# A Keyboard Field holds the keyboard, so an IME can start on a selected cell

*(Decided with the user on 2026-10-02, after the fifteenth Windows run
(`verification/2026-10-01-windows-15/`) and the prototype of ticket 79, built on
`agent/ps-79-ime-prototype` (3adf4fd) and not merged. The ticket's Comments hold the prototype's
measurements and the three designs weighed; this ADR records the one taken and what it changes.)*

## What the fifteenth run found

With the Microsoft Japanese IME driven by real keys, every composing key in an open edit, the Formula
Bar, the Name Box and Find reached the field, and the core took none (ADR-0010, ED-11). **On a
selected cell with no edit open, the IME could not start.** DOM focus is on the root, a `div` that is
not editable. Chrome and Edge give such an element no input context, so the IME's own key leaves it
off, and `kana` typed onto D10 opened an edit holding `kana` in Latin letters. Excel composes from the
first key on a selected cell. Japanese could be typed only after F2, or in the Formula Bar.

No Blazor API, and no attribute of the root that leaves it a grid, gives an IME an input context on an
element that is not editable. Something editable has to hold the keyboard while a cell is selected.

## The decision

**While a grid has an editable column, the keyboard with no edit open is held by the Keyboard Field:
a text field of the grid's own, inside the root, standing over the Focus cell and not seen.** A
display-only grid has none, and keeps the keyboard on its root, as before.

- **Where it stands.** One `input` per grid, the Viewport's first child, keyed so that no render
  replaces the element holding DOM focus. Its box is the Cell Editor's, from the same arithmetic
  (ADR-0010, ADR-0013): over the Focus cell; over the first painted cell with no Focus, where the
  first key would open the edit (ADR-0012); and, with the Focus not painted, at the painted rows'
  top-left, held at the Viewport's left edge, until a composition reveals the Focus. It is unseen
  (opacity 0, no caret, no pointer events). Its value is the script's; no binding writes it.
  *(2026-12-25: held at the left edge, and no longer at the top as well. The zero-size layer that rides the
  Viewport stuck to its top too, and in a grid scrolled down that added the scroll once more: with the Focus in a
  Pinned Column, or out of the painted rows, the field stood a Viewport's height below its cell. A composition
  there was drawn off its cell in every browser, 392 px below A103 on a Sheet scrolled to row 100. Safari, which
  brings a focused field into view as the page changes, scrolled the page and the grid to it besides. Layer 3
  reads the field's place against its cell, scrolled.)*
- **Keys.** The capture-phase listener on the root hears every key first, as before. The field counts
  as the root: ADR-0010's guard (`event.target === root`) widens to the root or this grid's own field,
  never a nested grid's. So the gate decides exactly what it decided. The keys it takes are prevented
  and never reach the field; a composing key (`isComposing`, keyCode 229) is left alone, as ADR-0010
  requires, and reaches the field, where the IME composes.
  *(2026-12-25: the same two are asked by every keydown the products hear, in one function a package,
  `isImeKey`. The sheet's tabs, its panels and the pivot's popups asked `isComposing` alone. Safari tells the key
  that ends a composition after its `compositionend`, no longer composing and with 229 as its code, so the Enter
  that confirmed 売上 renamed the tab, or applied the dialog, before the user had finished typing.)*
- **The caret goes with the keyboard.** *(2026-12-25.)* As DOM focus leaves the field for another element, the
  document's caret is taken out of it. WebKit types at the caret and not at DOM focus, and in Safari the caret could
  stay behind: with Format Cells chosen by the mouse from ExSheet.MudBlazor's menu, the digit typed next went into
  the cell behind the dialog, and the keyboard with it. A composition in the field, and a text selection of the
  page's own, are left alone.
- **Read-only where typing opens nothing.** Over a cell that is not Editable, or over a row not in
  hand, the field is `readonly`, so an IME stays off there as it did on the root. Chrome gives a
  read-only field no input context either.
  *(2026-12-25: a row not in hand is no longer one of the two. Typing on a cell of an Editable column whose row was
  scrolled away from, or is still being read, now waits for the row
  ([ADR-0204](./0204-the-page-follows-what-a-move-reveals-and-a-scripted-focus-asks-whether-the-keyboard-is-still-here.md)'s
  section of that date), and a read-only field would keep an IME from typing at all. The field takes text there, and a
  composition that ends on a cell whose row answers no opens nothing, as typing does.)*
- **A composition.** When one starts in the field, the script marks it, and the stylesheet draws it
  as the Cell Editor is drawn, over the Focus cell, with the composition in it. The core is told, and
  reveals the Focus if a scroll had taken it away, as Excel scrolls to the active cell when typing
  begins. **No edit is open while the composition lasts.** When it ends, its text takes its place
  among the held keys (ADR-0010's hold). The core opens the Cell Editor in Overwrite holding it, judged
  as a typed character is (ADR-0010, ADR-0035). The keys typed after it wait until the editor has the
  keyboard, as after any key that opens an edit. The field keeps showing the text until the keyboard
  has left it, so nothing blinks out for a round trip. A cancelled composition, whose text is empty,
  opens an empty edit, as Excel's first Escape leaves one (the fifteenth run, i2). Over a cell that
  does not edit, nothing opens.
- **DOM focus never moves while a composition lasts.** Moving it ends the composition there and then,
  and the next keys start another: `kana` would come out `ｋあ` (the fifteenth run's i1y saw `k穴`).
  - The core's request that the editor take the keyboard waits while the field composes, and is
    granted when the composition ends. *(Refined 2026-10-02, ticket 120: granted once the field has
    stopped composing, in the task after a composition's end, and not if the IME's key started the next
    composition there; then it waits for that one's end. The IME sends its end and the next start
    together, and Chrome tells the page of the start only after the end's listeners and all they ran
    have returned. On WebAssembly the edit opened, rendered and asked for the keyboard inside that run.)*
    *(Refined again 2026-10-12, decided with the user: granted once the IME's key has been told whole,
    at a keyup heard on the root, or at once when a composition ends with no such key being told (a
    candidate chosen with the pointer, a script's commit), and not if that key started the next
    composition there; then it waits for that one's end. The task after the end was a time, not an
    order, and the timer is gone. A script driving the IME tells an end and the next start as two
    DevTools commands. In 60 instrumented runs of ED-30's third composition under the MudBlazor Chrome
    on WebAssembly, the start reached the page 0.1 to 2.9 ms after the end in the 54 that passed, where
    the timer fired 0.9 to 10.8 ms after it, and 5.8 to 85 ms after it in the 6 that failed, where the
    timer had fired at 0.3 to 0.9 ms, granted the request between the two, and the start composed in
    the Cell Editor. Every event the IME owes a key reaches the page before that key's keyup, so the
    keyup is the moment the next start, if there is one, has been told. The keyboard leaving the field
    or the root ends the key as well, at the root's `focusout`: whatever the key still owes is told
    wherever the keyboard went. Alt+Tab mid-composition is such a key. In the sixteenth run's k15 the
    IME took Alt's keydown, the window switch ended the composition, and in 7 of 12 configurations no
    keyup reached the page, since it went to the other window; at the keyup alone, the request would
    have waited for whatever key came next. A request waiting on that key is decided where the keyboard
    is going, by ADR-0021's rule for the editor's own focus: a control outside the grid that the user
    moved to keeps the keyboard. This `focusout` clause is how the rule just decided is implemented,
    written with it, and not a decision of its own. A browser driven through DevTools, as Playwright
    drives one, emulates focus and tells a page nothing of a window switch, so a Windows run driven
    that way sees the request wait for the next keyup heard on the root; layer 3 leaves the field from
    script for k15. And the text the hold has for the edit goes into it as the editor takes the
    keyboard, in the same task. Typed at the next animation frame, it came after a composition the IME
    started in the editor at once: D10 read `かなｄ感じです` in 4 of the 6 failing runs above. The keyup is
    heard by `keyup` on the root, which ADR-0021's seventh entry gains.)*
  - A second composition the IME finishes in the field before the first one's editor has the keyboard
    (a circuit, a fast typist) is typed into the edit at its caret, in order.
  - A composition the IME finishes in the field while a popover or a frame of the Consumer's own takes
    the keyboard is that one's, as the keys typed with it are (ADR-0039, note of 2026-10-01): typed into
    its text field at the caret, as a held character is, or, on any other control, dropped with every
    key held behind it, as a key script cannot reproduce (ADR-0010). *(2026-10-13, no new decision: found
    while building #108. The hold asked the core to open the Cell Editor holding the text whatever held
    the keyboard by then, and the editor opened behind Find or Format Cells and took the keyboard from
    it.)*
  - A primary press anywhere in the root during a composition ends it first: the field gives up the
    keyboard, and the IME ends the composition there. Its text is held ahead of the press and goes to
    the cell it was composed on. The press then commits it there, as Excel's click-away does, and
    selects what it pressed.
- **Text put into the field without a composition.** A character an IME commits at once, or a
  full-width space, is carried as a composition's text is. Anything else (the browser's own undo, a
  drop) is not typing the grid takes, and is removed.
- **Copy and paste** fire on the field, inside the root, and are the root's, as before (ADR-0005).
  The keydown no longer drops the document's selection when a key lands on the field, since that
  selection is the field's caret, which the IME needs (ADR-0021, the clipboard entry's note of
  2026-09-29, still holds for a key on the root).

## Where the keyboard comes back, and the one tab stop

- **The field is the grid's one tab stop** (ADR-0033, A11Y-4): `tabindex="0"` on the field, and `-1`
  on the root, which stays focusable by a press and by script. A grid without a field keeps
  `tabindex="0"` on its root. A Prerendered grid has neither (ADR-0033's row): the field stands only
  once the key listener is attached. The reason is ADR-0012's release of Tab (ticket 77). From the
  field, Shift+Tab is the browser's sequential navigation from the field's place in the markup, and
  with the root as the tab stop the element right before the field is the root itself. It would take
  focus, pass it straight back to the field, and trap the user.
- **The header's ▾ buttons are not tab stops** *(decided with the user the same day, found while
  building)*. The field stands in the Viewport, after the header in the markup, so a Tab into a grid
  that edits reached every column's ▾ before the field: as many Tabs as columns before the first cell.
  The root, their ancestor, had come first before. The ▾ buttons now carry `tabindex="-1"` on every
  grid, as the action buttons have since ADR-0037 ("a grid button is only ever pressed, never
  focused" by Tab). A press still opens the column's popover, and so does Alt+↓ from the Focus cell
  (ADR-0044, FL-12), so the keyboard loses nothing. Excel's filter buttons are not reached by Tab
  either. The options set aside: accepting the order, and standing the field before the header,
  which would take the field's box out of the Cell Editor's arithmetic.
- **Focus that lands on the root itself** — a press on a part of it that takes no focus of its own,
  the scroller's hand-on (ADR-0033) — is passed on to the field at once, in script, before the next
  key. The core's hand-back of the keyboard (ADR-0021's notes, `reclaimFocus`) puts it in the field.
  Every place that asks whether this grid holds the keyboard asks whether DOM focus is inside the
  root, as ADR-0018 section 6 already does.
  *(2026-10-21: so is focus that lands on the scroller.* A press on the rows takes DOM focus to the
  scroller by its default, and the scroller's hand-on was the core's (`OnScrollerFocusAsync`), a round
  trip later on a circuit; only that hand-on's arrival at the root was passed on in script. Until it
  landed, the keyboard was the scroller's, which takes no IME, so a composition begun and ended on a
  cell just pressed composed nowhere and its text was lost without a word. ED-30's "the hold" read
  `です` for `かなです` in CI on the Server host: the first press of the page, its `かな` composed
  before the hand-on had landed and `です` after. Where no field of the grid's had held the keyboard
  before, Chrome had no editable element to give the composition to. The scroller's focus is now
  passed on to the field at once, in the same listener, so the IME has the field from the press on,
  whatever the round trip; the core's hand-on then finds the keyboard already there. The test holds
  the host's answers until the IME is done, which failed every time before. No listener is added and
  no layout is read.)
- **The root's focus ring stays KB-12's.** A text field matches `:focus-visible` on every focus, a
  click's too, so the field cannot say "the keyboard arrived by the keyboard". The script marks the
  root while its field holds the keyboard and did not get it from a press on the grid, and the
  stylesheet draws the root's ring from that mark, as `.ex-grid:focus-visible` drew it.
- **Escape's release of Tab** (ADR-0012, rewritten 2026-10-01) holds from the field: the next Tab or
  Shift+Tab leaves for the page's next or previous element. **The release also ends when DOM focus
  leaves the grid**, which the root's `focusout` now tells, on every grid, with a field or not. This
  closes the gap ticket 77 recorded: Escape, a press elsewhere on the page, then Tab back into the grid
  had left the release standing, so the next Tab left again. A switch to another window is not
  leaving: the browser sends `focusout` with no next holder, but DOM focus stays where it was, and
  the release stands *(found while building, 2026-10-02)*.

## What assistive technology is given *(decided with the user)*

**The field carries `aria-activedescendant`, naming the Focus cell, or the chosen action's button
(ADR-0037), with every rule ADR-0033 gives the attribute** (cleared while the Focus is not painted,
A11Y-6). The root carried it, because the root held the keyboard; the element holding the keyboard
carries it now, and the root does not while its field holds it. ARIA allows the attribute on a
textbox. The root keeps `role="grid"` and everything else ADR-0033's table emits. Like the Cell Editor,
which is also a text field inside the grid, the field cannot be `aria-hidden`, since it holds focus.

*(2026-12-14, decided with the user, [ADR-0620](./0620-a-grid-is-named-and-its-keyboard-field-carries-the-name.md):
the field also carries `aria-label`, the grid's name, which the root carries too. axe-core reported the field as
a form element with no name (issue #629), and a reader landing on it heard "edit text" and no grid. It is the
grid's name, not the Focus cell's, which the active descendant already says.)*

Whether Chromium's accessibility tree resolves the field's active descendant to the cell is checked
over the DevTools protocol, as ADR-0037's button was. If it does not, this stops and goes back to the
user. What a screen reader then says is still owed a real one, as ADR-0033 already records.
*(No longer owed: the tree is the check, 2026-10-13, ADR-0033's "Verified against the accessibility
tree, not a screen reader".)*

## What differs from Excel, and is kept

- **The core hears of the edit only when the composition ends.** While it lasts, the Formula Bar
  shows the cell's old value, the Name Box and the editing state are unchanged, and `OnEditingChanged`
  is raised at the end. Excel is in Enter mode from the first composed key. Opening the edit at the
  composition's start would need the composition to cross from the field to the Cell Editor, and DOM
  focus moving ends it (above).
- **Under a substituted Chrome** (`?chrome=mud`), the composing cell looks like the built-in Cell
  Editor until the IME commits: the composition is drawn by the core's field, not by the Chrome's
  editor. From the commit on, the Chrome's editor holds the text, as a typed character reaches it
  (ADR-0010's seam is unchanged).

## Considered options

1. **A hidden field whose composition is handed to the Cell Editor at its end** — chosen. It is the
   only one that leaves the Chrome seam's contract as it is, and it never asks a composition to cross
   elements.
2. **The Cell Editor itself kept open and unseen.** No hand-over, and the edit could open at the
   composition's start, as Excel's does. But every Chrome's editor would have to stand mounted, empty,
   focusable and invisible whenever a cell is selected, a dormant state `CellEditorContext` does not
   have and a contract a Chrome can break visibly (a MudTextField's underline and label over every
   selected cell). And "an edit is open" and "the editor is mounted" would come apart everywhere the
   gate, the coloured text, Find and the suite read `.ex-editor` as an open edit.
3. **A field that becomes the editor.** Under the built-in Chrome, option 2 confined to the core's own
   input. Under a substituted Chrome, the edit an IME opens would be typed in the core's field for its
   whole life, and swapping Chrome would change which control the user types into (ADR-0010/0030); or
   it hands over at the composition's end, which is option 1.
4. **Not taking it**: Japanese typed after F2 or in the Formula Bar. Set aside: on a selected cell the
   IME's key does nothing visible, and the user types Latin text into the cell.

## Consequences

- **ADR-0005.** The hidden-field trick its clipboard note recorded as avoided is now carried, for the
  IME rather than for the clipboard. The clipboard's route is unchanged.
- **ADR-0010.** The guard widens to the root's field; the hold gains one kind of held item, a
  composition's text; the editor's request for the keyboard waits while the field composes.
- **ADR-0012.** The release of Tab ends when DOM focus leaves the grid.
- **ADR-0018 section 1.** The listener stays on the root. Which grid is active is answered by
  `root.contains(document.activeElement)`, not by the root holding focus. Each grid has its own field;
  nothing is shared.
- **ADR-0021.** A seventh entry: the Keyboard Field's composition and focus listeners on the root.
  Two more decisions about focus are made in script (the root's own focus passed on; the field given
  up by a press during a composition), and the third is refined (the editor's request waits while the
  field composes). *(2026-10-12, decided with the user: the seventh entry gains `keyup` on the root,
  and the editor's request also waits while a key the IME took is still being told, until a keyup, or
  until the keyboard leaves the root.)*
- **ADR-0033.** The one tab stop moves to the field on a grid that edits, and so does
  `aria-activedescendant`.
- **ADR-0057.** The coloured text's `compositionend`, heard only while an edit is open, is unchanged;
  the field's composition listeners are separate and always on.
- **The suite.** Every layer-3 assertion that a grid's root holds DOM focus means "the keyboard is
  this grid's", and reads "the root or its Keyboard Field" (ED-26, A11Y-4, KB-8 and about 45 others).
- **A real IME is a Windows run's**, the sixteenth (`docs/specs/exsheet/verify-on-windows-16.md`).

## What the sixteenth Windows run settled *(2026-10-02)*

The sixteenth run (`verification/2026-10-02-windows-16/`, at bf13de1) drove the build with the Microsoft
Japanese IME by real keys, beside Excel. **A selected cell composed from the first key in all twelve
configurations of `/sheet` and `/sheet?chrome=mud`** (WebAssembly, the Server host and the Server host
behind 150 ms; Chrome and Edge), as in Excel. The Name Box's first composing key replaced its selected
text (ticket 78), and A11Y-21 resolved over CDP. Decided with the user, or recorded:

- **A defect: on WebAssembly a second composition lost its first key** (k6). `kana`, Space, then
  `kanji`: the IME ended the first composition at the `k`, and began a second one in the field. 22 to
  45 ms later DOM focus moved to the Cell Editor the first one had opened, while the second was
  composing, so `ｋ` was carried there without its romaji state: D10 ended `かな暗示` where Excel and
  the Server host gave `かな感じ`. That breaks "DOM focus never moves while a composition lasts" above,
  and ED-30. Fixed by ticket 120 (the refinement above); a real IME rechecks it in a later run.
- **The IME's own windows take presses, as in Excel** (k8, k16). A press that lands on the prediction
  list or on the composition's text is the IME's and never reaches the page; the IME may choose a
  prediction with it. Excel's click did not select the cell under the list either. A press clear of
  those windows ends the composition first, as decided (k8x). Nothing to change.
- **Two clauses were two compositions** (k6), in Excel too: this IME ends a converted clause's
  composition at the next clause's first key. The procedure's reading of k6 was wrong, not the build.
- **Under the MudBlazor Chrome the composed text moves at the hand-over.** The field stands in the Focus
  cell's box, and Mud's editor 8 px further in and narrower, so the text shifts by that much when the
  Chrome's editor takes it. That is the substituted Chrome's look until the commit, as recorded above;
  kept.
- **The ring shows again when the grid takes the keyboard back after a key** (Enter committing, Escape
  cancelling, the Name Box or Find closed by Escape), as `:focus-visible` shows it after a key, and not
  after a press (KB-12).
- **Tab again stays in the grid** (Part C). ADR-0012's Tab cycles inside the selection; only Escape
  releases it. A11Y-4's reading had said the second Tab left the grid, and was corrected with the user.
- **A screen reader: not settled, and left owed, as the user chose.** With Narrator (NVDA is not
  installed there), Tab into `/sheet` read "Enter Table, 1048576 by 16384, edit, Scan Off", and ↓ read
  "Scan" while DOM focus went to `body`. The run's method sent Narrator's copy command after each step
  to record the speech, and may have played a part. What a screen reader says stays owed, as ADR-0033
  records.
  *(2026-10-12, the seventeenth Windows run, Part F: `verification/2026-10-11-windows-17/report.md`,
  commits 76bd2116 and 2fc23f56 on `claude/exsheet-windows-verify-17`. `/sheet` on the WebAssembly
  host, in Chrome and Edge, by real keys: ↓ → ↓ ↓ after two Tabs with no Focus, and after a press on
  D10. Without a reader and under NVDA 2026.2, DOM focus stayed on the Keyboard Field at every step,
  and the Focus moved. NVDA, as its Speech Viewer recorded, read the press on D10 as `table` /
  `row 11  D  column 4` and the next ↓ as `row 12  D  column 4`. A pass whose first step was the
  probe's scripted focus on the Revalue button said nothing from that focus to its last ↓, only the
  page's load before it (`ExGrid demo host` / `Loading…`); one that began with a real press, on the
  heading's empty right end or on the button, read every step (`Item  row 2  A  column 1` after the
  first ↓). Narrator 10.0.26100.8972, heard from the playback device, starts in scan mode, and there
  no arrow reached the page: DOM focus left the field for `body` at the first ↓, but in Chrome
  without a Focus the grid was never reached, and DOM focus "moved among the page's buttons"
  (`button#sheet-undo`, `button#sheet-redo`, `button#sheet-format-cells`, `button#sheet-insert-row`,
  `button#sheet-revalue`). After the press on D10, ↓ read `column header cap E, column 5 of 16384.`,
  Narrator's own cursor on the column headers. With scan mode turned off by Insert+Space (Narrator said "Scan off"), every arrow's
  keydown reached the field, which kept DOM focus, and Narrator read
  `Item, column header cap A, row 2 of 1,048,576, column 1` after the first ↓ and
  `Row 12 of 1,048,576.` after ↓ from D10. As the second page loaded, Narrator said "Scan" again.)*
  *(2026-10-12, decided with the user: **Narrator's scan mode taking the arrows is not a keyboard
  defect.** With scan mode off every arrow reached the grid, and Narrator turns scan mode on again
  with each new page. **NVDA's silence on the first pass comes from the probe's scripted focus before
  any user input, and is recorded only.**)*
  *(2026-10-13, decided with the user: no screen reader is run to verify a release, and none is owed;
  ADR-0033's "Verified against the accessibility tree, not a screen reader". The notes above are
  records.)*

## Amended: a display-only grid's keyboard is on its Grid Element *(2026-12-15, [ADR-0610](./0610-the-grid-is-an-element-of-its-own-that-owns-the-rows-and-the-root-is-its-frame.md))*

Where this ADR says a display-only grid keeps the keyboard, the tab stop and `aria-activedescendant` on its
root, read its Grid Element: the root has no role now, and focus given to it is handed on. The Keyboard Field
is unchanged, the tab stop of a grid that edits, and it stands beside the grid in the accessibility tree,
not inside it.
