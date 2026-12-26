# Undo is any history the Consumer hands the grid, and the grid shows what a step put back

*Asked for by the user on 2026-12-24 in the project thread "Add undo to ExGrid", as the fifth of the five gaps the
comparison with other grids left. The user set the criterion the same day: it has to suit an application that keeps its
state in a state management library, and it has to be worth having in a component used alone. Section 1's form is the one
recommended to the user of three, and not one the user chose: section 1 says how it was settled. Sections 2 to 9 are the
design it was built to, shown to the user with its two pull requests, section 8 with the second.*

This is the undo stack [ADR-0007](./0007-edits-are-an-overlay-owned-by-the-consumer.md) promised ("the undo stack
implementation is nevertheless bundled with the library") and held back until something asked for it. The user's request is
that trigger. The Overlay application, reserved beside it, stays reserved. Nothing here changes who owns the history: the
Consumer does.

## Context

ExGrid hands Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z to `onUndo` and `onRedo` and does nothing else. A Consumer then writes
three things, and each is easy to get plausibly wrong:

- **The stack.** One gesture is one step, a paste of 500 rows included; a new write empties the redo stack; a live change is
  no step. The Docs Site's own editing Examples wrote it by hand, forty lines each.
- **Putting a row back.** A row is an immutable object. With live data the row the user edited has been replaced since, and
  putting the old object back takes back every live change with it, silently.
- **Showing it.** The cells put back may be scrolled away. Excel selects what an undo changed and brings it into view. A
  Consumer cannot do that well: it would have to work out which cells changed and where they stand now.

What the others do, read on their public pages on 2026-12-24:

| | Stack | Data owned by the application |
|---|---|---|
| AG Grid | the grid's own, for cell edits; a sort, a filter or a data update from outside empties it | its Read Only Edit is the mode it recommends for a Redux store, and undo does nothing in that mode |
| MUI X (Premium) | the grid's own; a step whose rows were changed outside is dropped, with every step before it | not addressed |
| Handsontable | the grid's own; `batch()` makes one step | not applicable: the grid holds the data |

A store such as Redux or Zustand has histories of its own (`redux-undo`, `zundo`). An application on one needs no second
stack. It needs the third item, and a grid that takes its history as it is.

## Decision

### 1. The grid takes any history, and the library bundles one

*(How it was settled: the three forms below were put to the user on 2026-12-24, with A recommended, and work went on with A
meanwhile. The question was not answered. The same day the project's coordinating Claude session withdrew it and kept A,
because it can still be changed before the merge, and undertook to tell the user of it before then. So A is the
recommendation as built, not a choice the user made.)*

- **A, recommended and built: the Consumer hands the grid a history.** `history` is an option of the grid whose value
  answers `canUndo`, `canRedo`, `undo()` and `redo()`. The bundled `GridUndoStack` is one. A store's history is another, in
  a few lines of the Consumer's.
- **B, not chosen: the grid owns the stack.** It does not see a row added in a dialog, so Ctrl+Z disagrees with what
  happened (ADR-0007), and over a store it is a second history beside the store's, which is where AG Grid gives up.
- **C, not chosen: the stack alone**, the keys and the showing left to the Consumer. It has nothing to offer an application
  whose store has a history, and leaves the hardest part unwritten for the rest.

`onUndo` and `onRedo` stay as they are. A grid given `history` beside either is refused as it is mounted: one key would
have two owners.

### 2. What the grid does with it

- **The keys.** Given `history`, the grid claims Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z always, and never while the Cell Editor
  is open, where they undo the typing. With nothing to undo it says so in the live region. That differs from `onUndo`
  (ADR-0007: a key is claimed only while it is heard) because a history that is empty now is still the owner of the key.
- **One gesture is one step.** The grid runs the Consumer's handler of an edit, a paste, a fill, a Delete, a Replace All, an
  insertion or a deletion of rows ([ADR-0858](./0858-rows-are-added-and-deleted-by-the-consumer-and-the-grid-goes-to-them.md)),
  an Action or a Cell Button inside the history's `asOneStep`, where it has one. A handler that writes 500 rows one at a
  time makes one step, and a Consumer cannot forget to say so. A handler the grid waits for, one that answers a promise,
  is one step until it settles. An Action's and a Cell Button's are not waited for in TypeScript, so there the step is
  what they write before they return; in Blazor every handler is awaited.
- **An answer that comes later is waited for.** `undo()` may answer a promise, and the inputs made meanwhile are held behind
  it (ADR-0240), so a character typed after Ctrl+Z lands where it would had the answer come at once, the row it goes to
  included where that has still to be read (section 8). Live data is not held: it goes on arriving while a step is out.
- **A step that was refused is said**, naming the cell that stopped it by its column's header and its row's number, or in
  the Consumer's own sentence where the history gave a `message`. It is raised as `onRefused` too, of kind `history`, as
  every refusal of the grid's is.

### 3. What a step put back is said by the source, and shown by the grid

A Grid Source's state may carry **`restored`**: the direction, and the rows as they stood and stand. It is a new object
for each step, and stays in the state until the next. A grid that reads one it has not seen:

- **selects the cells it changed and brings the first into view**, wherever they stand under the Sort and the Filter in
  force. A changed row's cells are those of its *Editable* columns whose value differs, so an amount computed from the
  quantity put back is not selected beside it; a row in which none differs shows whatever else does. A row that came back
  is selected whole.
- **goes where a row stood that the step took out**, when the step did nothing else: the state says the position the first
  of them stood at, `wentFrom`, and the Focus takes the row that stands there now, in the column it was in, as it does after
  the user deletes a row (ADR-0858). Excel selects the place too. A step that also changed cells shows those, and only says
  that rows went.
- **says it in the live region**: "Undone. Cells: 3". It says also when part or all of the change is not shown, because a
  Filter, a closed group or a hidden column hides it. The step is taken all the same: the data is what the user is
  undoing, not the view.
- **places nothing while an edit is open**, and still says it: the editor stands where it is.
- **does so whoever asked for the step**: Ctrl+Z, a button of the page, another grid over the same source. The keyboard
  stays where it was.

It is part of the source's state, not a call on the grid, because the positions mean something only under the Row Sequence
Version they are read with (ADR-0011), and the two then arrive together on every platform. A source that knows the cells
itself says `cells` in place of leaving them to the grid, by position in the result and column name. A source over a server
does (section 8), and so does Blazor: only .NET holds the rows, so it works the cells out, sends them once with the Window they
stand in, and composes the words of a refusal.

Rejected: **the grid finding the difference between two Windows itself.** It cannot tell an undo from a live change
arriving between the two, so what it selected would depend on timing.

### 4. A store says whose the change is

`replaceAll` and `apply` take live data: a change is gathered, up to 250 ms, and wears the Change Highlight (ADR-0141). A
store hands the user's own write back through the same door. The Fluxor spike of 2026-10-06 measured the harm: the
user's edit reached the cell late, was marked as somebody else's, and made the next commit on it fail. So both take
**`by`**:

- `'user'`: the user's own write, as `replaceRow` is. It is not gathered, it is not highlighted, and it goes out with
  what was gathered.
- `'undo'` and `'redo'`: the same, and the state says `restored`.
- left out: live data, as before.

With it, an application whose store owns the rows keeps its one-way flow: the edit is dispatched, the store changes, and its
rows are handed to the source. `by` is data, read from the store's own state, so it does not depend on when the store tells
its listeners or on when React renders.

### 5. The bundled stack

- **`GridUndoStack` is the Consumer's object**, made by it and shared by whatever it likes: several sources, a dialog, a
  toolbar. `canUndo` and `canRedo` with `subscribe` draw a button. `clear()` empties it, for a page that loads other
  data. It holds every step unless given a `limit`, as ExSheet's does (ADR-0048).
- **`GridSource.from(rows, { history })` records.** `replaceRow`, `replaceRows` (new: several rows as one change), a
  Replace All, `insertRows`, `deleteRows` and a `discard()` of the Unsaved Changes each make a step, or join the one open. `apply` and `replaceAll` record nothing, whatever `by` says: they
  carry changes made elsewhere.
- **`record({ undo, redo })`** adds a step of the Consumer's own, a row added by a dialog or an edit a server holds, and so
  keeps the one order ADR-0007 asks for. Each half may answer later, and may answer a refusal, with a `message` to say.
- **`asOneStep(write)`** joins what is recorded while `write` runs, and until it settles where it answers a promise. While a
  step is open there is nothing to undo or redo. What was recorded before `write` failed stays, as a step: those rows were
  written.
- **A step is taken whole or not at all.** Its rows are looked at before any is written. Where a part of the Consumer's own
  refuses or fails after others were taken, those are put back. A step refused is dropped (section 6); one that failed, a
  connection lost, stays where it was and can be tried again.
- **A second Ctrl+Z waits for the first**, so two presses undo two steps however slowly the first is answered. A write made
  while a step is out came after it, and empties what could be redone, as any write does.
- **What a step writes back is not recorded.** In C# that holds for everything it awaits, which .NET can tell. In
  TypeScript nothing says whose a write made after an `await` is, so a step that waits for a server hands its answer to
  the source as `by: 'undo'` (section 4), which is never recorded.

### 6. A row changed since is put back by what changed, or not at all

A step names its rows by Row Key, or without one by identity, so a Sort, a Filter and rows added since do not touch it.

- **The row is the one the step left**: the row that stood before goes back.
- **A live change replaced it**: only what the step wrote is taken back, on the newest row, and only where the row still
  holds what the step wrote. In TypeScript a row that is a plain object is put back property by property. For any other
  row, and always in C#, which has no copy of an object with some of its properties changed that it could make for any
  type, `restoreRow(now, from, to)` is the Consumer's: it answers `now` with the difference between `from` and `to`
  applied, or nothing where that cannot be done. Without one, such a step is refused.
- **A live change that arrives from another thread while a step is planned is planned over.** In C# `RestoreRow` is asked
  with the source's lock let go, since a function of the Consumer's may wait for that thread, and the two would then wait
  for each other for good. The write checks each row again under the lock, and a step whose row moved is planned again, so
  `RestoreRow` may be asked more than once for one step.
- **A row deleted comes back beside the row it stood after**, wherever that one stands now; where that one is gone, before
  the one it stood before; where both are gone, first if it stood first, and last otherwise. Rows that stood together come
  back together. Nothing is refused for a place, since a place is only the order the rows are listed in with no Sort in
  force. A key that is held again by then is: two rows may not have one key, so the step is refused, naming the row that
  holds it.
- **It comes back as the server has it now, where the source knows.** A source that tracks its Unsaved Changes keeps the
  server's newest version of a row the user has deleted (ADR-0858 section 5), so an undo brings that one back, with what
  was the user's own in the row on top. Brought back as it stood, the row would show a price the server has since moved,
  and a save would write it over the new one, though the user never typed it. *(Found on 2026-12-25, reading the criteria
  against their tests.)* A source that tracks nothing is told of no change to a row it does not hold, so there the row
  comes back as it was deleted.
- **A row added is taken out only as the step left it**: the object the step wrote, or a newer one whose every column shows
  the same. A row somebody has typed in since holds work the step never knew of, so taking it out is refused, naming the
  cell. A row already gone refuses too: the step's own row is not there to take.
- **In a tree (ADR-0861), a step may not leave a row without its parent.** A row that others now stand under is not taken
  out, and a row whose parent has gone does not come back.
- **Otherwise the whole step is refused**, the row and column that stopped it are named, and nothing is written. The
  step is dropped, so that the next Ctrl+Z reaches the one before rather than the same refusal.

Rejected: **putting the old object back**, which takes back changes the user never saw. **Undoing the part that can be
undone**: a paste half undone looks like neither state. **Emptying the stack at the first live change**, as AG Grid does:
over live data there would be no undo.

### 7. Saving what a step put back

The Consumer's handlers do not run for an undo, so a page that saves each edit would not save the undo. `onRestored`, an
option of the source, hears each step of the stack that wrote to it, after the stack has moved, with the rows before and
after. An application on a store needs none: its store made the change. A source that tracks its **Unsaved Changes**
(ADR-0858 section 5) needs none either: an undo is a write of the user's own, so what it puts back is unsaved, and a cell
undone to what was saved is not. What a store hands over with a `by` (section 4) is the user's own write in the same way. After a save, an undo makes the row unsaved again, with the value it had before. A
`discard()` is a step like any other, so what was thrown away by mistake comes back, unsaved as it was.

### 8. Data a server holds

*(The user asked on 2026-12-24 what is best for a large data set that a server holds. The first pull request answered it for
the step, and left the showing unbuilt; the second, the same day, built the reading and the showing as this section now
says.)*

- **The step is the opposite operation, sent to the server**, recorded with `record`: the server's own id for the operation,
  or the row's key, the column, the value written and the one before. It never holds the rows, so its size does not
  depend on the data's.
- **The server decides.** It compares the value it holds with the one the step wrote, as section 6 does, and answers a
  refusal where somebody else has changed it since. The grid says the refusal's `message`.
- **The write is the Consumer's and made once; the read is the source's and may be asked again.** `GridSource.fetch` still
  writes nothing. It has two reads, neither gathered as `notifyChanged` is, since a user's own write must not wait for a
  feed's interval (ADR-0141):
  - **`readAgain(writtenKeys?)`** after a write. Its promise is kept once an answer asked for after the write is taken, by
    whichever question brings it, a scroll's or a Sort's included. Answered as `onEdit`'s own promise, it keeps the typed
    value in its cell until the new row is there. The rows it names wear no Change Highlight: the user wrote them.
  - **`readRestored(direction, fetch)`** after a step. The `fetch` answers what the source's own does, and beside the page
    `restored`: the **runs** of rows the step put cells back in, by position in the result, each with its columns by name, and
    whether some of it is not in the result now. The state then says it (section 3), and the grid selects the cells and goes
    to the first, whatever the distance. A step that only took rows out, the undo of an insertion, answers no run and
    `wentFrom`, the position the first of them stood at.
- **The page and the positions are one answer.** Only the server knows where a row stands under the Sort and the Filter, and
  it knows it for one moment. Read by two questions, the page of one moment would be shown with the positions of another.
  So a question that supersedes the read, a Sort made meanwhile, is asked of the step's `fetch` too, and answers under
  the new Sort.
- **Columns are named, not numbered**, because the server does not know which columns a grid shows, nor in which order, and two
  grids over one source may show different ones. A name the grid does not show is said as hidden.
- **What is typed after a step is typed into the row the step went to**, though that row has still to be read: the step holds
  the inputs made after it (section 2) until the row is in the Window, or until the read of it has failed. ADR-0012 starts no
  edit on a row that is not there, so without this a number typed right after Ctrl+Z was lost or not according to the server's
  speed. Found by the browser test, at machine speed.
- **A read that fails is a failed fetch** (`onFetchFailed`, `lastError`; ADR-0025), and keeps both promises all the same. The
  server has the write, so an edit that waits has not failed; and a step was taken, so the grid says so and moves nothing.
  It is not shown later, when the user is doing something else.
- **An `orderToken` is worth answering.** Without one, each read is taken for a new order (ADR-0141), and the Selection goes
  with each write.

Rejected: **`GridSource.fetch` recording the user's edits**, as `GridSource.from` does. It does not write, so what it would
record is not known to have been done. **The positions as an argument of `readRestored`**, handed over by the write's own
answer: they are of the moment of the write, and the page is of a later one. **The grid searching for the row**: it holds one
Window, and the row is mostly not in it.

### 9. Not decided here

**The Overlay application** (ADR-0007), **a history saved with the document**, and **ExSheet**, whose stack is its own
(ADR-0048).

## Consequences

- **The `history` option and the source's `history` are given the same object** by a Consumer who uses the bundled stack.
  Given to the source alone, it records and a button undoes it; given to the grid alone, over a store, nothing is recorded
  twice.
- **An undo can move the Selection far**, over a view the user had scrolled elsewhere. That is Excel's behaviour, and the
  alternative, a change off screen that is not seen, is the one this component refuses.
- **The live region speaks for a step taken by a button elsewhere on the page.** Two grids over one source both say it.
- **A step holds the rows it added and deleted**, in memory, as it holds the rows it replaced: the objects, which are
  immutable and mostly shared with the source, and not copies of them. A Consumer who deletes a hundred thousand rows at a
  time and minds holding them gives the stack a `limit`.
