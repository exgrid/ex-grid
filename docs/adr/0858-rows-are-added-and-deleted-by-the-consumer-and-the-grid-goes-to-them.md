# Rows are added and deleted by the Consumer, and the grid goes to them

*Decided on 2026-12-24, in the project thread "Strengthen ExGrid's editors and search", as the first half of item 32 of the gap analysis. Section 5 is the second half.*

## Context

An application that lets its users edit rows lets them add and delete rows too, and ExGrid had no gesture for either. A Consumer put buttons outside the grid, read the Selection, wrote its data, and then
found that the new order had dropped the Selection (ADR-0011): the user who had asked for a row had to look for it, and typed nothing until they found it. The grids the gap analysis compared leave the same
work to the application, or own the data and do it themselves. ExGrid does not own the data (the spine's third principle).

## Decision

### 1. Two intents, each on a grid given its handler

`onInsertRows` (`OnInsertRows`) hears an Insert Rows Intent, and `onDeleteRows` (`OnDeleteRows`) a Delete Rows Intent. The grid adds and deletes nothing.

- **Insert** asks for as many rows as the range holding the Focus has, as Excel does, above it or below it. The intent carries the count, the position the first would stand at, the row it comes beside, and the
  Row Sequence Version the position is written in. In a grid with no rows it asks for one.
- **Delete** names every row any range touches, once, as neighbouring rows from the top, by position: rows off screen may be among them.
- **A Selection of whole columns names no rows.** It reaches every row, and a gesture that names columns would add or delete them all. Both are refused aloud, as `{ kind: 'rows', reason: 'wholeColumns' }`, and so
  are both with nothing selected. A Selection of every column and every row is of whole rows, and is not refused. In a grid of one row, whose column is one cell, neither is.

### 2. Excel's keys, and three commands

Ctrl+Shift+Plus and Ctrl with the number pad's Plus insert above; Ctrl+Minus deletes. The Context Menu offers *Insert rows above*, *Insert rows below* and *Delete rows*. Each is there only on a grid given its handler:
these keys zoom the page, and a grid that does nothing with one must not take it. So they stand outside the key table, as copy with headers does, and a Declared Key that names one on such a grid is refused by
name. While an edit is open they are the editor's. A held key raises one intent, and its repeats are taken, so the page does not zoom by them.

Excel's own Ctrl+Plus asks which way the cells should shift unless whole rows are selected. ExGrid has rows and no loose cells, so there is nothing to ask.

### 3. The Consumer says what it did, and the grid goes there

`intent.added(rows)` names the new rows, the objects the source holds. The Focus goes to the first of them shown, in the column it was in, and the grid says how many were added. **By the row, never by the position
asked for**: a Sort in force puts a row where its values go, and the user is taken there. Where a Filter leaves one out the grid says so, since a row that was added and cannot be seen is otherwise taken for one
that was not. `intent.addedAt(position)` is for a source whose Window may not hold the row.

`intent.deleted()` puts the Focus on the row that took the first deleted one's place, or on the last there is.

**A Consumer that says nothing did nothing**, and nothing moves and nothing is said. The grid could compare the row count before and after, but live data moves the count too, and the figure would sometimes be wrong.
Whether to ask the user first is the Consumer's, which asks before it writes.

The handler may answer later. The inputs made meanwhile are held in the Input Order (ADR-0240, ADR-0380), so a script or a quick user who presses Ctrl+Shift+Plus and types has typed into the new row over any round trip.
Rows given as `rows`, or fetched, arrive after the answer: the place is owed until the source or its order changes. A Selection the user has placed since the gesture is theirs, and is not moved.

### 4. `GridSource.from` does the writing

- `insertRows(rows, { before } | { after })` puts them in the source's own order, at the end where neither is named (in C#, `InsertRows`, `InsertRowsBefore` and `InsertRowsAfter`); the Sort and the Filter in force then place them.
- `deleteRows(rows)` takes out the objects the grid painted. One a live change has replaced since is refused with the rest: the user deleted what they saw, and it is no longer that (ADR-0141).
- `ownRowsAt(ranges, rowSequenceVersion)` reads the rows a Delete Rows Intent names, and refuses positions of another order. Group rows, subtotals and `trailingRows` are not the source's own and are left out.
- In a tree (ADR-0861), a parent `parentRow` shows with its figures stands for the row held: `ownRowsAt` answers the row held, and either may be named beside or deleted. A parent is taken out with every row
  under it or not at all, so one deleted alone is refused by name; what is under a closed row is not among the rows selected, and the Consumer adds it from `tree.nodeOf(row)` where it means the branch.

Each is one change, refused whole, that brings the gathered live changes with it, as `replaceRow` does. The user's own row is not marked by the Change Highlight (ADR-0067). A Row Mark stays with its row, and goes with
a deleted one. A new row needs a Row Key before a server has given it one, so the key is made in the client: a UUID, or a negative number until it is saved.

### 5. What is not saved yet

*Added on 2026-12-24, in the same thread, as the second half of item 32.*

Many applications send edits to a server one Save at a time, not one cell at a time. They have to know what the user has changed since the last Save, mark it, and put it back when the user thinks better of it, while rows
keep arriving from the server. The source is the one place every write already passes through, so a source made with `trackUnsaved` (`TrackUnsaved()` in C#) keeps it, as its **Unsaved Changes**: `source.unsaved`.

- **`current` says what to send**: the rows added, those changed with both versions, and those deleted. A row is told once, whatever was done to it: a row added and then edited is a row added, one added and deleted is
  nothing, and one typed back to what it was is not unsaved. It is per row, not per keystroke; the keystrokes are Undo's.
- **`saved(taken)` says the server holds what was taken.** The user is not stopped while the save is under way, and what they change meanwhile stays unsaved against what was saved, a value typed back included: the server has the
  other one. A save that fails calls nothing, and everything is still there.
- **`discard()` puts every row back** as one change: deleted rows return to the place they stood in.
- **`cellState` marks the cells** whose value the server has not been told of as `'modified'` (ADR-0006), and every cell of a row the user added. The page hands it to the grid, which can put another state over it.

**An edit still open is not in the source**, so a Save pressed over one would leave it out while the page says everything is saved. A press outside the grid does not end an edit, by design. So the grid gains `commitEdit()`
(`CommitEditAsync()`), which a Save awaits first: it commits as Enter does without moving the Focus, answers once the commit has landed, a verdict or an answer given later included, and answers false where the editor stays open.

**Live data is the server's, and is never unsaved.** Where it reaches a row the user has changed, the server's row is taken and the user's own values are put back on top, property by property: a price that moved under an edited
trader moves. The row is told as `overtaken`, so a page may ask before it writes over a value that moved. Without this one of two things would be lost quietly: the user's edit to the next tick, or the tick to the edit. In
TypeScript plain objects are put together by the source; rows of a class, and every row in C#, need the Consumer's `rebase` function, and without one the live change is refused rather than either side lost. A row live data takes
out while the user has changed it is told in `lost`.

**In a tree (ADR-0861)** the marks of a parent are its own cells', never those of the figures `parentRow` adds up. A live change that would leave no tree beside what the user has added and deleted, a new row under a parent
they deleted, is refused whole by name, and what is unsaved stays as it was.

It needs a Row Key, since a changed row is another object. It writes nothing to a server, retries nothing and compares no version numbers: those are the Consumer's, whose server knows what a conflict is.

**What was not chosen.** *A batch editing mode of the grid*, in which edits are held back until Save: the grid would hold data that is not its source's, and a Sort, a Filter and a total would each have to say which they read. Here
the source already holds the user's values, and only what the server knows is remembered beside them. *A list of the edits, in order*: a server wants rows, and a hundred edits of a cell are one.

## What was not chosen

- **Buttons in the grid**, a plus under the last row or a cross on each. The Consumer has a toolbar and an Action Column, and both can call the same source.
- **An empty row at the end that becomes a row when typed in**, as a database's grid has. It is a row that is not in the data, and every count, copy and total would have to say whether it is there.
- **The grid asking "Delete 3 rows?"** It cannot know what a deletion costs.

## What this left open

Nothing. An insertion and a deletion are steps of the undo history as an edit is, and an undo is a write of the user's own,
so the Unsaved Changes follow it: [ADR-0790](./0790-undo-is-any-history-the-consumer-hands-the-grid-and-the-grid-shows-what-a-step-put-back.md)
sections 5 to 7, which landed after this and records them.
