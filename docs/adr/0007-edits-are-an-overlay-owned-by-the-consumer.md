# Edits are an Overlay owned by the Consumer. The grid only reports the intent

The grid **can** edit cells but does not **hold** the result. A committed edit goes to the
Consumer as an "intent", and the Consumer records it as a **sparse diff laid over an immutable
base (an Overlay)**. The screen changes when the Consumer returns new row instances.

```
Scenario {
    BaseSnapshotId : "abc123..."        ← a reference; the rows themselves are not held
    Overrides      : { R-4471 → { BreakDate: 2031-06-15 } }   ← only the changed columns, sparsely
    AddedRows      : [ ... ]
}
```

**Being editable is not what makes something a Sheet.** The split in `CONTEXT.md` is **data
ownership and the presence of a formula engine**; editing is not among the criteria. If the grid
only reports the intent and does not own the data, an editable DataGrid is not a contradiction.

## The line is drawn at "committed"

| | Held by | Examples |
|---|---|---|
| **Uncommitted** (transient) | **the grid** | half-typed text in the editor, Selection, Focus, scroll position. Never saved, never shared. *(2026-10-11, decided with the user: an editor whose text is still the committed value — opened with F2, nothing typed — holds no half-typed text but a copy of committed data, so it closes when its row leaves the Window; one with typed text stays, as ADR-0142 has it. ST-2.)* *(Refined the same day, decided with the user: whether the editor is still untyped is the browser's to say, not the server's copy of the text, which on a circuit is a round trip behind the typing. When its row leaves, the grid asks the editor's field whether it still holds the text it opened with and is not composing. If it does, the field holds the keys and presses that follow, as the capture-phase listener already holds them after a mode-changing key (ADR-0010), and answers "untouched"; the editor then closes as Escape closes it, and the held keys are the grid's. If anything was typed, the answer says so, and the edit stays. Any input sent before the answer reaches the core before it, so a keystroke is never lost, and the outcome follows the order of events in the browser, never the timing of the circuit. While the question is open the fields are read-only: a paste by its key is held with the other keys, and a drop into a field is refused by the browser and writes nothing. *(As built, the same day: holding a drop would need `dragover` and `drop` listeners, which ADR-0021's list does not name, so a drop is refused instead of held. The window is one round trip, and nothing is lost unseen.)* *(As built, the same day: "its row leaves the Window" is said as ADR-0011's note of 2026-10-07 names a row. With a Row Key, no row in the Window answers its key. Without one, the editor names its row by position under the order it opened under, so an order move closes an untyped editor even when the same rows are still in the Window, and the Consumer hears `OnEditingChanged(false)`; a typed one stays, and its commit is refused as `OrderMoved`. An editor a typed character opened is never untyped, even when what was typed is the cell's own text.)*)* |
| **Committed** | **the Consumer** | the fact that a row now carries a break date. Saved (as a JSON blob), shared with other screens, sent to the backend |

For the first Consumer, the scenario is persisted as a document in a mutable store and rows are a
concern **shared between two screens**. Something that is saved and shared across screens must not
be hidden inside a display component's internal state.

## The Overlay is applied on the side that builds the Window

**It must be applied every time a Window is built.** A user edits, scrolls the row off screen,
and comes back; the Consumer fetches that range again, and the server — which knows nothing of
the override — returns the plain row. If application is a one-off post-processing step, **the
edit disappears.**

```
✅  applying the Overlay is part of assembling the Window
❌  someone paints the Overlay onto a finished Window afterwards
```

The grid receives a Window and paints it; it knows nothing about the Overlay
([ADR-0001](./0001-consumer-pushes-the-window-grid-does-not-fetch.md)). Only the Consumer knows
both the base and the override, so only the Consumer can compose them. Had the grid been designed
to take a collection of rows, that composition would have been the grid's job.

## Undo and reset

- **Reset needs no implementation.** Because the Overlay is a sparse diff over the base, reset is
  **deleting an entry**. There is not even anything to save first — the original is in the
  immutable base. Per cell, per row or for the whole scenario, it is the same operation. Had the
  design copied rows and mutated the copies, the original values would have had to be kept
  separately just to support reset.
- **The Consumer owns the undo stack.** The grid only forwards Ctrl+Z. The reason is that **two
  stacks break the ordering** — if a user adds a row through a dialog and then edits a cell in
  the grid, a stack owned by the grid does not know about the first, so Ctrl+Z disagrees with
  what actually happened. Only the Consumer sees both.
- **The undo stack implementation is nevertheless bundled with the library.** Ownership and
  driving are the Consumer's, but the Consumer should not have to write it (the same reasoning as
  bundling `GridSource` in ADR-0001). Without it, a component claiming Excel-like operability
  would ship with Ctrl+Z doing nothing by default.
  *(2026-12-24: built. The user asked for it, which is the trigger the Definition of Done held it for.
  [ADR-0790](./0790-undo-is-any-history-the-consumer-hands-the-grid-and-the-grid-shows-what-a-step-put-back.md)
  says how: the grid takes any history the Consumer hands it, the bundled `GridUndoStack` or a store's own, and shows
  the cells a step put back. Ownership is unchanged. The Overlay application, below, is still reserved.)*
- **Ctrl+Z inside the editor is a different thing.** It undoes uncommitted typing and has nothing
  to do with scenario history. The line above applies unchanged.

## Consequences

- **Repainting after a one-cell edit costs almost nothing.** Only one row's identity changes, so
  row-level memoisation
  ([ADR-0003](./0003-cells-are-plain-markup-by-default-not-components.md)) skips the rest. The
  measured 1.90 ms is the figure for all 40 rows.
- **The fact that something was edited is shown through Cell State "modified"**
  ([ADR-0006](./0006-grid-owns-a-generic-cell-state-vocabulary.md)). The original value can ride
  along as accompanying data on the tooltip.
- **A two-valued provenance marker stops being enough.** A Consumer that distinguishes "real" from
  "generated" rows now has a third state — **an override on an existing row** — to represent.
- **Sorting and filtering on an overridden column stays explicitly the Consumer's
  responsibility.** The server does not know the Overlay, so sorting there naively puts overridden
  rows in the wrong place. **The grid cannot detect this, but it also does not sort** — since
  [ADR-0001](./0001-consumer-pushes-the-window-grid-does-not-fetch.md) made the interface push,
  ordering was the Consumer's from the start. The Consumer's options are to send the scenario to
  the server so it can order with the Overlay applied, or to put that particular screen on
  `GridSource.From` and order in memory.
- **The code that applies the Overlay must be single, and that single implementation is provided
  by the library.** If the implementation used for display and the one the server uses for
  computation are written separately, **the value on screen and the value used in the computation
  can diverge**. Where an edited field changes a downstream calculation, that is a silent
  numerical error. Details below.

## The three links an edit passes through

For an edited value to appear on screen, three independent conditions must all hold. **Only the
first is automatic; the other two are left to the Consumer's implementation, and breaking either
fails quietly.**

```
1. State changed → the component re-renders                     ★automatic
     (with Fluxor, FluxorComponent calls StateHasChanged)

2. The Overlay has been applied to the contents of that Window  ★manual
     If missed: the grid re-renders but the contents are pre-edit → the screen does not change

3. The changed row is a DIFFERENT INSTANCE                      ★manual
     If missed: the row's ShouldRender sees "same instance" and skips
                → the screen does not change either, and the cause is harder to see than (2)
```

Point 3 is not hypothetical. It is the mirror image of the failure hit in
`spikes/render-bench` when `ShouldRender()` was left to Blazor's automatic detection (a mutable
reference type is treated as "may have changed" even when the reference is identical).

### The worst failure: the colour changes and the value is stale

**Cell State does not travel through the `Window`.** The Consumer answers "this cell is modified"
by consulting the Overrides directly
([ADR-0006](./0006-grid-owns-a-generic-cell-state-vocabulary.md)). So even when 2 or 3 is broken,
**the cell background alone turns to "modified"**.

```
Cell background : shows the "modified" colour  ✓
Cell value      : still the pre-edit value     ✗
Computation     : uses the new value, because the Overrides are correct
```

The user reads this as "my input was applied" while the actual computation runs on a different
value. **The screen and the computed result disagree, and each looks normal on its own.**

### Countermeasures

- **The library provides the Overlay application.** Guarantee in the implementation that new
  instances are returned, so the Consumer never has to remember point 3. This strengthens
  "application is a single implementation" to "that single implementation is the library's".
- **Add a development-time check.** When an edit is committed and **no row identity changes** in
  the renders that follow, warn on the console. That catches both 2 and 3. Disabled in release
  builds, so it costs nothing.

## What wiring the editor settled — and what it deliberately did not

*(Recorded when the first working edit demo was built.)*

**`InMemoryGridSource.ReplaceRow(row, replacement)` is the library-provided apply for the
Consumer that owns its rows in memory** — the `GridSource.From` case this ADR's sorting
paragraph already names. It closes the three links above by construction: it **refuses the
same instance** (point 3, the in-place rewrite, rejected by name rather than warned about),
replaces the row in the base, requeries under the Filter and Sorts in force (point 2 cannot be
missed, because application and requery are one call), and moves the Row Sequence Version
**only when the visible sequence actually moved** — so an ordinary value edit keeps the
selection and continuous entry survives, while an edit that reorders under the current sort
drops it, exactly as
[ADR-0011](./0011-selection-is-rectangles-in-index-space-and-is-dropped-on-reorder.md) requires.

**It is not the Overlay application.** A source that owns its rows has no base/override split:
there are no Overrides to consult for Cell State "modified", and no reset-by-deleting-an-entry —
the pre-edit instance is gone from the base. The single library-provided **Overlay**
application this ADR promises — and the bundled undo stack with it — remains to be built, and
its trigger is the first scenario-backed Consumer, where the base is fetched and the diff is
what gets persisted. *(ExSheet's undo stack is not that stack either:
[ADR-0048](./0048-a-sheet-document-holds-entries-and-exsheet-holds-the-one-undo-stack.md) gives
ExSheet one of its own, over Entries, and leaves this one reserved.)* `ReplaceRow` neither replaces that obligation nor prejudges its shape.

## The forwarding this ADR promised was never wired — settled 2026-09-26

*(Recorded when a comparison against Excel found it. The ExSheet branch reached the same gap from
the other side, as [ADR-0050](./0050-what-exsheet-asks-of-exgrids-core.md) item 8; when the two
were merged on 2026-09-28 the user kept this section as the one definition, and item 8 points
here.)* "The grid only forwards Ctrl+Z" was
written here, and nothing forwarded it: `GridKeys` had no entry for the key, the listener let it
through to the browser, and a Consumer that had built an undo stack had no way to hear the one
gesture every Excel user reaches for first. The ADR and the code disagreed, and the ADR is the
authority, so the code was the defect.

**The forwarding does not wait for the bundled undo stack.** Forwarding is a key and a
notification; the stack is a data structure the Consumer drives. Tying the first to the second
left a Consumer that already owns history — the case this ADR says is normal — with no key at all.
The bundled stack keeps its trigger (the first scenario-backed Consumer, above); the key does not.

**Decision:**

- **Two notifications with no payload, `OnUndo` and `OnRedo`.** There is nothing the grid could
  put in them: it holds no history and does not know what the last step was. One command
  notification carrying a direction was the alternative; two callbacks let a Consumer wire only
  undo, and let the key table claim each key only for the half that has a listener.
- **Undo is Ctrl+Z. Redo is both Ctrl+Y and Ctrl+Shift+Z, on every platform.** Excel on Windows
  answers Ctrl+Y, and Excel on a Mac answers Cmd+Shift+Z as well; the Primary Modifier rule
  (ADR-0012) already folds Command into Control on an Apple platform, so the two spellings cover
  both habits without a platform branch.
- **A key is claimed only when its notification has a listener.** A grid whose Consumer did not
  wire undo lets Ctrl+Z through to the page, exactly as a display-only grid lets printable keys
  through (ADR-0010/0020). Claiming the key and doing nothing would take a key from the page for
  no one.
- **Inside the Cell Editor the keys stay the editor's.** The line above about uncommitted typing
  is unchanged: the gate forwards no Ctrl+Z while editing, and the input undoes its own text.
- **The grid does nothing else on the key.** No selection change, no refusal: what the history
  does and what the screen shows afterwards are the Consumer's, and the new row instances it
  returns reach the screen through the ordinary path.

## The Edit Intent tells what the user saw, and may be refused *(2026-10-07)*

[ADR-0142](./0142-a-write-lands-as-the-user-entered-it-and-a-change-under-the-editor-is-told.md), as rewritten, lets a write land as the user entered it.
- **The Edit Intent carries the cell's painted text when the editor opened and the text the commit
  replaced.** A Consumer that must not write over a change sees it there.
- **The Consumer may decline the intent with `Refuse(message)`** before its handler completes, and the
  editor stays open ([ADR-0034](./0034-validation-is-a-consumer-verdict-enforced-only-at-the-editor.md)'s
  note of the same day).
- The line of this ADR is untouched: the grid applies nothing.
