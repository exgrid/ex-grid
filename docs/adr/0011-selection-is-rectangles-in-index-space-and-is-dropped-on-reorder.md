# Selection is rectangles in position space, and is dropped when the order changes

Selection is held as a **list of rectangles**. The coordinates are **positions in the current
order** (row index, column index), not row identities. **It is cleared when the Row Sequence
Version changes** — when the visible order genuinely changed, not on a sort or filter change
that leaves the sequence identical — **and when the visible-column set changes** (the same
mis-mapping danger on the other axis; see Consequences).

Disjoint multi-range selection (Ctrl+click) is supported. **There is no cap on selection itself.**

## It cannot be held as a set of cells

The naive form is a list of selected cells, but Ctrl+A over a million rows × 50 columns is 50
million coordinates. A list of rectangles is the only workable form, as in Excel, and Ctrl+A is
one rectangle.

## Why positions, and why they are dropped

Since [ADR-0001](./0001-consumer-pushes-the-window-grid-does-not-fetch.md) made the interface
push, the grid holds only the Window (tens of rows). **The grid does not know which row "row 10"
actually is**, so identities are not even available to hold. Expressing Ctrl+A by identity would
mean enumerating a million of them.

Positions point at something different once the order changes.

```
1. Displayed in descending price. Rows 10–509 are selected (the 500 largest)
2. The user re-sorts ascending by book
3. "Rows 10–509" now points at an ENTIRELY DIFFERENT 500 rows
```

**This is dangerous because the operation that follows a selection is a bulk paste**
([ADR-0007](./0007-edits-are-an-overlay-owned-by-the-consumer.md)). Re-sort, paste dates from
Excel, and a different 500 rows get the value — **and the screen looks normal**. It is the same
class of failure as the truncation in
[ADR-0005](./0005-copy-refuses-rather-than-truncates.md) and the "colour changed, value stale"
case in ADR-0007.

## Considered Options

- **Keep positions as they are (the same place on screen stays selected)** — rejected. It
  resembles how Excel behaves through a sort, but **Excel has all the data in front of the user,
  who can see the whole selection**. This component shows 40 of the 500 rows selected out of a
  million; the premises differ. Something invisible must not quietly become something else.
- **Remember small selections by identity and try to restore them; drop large ones** — rejected.
  **The same operation would produce different results either side of a threshold.** When
  ADR-0005 capped copy, the answer stayed consistent ("past the cap, refuse"); this one would be
  "past the cap, behave differently, quietly", which users cannot learn.

**The price of dropping is a few keystrokes to reselect** — what is lost is convenience, not
correctness.

## Ctrl+A, and the absence of a cap

**Ctrl+A selects every row after filtering, across every visible column.** It is one rectangle,
so it can be expressed without holding the data. Hidden columns are excluded (View State
decides).

**There is no cap on selection itself.** The danger is not the selection but the operation that
follows, so the brake belongs on the operation.

- Copy: [ADR-0005](./0005-copy-refuses-rather-than-truncates.md) already refuses past its cap.
- Bulk paste: only the Consumer knows what a million overrides mean, so **confirmation is the
  Consumer's job**. The grid does not pre-emptively forbid it.

**Capping the selection was rejected.** If it cannot be selected, the "select all → copy → get
refused → export" path designed in ADR-0005 cannot be entered. Two caps in two places contradict
each other.

> **Selection is cheap, so it is not capped. Caps belong on what cannot be executed.**

## Disjoint multi-range selection

**Supported.** Representation and painting are cheap (a few more rectangles; the overlay in
[ADR-0008](./0008-selection-is-painted-by-an-overlay.md) is one per range); the expense is in the
meaning of the operations. Behaviour follows Excel.

- **Copy refuses when the ranges do not line up** (Excel imposes the same restriction). Together
  with ADR-0005 there are two grounds for refusing a copy — too large, and misaligned shape.
  **Say which one when refusing.**
  *(Refined while implementing: aligned segments are emitted in **position order** — by top
  row for a vertical stack, by left column for a horizontal strip — never creation order,
  which is a gesture artifact; the pasted block must read as the screen does. Ranges whose
  spans overlap or duplicate are refused as misaligned: stacking them would emit the same
  cells twice, and a total that is quietly wrong is the exact failure
  [ADR-0005](./0005-copy-refuses-rather-than-truncates.md) exists to prevent.)*
- **Bulk entry into disjoint ranges is allowed** (type a value and press Ctrl+Enter to fill every
  selected cell). Without it the main use of disjoint selection does not work.

The main use is picking a handful of scattered rows and applying one value to all of them. The
rows a user wants are rarely adjacent, so **scattered is the natural case**.

Rejected:
- **Single rectangle only** — drops that use; the user repeats the operation one row at a time.
- **Disjoint whole rows only** — copy shapes would always line up so no new refusal reason
  appears, but **the rule cannot be explained to a user**. "Rows can be disjoint but cell ranges
  cannot" is a component-specific restriction that nobody arriving from Excel would predict.

## When the data itself is replaced — decide by a row sequence version

The order of rows can change while neither the sort nor the filter changed. A Consumer whose
data refreshes every few minutes **will hit this**.

```
User  : 50 rows selected, mid-task
Batch : a new feed version arrives; three rows added, one removed
      → same filter, same sort, but every position shifted
      → the selection points at different rows
```

The Consumer pushes a **`RowSequenceVersion`** — a version identifying the **order** of rows, not
their values — and **selection, Anchor and Focus are dropped when it changes**.

| What the update contained | Version | Selection |
|---|---|---|
| same set of rows, values updated | **not bumped** | **survives** |
| rows added or removed, order changed | bumped | cleared |

For the first Consumer, most intraday updates are the former (bookings happen in an upstream
system and are not that frequent during the day), so **selection survives the frequent case**. It
is cleared only when the order genuinely changed, and reselecting is then the correct thing —
whether newly arrived rows should be part of the selection is a question only the user can
answer.

**The grid cannot detect this on its own.** Holding only the Window, it can see neither that rows
were added nor that positions shifted. Receiving it from the Consumer is the only solution.

### Why there is no attempt to re-map to "the same rows"

Deletion does not break contiguity — remove one row inside a selection and everything after it
shifts up, leaving one rectangle. **Insertion is what breaks it.**

```
One row is inserted into a selection of 100–199 (100 rows)
  → the original 100 rows now occupy 100–149 and 151–200: the rectangle splits in two
  → N insertions inside the range give up to N+1 rectangles
```

Three costs:

- **The representation degrades.** Rectangles were chosen so that Ctrl+A is one of them. A
  million-row selection with a thousand insertions scattered through it becomes up to 1,001,
  approaching the set-of-cells form that was rejected.
- **The constant painting cost is lost.**
  [ADR-0008](./0008-selection-is-painted-by-an-overlay.md) settled on one overlay per range, and
  confirmed on real hardware that it costs **1.2 ms (max 2.1 ms) independent of both cell count
  and selection size**. At 1,001 overlays that property is gone.
- **The re-mapping cost is proportional to the selection size.** Every selected row has to be
  resolved to an identity and its new position looked up — a million times for Ctrl+A, on every
  refresh.

The design cost is heavier still. **The grid cannot do the mapping** (it does not know
identities), so it would hand the selection to the Consumer and take it back, and Selection would
cross the line
[ADR-0007](./0007-edits-are-an-overlay-owned-by-the-consumer.md) drew between "uncommitted belongs
to the grid" and "committed belongs to the Consumer".

**When to revisit:** if in real use rows are added and removed often enough that selection keeps
disappearing, consider re-mapping and pay the three costs above knowingly.

## Reordering columns — decided

**A header can be dragged to a new position within its own block. The grid changes nothing; it
notifies, and the Consumer pushes back a reordered `Columns`.** Column order is View State that
`CONTEXT.md` gives to the Consumer, and the grid holds no View State of its own
([ADR-0004](./0004-cap-the-cells-touched-per-frame.md)) — the same shape as sorting and filtering
([ADR-0001](./0001-consumer-pushes-the-window-grid-does-not-fetch.md)). That half was never really
open; it follows from where the order lives.

### A drag never crosses the pinned boundary

This ADR asked whether dragging in and out of the pinned block should express pinning, and priced
it as "one gesture changing two pieces of View State at once". The price is higher than that, and
it is a correctness price rather than a tidiness one. **Pinning is the leading N columns, not a
flag on a column** (ADR-0004), so position and pinned-ness are the same fact:

```
PinnedColumnCount = 2      [ A  B ] C  D  E
drag C to the front        [ C  A ] B  D  E
                                    ^ B is unpinned, and B was never touched
```

**One gesture would change the pinned status of a column the user did not drag.** However the count
is then adjusted — held at 2 so that B falls out, or bumped to 3 so that B stays — the user asked
for neither. That is the first item of this project's spine: not missing behaviour, but behaviour
that looks deliberate and is not.

**So a drop that crosses the boundary is not accepted**, and the drop indicator stops at the
boundary rather than promising a drop that will be refused. Reordering within the pinned block and
within the scrollable block are both ordinary. Pinning changes through its own explicit act — the
column menu's "pin up to this column" — and notifies separately. One gesture, one piece of View
State.

### A Header Group's edge is the same kind of boundary

With tiered headers ([ADR-0032](./0032-tiered-headers-are-declared-rectangles-not-a-column-tree.md))
the same principle applies once more: **what you grab is the unit that moves, and a drag never
crosses an edge that carries meaning.** Dragging a Header Group's rectangle moves its member
columns as one; dragging a leaf inside a group reorders **within** the group, and the drop
indicator clamps at the group's edge exactly as it does at the pinned boundary — it does not
escalate into a group swap, because a ten-pixel overshoot must not turn "put Before at the end of
CVA" into six columns changing places. Membership is the Consumer's declaration, never a gesture's
side effect; ADR-0032 carries the rules.

**That a reorder clears the selection was already decided above** and is untouched: the column axis
re-maps exactly as the row axis does.

## The discard is announced

*(Added after the fact.)* Dropping the selection under an open editor also throws away text the
user had typed and not committed — the cell the editor floats over no longer names the row it was
opened on, so committing would put the value on a stranger. The same loss happens on the other
side of the same rule: if the row has left the Window by the time the commit lands, there is no
row instance to carry the Edit Intent's identity, and a positional guess would land the value
somewhere else.

Both discards were **silent**. That is the failure this project's first principle names, with an
aggravation: **the user did not do this.** A Consumer-pushed sort or refresh lands, and the
number they were typing is gone with no gesture of theirs to associate it with. There is nothing
to reason from.

So the grid raises `OnEditDiscarded` with the reason — `OrderChanged` or `RowLeftTheWindow`. It
carries no sentence, as ever: Chrome writes the wording and, because nobody provoked this, must
announce it rather than only paint it (A11Y-16's rule, for the same reason).

The decision **not to commit** is unchanged and is what the rest of this ADR argues for. What
changed is that the grid now says the value was lost, rather than leaving the user to notice.

Rejected: **committing the text onto the row instance captured when the editor opened.** It loses
nothing and is wrong for a different reason — the user never pressed Enter, and turning an
abandoned draft into a commit is a worse failure than losing it loudly.

## An open editor outlives an order move *(decided with the user, 2026-10-07)*

*(The grilling of live data continued, after [ADR-0142](./0142-a-write-lands-as-the-user-entered-it-and-a-change-under-the-editor-is-told.md) was rewritten so that a write lands as
the user entered it, on the row the user aimed it at. Under live data the order can move several times
a second, and the discard above threw the user's typing away each time.)*

- **The Selection is still dropped when the order moves.** Nothing in this ADR's rule for the Selection
  changes.
- **An open editor is no longer discarded for it.**
  - With a Row Key, the editor and the Focus follow the row they were opened on to its new position, and
    a commit lands on that row.
  - Without a Row Key, the editor stays where it is, and a commit is refused as `OrderMoved`, with the text
    kept; Escape leaves without writing (ADR-0142).
  - Either way nothing lands on a stranger, which is what the discard protected, and nothing typed is
    thrown away.
- **The grid does not scroll to follow the row.** If the row moves out of view, the editor stays open with
  its row; the keys typed still reach it, and Enter still commits it. ag-grid does the same: it keeps the
  row being edited rendered wherever it goes, and does not scroll
  ([`rowRenderer.ts#L1553-L1580`](https://github.com/ag-grid/ag-grid/blob/0fee5b7b1e839ae23fe860e404042448f3c1375d/packages/ag-grid-community/src/rendering/rowRenderer.ts#L1553-L1580)). ExGrid has never moved the view for a change of data.
- **`OrderChanged` is no longer raised for an open editor.** The other discards stand: a change of
  columns, a column that stops being Editable, and, without a Row Key, a row that left the Window under the
  same order (`RowLeftTheWindow`). With a Row Key, a row that left the Window refuses the commit as
  `RowLeftTheWindow` (named `RowGone` until 2026-10-08) and keeps the editor open (ADR-0142). *(2026-12-25: neither
  happens while the source names the Focus's row beside its Window, as ExSheet's does and .NET's does for the rows its own
  Window holds: the commit lands on it,
  [ADR-0051](./0051-formula-entry-completion-point-mode-and-the-formula-bar.md)'s section of that date.)*
- **The grid holds the Row Key of the row under an open editor while the editor is open**, the one row
  reference [ADR-0160](./0160-the-grid-holds-no-consumer-row-beyond-the-window-it-was-given.md) allows beyond the Window besides its two others.

## Keys aimed with a Selection that was dropped open nothing *(decided with the user, 2026-10-08)*

*(Merging the two tracks of live data continued. Both kept the first-key rule of
[ADR-0012](./0012-anchor-focus-and-keyboard-navigation.md) for keys that arrive after a drop, and the
review of both found what it does to keys that were on their way.)*

- **A replaced Source drops the Selection too**, whatever the two sources' Row Sequence Versions: the
  positions now name rows of other data (ADR-0142's section of 2026-10-08).
- **A key typed at a cell, and the drop overtakes it**: on a circuit, or held behind a key being answered,
  `5` `0` `0` Enter can reach the grid after an order move or a replaced Source dropped the Selection it
  was aimed with. Taken by the first-key rule, the keys placed a Focus on the first painted cell and
  typed into it — a cell the user never aimed at.
- **Now such a key opens nothing and writes nothing anywhere.** A printable key, F2, Backspace or a
  composition's text, told a paint under which the Selection it was aimed with has since been dropped, is
  thrown away. The run of them is said once through `OnEditDiscarded`: `OrderMoved` for an order move,
  `SourceChanged` for a replaced Source. An edit that the replacement itself discarded has already said
  it. Typing aimed at a cell that does not edit would have opened nothing, and goes unsaid.
- **A key that moves or selects, aimed the same way, moves nothing and says nothing.** None of these keys
  is a first key on the empty Selection. Delete and the fill keys aimed the same way are refused as
  writes, and Space aimed at an action is refused as the action's press is (ADR-0142).
- **Keys told a newer paint follow the first-key rule**, as before: the user has seen the new rows.
- **With nothing selected** *(found in review, 2026-10-09)*: a key typed with nothing selected is a first
  key on the paint it was typed against. Told a paint of a Source since replaced, it goes as above — it
  opens nothing, writes nothing, and the run is said once as `SourceChanged` — where, as first built, it
  typed into the new source's first cell. Across an order move under the same Source it keeps the
  first-key rule: the cell it opens belongs to the same data, and the user typed at no cell in particular.
- Each key carries the paint it was typed against, so the outcome is the same at any speed
  (principle 6); the composition's text carries the paint its `compositionstart` read
  ([ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md)'s note of 2026-10-08).

## A Header Group's toggle keeps the Focus *(decided with the user, 2026-10-27)*

*([ADR-0400](./0400-a-header-group-draws-a-toggle-and-notifies-and-the-consumer-holds-its-columns.md): a
Header Group draws a toggle and notifies, and the Consumer pushes the columns that open or close. A
keyboard user who closed a group lost the Focus at every toggle under the rule above, and had to find
their place again.)*

- **The Selection and the Anchor are still dropped** when the columns change after a toggle. Nothing in
  this ADR's rule for the Selection changes.
- **The Focus is kept.** When a toggle is notified while the grid holds a Focus, the grid remembers the
  Focus's row and `focusColumn`, the name of its column. The first columns push that shows the toggled
  group's `expanded` as the notification asked puts the Focus back:
  - in `focusColumn`, when that column is still among the columns, and otherwise in the toggled group's
    first member, in the order as pushed;
  - on the same row, found by its Row Key where the grid has one, and otherwise by its position while the
    Row Sequence Version has not changed.
- **What the Focus is put back on is named, never a position.** A column by its name and a row by its key
  cannot point at a stranger when columns come and go beside them. When neither finds the row, or the
  group is gone from the push, the Focus is dropped as before.
- **The remembered Focus is let go** when anything else places or drops the Focus first: a press on a
  cell, a key that moves it, a Consumer's placement, a replaced Source, and a columns push that does not
  show the group as the notification asked, which drops the Focus by the rule above. Only the latest
  toggle is remembered; a second toggle before the push replaces the first. A Focus once lost is never
  brought back by a later push.
- **It holds whatever the answer's timing** (principle 6): the Consumer's answers to two quick presses
  on one group show it in the state both asked for, and the first of them lands the Focus by name
  whenever it arrives.
- **An open editor** is discarded by a change of columns as above; the Focus kept is the Focus, not the
  edit.

## Consequences

- **Selection is cleared when the Row Sequence Version changes — and the version names the
  order, not the query.** In the push form the Consumer passes `Sorts` / `Filter`, so the change
  is visible to the grid. *(Refined while implementing `GridSource.From`: this bullet originally
  said "when the Consumer changes the sort or filter". A change that leaves the visible sequence
  exactly as it was — re-applying the same sort, a filter that excludes nothing — does not bump
  the version and keeps the selection, because there is no reorder to mis-map against
  ([ADR-0023](./0023-filter-and-sort-semantics-of-the-reference-implementation.md)). Server-side
  implementations follow the same rule.)*
- **A change of the visible-column set clears the selection too** *(added while implementing
  the selection model)*. Column coordinates are visible-column indices, so hiding, showing or
  reordering columns re-maps that axis exactly as a row reorder re-maps the other. The Row
  Sequence Version names row order only and cannot carry this; **the trigger is the holder's
  own** — the grid applies View State, so it knows when the visible columns changed without
  needing a version from the Consumer.
- **Ctrl+Down jumps to the last row.** Excel jumps to the edge of a contiguous block, but this
  component displays query results with no blank rows in the middle, and finding a block edge
  would require the whole dataset (which the grid does not have). Jumping to the last row is the
  only implementable behaviour and is correct for this kind of data.
- **Whether editing clears the selection is a separate matter.** Editing does not change the
  order, so the selection stays. If the sort is on an overridden column and the Consumer re-orders
  the rows, it goes.
- **Bulk paste is expressed positionally.** The grid does not know identities outside the Window,
  so the edit intent takes the form "rows N–M of the current order, this column", and the Consumer
  resolves it to actual rows (ADR-0007). Disjoint selection just makes it several ranges.
- *(2026-10-05, [ADR-0141](./0141-exgrids-bundled-sources-take-live-data-by-row-key-on-expivots-rules.md).)* **Live data keeps this rule as written.** Dropping
  the Selection only where a move of the order meets it was considered and rejected by the user.
  ag-grid keeps a cell range at its positions through a sort or new data, which is the "keep
  positions" option rejected above.

*(2026-12-24, [ADR-0877](./0877-a-sheets-merged-cells-are-one-cell-to-select-edit-and-paint-and-hold-one-entry.md) sections 1 and 3.)* **In a grid whose source names Merged Cells, a range holds each of them whole or
not at all**: a gesture's range grows until it cuts none, a Heading's column or row apart. It is still a rectangle in position space, and nothing else of this ADR changes. In a grid whose source names none, which is every grid but a Sheet's, a range is what it was.
