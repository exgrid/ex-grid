# The remaining Chrome — column menu, cell editor, loading indicator

Following [ADR-0009](./0009-filter-panel-contract.md), which fixed the filter panel contract,
this settles the remaining three substitutable UI seams (`IGridChrome`). One rule throughout:
**Chrome renders and calls back; it does not decide meaning.**

## Column menu — the core decides the items

```csharp
public sealed record ColumnMenuContext(
    ColumnInfo Column,
    IReadOnlyList<GridCommand> Commands,   // the core decides; Chrome only lays them out
    Action Close);

public sealed record GridCommand(string Id, string Label, bool Enabled, Action Invoke);
```

*(Amended by [ADR-0036](./0036-the-context-menu-is-the-column-menu-shape-over-a-selection.md):
`Label` is gone. The core naming the commands is what this section argues for — two Chromes must
not offer different items — and it says nothing about what they are called. A label is rendering,
and the core's were English, which no Consumer could change. The wording is resolved from the
`Id` by Chrome; a command is `(Id, Enabled, Invoke)`.)*

**Chrome does not decide what goes in the menu.** Letting it do so would mean the default and the
MudBlazor implementations offering different items, which breaks the premise that substituting
Chrome does not change behaviour.

The core's standard commands: sort ascending/descending, open the filter, hide this column, pin
the column, size the column to fit. **All of them move View State, so `Invoke` ultimately
notifies the Consumer** ([ADR-0001](./0001-consumer-pushes-the-window-grid-does-not-fetch.md)).

**The Consumer can add its own commands.** Something like "open the report for this book" will
come up. It is added by the Consumer, not by Chrome — Chrome still only lays them out.

**What closes a popover — the core decides, as it decides the items** *(settled after the
first manual session found a filter panel that could not be closed at all)*. A column menu or
filter panel closes three ways, and all three are the core's behaviour, identical under every
Chrome:

- the same ▾ that opened it — the button is a toggle;
- Escape, wherever focus sits ([ADR-0012](./0012-anchor-focus-and-keyboard-navigation.md)
  records where that key fits in its layering);
- a pointer-down anywhere else in the instance — which **keeps its own meaning**: the click
  that dismissed the menu still selects the cell or sorts the header it landed on.

Closing any of these ways without OK **discards**, exactly as
[ADR-0009](./0009-filter-panel-contract.md)'s Cancel does — a dismissal is a Cancel the user
did not have to aim at. The `Close` callback in the contexts is what Chrome's own affordances
(an × button, its framework's backdrop) invoke; it is the same discard.

*(Extended on 2026-09-24 by
[ADR-0039](./0039-a-popover-takes-the-keyboard-and-may-hold-popups-of-its-own.md): a popover now
opens from the keyboard too, takes DOM focus when it opens through a `FocusRequest` in its context,
fixes what the keys inside it mean for every Chrome, and returns DOM focus to the root however it
closes. A seam's contents may open **Inner Popups** — a select's options, a picker's calendar —
that their design system draws outside the root; ADR-0039 records what each of the three
dismissals does while one is open. The three dismissals themselves are unchanged.)*

*(2026-11-10, [ADR-0500](./0500-a-header-may-be-drawn-compact-with-one-box-for-the-menu-and-the-columns-state.md): the ▾ is the
core's, not a seam, and under the Compact Header Display the same button stands inside the cell's
padding as the Header Box, where it also shows the mark of the column's Sort and Filter. It is still
the toggle of the first dismissal above, whatever it shows, and the menu it opens is unchanged. A Chrome
draws none of it.)*

*(2026-11-10, [ADR-0501](./0501-a-filtered-columns-menu-button-is-a-funnel-in-the-standard-header-too.md): under
either Header Display the ▾ of a column the Filter holds a spec for is painted as a funnel and named
*Column menu, filtered*. It is the same button and the same toggle.)*

*(2026-11-11, [ADR-0502](./0502-a-filtered-columns-header-takes-a-box-for-its-funnel-where-it-has-none.md):
where the Consumer hides the ▾, a filtered column's header shows the funnel in a box of the same size and
place that is a mark and no button. It opens nothing and toggles nothing; a press there is the header's.)*

## Loading indicator — receive and render

```csharp
public sealed record LoadingContext(bool IsLoading, int PlaceholderRowCount);
```

**Placeholders are one mechanism** (waiting for data and deliberate skipping during fast
scrolling are the same thing,
[ADR-0004](./0004-cap-the-cells-touched-per-frame.md)), so Chrome does not need to distinguish
them either.

## Cell editor — never inside the row; one floating input

*(2026-10-19, responsive/touch Q7, [ADR-0045](./0045-exgrid-is-a-desktop-grid.md): an adaptive
editing frame may use space outside the grid's box while sharing the editing target, draft,
validation and commit/cancel meanings. Q11 chooses an editing dialog for touch-initiated edits,
retained throughout the edit across rotation and software-keyboard changes; ordinary mouse edits
remain inline. Q22 and Q25–Q27 define shared frame hosting, provisional keyboard preparation,
visual viewport notifications and dismissal. Those contracts still need implementation;
the cell-positioned presentation below remains the existing implementation. No editor is added
to each row.)*

An `<input>` must not go inside a row. It breaks row memoisation
([ADR-0003](./0003-cells-are-plain-markup-by-default-not-components.md)) and adds DOM weight.
Use **one input floated over the focused cell** — the same idea as the selection overlay
([ADR-0008](./0008-selection-is-painted-by-an-overlay.md)), and the coordinate arithmetic can be
shared.

```csharp
public sealed record CellEditorContext(
    ColumnInfo Column,
    object? InitialValue,      // in Caret, the current value; in Overwrite, the character typed
    CellEditMode Mode,         // Overwrite / Caret
    Action<object?> Commit,
    Action Cancel);
```

*(Wiring narrowed this record: the shipped `CellEditorContext` carries the text as `string` —
`InitialText`, `TextChanged`, an argument-less `Commit` — because parsing is the Consumer's
([ADR-0007](./0007-edits-are-an-overlay-owned-by-the-consumer.md), `GridEditIntent`); a typed
`object?` here implied a parse the core does not perform.
[ADR-0034](./0034-validation-is-a-consumer-verdict-enforced-only-at-the-editor.md) later added
`string? Error` to the record, so the editor can paint `aria-invalid` while a Reject holds it
open.)*

*(Changed 2026-09-30, decided with the user, with
[ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md)'s note of that day.)* A Chrome's
editor control, for the Cell Editor or the Formula Bar's text, no longer takes DOM focus with its
own `FocusAsync` when its context's `FocusRequest` changes. It calls a focus function its context
hands it, and the core grants the focus only while the keyboard is still this grid's. The request
number still says when; the core says whether. A Chrome that focused itself would take the keyboard
back from another grid the user had just moved to, where the built-in editor would not.

### Two editing states

Excel has two editing states, and **the same arrow key means different things in each**.

| State | Entered by | Original value | Arrow keys |
|---|---|---|---|
| **Overwrite** | typing straight onto a selected cell | replaced | **commit and move to the neighbouring cell** |
| **Caret** | F2, or a double click | kept, with the caret inside it | **move the caret within the text** |

F2 moves between the two.

**What ends editing by pointer — Excel's click-away commits** *(settled when review found
the editor had no pointer teardown at all: a click elsewhere moved the selection and left
the editor floating over the old cell with stale text, and the next Enter committed that
text onto it)*. A press anywhere that is not the editor — another cell, the header, a
popover-dismissing press — **commits first**, exactly as Excel does, and the press then
keeps its own meaning: the click still selects, the header press still sorts. The editor's
own elements never let a press through to the delegated viewport (its input stops
propagation, like every interactive element standing over that arithmetic), so "not on the
editor" is exactly what reaches the grid's handlers. Escape remains the one way to discard.
*(One exception since 2026-10-25,
[ADR-0361](./0361-a-press-on-the-cell-being-edited-made-before-its-editor-is-drawn-keeps-the-edit.md):
a press that reaches the rows on the cell whose Cell Editor stands was made before that editor was
drawn. Made slowly it would have landed in the editor, so it keeps the edit.)*

**A Reject holds the commit** *(added with validation,
[ADR-0034](./0034-validation-is-a-consumer-verdict-enforced-only-at-the-editor.md))*: when the
Column's Edit Verdict rejects the committed text, no commit gesture closes the editor — and the
rejected press does **not** keep its own meaning. Letting the click select while the editor
stands rejected would recreate exactly the stale-editor failure this rule exists to prevent.
The decision to hold is the core's; Chrome still cannot veto.

**AltGr is typing, not a chord** *(same review, same list)*: Windows reports an AltGr
character as Control and Alt held together, and several European layouts type `@ { [ €`
that way. The gates — JS and the C# mirror — admit a printable key with both held, while
either alone stays a shortcut. And **a grid with no editable column claims no printable
keys at all**: the gate is told whether any column edits, so a display-only grid does not
eat the page's keys or round-trip every keystroke.

Many grid products do not implement this and behave as if always in Caret. Continuous entry —
"type a value, arrow to the next cell" — then does not work, and anyone coming from Excel
notices. This component **claims Excel-like operability, and this is what that claim is made of**,
so it is implemented.

Rejected: **Caret only** — simpler, and the arrows always belong to the editor, but continuous
entry does not work. That is lowering the claim.

### The core arbitrates the keys; Chrome is not trusted with it

If the editor is a component such as a `MudTextField`, it handles keys itself. Left alone, the
mode-dependent meaning of the arrow keys cannot work.

**The core sees key input first, in the capture phase.** A capture-phase `keydown` listener is
attached to the grid root, and keys the core should handle are taken there and `preventDefault`-ed.
Only the keys the core decides to pass reach the editor.

| Key | Handled by |
|---|---|
| Esc / Enter / Tab | **always the core** (cancel, commit, move) |
| Arrows / Home / End | **the core in Overwrite** (commit and move); **the editor in Caret** (move the caret) |
| Everything else | the editor |

*(2026-10-12, after the seventeenth Windows run, Part C, case 7, and the readings of 2026-10-12, R1
(vii).)* **In Overwrite the core also takes Shift+Home, the four Shift+arrows, and the Primary
Modifier's arrows with Shift or without.** Typed into a cell, Excel's Enter mode committed the entry
on Shift+Home and extended the Selection, which the Shift+→ after it narrowed to `B10:D10` (case 7);
on Shift+→, Shift+↓ and Shift+← it committed and extended from D10 (`D10:E10`, `D10:D11`,
`C10:D10`); on Ctrl+→ it committed and moved to XFD10, and on Ctrl+Shift+→ it committed and selected
`D10:XFD10` (R1 (vii)). ExGrid left them to the editor, which selected its text or moved its caret.
Shift+↑ and the Primary Modifier's other arrows follow by generalisation. *(Observed 2026-10-13, run
18a, answer 7: from `abc` in D10, each from a fresh entry, Shift+↑ (D9:D10), Ctrl+← (A10), Ctrl+↑
(D1), Ctrl+↓ (D1048576), Ctrl+Shift+← (A10:D10), Ctrl+Shift+↑ (D1:D10) and Ctrl+Shift+↓
(D10:D1048576) all committed and moved or extended as with no edit open; what was built by
generalisation is now observed.)* Where the Consumer says a
Reference can go, the Shift keys point
([ADR-0051](./0051-formula-entry-completion-point-mode-and-the-formula-bar.md)): a Shift+arrow extends
a pointing outline from the edited cell, as Point does with it, and Shift+Home points from the edited
cell to the row's first column (observed with a Ctrl+C before it: in R1's reading after its first
step, `=` in D10, a Ctrl+C that copied nothing, then Shift+Home pointed, and a Ctrl+C copied
`A10:D10`); the Primary Modifier's arrows there point at the data edge, with Shift from the edited
cell *(observed 2026-10-13, run 18a, answer 5: `=D1048576`, `=D10:D1048576`; ADR-0051. The reading,
that they are taken and do nothing there, as `End` does
([ADR-0058](./0058-a-formula-points-across-grids-through-a-pointing-scope.md), Q53), was wrong)*. Elsewhere they commit, and then
move or extend the Selection exactly as the same key does with no edit open
([ADR-0012](./0012-anchor-focus-and-keyboard-navigation.md)), an arrow with the Primary Modifier to
the edge the Consumer answers; a Reject holds the commit, as it does for the arrows
([ADR-0034](./0034-validation-is-a-consumer-verdict-enforced-only-at-the-editor.md)), and a commit
whose own handler moved the order has dropped the Selection the key was aimed with, so the key moves
and extends nothing, as Enter and the arrows move nothing then
([ADR-0142](./0142-a-write-lands-as-the-user-entered-it-and-a-change-under-the-editor-is-told.md)).
Caret keeps them the editor's, and so does a list of names
([ADR-0058](./0058-a-formula-points-across-grids-through-a-pointing-scope.md), Q51); a list open over
Point leaves Shift+Home and the Primary Modifier's arrows to the editor, and its Shift+arrows point.
**Shift+End stays the editor's**: Excel's committed, left the Selection on D10 and turned End Mode
on (R1 (vii)), and the grid has no End Mode (ADR-0058, Q53). *(2026-10-13, decided with the user:
Shift+End is left to the editor.)*

Bubbling is too late — once the editor has handled the key and moved the caret, it cannot be taken
back. **The capture phase is the point.**

This approach **requires no cooperation from Chrome.** A contract of the form "the editor forwards
keydown to the core" would make behaviour depend on whether each Chrome implements the forwarding,
which breaks the rule above.

## How the capture works, given that `preventDefault` is synchronous

*(Settled while implementing.)* The listener has to decide **now** whether to take a key:
`invokeMethodAsync` is asynchronous, and an answer that came back after the event would be
too late to stop anything. So the decision cannot be a round trip.

It is not Chrome deciding either. **The core builds the set of keys it claims and hands it
to its own listener at attach time**; the listener takes exactly those, prevents their
default, and forwards *the raw event fields*. What the key **means** is resolved back in
C#, from those fields.

```
C#  the table: which keys are the core's, and what each one means   ← the authority
JS  a Set lookup: take it, or let the browser have it               ← the gate only
```

The canonical form (`[Control+][Shift+][Alt+]{key}`, Meta folded into Control) is the one
rule that exists in both languages. Keeping the *meaning* on the C# side is what makes that
duplication safe: if the two ever disagree, the symptom is a key that is taken and does
nothing — visible — rather than a key that means something different in each place.

**A mode change is a different set**, which is exactly the shape this ADR's table above
asks for: in Caret the arrows come out of the set and reach the editor; in Overwrite they
stay in it.

*(2026-10-18, decided with the user.)* **The editing modes' sets are the core's too.** The 0.1.0
sign-off found that, as Point, completion and Overwrite's Shift keys were added, their sets had been
written in the listener as constants — with the keys that cannot add a layer an Escape peels
(ADR-0230), the keys that open a popover, Find's and the clipboard's — beside C# that resolved the
same keys. That is the duplication this section keeps out. They are built in C# now
(`GridEditingKeys`, `GridKeys.GateSets`) and handed at attach beside the taken keys, each under the
name the listener reads it by; the listener spells no set of keys but the ones it answers itself, as
this ADR's notes give it to (the Apple platforms' Home and End and the dropped PageUp and PageDown of
2026-09-30, and what a held key is handed on as), and KB-2 is restated to say so.

**And the listener only claims a key aimed at the grid itself.** Capturing on the root
means it also sees keys meant for anything focusable inside — a Consumer's control in a
Template Column, one of the grid's own action buttons ([ADR-0020](./0020-action-and-template-columns.md)),
and one day the editor. Taken from there, Space types nothing, the arrows move the
selection instead of a caret and Ctrl+A selects the grid instead of the field's text. So
the guard is `event.target === root`: **with no editor and no Interactive mode yet, "the
focus is on something inside" is the whole of the case where the core does not
arbitrate.** When those modes arrive they refine exactly this line — the core keeps Esc,
Enter and Tab while a descendant holds the focus, and the arrows according to the mode,
which is the table at the top of this section.

**A composing IME is left alone too** (`isComposing`, and the `229` keyCode older browsers
report). Mid-composition Enter, Escape and the arrows choose and commit a candidate; taking
them there breaks typing in any language that needs an IME, and moves the grid under a
half-finished word.

*(A real IME, the fifteenth Windows run, 2026-10-01, `verification/2026-10-01-windows-15/`.)* With
the Microsoft Japanese IME driven by real keys, in an open edit (F2 first) and in the Formula Bar,
the Name Box and Find, under both Chromes and both browsers, on both hosts and behind 150 ms, every
composing key reached the field and the core took none: nothing committed or moved while composing,
the first Enter ended the composition and the second committed, the first Escape ended only the
composition, and ↓ chose among the candidates without pointing. **On a selected cell with no edit
open, the IME cannot start.** DOM focus is on the root, an element that is not editable; Chrome and
Edge give it no input context, so the IME's key leaves it off and `kana` types Latin text, which
opens an edit with `k`. Excel composes from the first key on a selected cell. The user chose to have a
prototype built and tried on Windows before deciding (ticket 79): a text field that holds the
keyboard while a cell is selected, whose composition is carried into the Cell Editor. Until then,
Japanese is typed after F2 or in the Formula Bar.

*(Decided with the user on 2026-10-02, [ADR-0080](./0080-a-keyboard-field-holds-the-keyboard-so-an-ime-can-start-on-a-selected-cell.md).)* On a grid that edits, the keyboard with no
edit open is held by the **Keyboard Field**, a text field of the grid's own inside the root, over the
Focus cell and unseen. The guard above widens to it: a key aimed at the root or at this grid's own
field is the root's. A composing key reaches the field and the IME composes there, drawn over the
Focus cell; no edit is open while it lasts. Its end opens Overwrite holding its text, as a typed
character does: the text is one more kind of held item, in order among the keys and presses. The
editor's request for the keyboard waits while the field composes, since DOM focus moving would end
the composition. A Chrome's editor receives the text as `InitialText`, so this seam is unchanged.

### Keys that follow a mode change are held until it lands *(added 2026-09-25)*

The gate decides from the mode it was **last told**. The mode is C#'s, and C# tells the
listener after the fact. On WebAssembly the telling is in-process and lands before the next
keystroke can; on a Blazor Server circuit it is at least one round trip. Read against a
circuit while designing the Server host, that gap loses keys in the one place this component
cannot afford to:

- **Typing into a cell.** `1` opens Overwrite. `5`, `0`, `0` follow before the listener hears
  "overwrite": it still sees the root in no mode, takes them as editor-opening keys and
  forwards them, and C# — now editing — has no meaning for a printable key and drops them.
  `1500` becomes `1`, and whatever lands once the editor has DOM focus is appended to that:
  `10`.
- **Continuous entry.** `150`, Enter, `200`, Enter. The first Enter is forwarded; the `2`
  typed before its answer lands in the editor that is about to close, and is lost with it.

A number that is not the one typed, on a screen that looks normal, is the failure this
component's first principle refuses. **Decision: while a key that can change the editing
mode is being answered, every key after it is held in the listener, in order, and replayed
against the mode the answer leaves** — and, when the answer is an open editor, until that
editor holds DOM focus: the answer and the render that paints the editor travel separately,
and a key landing on the root in between would find no mode that claims it. A key that can change the mode is one the gate takes
to open the Cell Editor (F2, a printable key, Space) and, while editing, every key it
claims (each commits, cancels, moves or switches). On replay a held key goes through the
gate again: a key the core claims in the new mode is forwarded (and may hold the rest
again); a key the editor's field would have handled itself, while the editor stands, is
handled as the field would have, as if it had been pressed there — a printable key typed at
its caret, a deletion deleting, a caret key moving the caret or, with Shift, extending the
selection from its anchor, by a word or to the text's end with the modifier the platform does
that with — read from the field's value and selection alone (ADR-0021); anything else is the
browser's, as it would have been. If the answer is
that nothing opened — the Focus cell is not Editable, say — the held keys replay as ordinary
keys, which is exactly what they would have done had the answer come first.

*(2026-10-13: the replay is restated to what it does.)* The text named only a printable key,
while a held deletion and a held Home, End, ← or → were already applied as the field applies
them. A held chord was dropped. In CI on Edge (PR #101), End and Ctrl+← typed straight after
F2 were held, the End applied and the Ctrl+← dropped, so where the caret landed turned on
whether the keys arrived before F2's answer. A held key the field would have handled, a chord
among them, is now handled as the field would have; any other chord is still dropped. The rule
itself, that a held key does what it would have done unheld, is unchanged.

Plain navigation is not held. An arrow outside editing changes no mode; holding behind it
would pace a held-down arrow key to one row per round trip on Server, for no correctness
gained.

*(Widened 2026-09-29, decided with the user.)* **A press on the rows while an edit is open is a
mode change too**, and the keys after it are held until the core has answered it. The press
commits and moves, or points; either way the mode the next key meets is decided by the answer.
Found while building [ADR-0018](./0018-multiple-instances-must-be-independent.md), section 6:
`99` typed over a cell, a click on another cell, then `7` at once, and the `7` was lost. It went
into the Cell Editor the commit was removing, and B2 never opened. That happened on the Server
host at 150 ms, and without injected latency too.

*(Settled while building, the same day; an ordering inside the core, not a new decision.)* The hold alone still lost the key in 3 runs of 20 at 0 ms on the Server
host. It went to `body`. An ending edit asked for the keyboard back only after the gate had answered,
and the render that removed the editor went out first, so for that moment DOM focus was on nothing
and no root listener heard the key. The core now sends both requests, the gate's new mode and the
hand-back, before it yields, as closing a popover already does. The gate is still told first. This
changes the order for every way an edit ends: 0 runs of 30 lost the key afterwards, on each host.

*(Added 2026-09-30, with [ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md)'s note of
that day.)* The hold above lasts "until that editor holds DOM focus". The editor's focus is now
declined when the keyboard has left this grid before the focus lands. Keys held behind the opening
key then do not wait for a focus that will not come, and are not handed to wherever the keyboard
went. They were typed while the keyboard was this grid's, and they go into the edit, in order, as
they would have once it held focus.

Rejected: **appending on the C# side** — C# receiving the printable keys and adding them to
the editor's text. Keys typed after the editor has DOM focus go straight into its input,
while keys still in flight arrive later and are appended behind them: `1500` can come out
`1050`. Order can only be kept where the keys originate. And **accepting it as a property of
Server hosting** — it is a quietly wrong number.

This stays inside the capture-phase entry of
[ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md): the listener already decides
per key whether to take it; it now also decides *when* a taken key is forwarded.

**Widened the same day: a mode change is any change of who holds the keyboard.** Layer 3 on
the Server host found the same loss one step over. `Alt+↓` then `↓`, typed together, moved
the Focus instead of the menu's item: the menu takes DOM focus a round trip after `Alt+↓`
([ADR-0039](./0039-a-popover-takes-the-keyboard-and-may-hold-popups-of-its-own.md)), and
the `↓` landed on the root first. So the keys that open a popover from the root — `Alt+↓`,
`Shift+F10`, `ContextMenu` — are mode-changing keys too, and the keys after them are held
until the popover holds DOM focus. They are then handed to the element that holds it, in
order, as the keydown it would have received; what they mean there is the popover's
(ADR-0039's table). The hold ends after two seconds whatever happens, as it does for the
editor, rather than hold keys forever for a popover that never took focus.

*(Added 2026-09-26, with [ADR-0044](./0044-alt-down-opens-one-popover-the-commands-above-the-filter.md).)*
Inside a column's popover the keyboard moves again, from the commands to the filter below them
(Tab, Shift+Tab, E) and back (the sentinels the core renders either side of the filter). Each
move is a change of who holds the keyboard, and the keys after it are held the same way.
*(Decided with the user the same day, after review.)* **So is closing a popover by a key**:
Enter or Space on an item, a column's letter that runs a command, Enter in the filter's text
field. The popover closes a round trip later on a circuit, and a key typed behind it reached
the menu first: O then Enter sorted descending, and then ran the item the Enter stood on,
Sort ascending. The keys behind a closing key are held until the popover is gone and are then
the grid's. The core writes the letters that run an enabled command on the commands
(`data-ex-letters`), and a Chrome marks its value list `ex-value-list`, so the listener mirrors
nothing but Tab, Shift+Tab and E. The two seconds count from the start of the hold, however
many moves it holds behind. *(2026-10-12, as built: a reading of this rule and of the decision of
that day, ADR-0044's note.)* A button that closes the popover — a panel's OK, Apply or Cancel —
closes it by a key too, Enter or Space, and by a press: a Chrome marks such a button
`ex-popover-closes`, as it marks its value list, and the contents of a Consumer's popover mark
theirs. Enter in a field of a form whose OK is so marked submits it, and holds as Enter in the
filter's field does. A panel that refuses what OK submits stands, and the hold behind it ends at
its two seconds.
A keydown dispatched from script types nothing, so a held key handed to a text field is typed
at its caret, as a held key is in the Cell Editor, and a held Enter submits the field's form.
A held key whose effect is the browser's own — Tab moving DOM focus, Space ticking a checkbox,
an arrow in a select — does nothing when dispatched from script, and doing it from script would
move DOM focus from script, which [ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md)
keeps out. *(Decided with the user, 2026-09-26.)* **Such a key, and every key held behind it, is
dropped.** Handing the rest on would put them in a field they were not meant for: "Alpha", Tab,
Space, Enter would search for "Alpha " and apply it. The typing stops short instead, visibly,
and nothing is applied that was not typed where it was meant. It happens only faster than a
round trip, so on a Server circuit.

*(Decided with the user, 2026-10-02.)* **A clipboard key is not held as a key: the copy, cut or
paste it fires is taken in its place, and done at its turn.** Ctrl+C and Ctrl+V — and every key
whose default is the browser's copy, cut or paste: Ctrl+X, Ctrl+Insert, Shift+Insert,
Shift+Delete, Ctrl+Shift+V, unless the Consumer declared it — do nothing when dispatched from
script, so held they were lost. Nothing showed it. A lost copy left the clipboard holding what it
held before, and the next paste pasted that, which is the outcome
[ADR-0005](./0005-copy-refuses-rather-than-truncates.md) refuses; a lost paste never landed.
Found as CP-6's intermittent failure on the Server host (CI, 2026-10-02): an edit ended by Enter
or Tab, a click on another cell straight after it was held behind the answer, and the Ctrl+C or
Ctrl+V behind the click was lost — 4 to 7 runs in 100 locally, on this branch and on its base
alike. No wait in a test removes it: in every failure logged, DOM focus was back on the grid
before the click was held.

So while a hold stands, a clipboard key's default runs, and the event it fires is taken before
any listener or field hears it and put among the held keys in the key's place. The event is the
only moment either can be taken: a paste's data is readable only inside it, and the browser lets
a copy write only from it. So the paste's data is read then, and the copy's write is started
then, through ADR-0005's asynchronous route, with a payload built at its turn. At its turn it is
done where the keyboard is, against the mode and the Selection the keys before it left:

- **With the keyboard the grid's**, the grid's copy of the Selection or its paste into it. The
  keys after it wait for the core's answer. A cut does nothing, as the grid makes none unheld.
- **In a text field** — a popover's, the Name Box, the Formula Bar, the Cell Editor — what the
  field would have done: its selection copied as plain text, or cut, or replaced by the pasted
  text. Pasted into a one-line field, each line break becomes a space, as Chromium pastes it
  there (measured on Chromium 141: `a\r\nb` pastes as `a b`, where text set from script loses
  the break).
- **On any other control**, nothing, as there.

No JavaScript is added to [ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md)'s list:
this is its clipboard entry, and nothing is measured.

Rejected: **refusing it visibly**, a notice at its turn asking for the key again. It is
deterministic, but it asks the user to repeat a key the grid can do. And **a wait in the test**,
the first fix tried: it narrowed the window, and the test still failed 2 runs in 100, one of them
the step it waited before.

What is still dropped: a clipboard key held behind a key that is itself dropped (above) goes with
it, as every key behind that one does. A copy so dropped lands nothing, and the clipboard keeps
what it held.

ED-22 holds the cases. Its test types every key on a 150 ms circuit, so each one lands inside a
hold on every run, not in 4 to 7 of 100: on the script before this decision it failed in 8 runs of
8, and it passes in 20 of 20 after. CP-6, unchanged, passed in 100 runs of 100 after it.

## Consequences

- **The core carries a small amount of JavaScript.** A capture-phase listener can only be attached
  through JS interop. Reading scroll position and the clipboard need it anyway, so this is not a
  new dependency — and the complete list of permitted JS is fixed in
  [ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md).
- **The editor sits outside the cell, so it will not match the cell exactly.** Its font, line
  height and padding must be pulled from the cell's CSS variables. A mismatch makes the text jump
  at the moment editing starts.
- **The editor's position uses the same coordinate system as the selection overlay.** This is
  another reason the row height must go through a C# parameter — changing it in CSS alone
  displaces the editor.
- **`GridCommand.Id` is a stable identifier.** It is the hook for Chrome to assign icons per
  command, and for a Consumer to substitute a particular one.
- **Do not lose the character typed in Overwrite mode.** The first character is pressed before the
  editor exists. The core holds it and passes it as `InitialValue`.
- **There is a third mode, Interactive**, for cells whose content is interactive
  ([ADR-0020](./0020-action-and-template-columns.md)). It rides on the same capture-phase key
  handling.

*(Added 2026-09-27: ED-22's promise, that keys are neither lost nor reordered, covers a primary
press on the rows as well. A press is ordered among held keys by the root's capture-phase pointer
listener ([ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md)).)*

*(Added 2026-10-02, decided with the user: a held press lands where it was made.)* Keeping its
place was not enough. A press held behind keys that moved the view was replayed at its screen
coordinates, and landed on whatever row the move had brought there (ED-31). A press now carries
what it was taken against, the painted rows, the scroll and the layout, and the core resolves it
against that and brings the view back to it. It lands on no cell if the rows' order or the columns
themselves have changed since (ADR-0021, note of the same day).

## One key the listener answers itself — 2026-09-27

*(Recorded when Find was built, [ADR-0055](./0055-find-is-asked-of-the-consumer-like-sort-and-filter.md).)*
The rule above — the core decides what a key means, the listener only looks it up — has one
exception, and it is written here so that it stays one. **Ctrl+F in the find panel's own field
selects the field's text, and the listener does it without asking the core.** Selecting a text
field's contents has no Blazor API, the core would have nothing to decide (the answer is always
"select"), and asking would cost a round trip on a circuit for a key whose whole effect is local
to one input. It takes no new JavaScript use: it runs inside the capture-phase `keydown` handler
([ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md)'s first entry), beside the held-key
replay that already types into a field. Any further key answered in the listener needs its own
line here.

*(Added 2026-09-30, decided with the user.)* **On macOS the capture-phase listener places the caret
for Home and End in Caret, rather than leaving them to the browser.** The table above gives those
keys to the editor in Caret, to move the caret. That holds on Windows and Linux, where an
`<input>`'s Home and End move the caret. Chrome on macOS binds them to scrolling the document
instead. The grid's scroller then scrolled away from the open edit, the edited cell left the painted
rows, and the Cell Editor lost DOM focus with the user's text in it. So on Apple platforms, with an
edit open in Caret (in the Cell Editor or the Formula Bar), the listener claims Home and End, and
Shift+Home and Shift+End, and moves or extends the caret to the start or end of the text, as the
same keys do elsewhere. Any other key that macOS binds to a scroll inside a text field is treated
the same way. It is the allowlisted listener placing a caret, as it already does after a rewrite
([ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md)); it reads no layout. *(Found in CI
the same day: a Home or End held behind a press on a circuit, on any platform, and replayed once the
press was answered, set the caret without scrolling the field to it, and without Shift's extension.
The replay now places it the same way, scrolled to that end.)* *(Decided with the user the same
day:)* **PageUp and PageDown do nothing while an edit is open, on every platform.** They move no
caret in a one-line field, and a browser scrolls the grid with them from the field: on macOS it
lost the edit outright. Whether Excel commits and moves a page from an edit was not asked; if it is
wanted, it is a decision of its own.


## A seam whose frame the Chrome chooses — 2026-09-30

*(Decided with the user, with [ADR-0071](./0071-a-sheets-cell-format-is-document-data-painted-on-white-paper.md).)* ExSheet's **Format Cells** is a Chrome seam. As at every
other seam, ExSheet decides what is offered: the tabs, the Number Format categories, the palette and
the line styles. It also decides what OK means. The Chrome draws the dialog and calls back with the
change.

**Unlike every seam above, the frame is the Chrome's.** Where the dialog shows, and how it opens and
closes, belong to the Chrome.
- The built-in Chrome puts it in the grid's popover frame
  ([ADR-0040](./0040-a-popover-stays-inside-its-grids-box.md);
  [ADR-0050](./0050-what-exsheet-asks-of-exgrids-core.md), item 16).
- The MudBlazor Chrome shows it in a `MudDialog` at page level.

**Why this seam is different.** A dialog of five tabs is too large for a small grid's box. A design
system that already has a page-level dialog can show it whole without a script of ours, while the
built-in Chrome could do so only with `showModal()`, which is not on ADR-0021's allowlist.

**What a Chrome that takes the frame must still do.**
- It returns the keyboard to the grid when it closes, through the core's focus function (ADR-0021's
  note of 2026-09-30).
- It holds nothing of the grid's state, and decides nothing.

Every other seam keeps the core's frame.

## An editor may hold lines — 2026-12-24

*(With [ADR-0879](./0879-the-cell-editor-holds-the-lines-of-its-text-and-alt-enter-breaks-one.md).)* The Cell Editor above is one line. Over a cell of a Wrapped Column
([ADR-0872](./0872-text-wraps-in-its-column-and-its-row-is-as-tall-as-the-lines-counted-from-the-fonts-widths.md)), and over a text that has
line breaks of its own, it is a `textarea` as tall as its text, and Alt+Enter breaks a line. The keys above keep their meanings there.
