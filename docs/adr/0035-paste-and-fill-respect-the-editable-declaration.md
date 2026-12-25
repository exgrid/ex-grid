# Paste and fill respect the Editable declaration. A target covering a non-editable column is refused whole

`GridColumn.Editable` decided one thing only: whether the Cell Editor opens on a cell
([ADR-0010](./0010-chrome-seams-column-menu-editor-loading.md),
[ADR-0020](./0020-action-and-template-columns.md)). Every other way of writing walked past it. A
paste consulted the shape rules and nothing else
([ADR-0014](./0014-paste-shape-rules-and-selection-count.md)), and Ctrl+Enter fill went through
the same rules as a 1×1 source — checking editability only of the **one** cell the editor was
opened on, then writing the whole selection.

So a column declared non-editable could be overwritten by selecting across it and pasting. The
declaration held on the path the user could see and failed on the path they could not.

**Decision: a paste or a fill whose target covers even one non-editable column is refused whole,
with a reason of its own.** `Editable` now means *a write may land here*, not merely *an editor
may open here*. Copy is unaffected — it reads.

## Why the whole target, and not the editable part of it

Partial application is the option that looks generous and is the one this component may not take.

- **A partial paste is quietly wrong** (the spine's first rule). The cell count in the status area
  says what was selected; the number written would be smaller, and nothing on screen would say
  which cells were dropped. That is precisely the disagreement ADR-0014 refused to allow when it
  dropped "range → 1 cell".
- **The tiling would move.** A source tiles from each range's top-left by modulo arithmetic. Skip a
  column and the remaining columns either shift (wrong values, silently) or leave a gap (the
  source no longer divides the target). Neither is expressible in a `PastePlan`.
- **`PastePlan` may not hold a per-cell list.** It is ranges plus modulo arithmetic on purpose
  (ADR-0014), so that a whole-column target of a million rows stays one rectangle. Column-skipping
  is representable only as an enumeration of cells, which is the shape that ADR-0014 forbids.

Refusing whole keeps all three: the count means what it says, the arithmetic is unchanged, and the
plan stays compact.

## This is a "may not", where the others were "cannot"

The four existing paste refusals are all statements about shape — the grid *cannot* express the
operation without spilling outside the selection or writing something ragged. This one is
different in kind: the operation is perfectly expressible, and the Consumer has declared that it
must not happen.

That difference shows up in the **order of the checks**. Editability is tested before the shape
rules, immediately after the empty-selection test:

```
EmptySelection  →  TargetNotEditable  →  the shape rules (ADR-0014), unchanged
```

The shape refusals carry advice — "reselect a target of the same shape and it will work"
([ADR-0014](./0014-paste-shape-rules-and-selection-count.md), ERR-2). On a target that covers a
non-editable column that advice is a lie: no reselection of that shape will ever be accepted. The
declaration has to be reported first, or the grid tells the user to try something that cannot
succeed.

Empty selection still outranks it: with nothing selected there is no column to judge.

## Paste and fill go through one gate

Ctrl+Enter fill is a paste of a 1×1 source
([ADR-0007](./0007-edits-are-an-overlay-owned-by-the-consumer.md) / ADR-0014), so it is checked by
the same call and needs no rule of its own. What it did need is a voice: **fill used to refuse
silently.** It now raises `OnPasteRefused` like every other refusal, which is what makes the
promise "a write attempted against a non-editable column is always reported" true rather than
true-on-one-path.

**One gate, not two vocabularies.** What paste and fill share is the gate on the *operation* —
shape, target, editability. They do not share the gate on the *value*: a clipboard paste is
never judged on value and a fill always is, because a fill's value comes from an editor that is
still open ([ADR-0034](./0034-validation-is-a-consumer-verdict-enforced-only-at-the-editor.md)).
Reading "a fill is a paste" past the operation is the mistake this paragraph exists to stop.

The editability of the cell the editor opened on is *not* the test — the fill writes the whole
selection, so the whole selection is what is judged. The row half of the component's
`IsEditableCell` (is the row inside the Window?) is deliberately **not** reused here: a paste
target legitimately covers rows that are off screen or not yet fetched (ADR-0014), and applying
that check would refuse a correct paste.

## A refused fill holds the editor

*(Added after the fact. The decision as first written said nothing about the editor's fate, and
the implementation closed it — `CommitFillAsync` tore the editor down before consulting the
gate, so a refused fill took the user's typing with it.)*

The gate runs **before** the editor is torn down. A refused fill leaves the editor open, the text
still in it, and the Focus where it was.

For a 1×1 source this is the whole of the case rather than a branch of it: `EmptySelection` cannot
arise while an editor is open, and every shape rule approves a single cell, so `TargetNotEditable`
is the only refusal a fill can meet.

The reason is the line [ADR-0034](./0034-validation-is-a-consumer-verdict-enforced-only-at-the-editor.md)
draws, read the way this decision forces it: **a Reject judges the value; a Refusal judges the
operation.** A fill refused for covering a non-editable column never looked at the text. Discarding
it would punish the user for the shape of their selection — and quietly, because the status area
says the fill was refused and nothing says the typing is gone.

It follows that the other commit gestures keep their meaning. **Enter still commits the one cell**
the editor was opened on: that cell is editable by construction — an editor opens nowhere else —
so the operation was legal when the editor opened — and is asked again at the commit, because a
Consumer may revoke the declaration mid-edit; if it has, the commit is discarded with its own
reason rather than raised (ADR-0011's `ColumnNoLongerEditable`). The refusal has no standing over
a commit the declaration still permits. This is where a Refusal and a
Reject part company. A Reject stops *every* commit gesture (ED-15), because there the value is what
is wrong. A Refusal stops only the operation it named.

Rejected: **closing the editor and discarding the text**, which is what the implementation did. It
costs the user their typing for a mistake that is one keystroke from being legal.

Rejected: **holding the editor with Escape as the only exit**, symmetric with a Reject. It would
forbid a commit the grid has no objection to, turning a mis-sized selection into a trap.

## Consequences

- **`PlanPaste` takes the column predicate as a required argument.** No overload without it —
  an entry point that skips the check is an entry point that reintroduces the defect.
- **A grid with no editable column refuses every paste and every fill.** That is the honest
  reading of the declaration; the JS key gate already refuses to open an editor there.
- **The refusal reason is `TargetNotEditable`, and the message is Chrome's to write**
  (ADR-0010). The grid holds no UI strings — a claim that was aspirational when this was written, since `GridCommand` still carried English labels, and is made true by [ADR-0036](./0036-the-context-menu-is-the-column-menu-shape-over-a-selection.md) — and therefore it **cannot announce this one**. Where a
  Reject carries the Consumer's sentence through the grid and is relayed into the root's live
  region (ADR-0034), a refusal arrives as an enum and the sentence exists only in Chrome. So the
  announcement is Chrome's too: **whatever renders a refusal must be a live region**, or a user
  who cannot see it is told nothing while being told, in the code's own terms, that the write was
  "always reported". The obligation is stated here, in `tests/ExGrid.Browser/README.md`, and met
  by the reference Chrome in the DemoHost; a Chrome that ignores it is silent, and that is the
  cost of the grid holding no strings.
  *(Amended 2026-10-11, decided with the user, by
  [ADR-0203](./0203-a-refusal-is-worded-by-the-built-in-chrome-unless-someone-else-words-it.md): the
  built-in Chrome now words every refusal and announces it in the root's live region. The grid still
  holds no sentence; the built-in Chrome does, behind its label seam.)*
- **Hiding a column does not change this.** Editability is judged on the columns the selection
  actually covers, in the current order.
- The Consumer is still free to ignore an approved paste. `Editable` is the grid's gate, not a
  permission system: the Consumer applies the intent and remains the last word (ADR-0007).
- **The Definition of Done gains ED-19**, and CP-16 keeps its clipboard-side half unchanged: the
  refusal itself, its order among the rules, and the silence that used to follow a fill.

## Ctrl+D, Ctrl+R and Backspace — added 2026-09-26

*(Recorded after a comparison against Excel found the keys missing. Clear, Excel's Delete, is a
decision of its own: [ADR-0054](./0054-delete-raises-a-clear-intent-not-a-paste-of-nothing.md).)*

**Ctrl+D fills down and Ctrl+R fills right, and each is a paste the grid assembles from the
selection's own first row or column.** They raise the same `GridPasteIntent` Ctrl+Enter raises,
through the same gate, so they need no rule of their own for editability — only for where the
source comes from:

- **The source is the range's top row (Ctrl+D) or left column (Ctrl+R), and the target is the
  rest of the range.** A source 1 row tall, or 1 column wide, tiles the target exactly — the
  ADR-0014 arithmetic, unchanged.
- **A range one row tall fills from the row above it; one column wide, from the column to its
  left.** That is Excel's Ctrl+D on a single cell. At the top row, or the first column, there is
  nothing to fill from, and the fill is refused as `NothingToFillFrom` — Excel does nothing
  there, and a key that does nothing and says nothing is what this component does not do.
- **One range only.** A multi-range selection is refused as `MultipleRanges`: each range would
  need a source of its own, and one intent carries one source block. Stitching several intents
  together would break "one gesture, one Ctrl+Z" (ADR-0007).
- **The source values are the raw, locale-free form** the clipboard's `text/html` flavour
  carries ([ADR-0005](./0005-copy-refuses-rather-than-truncates.md)) — never the displayed text,
  which may be rounded, and never `####`. They are read from the Window where it has the rows and
  asked for through the copy route where it does not; an answer that is short, or nobody to ask,
  refuses the fill as `SourceUnavailable` rather than filling from a guess. A source larger than
  the copy cap is refused as `TooLarge`, the paste's own cap reason.
- **The editability judged is the target's.** For Ctrl+R the source column is read, not written,
  so it may be non-editable; the columns the fill writes may not.
- **No verdict.** The value was not typed in an editor; it is already in the data. A fill by key
  is judged as a paste is, on the operation only (ADR-0034).
- **Claimed only on a grid with an editable column, and not while editing** — a display-only grid
  leaves the browser its own Ctrl+D and Ctrl+R (ADR-0010/0020). With no Focus, the key only places
  one (ADR-0012).

**Backspace on a cell opens Overwrite with nothing in it.** It is Excel's "clear this cell and
start typing": the editor opens exactly as a printable key opens it, minus the first character
(ADR-0010). Nothing is written until the editor commits — Escape leaves the cell as it was, which
is also what Excel does. It is an editor entry and nothing else, so it is judged where every
editor entry is: on an editable cell whose row is in hand, and not at all on any other cell. It is
claimed on the same grids as the printable keys. *(2026-12-25: an editor entry on a cell of an Editable column whose
row is not in hand brings the cell into view and is judged once the row is there, by
[ADR-0204](./0204-the-page-follows-what-a-move-reveals-and-a-scripted-focus-asks-whether-the-keyboard-is-still-here.md)'s
section of that date.)*

**The order of the fill keys' refusals** *(settled in review, 2026-09-27)* is this ADR's own:
the declaration first. `EmptySelection` → `TargetNotEditable` → `MultipleRanges` →
`NothingToFillFrom` → `TooLarge`. Each range is judged on the target it would have on its own, so
a range at the first row over a non-editable column is refused for the column — the refusal that
no reselection will cure — rather than told there is nothing above it.

**Consequences.** `PasteRefusalReason` gains `NothingToFillFrom`, `MultipleRanges` and
`SourceUnavailable`. Chrome words them (ADR-0010); the grid holds no string.

**Note of 2026-12-10: Editable may be asked of the row.**
[ADR-0520](./0520-a-columns-editable-may-be-asked-of-the-row-and-a-write-is-judged-on-every-cell-it-covers.md)
lets a column's declaration ask the row, for the Consumer whose records take no typing in a column
their blank lines do (issue #573). What this ADR decided stands for the column: a target over a column
that takes no write at all is still refused first, as `TargetNotEditable`. A target that covers a cell
whose row answers no is refused whole in its turn, after the shape rules, as `TargetCellNotEditable`,
and the fill keys' order above gains that last step. "The editability judged is the target's" holds for
the row as for the column: the row a fill reads from is never asked.
